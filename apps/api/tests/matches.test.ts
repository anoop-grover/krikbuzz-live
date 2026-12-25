import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { createAccount, createTestContext, testEnv } from './helpers/context.js';
import { resetDatabase } from './helpers/test-database.js';

const ctx = createTestContext();
const { app, prisma } = ctx;
let fanToken: string;
let adminToken: string;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
  fanToken = (await createAccount(ctx)).token;
  adminToken = (await createAccount(ctx, 'ADMIN')).token;
});
afterAll(() => prisma.$disconnect());

const post = (path: string, body: object, token?: string) => {
  const req = request(app).post(path).send(body);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

describe('GET /api/matches', () => {
  it('lists the seeded demo match', async () => {
    const response = await request(app).get('/api/matches').expect(200);
    expect(response.body.matches).toHaveLength(1);
    expect(response.body.matches[0]).toMatchObject({
      id: 'demo',
      status: 'SCHEDULED',
      lastSeq: 0,
      homeTeam: { shortName: 'BLR' },
      awayTeam: { shortName: 'MUM' },
      currentInnings: { number: 1, status: 'NOT_STARTED', runs: 0, overs: '0.0', runRate: 0 },
    });
  });
});

describe('demo seed', () => {
  it('creates two squads of eleven and never resets a match in progress', async () => {
    expect(await prisma.player.count()).toBe(22);
    await prisma.match.update({ where: { id: 'demo' }, data: { status: 'LIVE', lastSeq: 7 } });

    await seedDemoMatch(prisma);

    const match = await prisma.match.findUniqueOrThrow({
      where: { id: 'demo' },
      include: { innings: true },
    });
    expect(match).toMatchObject({ status: 'LIVE', lastSeq: 7 });
    expect(match.innings).toHaveLength(1);
    expect(await prisma.player.count()).toBe(22);
    await prisma.match.update({ where: { id: 'demo' }, data: { status: 'SCHEDULED', lastSeq: 0 } });
  });
});

describe('GET /api/matches/:id', () => {
  it('returns the match, its score and recent balls', async () => {
    const response = await request(app).get('/api/matches/demo').expect(200);
    expect(response.body).toMatchObject({
      match: { id: 'demo' },
      score: {
        type: 'score',
        seq: 0,
        innings: { number: 1, runs: 0, wickets: 0, overs: '0.0', runRate: 0 },
        striker: { name: 'Aarush Kamath', runs: 0, balls: 0 },
        nonStriker: { name: 'Nikhil Hegde' },
        bowler: null,
        chase: null,
      },
      recentBalls: [],
    });
  });

  it('returns 404 for an unknown match', async () => {
    await request(app).get('/api/matches/unknown').expect(404);
  });
});

describe('GET /api/matches/:id/balls', () => {
  const balls = (query = '') => request(app).get(`/api/matches/demo/balls${query}`);

  it('returns an empty list before any ball is bowled', async () => {
    const response = await balls().expect(200);
    expect(response.body).toEqual({ balls: [], hasMore: false });
  });

  it('returns stored balls after `since`, in order, with a page limit', async () => {
    const innings = await prisma.innings.findFirstOrThrow({ where: { matchId: 'demo' } });
    const base = {
      matchId: 'demo',
      inningsId: innings.id,
      overNumber: 1,
      strikerId: 'demo-team-blr-1',
      nonStrikerId: 'demo-team-blr-2',
      bowlerId: 'demo-team-mum-11',
    };
    await prisma.ball.createMany({
      data: [
        {
          ...base,
          seq: 3,
          ballNumber: 2,
          isWicket: true,
          wicketType: 'BOWLED',
          dismissedPlayerId: 'demo-team-blr-1',
        },
        { ...base, seq: 1, ballNumber: 1, runsOffBat: 4, totalRuns: 4 },
        { ...base, seq: 2, ballNumber: 2, wides: 1, extras: 1, totalRuns: 1, isLegal: false },
      ],
    });

    const all = await balls('?since=0').expect(200);
    expect(all.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2, 3]);
    expect(all.body.balls[1]).toMatchObject({
      type: 'ball',
      seq: 2,
      innings: 1,
      over: 1,
      ball: 2,
      extras: { wides: 1, total: 1 },
      totalRuns: 1,
      isLegal: false,
      wicket: null,
    });
    expect(all.body.balls[2].wicket).toMatchObject({
      type: 'BOWLED',
      player: { name: 'Aarush Kamath' },
    });

    const page = await balls('?since=1&limit=1').expect(200);
    expect(page.body.balls.map((b: { seq: number }) => b.seq)).toEqual([2]);
    expect(page.body.hasMore).toBe(true);

    const none = await balls('?since=3').expect(200);
    expect(none.body).toEqual({ balls: [], hasMore: false });
    await prisma.ball.deleteMany();
  });

  it('returns every ball when there is no limit, however many there are', async () => {
    const innings = await prisma.innings.findFirstOrThrow({ where: { matchId: 'demo' } });
    await prisma.ball.createMany({
      data: Array.from({ length: 2345 }, (_, i) => ({
        matchId: 'demo',
        inningsId: innings.id,
        seq: i + 1,
        overNumber: 1,
        ballNumber: 1,
        strikerId: 'demo-team-blr-1',
        nonStrikerId: 'demo-team-blr-2',
        bowlerId: 'demo-team-mum-11',
      })),
    });
    const response = await balls('?since=45').expect(200);
    expect(response.headers['content-type']).toContain('application/json');
    const seqs = response.body.balls.map((b: { seq: number }) => b.seq);
    expect(seqs).toEqual(Array.from({ length: 2300 }, (_, i) => i + 46));
    expect(response.body.hasMore).toBe(false);
    await prisma.ball.deleteMany();
  });

  it.each([
    '?since=-1',
    '?since=abc',
    '?since=1.5',
    '?since=99999999999',
    '?limit=0',
    '?limit=1001',
  ])('rejects %s', async (query) => {
    const response = await balls(query).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 for an unknown match and 400 for an impossible ID', async () => {
    await request(app).get('/api/matches/unknown/balls').expect(404);
    await request(app).get('/api/matches/%00/balls').expect(400);
  });
});

describe('GET /api/matches/:id/leaderboard', () => {
  it('is empty before anything is scored', async () => {
    const response = await request(app).get('/api/matches/demo/leaderboard').expect(200);
    expect(response.body).toEqual({ leaderboard: [] });
  });

  it('totals scored predictions, shares ranks on ties and ignores unscored ones', async () => {
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => createAccount(ctx)));
    const predict = (userId: string, overNumber: number, points?: 0 | 3 | 10) =>
      prisma.prediction.create({
        data: {
          userId,
          matchId: 'demo',
          inningsNumber: 1,
          overNumber,
          bucket: 'RUNS_0_5',
          ...(points !== undefined && {
            result: {
              create: {
                points,
                actualRuns: { 10: 4, 3: 8, 0: 14 }[points],
                actualBucket: ({ 10: 'RUNS_0_5', 3: 'RUNS_6_10', 0: 'RUNS_11_PLUS' } as const)[
                  points
                ],
              },
            },
          }),
        },
      });
    await predict(a!.user.id, 1, 10);
    await predict(a!.user.id, 2, 3);
    await predict(b!.user.id, 1, 10);
    await predict(b!.user.id, 2, 3);
    await predict(c!.user.id, 1, 0);
    await predict(c!.user.id, 2);

    const response = await request(app).get('/api/matches/demo/leaderboard').expect(200);
    const tied = { rank: 1, points: 13, correctPredictions: 1, totalPredictions: 2 };
    expect(response.body.leaderboard).toEqual([
      { ...tied, userId: a!.user.id, name: a!.user.name },
      { ...tied, userId: b!.user.id, name: b!.user.name },
      {
        rank: 3,
        points: 0,
        correctPredictions: 0,
        totalPredictions: 1,
        userId: c!.user.id,
        name: c!.user.name,
      },
    ]);
  });
});

describe('protected match routes', () => {
  const prediction = { innings: 1, over: 5, bucket: '6-10' };

  it.each([
    ['/api/matches/demo/predictions', prediction],
    ['/api/matches/demo/chat', { text: 'Hello' }],
    ['/api/matches/demo/simulate', {}],
  ])('%s requires a token', async (path, body) => {
    const response = await post(path, body).expect(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('validates input before anything else happens', async () => {
    await post('/api/matches/demo/predictions', { ...prediction, bucket: '7-9' }, fanToken).expect(
      400,
    );
    await post('/api/matches/demo/predictions', { ...prediction, over: 0 }, fanToken).expect(400);
    await post('/api/matches/demo/chat', { text: ' ' }, fanToken).expect(400);
    await post('/api/matches/demo/chat', { text: 'x'.repeat(501) }, fanToken).expect(400);
    await post('/api/matches/demo/ask', {}).expect(400);
  });

  it('returns 404 for an unknown match', async () => {
    await post('/api/matches/unknown/predictions', prediction, fanToken).expect(404);
  });
});

describe('POST /api/matches/:id/simulate', () => {
  const simulate = (token: string) => post('/api/matches/demo/simulate', {}, token);

  it('is forbidden for a fan', async () => {
    const response = await simulate(fanToken).expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('ignores a role claim added to a validly signed token', async () => {
    const { user } = await createAccount(ctx);
    const token = jwt.sign({ role: 'ADMIN' }, testEnv.JWT_SECRET, {
      subject: user.id,
      issuer: 'krikbuzz-api',
    });
    await simulate(token).expect(403);
  });

  it('bowls the number of balls an admin asks for, one by default', async () => {
    const one = await simulate(adminToken).expect(200);
    expect(one.body.balls).toHaveLength(1);
    const { seq } = one.body.balls[0];

    const three = await post('/api/matches/demo/simulate', { balls: 3 }, adminToken).expect(200);
    expect(three.body.balls.map((b: { seq: number }) => b.seq)).toEqual([
      seq + 1,
      seq + 2,
      seq + 3,
    ]);

    const stored = await request(app)
      .get(`/api/matches/demo/balls?since=${seq - 1}`)
      .expect(200);
    const withoutText = (b: object) => ({ ...b, commentary: null });
    expect(stored.body.balls.map(withoutText)).toEqual([...one.body.balls, ...three.body.balls]);
    await post('/api/matches/demo/simulate', { balls: 31 }, adminToken).expect(400);
  });

  it('returns 409 for a match without innings, and does not use up a ball number', async () => {
    const { id } = await prisma.match.create({
      data: {
        title: 'Empty',
        venue: 'Nowhere',
        oversPerInnings: 20,
        homeTeamId: 'demo-team-blr',
        awayTeamId: 'demo-team-mum',
        startsAt: new Date(),
      },
    });
    const response = await post(`/api/matches/${id}/simulate`, {}, adminToken).expect(409);
    expect(response.body.error.code).toBe('MATCH_NOT_READY');
    const match = await prisma.match.findUniqueOrThrow({ where: { id } });
    expect(match).toMatchObject({ lastSeq: 0, status: 'SCHEDULED' });
  });

  it('stops working as soon as an admin is demoted', async () => {
    const { user, token } = await createAccount(ctx, 'ADMIN');
    await simulate(token).expect(200);
    await prisma.user.update({ where: { id: user.id }, data: { roleName: 'FAN' } });
    await simulate(token).expect(403);
  });
});
