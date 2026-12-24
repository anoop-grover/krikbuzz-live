import { notImplemented } from '../../utils/errors.js';
import type { PredictionInput } from './predictions.schemas.js';

export interface PredictionsService {
  submit(matchId: string, userId: string, input: PredictionInput): Promise<unknown>;
}

/** Phase 3 replaces this: accepting predictions needs the over locking that comes with it. */
export const createPredictionsService = (): PredictionsService => ({
  async submit() {
    throw notImplemented('Submitting predictions', 3);
  },
});
