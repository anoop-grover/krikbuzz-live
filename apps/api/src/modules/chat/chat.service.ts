import { notImplemented } from '../../utils/errors.js';
import type { ChatMessageInput } from './chat.schemas.js';

export interface ChatService {
  post(matchId: string, userId: string, input: ChatMessageInput): Promise<unknown>;
}

/** Phase 3 replaces this: messages must not be stored before moderation and rate limits exist. */
export const createChatService = (): ChatService => ({
  async post() {
    throw notImplemented('Fan chat', 3);
  },
});
