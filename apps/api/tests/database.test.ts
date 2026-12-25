import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemoMatch } from '../src/modules/matches/demo-match.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { connectTestDatabase, resetDatabase } from './helpers/test-database.js';

const prisma = connectTestDatabase();
let ball: Prisma.BallUncheckedCreateInput;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedDemoMatch(prisma);
  const innings = await prisma.innings.findFirstOrThrow({ where: { matchId: 'demo' } });
  ball = {
    matchId: 'demo',
    inningsId: innings.id,
    seq: 1,
    overNumber: 1,
    ballNumber: 1,
    strikerId: 'demo-team-blr-1',
    nonStrikerId: 'demo-team-blr-2',
    bowlerId: 'demo-team-mum-11',
  };
});
afterAll(() => prisma.$disconnect());

describe('database constraints', () => {
  it('has both roles from the migration alone', async () => {
    const roles = await prisma.role.findMany({ orderBy: { name: 'asc' } });
    expect(roles.map((role) => role.name)).toEqual(['FAN', 'ADMIN']);
  });

  it.each<[string, Partial<Prisma.BallUncheckedCreateInput>]>([
    ['balls_extras_add_up', { wides: 1, isLegal: false }],
    ['balls_total_adds_up', { runsOffBat: 4 }],
    ['balls_legality_matches_extras', { noBalls: 1, extras: 1, totalRuns: 1 }],
    ['balls_wicket_details', { isWicket: true }],
    ['balls_position_valid', { ballNumber: 7 }],
    ['balls_two_batters', { nonStrikerId: 'demo-team-blr-1' }],
  ])('%s blocks an inconsistent ball', async (constraint, change) => {
    await expect(prisma.ball.create({ data: { ...ball, ...change } })).rejects.toThrow(constraint);
  });

  it('allows each seq once per match', async () => {
    await prisma.ball.create({ data: ball });
    await expect(prisma.ball.create({ data: ball })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('blocks a ball whose innings belongs to another match', async () => {
    const other = await prisma.match.create({
      data: {
        title: 'Other',
        venue: 'Elsewhere',
        oversPerInnings: 20,
        homeTeamId: 'demo-team-blr',
        awayTeamId: 'demo-team-mum',
        startsAt: new Date(),
      },
    });
    await expect(
      prisma.ball.create({ data: { ...ball, matchId: other.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('allows one prediction per user per over', async () => {
    const user = await prisma.user.create({
      data: { email: 'p@example.com', name: 'P', passwordHash: 'x' },
    });
    const data = {
      userId: user.id,
      matchId: 'demo',
      inningsNumber: 1,
      overNumber: 1,
      bucket: 'RUNS_0_5',
    } as const;
    await prisma.prediction.create({ data });
    await expect(prisma.prediction.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });
});
