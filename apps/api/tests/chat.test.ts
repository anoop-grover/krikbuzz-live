import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { hasBlockedWords } from '../src/modules/chat/moderation.js';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { createMemoryRateLimiter } from '../src/services/rate-limiter.js';
import { createAccount, createTestContext, type TestContext } from './helpers/context.js';
import { fakeLlm } from './helpers/fake-llm.js';
import { connectTestDatabase, resetDatabase } from './helpers/test-database.js';

const prisma = connectTestDatabase();
beforeEach(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
});
afterAll(() => prisma.$disconnect());

const say = ({ app }: TestContext, token: string, text: string) =>
  request(app)
    .post('/api/matches/demo/chat')
    .set('Authorization', `Bearer ${token}`)
    .send({ text });

describe('POST /api/matches/:id/chat', () => {
  it('stores a message, sends it to everyone watching and lists it', async () => {
    const ctx = createTestContext({ prisma });
    const { user, token } = await createAccount(ctx);
    const received: unknown[] = [];
    ctx.hub.subscribe('demo', (u) => u.kind === 'event' && received.push(JSON.parse(u.json)));

    const { body } = await say(ctx, token, '  Kya shot tha! <b>🏏</b>  ').expect(201);
    expect(body.message).toEqual({
      id: expect.any(String),
      user: { id: user.id, name: user.name },
      text: 'Kya shot tha! <b>🏏</b>',
      createdAt: expect.any(String),
    });
    expect(received).toEqual([{ type: 'chat', matchId: 'demo', message: body.message }]);
    const list = await request(ctx.app).get('/api/matches/demo/chat').expect(200);
    expect(list.body.messages).toEqual([body.message]);
  });

  it('allows five messages in ten seconds, for each fan separately', async () => {
    const ctx = createTestContext({ prisma });
    const [a, b] = [await createAccount(ctx), await createAccount(ctx)];
    const statuses = await Promise.all(
      Array.from({ length: 8 }, async (_, i) => (await say(ctx, a.token, `Hi ${i}`)).status),
    );
    expect(statuses.sort()).toEqual([201, 201, 201, 201, 201, 429, 429, 429]);
    const refused = await say(ctx, a.token, 'Again').expect(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(refused.headers['retry-after'])).toBeLessThanOrEqual(10);
    await say(ctx, b.token, 'Hello').expect(201);
  });

  it('blocks what the AI rejects, without storing or sending it', async () => {
    const { llm, requests } = fakeLlm(({ message }: { message: string }) => ({
      allowed: !message.includes('your sister'),
    }));
    const ctx = createTestContext({ prisma, llm });
    const { token } = await createAccount(ctx);
    const received: unknown[] = [];
    ctx.hub.subscribe('demo', (update) => received.push(update));

    const { body } = await say(ctx, token, 'I know where your sister lives').expect(422);
    expect(body.error.code).toBe('MESSAGE_BLOCKED');
    expect(await prisma.chatMessage.count()).toBe(0);
    expect(received).toEqual([]);

    await say(ctx, token, 'Terrible bowling today').expect(201);
    expect(requests).toEqual([
      { message: 'I know where your sister lives' },
      { message: 'Terrible bowling today' },
    ]);
  });

  it('blocks obvious abuse without asking the AI, and stays open when the AI fails', async () => {
    const { llm, requests } = fakeLlm(() => {
      throw new Error('down');
    });
    const ctx = createTestContext({ prisma, llm });
    const { token } = await createAccount(ctx);
    await say(ctx, token, 'kill yourself').expect(422);
    expect(requests).toHaveLength(0);
    await say(ctx, token, 'What a catch').expect(201);
    expect(requests).toHaveLength(1);
  });
});

describe('hasBlockedWords', () => {
  it.each([
    'FUCK this',
    'f u c k you',
    'fuuuuck',
    'fück',
    'b1tch',
    'tu ch*tiya'.replace('*', 'u'),
    'I will kill you',
  ])('blocks %s', (text) => expect(hasBlockedWords(text)).toBe(true));

  it.each([
    'What a killer six!',
    'We will beat you today',
    'Assistant coach from Scunthorpe',
    'Class batting, first class',
    'He is a b o s s',
    'score is 145 for 7, need 31',
    'क्या शॉट है',
  ])('allows %s', (text) => expect(hasBlockedWords(text)).toBe(false));
});

describe('memory rate limiter', () => {
  it('holds in every window, not just from one tick of the clock to the next', async () => {
    let now = 0;
    const limiter = createMemoryRateLimiter(() => now);
    const rule = { limit: 2, windowMs: 1000 };
    expect(await limiter.hit('k', rule)).toBe(0);
    now = 900;
    expect(await limiter.hit('k', rule)).toBe(0);
    now = 950;
    expect(await limiter.hit('k', rule)).toBe(50);
    now = 1001;
    expect(await limiter.hit('k', rule)).toBe(0);
    // A clock-based window would have allowed a third hit here.
    now = 1050;
    expect(await limiter.hit('k', rule)).toBe(850);
  });
});
