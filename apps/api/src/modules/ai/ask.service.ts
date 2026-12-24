import { notImplemented } from '../../utils/errors.js';
import type { AskInput } from './ask.schemas.js';

export interface AskService {
  answer(matchId: string, input: AskInput): Promise<{ answer: string }>;
}

/** Phase 3 replaces this. */
export const createAskService = (): AskService => ({
  async answer() {
    throw notImplemented('Ask the Match', 3);
  },
});
