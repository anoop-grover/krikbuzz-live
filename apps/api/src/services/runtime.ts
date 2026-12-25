import type { Redis } from 'ioredis';
import type { Env } from '../config/env.js';
import type { Logger } from '../config/logger.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createAskService } from '../modules/ai/ask.service.js';
import { CommentaryWriter } from '../modules/ai/commentary.service.js';
import { createHighlightsService } from '../modules/ai/highlights.service.js';
import type { RecordedBall } from '../modules/balls/ball.recorder.js';
import { createBallsService } from '../modules/balls/balls.service.js';
import { createChatService } from '../modules/chat/chat.service.js';
import { createModeration } from '../modules/chat/moderation.js';
import { createLeaderboardService } from '../modules/leaderboard/leaderboard.service.js';
import { createMatchesService } from '../modules/matches/matches.service.js';
import { createPredictionsService } from '../modules/predictions/predictions.service.js';
import { createPushService, type PushSender } from '../modules/push/push.service.js';
import { createRedisBus } from './event-bus.js';
import type { Llm } from './llm.js';
import { MatchEngine } from './match-engine.js';
import { MatchHub } from './match-hub.js';
import { createMemoryRateLimiter, createRedisRateLimiter } from './rate-limiter.js';

export interface RuntimeOptions {
  env: Env;
  prisma: PrismaClient;
  logger: Logger;
  processId: string;
  redis?: Redis | undefined;
  llm?: Llm | undefined;
  push?: PushSender | undefined;
  random?: () => number;
}

/** Builds every service once and connects them. The server and the tests both start here. */
export function createRuntime(options: RuntimeOptions) {
  const { env, prisma, logger, processId, redis, llm } = options;
  const bus = redis && createRedisBus(redis, processId, logger);
  const hub = new MatchHub(bus);
  const limiter = redis ? createRedisRateLimiter(redis, logger) : createMemoryRateLimiter();

  const leaderboard = createLeaderboardService(prisma);
  const highlights = createHighlightsService(prisma, hub, logger, llm);
  const push = createPushService(prisma, logger, options.push);
  const commentary = new CommentaryWriter(prisma, hub, logger, llm, env.COMMENTARY_RPM);

  const background = new Set<Promise<void>>();
  /** Runs work that nothing waits for, without letting it fail silently or crash the process. */
  function inBackground(name: string, work: Promise<void>): void {
    const tracked = work
      .catch((error: unknown) => logger.error({ err: error, name }, 'Background work failed'))
      .finally(() => background.delete(tracked));
    background.add(tracked);
  }

  function afterBall({ ball, score, over }: RecordedBall): void {
    const { matchId } = ball;
    commentary.add(ball);
    if (ball.wicket) inBackground('wicket alert', push.announceWicket(ball, score));
    if (over) {
      const { innings, over: number, runs } = over;
      hub.publishEvent({ type: 'over', matchId, innings, over: number, runs });
      if (over.scored > 0) {
        inBackground(
          'leaderboard',
          leaderboard.top(matchId).then((entries) => {
            hub.publishEvent({ type: 'leaderboard', matchId, leaderboard: entries });
          }),
        );
      }
    }
    if (score.innings.status === 'COMPLETED') {
      inBackground('highlights', highlights.write(matchId, score.innings.number));
    }
  }

  return {
    env,
    prisma,
    logger,
    hub,
    limiter,
    engine: new MatchEngine(prisma, hub, afterBall, options.random),
    matches: createMatchesService(prisma),
    balls: createBallsService(prisma),
    predictions: createPredictionsService(prisma),
    chat: createChatService(prisma, hub, limiter, createModeration(llm, logger)),
    ask: createAskService(prisma, logger, llm),
    leaderboard,
    highlights,
    push,

    /** Resolves when no background work is left. */
    async idle(): Promise<void> {
      await commentary.idle();
      while (background.size > 0) await Promise.all(background);
    },
    /** Finishes background work and lets go of Redis. */
    async close(): Promise<void> {
      await commentary.stop();
      while (background.size > 0) await Promise.all(background);
      hub.close();
      await bus?.close();
    },
  };
}

export type Runtime = ReturnType<typeof createRuntime>;
