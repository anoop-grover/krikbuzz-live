import type { PrismaClient } from '../generated/prisma/client.js';

/** Longer than the slowest pace of the simulator, so a healthy holder always renews in time. */
const LEASE_MS = 6_000;

export interface Lease {
  /** Takes or renews the lease. False while another process holds it. */
  hold(): Promise<boolean>;
  release(): Promise<void>;
}

/**
 * Makes sure one process at a time bowls a match. If that process dies, another takes over within
 * seconds. The lease sets the pace only: correct scores never depend on it, because every ball
 * locks the match row anyway.
 */
export const createSimulatorLease = (
  prisma: PrismaClient,
  matchId: string,
  processId: string,
): Lease => ({
  hold: async () =>
    (await prisma.$executeRaw`
      UPDATE matches
      SET simulator_id = ${processId}, simulator_until = now() + ${LEASE_MS} * interval '1 millisecond'
      WHERE id = ${matchId}
        AND (simulator_id = ${processId} OR simulator_until IS NULL OR simulator_until < now())
    `) === 1,
  release: async () => {
    await prisma.match.updateMany({
      where: { id: matchId, simulatorId: processId },
      data: { simulatorId: null, simulatorUntil: null },
    });
  },
});
