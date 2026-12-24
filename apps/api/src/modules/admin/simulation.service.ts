import { notImplemented } from '../../utils/errors.js';

export interface SimulationService {
  simulate(matchId: string): Promise<unknown>;
}

/** Phase 2 replaces this. */
export const createSimulationService = (): SimulationService => ({
  async simulate() {
    throw notImplemented('Match simulation', 2);
  },
});
