import { bucketOf, pointsFor, type BallEvent, type PredictionBucket } from '@krikbuzz/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { nextOver } from '../src/modules/innings/innings.rules.js';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { createAccount, createTestContext } from './helpers/context.js';
import { seededRandom } from './helpers/random.js';
import { resetDatabase } from './helpers/test-database.js';

const ctx = createTestContext({ random: seededRandom(11) });
const { app, prisma, engine } = ctx;
let token: string;

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
  ({ token } = await createAccount(ctx));
});
afterAll(async () => {
  await ctx.close();
  await prisma.$disconnect();
});

const predict = (body: { innings: number; over: number; bucket: string }, as = token) =>
  request(app)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${as}`)
    .send(body);
const mine = async (as = token) =>
  (await request(app).get('/api/matches/demo/predictions/me').set('Authorization', `Bearer ${as}`))
    .body.predictions;

/** Bowls until `done` is true for a ball, and returns every ball bowled. */
async function bowlUntil(done: (ball: BallEvent, ended: boolean) => boolean) {
  const balls: BallEvent[] = [];
  for (;;) {
    const { ball, over } = await engine.bowl('demo');
    balls.push(ball);
    if (done(ball, over !== null)) return balls;
  }
}
const overEnds = (_ball: BallEvent, ended: boolean) => ended;

describe('points', () => {
  it.each([
    [0, '0-5'],
    [5, '0-5'],
    [6, '6-10'],
    [10, '6-10'],
    [11, '11+'],
    [36, '11+'],
  ] as const)('%i runs is in bucket %s', (runs, bucket) => expect(bucketOf(runs)).toBe(bucket));

  it.each<[PredictionBucket, PredictionBucket, number]>([
    ['0-5', '0-5', 10],
    ['0-5', '6-10', 3],
    ['0-5', '11+', 0],
    ['6-10', '0-5', 3],
    ['6-10', '6-10', 10],
    ['6-10', '11+', 3],
    ['11+', '0-5', 0],
    ['11+', '6-10', 3],
    ['11+', '11+', 10],
  ])('predicting %s when it was %s earns %i', (predicted, actual, points) => {
    expect(pointsFor(predicted, actual)).toBe(points);
  });
});

describe('locking', () => {
  it('closes an over with its first ball, and opens the next', async () => {
    await predict({ innings: 1, over: 1, bucket: '0-5' }).expect(201);
    await engine.bowl('demo');

    const other = await createAccount(ctx);
    const late = await predict({ innings: 1, over: 1, bucket: '0-5' }, other.token).expect(409);
    expect(late.body.error.code).toBe('OVER_LOCKED');
    await predict({ innings: 1, over: 2, bucket: '11+' }).expect(201);
  });

  it('keeps an over open between overs', async () => {
    await bowlUntil(overEnds);
    await predict({ innings: 1, over: 2, bucket: '0-5' }).expect(201);
  });

  it('rejects a second prediction, even at the same moment', async () => {
    const body = { innings: 1, over: 3, bucket: '6-10' };
    const responses = await Promise.all([1, 2, 3, 4, 5].map(() => predict(body)));
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409]);
    const again = await predict({ ...body, bucket: '0-5' }).expect(409);
    expect(again.body.error.code).toBe('ALREADY_PREDICTED');
    expect(await mine()).toEqual([{ innings: 1, over: 3, bucket: '6-10', result: null }]);
  });

  it('waits for a ball that is being stored, then sees that it started the over', async () => {
    const innings = await prisma.innings.findFirstOrThrow({ where: { matchId: 'demo' } });
    let stored!: () => void;
    let finish!: () => void;
    const isStored = new Promise<void>((resolve) => (stored = resolve));
    const mayCommit = new Promise<void>((resolve) => (finish = resolve));
    // The same steps the engine takes, held open just before the commit.
    const ball = prisma.$transaction(async (tx) => {
      await tx.match.update({ where: { id: 'demo' }, data: { lastSeq: { increment: 1 } } });
      await tx.ball.create({
        data: {
          matchId: 'demo',
          inningsId: innings.id,
          seq: 1,
          overNumber: 1,
          ballNumber: 1,
          strikerId: 'demo-team-blr-1',
          nonStrikerId: 'demo-team-blr-2',
          bowlerId: 'demo-team-mum-11',
        },
      });
      stored();
      await mayCommit;
    });
    await isStored;
    const prediction = predict({ innings: 1, over: 1, bucket: '0-5' }).then((response) => response);
    await new Promise((resolve) => setTimeout(resolve, 300));
    finish();
    await ball;
    const { status, body } = await prediction;
    expect(status).toBe(409);
    expect(body.error.code).toBe('OVER_LOCKED');
    expect(await prisma.prediction.count()).toBe(0);
  });

  it('rejects overs and innings that do not exist yet', async () => {
    await predict({ innings: 1, over: 21, bucket: '0-5' }).expect(400);
    const early = await predict({ innings: 3, over: 1, bucket: '0-5' }).expect(409);
    expect(early.body.error.code).toBe('OVER_NOT_OPEN');
    await predict({ innings: 2, over: 1, bucket: '0-5' }).expect(201);
  });
});

describe('scoring', () => {
  it('scores every bucket when the over ends, and updates the leaderboard', async () => {
    const buckets = ['0-5', '6-10', '11+'] as const;
    const fans = await Promise.all(buckets.map(() => createAccount(ctx)));
    for (const [i, fan] of fans.entries()) {
      await predict({ innings: 1, over: 1, bucket: buckets[i]! }, fan.token).expect(201);
    }
    const events: { type: string }[] = [];
    const stop = ctx.hub.subscribe('demo', (update) => {
      if (update.kind === 'event') events.push(JSON.parse(update.json));
    });

    const balls = await bowlUntil(overEnds);
    await ctx.idle();
    stop();

    const runs = balls.reduce((sum, ball) => sum + ball.totalRuns, 0);
    const actual = bucketOf(runs);
    for (const [i, fan] of fans.entries()) {
      const points = pointsFor(buckets[i]!, actual);
      expect(await mine(fan.token)).toEqual([
        { innings: 1, over: 1, bucket: buckets[i], result: { runs, bucket: actual, points } },
      ]);
    }
    const { body } = await request(app).get('/api/matches/demo/leaderboard');
    expect(body.leaderboard[0]).toMatchObject({ rank: 1, points: 10, correctPredictions: 1 });
    expect(events).toContainEqual({ type: 'over', matchId: 'demo', innings: 1, over: 1, runs });
    expect(events).toContainEqual({
      type: 'leaderboard',
      matchId: 'demo',
      leaderboard: body.leaderboard,
    });
  });

  it('scores each over once and leaves the others alone', async () => {
    await predict({ innings: 1, over: 1, bucket: '0-5' }).expect(201);
    await predict({ innings: 1, over: 2, bucket: '0-5' }).expect(201);
    await bowlUntil(overEnds);
    expect(await prisma.predictionResult.count()).toBe(1);
    await bowlUntil(overEnds);
    await bowlUntil(overEnds);
    expect(await prisma.predictionResult.count()).toBe(2);
  });

  it('scores an over cut short by the end of the innings, and not the overs after it', async () => {
    await predict({ innings: 2, over: 20, bucket: '0-5' }).expect(201);
    let last = await engine.bowl('demo');
    while (!(last.score.innings.number === 2 && last.score.innings.status === 'COMPLETED')) {
      const { nextOver: next } = last.score;
      if (next.innings === 2 && next.over !== 20) {
        await predict({ innings: 2, over: next.over, bucket: '0-5' });
      }
      last = await engine.bowl('demo');
    }
    const final = last.ball.over;
    const scored = await prisma.prediction.findMany({
      where: { inningsNumber: 2, result: { isNot: null } },
      orderBy: { overNumber: 'desc' },
    });
    expect(scored[0]!.overNumber).toBe(final);
    expect(
      await prisma.prediction.count({ where: { overNumber: { gt: final }, result: null } }),
    ).toBe(await prisma.prediction.count({ where: { overNumber: { gt: final } } }));
  }, 60_000);
});

describe('nextOver', () => {
  const ball = (isLegal = true) => ({ isLegal }) as never;
  const legal = (n: number) => Array.from({ length: n }, () => ball());
  const innings = { number: 1, isOver: false, oversPerInnings: 20 };

  it.each([
    ['before the first ball', [], { innings: 1, over: 1, ballsLeft: 0 }],
    ['after one ball', legal(1), { innings: 1, over: 2, ballsLeft: 5 }],
    ['after a wide first ball', [ball(false)], { innings: 1, over: 2, ballsLeft: 6 }],
    ['between overs', legal(6), { innings: 1, over: 2, ballsLeft: 0 }],
    ['in the last over', legal(116), { innings: 2, over: 1, ballsLeft: 4 }],
  ])('%s', (_name, balls, expected) => expect(nextOver(innings, balls)).toEqual(expected));

  it('moves to the next innings when this one is over', () => {
    expect(nextOver({ ...innings, isOver: true }, legal(50))).toEqual({
      innings: 2,
      over: 1,
      ballsLeft: 0,
    });
  });
});
