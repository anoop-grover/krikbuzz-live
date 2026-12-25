import type { BallEvent, BallsResponse } from '@krikbuzz/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

const playerSelect = { select: { id: true, name: true } } as const;

export const ballInclude = {
  innings: { select: { number: true } },
  striker: playerSelect,
  nonStriker: playerSelect,
  bowler: playerSelect,
  dismissedPlayer: playerSelect,
  commentary: { select: { text: true } },
} satisfies Prisma.BallInclude;

type BallRow = Prisma.BallGetPayload<{ include: typeof ballInclude }>;

export const toBallEvent = (row: BallRow): BallEvent => ({
  type: 'ball',
  id: row.id,
  matchId: row.matchId,
  inningsId: row.inningsId,
  innings: row.innings.number,
  seq: row.seq,
  over: row.overNumber,
  ball: row.ballNumber,
  striker: row.striker,
  nonStriker: row.nonStriker,
  bowler: row.bowler,
  runsOffBat: row.runsOffBat,
  extras: {
    wides: row.wides,
    noBalls: row.noBalls,
    byes: row.byes,
    legByes: row.legByes,
    total: row.extras,
  },
  totalRuns: row.totalRuns,
  isLegal: row.isLegal,
  wicket:
    row.wicketType && row.dismissedPlayer
      ? { type: row.wicketType, player: row.dismissedPlayer }
      : null,
  timestamp: row.createdAt.toISOString(),
  commentary: row.commentary?.text ?? null,
});

export function createBallsService(prisma: PrismaClient) {
  return {
    /** Up to `limit` balls with seq greater than `since`, oldest first. */
    async listSince(matchId: string, since: number, limit: number): Promise<BallsResponse> {
      const rows = await prisma.ball.findMany({
        where: { matchId, seq: { gt: since } },
        orderBy: { seq: 'asc' },
        take: limit + 1,
        include: ballInclude,
      });
      return { balls: rows.slice(0, limit).map(toBallEvent), hasMore: rows.length > limit };
    },
  };
}

export type BallsService = ReturnType<typeof createBallsService>;
