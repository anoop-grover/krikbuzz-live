import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { BallEvent, ScoreSnapshot, ServerMessage } from '@krikbuzz/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { attachWebSockets } from '../src/websocket/server.js';
import { createTestContext } from './helpers/context.js';
import { resetDatabase } from './helpers/test-database.js';

const ctx = createTestContext();
const { prisma, engine } = ctx;
const server = createServer(ctx.app);
const closeWebSockets = attachWebSockets(server, ctx);
let base: string;

class Client {
  readonly messages: ServerMessage[] = [];
  readonly receivedAt = new Map<number, number>();
  readonly socket: WebSocket;

  constructor(query: string, headers: Record<string, string> = {}) {
    this.socket = new WebSocket(`${base}/ws?${query}`, { headers });
    this.socket.on('message', (data) => {
      const message = JSON.parse(String(data)) as ServerMessage;
      this.messages.push(message);
      if (message.type === 'ball') this.receivedAt.set(message.seq, performance.now());
    });
    clients.push(this);
  }
  get seqs() {
    return this.messages.filter((m): m is BallEvent => m.type === 'ball').map((m) => m.seq);
  }
  get scores() {
    return this.messages.filter((m): m is ScoreSnapshot => m.type === 'score');
  }
  get ready() {
    return this.messages.some((m) => m.type === 'ready');
  }
  async untilReady() {
    await vi.waitFor(() => expect(this.ready).toBe(true), { timeout: 10_000, interval: 5 });
    return this;
  }
  untilSeq(seq: number) {
    return vi.waitFor(() => expect(this.seqs.at(-1)).toBe(seq), { timeout: 10_000, interval: 5 });
  }
  close() {
    this.socket.terminate();
  }
}
let clients: Client[] = [];

const bowl = async (count: number) => {
  let last;
  for (let i = 0; i < count; i += 1) last = await engine.bowl('demo');
  return last!;
};
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
});
afterEach(() => {
  clients.forEach((client) => client.close());
  clients = [];
});
afterAll(async () => {
  closeWebSockets();
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

describe('live balls', () => {
  it('sends each new ball followed by the score after it', async () => {
    const client = await new Client('matchId=demo&since=0').untilReady();
    const { ball, score } = await bowl(1);
    await vi.waitFor(() => expect(client.scores.at(-1)?.seq).toBe(1));
    const at = client.messages.findIndex((message) => message.type === 'ball');
    expect(client.messages.slice(at, at + 2)).toEqual([ball, score]);
    expect(ball).toMatchObject({ type: 'ball', seq: 1 });
  });

  it('sends only new balls when `since` is left out', async () => {
    await bowl(3);
    const client = await new Client('matchId=demo').untilReady();
    await bowl(1);
    await client.untilSeq(4);
    expect(client.seqs).toEqual([4]);
  });
});

describe('replay', () => {
  it('sends every ball after `since` in order, then the current score', async () => {
    const { score } = await bowl(10);
    const client = await new Client('matchId=demo&since=4').untilReady();
    expect(client.seqs).toEqual(range(5, 10));
    await vi.waitFor(() => expect(client.scores.at(-1)).toEqual(score));
  });

  it('never sends a published score that the database has moved away from', async () => {
    await bowl(5);
    await resetDatabase(prisma);
    await seedDemoMatch(prisma);
    const client = await new Client('matchId=demo&since=0').untilReady();
    await vi.waitFor(() => expect(client.scores).toHaveLength(1));
    expect(client.scores[0]).toMatchObject({ seq: 0, innings: { runs: 0, legalBalls: 0 } });
  });

  it('works across several database pages', async () => {
    const innings = await prisma.innings.findFirstOrThrow();
    await prisma.ball.createMany({
      data: range(1, 1203).map((seq) => ({
        matchId: 'demo',
        inningsId: innings.id,
        seq,
        overNumber: 1,
        ballNumber: 1,
        strikerId: 'demo-team-blr-1',
        nonStrikerId: 'demo-team-blr-2',
        bowlerId: 'demo-team-mum-11',
      })),
    });
    await prisma.match.update({ where: { id: 'demo' }, data: { lastSeq: 1203 } });
    const client = await new Client('matchId=demo&since=0').untilReady();
    expect(client.seqs).toEqual(range(1, 1203));
  });

  it('loses and repeats nothing for clients that join while balls are being bowled', async () => {
    await bowl(5);
    let joining = true;
    const bowler = (async () => {
      let seq = 0;
      while (joining || seq < 40) seq = (await engine.bowl('demo')).ball.seq;
    })();

    const joined: [Client, number][] = [];
    for (let i = 0; i < 80; i += 1) {
      const since = i % 6;
      joined.push([new Client(`matchId=demo&since=${since}`), since]);
      await new Promise((resolve) => setTimeout(resolve, i % 7));
    }
    await Promise.all(joined.map(([client]) => client.untilReady()));
    joining = false;
    await bowler;

    const last = (await ctx.matches.findLastSeq('demo'))!;
    for (const [client, since] of joined) {
      await client.untilSeq(last);
      expect(client.seqs).toEqual(range(since + 1, last));
      await vi.waitFor(() => expect(client.scores.at(-1)?.seq).toBe(last));
      const scoreSeqs = client.scores.map((score) => score.seq);
      expect(scoreSeqs).toEqual([...new Set(scoreSeqs)].sort((a, b) => a - b));
    }
  }, 30_000);

  it('recovers missed balls after a reconnect', async () => {
    const first = await new Client('matchId=demo&since=0').untilReady();
    await bowl(3);
    await first.untilSeq(3);
    first.close();
    await bowl(4);

    const second = await new Client(`matchId=demo&since=${first.seqs.at(-1)}`).untilReady();
    await bowl(1);
    await second.untilSeq(8);
    expect([...first.seqs, ...second.seqs]).toEqual(range(1, 8));
  });

  it('fills a gap when an update never arrives', async () => {
    const client = await new Client('matchId=demo&since=0').untilReady();
    await bowl(1);
    await client.untilSeq(1);
    // Stored without being published, as if the message had been lost.
    const { recordNextBall } = await import('../src/modules/balls/ball.recorder.js');
    await recordNextBall(prisma, 'demo');
    await bowl(1);
    await client.untilSeq(3);
    expect(client.seqs).toEqual([1, 2, 3]);
  });

  it('brings a `since` from the future back to the newest ball', async () => {
    await bowl(2);
    const client = await new Client('matchId=demo&since=500').untilReady();
    await bowl(1);
    await client.untilSeq(3);
    expect(client.seqs).toEqual([3]);
  });
});

describe('many clients', () => {
  it('delivers every ball to 100 clients within a second', async () => {
    const crowd = await Promise.all(
      range(1, 100).map(() => new Client('matchId=demo&since=0').untilReady()),
    );
    let worst = 0;
    for (const seq of range(1, 20)) {
      let publishedAt = 0;
      const stop = ctx.hub.subscribe('demo', () => {
        publishedAt = performance.now();
      });
      await bowl(1);
      stop();
      await Promise.all(crowd.map((client) => client.untilSeq(seq)));
      worst = Math.max(worst, ...crowd.map((c) => c.receivedAt.get(seq)! - publishedAt));
    }
    for (const client of crowd) expect(client.seqs).toEqual(range(1, 20));
    expect(worst).toBeLessThan(1000);
  }, 30_000);
});

describe('refused connections', () => {
  const statusOf = (client: Client) =>
    new Promise<number | undefined>((resolve, reject) => {
      client.socket.on('unexpected-response', (_req, res) => resolve(res.statusCode));
      client.socket.on('open', () => reject(new Error('Connection was accepted')));
      client.socket.on('error', () => undefined);
    });

  it.each([
    ['matchId=unknown&since=0', 404],
    ['since=0', 400],
    ['matchId=demo&since=-1', 400],
    ['matchId=demo&since=abc', 400],
    ['matchId=%00', 400],
  ])('%s gets %i', async (query, status) => {
    expect(await statusOf(new Client(query))).toBe(status);
  });

  it('accepts configured browser origins and refuses others', async () => {
    const evil = new Client('matchId=demo', { Origin: 'https://evil.example' });
    expect(await statusOf(evil)).toBe(403);
    await new Client('matchId=demo', { Origin: 'http://localhost:3000' }).untilReady();
  });
});
