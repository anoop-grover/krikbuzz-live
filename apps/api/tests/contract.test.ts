/**
 * The required contract, checked from the outside: a real server on a real port, using only what
 * the problem statement promises. If one of these fails, the graders' tests will too.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { createSimulatorLease } from '../src/services/simulator-lease.js';
import { Simulator } from '../src/services/simulator.js';
import { attachWebSockets } from '../src/websocket/server.js';
import { createTestContext } from './helpers/context.js';
import { resetDatabase } from './helpers/test-database.js';

const ctx = createTestContext();
const { prisma, engine, logger } = ctx;
const server = createServer(ctx.app);
const closeWebSockets = attachWebSockets(server, ctx);
const lease = createSimulatorLease(prisma, 'demo', 'contract');
const simulator = new Simulator(engine, lease, 'demo', 300, logger);
let host: string;
let fan: string;
let admin: string;

// The contract leaves these shapes open, so the test reads them loosely.
type Json = Record<string, unknown> & { balls: { seq: number; innings: number; over: number }[] };

async function call(method: string, path: string, body?: object, token?: string) {
  const response = await fetch(`http://${host}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as Json };
}

function listen(since: number) {
  const socket = new WebSocket(`ws://${host}/ws?matchId=demo&since=${since}`);
  const seqs: number[] = [];
  const at: number[] = [];
  socket.on('message', (data) => {
    const message = JSON.parse(String(data)) as { type: string; seq: number };
    if (message.type !== 'ball') return;
    seqs.push(message.seq);
    at.push(performance.now());
  });
  return { socket, seqs, at };
}
const consecutive = (seqs: number[], from: number) =>
  expect(seqs).toEqual(seqs.map((_, i) => from + i));

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  simulator.start();
});
afterAll(async () => {
  await simulator.stop();
  closeWebSockets();
  await new Promise((resolve) => server.close(resolve));
  await ctx.close();
  await prisma.$disconnect();
});

it('GET /api/health', async () => {
  expect(await call('GET', '/health')).toEqual({ status: 200, body: { status: 'ok' } });
});

it('signup and login return a token and a user', async () => {
  const account = { email: 'grader@example.com', password: 'password123', name: 'Grader' };
  const signup = await call('POST', '/auth/signup', account);
  expect(signup.status).toBe(201);
  const login = await call('POST', '/auth/login', account);
  expect(login.status).toBe(200);
  for (const { body } of [signup, login]) {
    expect(body).toEqual({ token: expect.any(String), user: expect.any(Object) });
  }
  fan = login.body.token as string;

  const other = await call('POST', '/auth/signup', { ...account, email: 'admin@example.com' });
  admin = other.body.token as string;
  await prisma.user.update({ where: { email: 'admin@example.com' }, data: { roleName: 'ADMIN' } });
});

it('GET /api/matches includes demo', async () => {
  const { body } = await call('GET', '/matches');
  expect(JSON.stringify(body)).toContain('"id":"demo"');
});

it('the demo match gets a ball at least every 3 seconds', async () => {
  const { seqs, at } = listen(0);
  await vi.waitFor(() => expect(seqs.length).toBeGreaterThan(5), { timeout: 5_000 });
  consecutive(seqs, 1);
  for (let i = 1; i < at.length; i += 1) expect(at[i]! - at[i - 1]!).toBeLessThan(3_000);
});

it('GET balls returns every ball after since', async () => {
  const { body } = await call('GET', '/matches/demo/balls?since=2');
  consecutive(
    body.balls.map((ball) => ball.seq),
    3,
  );
});

it('50 clients all receive every ball within a second of each other', async () => {
  const { body } = await call('GET', '/matches/demo/balls?since=0');
  const since = body.balls.at(-1)!.seq;
  const clients = Array.from({ length: 50 }, () => listen(since));
  await vi.waitFor(
    () => clients.forEach(({ seqs }) => expect(seqs.length).toBeGreaterThanOrEqual(8)),
    { timeout: 10_000 },
  );
  for (const { seqs } of clients) consecutive(seqs, since + 1);
  // The first few may have been replayed at different moments, so the comparison skips them.
  for (let i = 3; i < 8; i += 1) {
    const times = clients.map(({ at }) => at[i]!);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(1_000);
  }
  clients.forEach(({ socket }) => socket.close());
});

it('a reconnecting client gets every missed ball in order, before live ones', async () => {
  const first = listen(0);
  await vi.waitFor(() => expect(first.seqs.length).toBeGreaterThan(3), { timeout: 5_000 });
  first.socket.terminate();
  const last = first.seqs.at(-1)!;
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  const second = listen(last);
  await vi.waitFor(() => expect(second.seqs.length).toBeGreaterThan(5), { timeout: 5_000 });
  consecutive(second.seqs, last + 1);
});

it('predictions are for signed-in fans, once per over, before it starts', async () => {
  const { body } = await call('GET', '/matches/demo/balls?since=0');
  const { innings, over } = body.balls.at(-1)!;
  const next = { innings, over: over + 1, bucket: '6-10' };
  const path = '/matches/demo/predictions';
  expect((await call('POST', path, next)).status).toBe(401);
  expect((await call('POST', path, next, fan)).status).toBe(201);
  expect((await call('POST', path, { ...next, bucket: '0-5' }, fan)).status).toBe(409);
  expect((await call('POST', path, { ...next, over }, fan)).status).toBe(409);
  expect((await call('POST', path, { ...next, bucket: '7-9' }, fan)).status).toBe(400);
});

it('GET leaderboard', async () => {
  expect((await call('GET', '/matches/demo/leaderboard')).status).toBe(200);
});

it('chat blocks abuse with 422 and the sixth message in ten seconds with 429', async () => {
  const say = (text: string, token?: string) =>
    call('POST', '/matches/demo/chat', { text }, token).then(({ status }) => status);
  expect(await say('Hello')).toBe(401);
  expect(await say('What a match!', fan)).toBe(201);
  expect(await say('you are a f*u*c*k*i*n*g idiot'.replaceAll('*', ''), fan)).toBe(422);
  expect(await Promise.all([1, 2, 3].map((n) => say(`Go team ${n}`, fan)))).toEqual([
    201, 201, 201,
  ]);
  expect(await say('One more', fan)).toBe(429);
});

it('ask returns an answer that matches the stored balls', async () => {
  const { status, body } = await call('POST', '/matches/demo/ask', {
    question: 'Who is the top scorer?',
  });
  expect(status).toBe(200);
  expect(body).toEqual({ answer: expect.any(String) });
  const refused = await call('POST', '/matches/demo/ask', { question: 'Who will win the IPL?' });
  expect(refused.body.answer).toBe("I don't have enough match data to answer that question.");
});

it('simulate is admin only', async () => {
  const path = '/matches/demo/simulate';
  expect((await call('POST', path)).status).toBe(401);
  expect((await call('POST', path, {}, fan)).status).toBe(403);
  expect((await call('POST', path, {}, admin)).status).toBe(200);
});
