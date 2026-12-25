import type { ChatMessageView, PublicUser } from '@krikbuzz/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type { MatchHub } from '../../services/match-hub.js';
import type { RateLimiter } from '../../services/rate-limiter.js';
import { AppError, rateLimited } from '../../utils/errors.js';
import type { ChatMessageInput } from './chat.schemas.js';
import type { Moderate } from './moderation.js';

const RATE_LIMIT = { limit: 5, windowMs: 10_000 };
const HISTORY = 50;

const withUser = { user: { select: { id: true, name: true } } } satisfies Prisma.ChatMessageInclude;

const toView = (
  row: Prisma.ChatMessageGetPayload<{ include: typeof withUser }>,
): ChatMessageView => ({
  id: row.id,
  user: row.user,
  text: row.text,
  createdAt: row.createdAt.toISOString(),
});

export function createChatService(
  prisma: PrismaClient,
  hub: MatchHub,
  limiter: RateLimiter,
  moderate: Moderate,
) {
  return {
    async post(
      matchId: string,
      user: PublicUser,
      { text }: ChatMessageInput,
    ): Promise<{ message: ChatMessageView }> {
      // Before moderation, so a flood cannot use up the AI quota.
      const wait = await limiter.hit(`chat:${user.id}`, RATE_LIMIT);
      if (wait > 0) {
        throw rateLimited('You can send 5 messages every 10 seconds. Wait a moment.', wait);
      }
      if (!(await moderate(text))) {
        throw new AppError(
          422,
          'MESSAGE_BLOCKED',
          'This message was not sent because it may be abusive. Edit it and try again.',
        );
      }
      const row = await prisma.chatMessage.create({
        data: { matchId, userId: user.id, text },
        include: withUser,
      });
      const message = toView(row);
      hub.publishEvent({ type: 'chat', matchId, message });
      return { message };
    },

    /** The latest messages, oldest first. */
    async recent(matchId: string): Promise<ChatMessageView[]> {
      const rows = await prisma.chatMessage.findMany({
        where: { matchId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: HISTORY,
        include: withUser,
      });
      return rows.reverse().map(toView);
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;
