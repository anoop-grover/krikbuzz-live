import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import { MatchEngine } from '../src/services/match-engine.js';
import { Simulator } from '../src/services/simulator.js';
import { deleteOldInnings } from '../src/services/retention.js';
import { createSimulatorLease } from '../src/services/simulator-lease.js';
import { createTestContext } from './helpers/context.js';
import { seededRandom } from './helpers/random.js';
import { resetDatabase } from './helpers/test-database.js';

const { prisma, hub, logger, matches } = createTestContext();
const engineWith = (seed: number) => new MatchEngine(prisma, hub, undefined, seededRandom(seed));

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
});
afterAll(() => prisma.$disconnect());

/** Recounts every innings in SQL, independently of the engine's own arithmetic. */
const recount = () =>
  prisma.$queryRaw<{ number: number; matches: boolean }[]>`
    SELECT i.number,
      (i.runs, i.wickets, i.extras, i.legal_balls) = (
        sum(b.total_runs), count(*) FILTER (WHERE b.is_wicket),
        sum(b.extras), count(*) FILTER (WHERE b.is_legal)
      ) AS "matches"
    FROM innings i JOIN balls b ON b.innings_id = i.id
    GROUP BY i.id ORDER BY i.number`;

describe('MatchEngine', () => {
  it('carries on through innings changes with correct totals', async () => {
    const engine = engineWith(7);
    const results: string[] = [];
    let last = await engine.bowl('demo');
    while (last.score.innings.number < 5) {
      last = await engine.bowl('demo');
      if (last.score.result) results.push(last.score.result);
    }

    const totals = await recount();
    expect(totals.map((row) => row.number)).toEqual([1, 2, 3, 4, 5]);
    expect(totals.every((row) => row.matches)).toBe(true);
    expect(results).toHaveLength(2);

    const innings = await prisma.innings.findMany({ orderBy: { number: 'asc' } });
    expect(innings.map((i) => i.status)).toEqual([...Array(4).fill('COMPLETED'), 'IN_PROGRESS']);
    expect(innings.map((i) => i.battingTeamId === 'demo-team-blr')).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);

    const balls = await prisma.ball.findMany({ orderBy: { seq: 'asc' }, select: { seq: true } });
    expect(balls.map((b) => b.seq)).toEqual(balls.map((_, i) => i + 1));
    // What a new visitor loads is what live viewers were sent.
    expect(await matches.getScore('demo')).toEqual(last.score);
  }, 60_000);

  it('keeps numbers consecutive when two engines bowl at the same time', async () => {
    const engines = [engineWith(1), engineWith(2)];
    const bowled = await Promise.all(
      Array.from({ length: 30 }, (_, i) => engines[i % 2]!.bowl('demo')),
    );
    const seqs = bowled.map(({ ball }) => ball.seq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect((await recount()).every((row) => row.matches)).toBe(true);
  });

  it('continues from stored balls after a restart', async () => {
    const before = await engineWith(3).bowl('demo');
    const after = await engineWith(4).bowl('demo');
    expect(after.ball.seq).toBe(before.ball.seq + 1);
    expect(after.ball.striker.id).toBe(before.score.striker!.id);
    expect(after.ball.bowler.id).toBe(before.ball.bowler.id);
  });
});

describe('Simulator', () => {
  const lease = (processId: string) => createSimulatorLease(prisma, 'demo', processId);
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('keeps a steady pace, then stops cleanly', async () => {
    const simulator = new Simulator(engineWith(5), lease('a'), 'demo', 100, logger);
    simulator.start();
    await wait(2_050);
    await simulator.stop();
    const count = await prisma.ball.count();
    expect(count).toBeGreaterThanOrEqual(18);
    expect(count).toBeLessThanOrEqual(22);
    await wait(300);
    expect(await prisma.ball.count()).toBe(count);
  });

  it('recovers after failures', async () => {
    const engine = engineWith(6);
    let calls = 0;
    const flaky = {
      bowl: (id: string) => {
        calls += 1;
        return calls <= 2 ? Promise.reject(new Error('database down')) : engine.bowl(id);
      },
    };
    const simulator = new Simulator(flaky, lease('a'), 'demo', 50, logger);
    simulator.start();
    await wait(800);
    await simulator.stop();
    expect(await prisma.ball.count()).toBeGreaterThan(3);
  });

  it('lets one process bowl at a time, and another take over when it stops', async () => {
    const first = new Simulator(engineWith(7), lease('a'), 'demo', 100, logger);
    const second = new Simulator(engineWith(8), lease('b'), 'demo', 100, logger);
    first.start();
    await wait(300);
    second.start();
    await wait(1_500);
    // Two at once would have bowled about twice as many.
    const { lastSeq } = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(lastSeq).toBeLessThanOrEqual(20);

    await first.stop();
    await wait(1_500);
    await second.stop();
    const after = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(after.lastSeq).toBeGreaterThan(lastSeq + 2);
    expect(after.simulatorId).toBeNull();
  });
});

describe('retention', () => {
  it('deletes only finished innings that are old enough', async () => {
    const engine = engineWith(9);
    let last = await engine.bowl('demo');
    while (last.score.innings.number < 3) last = await engine.bowl('demo');
    expect(await deleteOldInnings(prisma, 7)).toBe(0);
    await prisma.innings.update({
      where: { matchId_number: { matchId: 'demo', number: 1 } },
      data: { endedAt: new Date(Date.now() - 8 * 24 * 60 * 60_000) },
    });
    expect(await deleteOldInnings(prisma, 7)).toBe(1);
    expect(await matches.getScore('demo')).toEqual(last.score);
  }, 30_000);
});
