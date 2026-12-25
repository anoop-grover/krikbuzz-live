import request from 'supertest';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { createAccount, createTestContext } from './helpers/context.js';
import { seededRandom } from './helpers/random.js';
import { resetDatabase } from './helpers/test-database.js';

const send = vi.fn();
const ctx = createTestContext({ push: { publicKey: 'public', send }, random: seededRandom(41) });
const { app, prisma, engine } = ctx;
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
const keys = { p256dh: 'p', auth: 'a' };

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
  send.mockReset().mockResolvedValue(undefined);
});
afterAll(async () => {
  await ctx.close();
  await prisma.$disconnect();
});

const as = (token: string) => ({ Authorization: `Bearer ${token}` });

it('sends one alert for each wicket, and none for other balls', async () => {
  const { token } = await createAccount(ctx);
  await request(app)
    .post('/api/matches/demo/push')
    .set(as(token))
    .send({ endpoint, keys })
    .expect(204);
  const wickets = [];
  while (wickets.length < 2) {
    const { ball, score } = await engine.bowl('demo');
    if (ball.wicket) wickets.push({ ball, score });
  }
  await ctx.idle();
  expect(send).toHaveBeenCalledTimes(2);
  const titles = send.mock.calls.map(([, payload]) => JSON.parse(payload as string).title).sort();
  expect(titles).toEqual(
    wickets.map(({ ball }) => `Wicket! ${ball.wicket!.player.name} is out`).sort(),
  );
});

it('forgets a subscription the browser has withdrawn', async () => {
  const { token } = await createAccount(ctx);
  await request(app).post('/api/matches/demo/push').set(as(token)).send({ endpoint, keys });
  send.mockRejectedValue(Object.assign(new Error('Gone'), { statusCode: 410 }));
  while (!(await engine.bowl('demo')).ball.wicket);
  await ctx.idle();
  expect(await prisma.pushSubscription.count()).toBe(0);
});

it('lets only the owner unsubscribe', async () => {
  const [owner, other] = [await createAccount(ctx), await createAccount(ctx)];
  const path = '/api/matches/demo/push';
  await request(app).post(path).set(as(owner.token)).send({ endpoint, keys }).expect(204);
  await request(app).delete(path).set(as(other.token)).send({ endpoint }).expect(204);
  expect(await prisma.pushSubscription.count()).toBe(1);
  await request(app).delete(path).set(as(owner.token)).send({ endpoint }).expect(204);
  expect(await prisma.pushSubscription.count()).toBe(0);
});

it.each([
  'https://169.254.169.254/latest',
  'http://fcm.googleapis.com/x',
  'https://fcm.googleapis.com.evil.example/x',
  'https://evil.example/fcm.googleapis.com',
  'https://localhost:4000/api',
])('refuses to send to %s', async (address) => {
  const { token } = await createAccount(ctx);
  await request(app)
    .post('/api/matches/demo/push')
    .set(as(token))
    .send({ endpoint: address, keys })
    .expect(400);
});

it('says so when alerts are not set up', async () => {
  const without = createTestContext({ prisma });
  const { token } = await createAccount(without);
  expect((await request(without.app).get('/api/push/key')).body).toEqual({ publicKey: null });
  await request(without.app)
    .post('/api/matches/demo/push')
    .set(as(token))
    .send({ endpoint, keys })
    .expect(503);
});
