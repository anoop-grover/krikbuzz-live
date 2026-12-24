import type { LeaderboardEntry } from '@krikbuzz/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';

const TOP = 100;

export function createLeaderboardService(prisma: PrismaClient) {
  return {
    /**
     * Totals over scored predictions. Equal points and equal correct predictions share a rank.
     * Empty until Phase 3 starts scoring overs.
     */
    async top(matchId: string): Promise<LeaderboardEntry[]> {
      return prisma.$queryRaw<LeaderboardEntry[]>`
        SELECT
          (rank() OVER (
            ORDER BY sum(r.points) DESC, count(*) FILTER (WHERE r.actual_bucket = p.bucket) DESC
          ))::int AS "rank",
          u.id AS "userId",
          u.name AS "name",
          sum(r.points)::int AS "points",
          (count(*) FILTER (WHERE r.actual_bucket = p.bucket))::int AS "correctPredictions",
          count(*)::int AS "totalPredictions"
        FROM predictions p
        JOIN prediction_results r ON r.prediction_id = p.id
        JOIN users u ON u.id = p.user_id
        WHERE p.match_id = ${matchId}
        GROUP BY u.id, u.name
        ORDER BY "rank", u.name, u.id
        LIMIT ${TOP}
      `;
    },
  };
}

export type LeaderboardService = ReturnType<typeof createLeaderboardService>;
