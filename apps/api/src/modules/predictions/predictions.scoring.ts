import { PREDICTION_BUCKETS, bucketOf, pointsFor } from '@krikbuzz/shared';
import type { Prisma } from '../../generated/prisma/client.js';

export interface OverResult {
  innings: number;
  over: number;
  runs: number;
  /** How many predictions this over settled. */
  scored: number;
}

/**
 * Scores every prediction for an over that has ended. Runs inside the transaction that stores the
 * over's last ball, so an over is scored exactly once even if the server stops at that moment.
 */
export async function scoreOver(
  tx: Prisma.TransactionClient,
  over: { matchId: string; innings: number; over: number; runs: number },
): Promise<OverResult> {
  const actual = bucketOf(over.runs);
  const [low, middle, high] = PREDICTION_BUCKETS;
  const scored = await tx.$executeRaw`
    INSERT INTO prediction_results (id, prediction_id, actual_runs, actual_bucket, points)
    SELECT gen_random_uuid()::text, id, ${over.runs}, ${actual}::"PredictionBucket",
      CASE bucket
        WHEN '0-5' THEN ${pointsFor(low, actual)}::int
        WHEN '6-10' THEN ${pointsFor(middle, actual)}::int
        ELSE ${pointsFor(high, actual)}::int
      END
    FROM predictions
    WHERE match_id = ${over.matchId}
      AND innings_number = ${over.innings}
      AND over_number = ${over.over}
    ON CONFLICT (prediction_id) DO NOTHING
  `;
  return { innings: over.innings, over: over.over, runs: over.runs, scored };
}
