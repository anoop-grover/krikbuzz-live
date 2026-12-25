import { bucketOf, type PredictionBucket, type PredictionView } from '@krikbuzz/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { PredictionBucket as DbBucket } from '../../generated/prisma/enums.js';
import { AppError } from '../../utils/errors.js';
import type { PredictionInput } from './predictions.schemas.js';

const TO_DB = {
  '0-5': DbBucket.RUNS_0_5,
  '6-10': DbBucket.RUNS_6_10,
  '11+': DbBucket.RUNS_11_PLUS,
} as const satisfies Record<PredictionBucket, DbBucket>;
const FROM_DB = Object.fromEntries(
  Object.entries(TO_DB).map(([bucket, value]) => [value, bucket]),
) as Record<DbBucket, PredictionBucket>;

const RECENT = 20;

function toView(row: Prisma.PredictionGetPayload<{ include: { result: true } }>): PredictionView {
  return {
    innings: row.inningsNumber,
    over: row.overNumber,
    bucket: FROM_DB[row.bucket],
    result: row.result && {
      runs: row.result.actualRuns,
      bucket: bucketOf(row.result.actualRuns),
      points: row.result.points,
    },
  };
}

interface Progress {
  oversPerInnings: number;
  innings: number;
  isOver: boolean;
  lastOver: number;
}

/** Throws unless the over has yet to start. */
function assertOpen({ innings, over }: PredictionInput, match: Progress): void {
  if (over > match.oversPerInnings) {
    throw new AppError(400, 'VALIDATION_ERROR', `An innings has ${match.oversPerInnings} overs.`);
  }
  if (innings > match.innings + 1) {
    throw new AppError(409, 'OVER_NOT_OPEN', 'That innings is not open for predictions yet.');
  }
  const hasStarted =
    innings < match.innings ||
    (innings === match.innings && (match.isOver || over <= match.lastOver));
  if (hasStarted) {
    throw new AppError(409, 'OVER_LOCKED', 'That over has already started.');
  }
}

export function createPredictionsService(prisma: PrismaClient) {
  return {
    async submit(
      matchId: string,
      userId: string,
      input: PredictionInput,
    ): Promise<{ prediction: PredictionView }> {
      try {
        return await prisma.$transaction(async (tx) => {
          // Storing a ball locks this row, and this lock conflicts with that one. So the over
          // cannot start between the check below and the moment the prediction is saved.
          await tx.$queryRaw`SELECT 1 FROM matches WHERE id = ${matchId} FOR SHARE`;
          const [match] = await tx.$queryRaw<Progress[]>`
            SELECT m.overs_per_innings AS "oversPerInnings", i.number AS "innings",
              i.status = 'COMPLETED' AS "isOver",
              coalesce((SELECT max(over_number) FROM balls WHERE innings_id = i.id), 0) AS "lastOver"
            FROM matches m JOIN innings i ON i.match_id = m.id
            WHERE m.id = ${matchId}
            ORDER BY i.number DESC LIMIT 1
          `;
          if (!match) throw new AppError(409, 'MATCH_NOT_READY', 'The match has no innings.');
          assertOpen(input, match);

          const row = await tx.prediction.create({
            data: {
              matchId,
              userId,
              inningsNumber: input.innings,
              overNumber: input.over,
              bucket: TO_DB[input.bucket],
            },
            include: { result: true },
          });
          return { prediction: toView(row) };
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new AppError(409, 'ALREADY_PREDICTED', 'You have already predicted this over.');
        }
        throw error;
      }
    },

    /** The user's latest predictions, newest first. */
    async listMine(matchId: string, userId: string): Promise<PredictionView[]> {
      const rows = await prisma.prediction.findMany({
        where: { matchId, userId },
        orderBy: [{ inningsNumber: 'desc' }, { overNumber: 'desc' }],
        take: RECENT,
        include: { result: true },
      });
      return rows.map(toView);
    },
  };
}

export type PredictionsService = ReturnType<typeof createPredictionsService>;
