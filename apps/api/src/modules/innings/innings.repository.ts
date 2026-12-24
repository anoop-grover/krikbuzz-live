import type { Prisma } from '../../generated/prisma/client.js';
import type { ScoreInput } from './innings.score.js';

const teamWithSquad = {
  select: {
    id: true,
    name: true,
    shortName: true,
    players: {
      orderBy: { battingOrder: 'asc' },
      select: { id: true, name: true, role: true },
    },
  },
} satisfies Prisma.TeamDefaultArgs;

export type LoadedInnings = Omit<ScoreInput, 'innings' | 'balls'> & {
  innings: ScoreInput['innings'] & { id: string };
  balls: (ScoreInput['balls'][number] & { seq: number })[];
  frontlineBowlerIds: string[];
};

/** Loads a match's latest innings with everything needed to score it or bowl its next ball. */
export async function loadLatestInnings(
  db: Prisma.TransactionClient,
  matchId: string,
): Promise<LoadedInnings | null> {
  const [innings, previous] = await db.innings.findMany({
    where: { matchId },
    orderBy: { number: 'desc' },
    take: 2,
    include: {
      match: { select: { oversPerInnings: true } },
      battingTeam: teamWithSquad,
      bowlingTeam: teamWithSquad,
    },
  });
  if (!innings) return null;

  const balls = await db.ball.findMany({
    where: { inningsId: innings.id },
    orderBy: { seq: 'asc' },
  });
  const team = ({ id, name, shortName }: typeof innings.battingTeam) => ({ id, name, shortName });
  const isChase = innings.number % 2 === 0;

  return {
    matchId,
    // An innings without a ball yet starts where the previous one ended.
    seq: balls.at(-1)?.seq ?? (await latestSeq(db, matchId)),
    oversPerInnings: innings.match.oversPerInnings,
    innings: { id: innings.id, number: innings.number, status: innings.status },
    battingTeam: team(innings.battingTeam),
    bowlingTeam: team(innings.bowlingTeam),
    batters: innings.battingTeam.players,
    bowlers: innings.bowlingTeam.players,
    frontlineBowlerIds: innings.bowlingTeam.players
      .filter(({ role }) => role === 'BOWLER' || role === 'ALL_ROUNDER')
      .map(({ id }) => id),
    balls,
    target: isChase && previous ? previous.runs + 1 : null,
  };
}

async function latestSeq(db: Prisma.TransactionClient, matchId: string): Promise<number> {
  const { _max } = await db.ball.aggregate({ where: { matchId }, _max: { seq: true } });
  return _max.seq ?? 0;
}
