import {
  formatOvers,
  runRate,
  type MatchDetailResponse,
  type MatchSummary,
  type ScoreSnapshot,
} from '@krikbuzz/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { notFound } from '../../utils/errors.js';
import { ballInclude, toBallEvent } from '../balls/balls.service.js';
import { loadLatestInnings } from '../innings/innings.repository.js';
import { buildScore } from '../innings/innings.score.js';

const RECENT_BALLS = 36;

const teamSelect = { select: { id: true, name: true, shortName: true } } as const;

const summarySelect = {
  id: true,
  title: true,
  venue: true,
  status: true,
  oversPerInnings: true,
  startsAt: true,
  lastSeq: true,
  homeTeam: teamSelect,
  awayTeam: teamSelect,
  innings: {
    orderBy: { number: 'desc' },
    take: 1,
    select: {
      id: true,
      number: true,
      status: true,
      battingTeamId: true,
      bowlingTeamId: true,
      runs: true,
      wickets: true,
      extras: true,
      legalBalls: true,
    },
  },
} satisfies Prisma.MatchSelect;

function toSummary({
  innings: [current],
  startsAt,
  ...match
}: Prisma.MatchGetPayload<{ select: typeof summarySelect }>): MatchSummary {
  return {
    ...match,
    startsAt: startsAt.toISOString(),
    currentInnings: current
      ? {
          ...current,
          overs: formatOvers(current.legalBalls),
          runRate: runRate(current.runs, current.legalBalls),
        }
      : null,
  };
}

async function loadScore(db: Prisma.TransactionClient, matchId: string): Promise<ScoreSnapshot> {
  const innings = await loadLatestInnings(db, matchId);
  if (!innings) throw notFound('Innings');
  return buildScore(innings);
}

export function createMatchesService(prisma: PrismaClient) {
  return {
    async list(): Promise<MatchSummary[]> {
      const matches = await prisma.match.findMany({
        orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
        take: 50,
        select: summarySelect,
      });
      return matches.map(toSummary);
    },

    /** One consistent view: a ball stored while this runs is in every part of it or in none. */
    getDetail: (id: string): Promise<MatchDetailResponse> =>
      prisma.$transaction(
        async (tx) => {
          const match = await tx.match.findUnique({ where: { id }, select: summarySelect });
          if (!match) throw notFound('Match');
          const recent = await tx.ball.findMany({
            where: { matchId: id },
            orderBy: { seq: 'desc' },
            take: RECENT_BALLS,
            include: ballInclude,
          });
          return {
            match: toSummary(match),
            score: await loadScore(tx, id),
            recentBalls: recent.reverse().map(toBallEvent),
          };
        },
        { isolationLevel: 'RepeatableRead' },
      ),

    getScore: (id: string): Promise<ScoreSnapshot> =>
      prisma.$transaction((tx) => loadScore(tx, id), { isolationLevel: 'RepeatableRead' }),

    /** Null when the match does not exist. */
    async findLastSeq(id: string): Promise<number | null> {
      const match = await prisma.match.findUnique({ where: { id }, select: { lastSeq: true } });
      return match?.lastSeq ?? null;
    },
  };
}

export type MatchesService = ReturnType<typeof createMatchesService>;
