import type { Logger } from '../config/logger.js';
import type { PrismaClient } from '../generated/prisma/client.js';

const HOUR_MS = 60 * 60_000;

/** Deletes finished innings, with their balls and commentary, once they are older than `days`. */
export async function deleteOldInnings(prisma: PrismaClient, days: number): Promise<number> {
  const before = new Date(Date.now() - days * 24 * HOUR_MS);
  const { count } = await prisma.innings.deleteMany({
    where: { status: 'COMPLETED', endedAt: { lt: before } },
  });
  return count;
}

/** Cleans up now and then every hour. Does nothing when `days` is 0. */
export function startRetention(prisma: PrismaClient, days: number, logger: Logger): () => void {
  if (days === 0) return () => undefined;
  const run = () => {
    deleteOldInnings(prisma, days)
      .then((innings) => innings > 0 && logger.info({ innings }, 'Deleted old innings'))
      .catch((error: unknown) => logger.error({ err: error }, 'Could not delete old innings'));
  };
  run();
  const timer = setInterval(run, HOUR_MS);
  return () => clearInterval(timer);
}
