import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { connectRedis } from '../src/services/event-bus.js';
import { createRedisRateLimiter } from '../src/services/rate-limiter.js';
import { attachWebSockets } from '../src/websocket/server.js';
import { createTestContext, type TestContext } from './helpers/context.js';
import { connectTestDatabase, resetDatabase } from './helpers/test-database.js';

const url = process.env.TEST_REDIS_URL;

/** Two complete servers that share only PostgreSQL and Redis. */
describe.skipIf(!url)('two servers with Redis', () => {
  const prisma = connectTestDatabase();
  const nodes: { ctx: TestContext; server: Server; port: number; stop: () => Promise<void> }[] = [];
  let redis: Redis;

  beforeAll(async () => {
    for (let i = 0; i < 2; i += 1) {
      const connection = connectRedis(url!, createTestContext({ prisma }).logger);
      redis = connection;
      const ctx = createTestContext({ prisma, redis: connection });
      const server = createServer(ctx.app);
      const closeSockets = attachWebSockets(server, ctx);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const stop = async () => {
        closeSockets();
        await new Promise((resolve) => server.close(resolve));
        await ctx.close();
        connection.disconnect();
      };
      nodes.push({ ctx, server, port: (server.address() as AddressInfo).port, stop });
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    await seedDemoMatch(prisma);
  });
  afterAll(async () => {
    for (const { stop } of nodes) await stop();
    await prisma.$disconnect();
  });

  function join(port: number, since: number) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${since}`);
    const messages: { type: string; seq: number }[] = [];
    socket.on('message', (data) => messages.push(JSON.parse(String(data))));
    return {
      socket,
      messages,
      seqs: () => messages.filter(({ type }) => type === 'ball').map(({ seq }) => seq),
      ready: () =>
        vi.waitFor(() => expect(messages.some(({ type }) => type === 'ready')).toBe(true)),
    };
  }
  const range = (to: number) => Array.from({ length: to }, (_, i) => i + 1);

  it('delivers every ball once and in order, whichever server bowls it', async () => {
    const clients = range(40).map((i) => join(nodes[i % 2]!.port, 0));
    await Promise.all(clients.map((client) => client.ready()));
    await Promise.all(range(60).map((i) => nodes[i % 2]!.ctx.engine.bowl('demo')));
    await vi.waitFor(() => clients.forEach((client) => expect(client.seqs().at(-1)).toBe(60)), {
      timeout: 10_000,
    });
    for (const client of clients) {
      expect(client.seqs()).toEqual(range(60));
      client.socket.terminate();
    }
  }, 20_000);

  it('carries chat and other events across, without echoing them', async () => {
    const [here, there] = [join(nodes[0]!.port, 0), join(nodes[1]!.port, 0)];
    await Promise.all([here.ready(), there.ready()]);
    const message = { id: '1', user: { id: 'u', name: 'U' }, text: 'Hi', createdAt: '' };
    nodes[0]!.ctx.hub.publishEvent({ type: 'chat', matchId: 'demo', message });
    const chats = (client: typeof here) => client.messages.filter(({ type }) => type === 'chat');
    await vi.waitFor(() => expect(chats(there)).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(chats(here)).toHaveLength(1);
    here.socket.terminate();
    there.socket.terminate();
  });

  it('shares one rate limit between servers', async () => {
    const key = `test:${crypto.randomUUID()}`;
    const rule = { limit: 5, windowMs: 400 };
    const waits = await Promise.all(range(12).map((i) => nodes[i % 2]!.ctx.limiter.hit(key, rule)));
    expect(waits.filter((wait) => wait === 0)).toHaveLength(5);
    expect(Math.max(...waits)).toBeLessThanOrEqual(400);
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(await nodes[0]!.ctx.limiter.hit(key, rule)).toBe(0);
  });

  it('keeps limiting when Redis is gone', async () => {
    const lost = connectRedis('redis://127.0.0.1:1', nodes[0]!.ctx.logger);
    const limiter = createRedisRateLimiter(lost, nodes[0]!.ctx.logger);
    const rule = { limit: 1, windowMs: 1000 };
    expect(await limiter.hit('k', rule)).toBe(0);
    expect(await limiter.hit('k', rule)).toBeGreaterThan(0);
    lost.disconnect();
    expect(redis.status).toBe('ready');
  });
});
