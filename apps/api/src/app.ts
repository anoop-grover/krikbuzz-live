import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import type { Logger } from './config/logger.js';
import type { PrismaClient } from './generated/prisma/client.js';
import { createAuthenticate } from './middleware/auth.js';
import { errorHandler, routeNotFound } from './middleware/errors.js';
import { createAskService } from './modules/ai/ask.service.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createTokenService } from './modules/auth/tokens.js';
import type { BallsService } from './modules/balls/balls.service.js';
import { createChatService } from './modules/chat/chat.service.js';
import { createLeaderboardService } from './modules/leaderboard/leaderboard.service.js';
import { matchesRoutes } from './modules/matches/matches.routes.js';
import type { MatchesService } from './modules/matches/matches.service.js';
import { createPredictionsService } from './modules/predictions/predictions.service.js';
import { usersRoutes } from './modules/users/users.routes.js';
import { createUsersService } from './modules/users/users.service.js';
import type { MatchEngine } from './services/match-engine.js';

export interface AppDependencies {
  env: Env;
  prisma: PrismaClient;
  logger: Logger;
  engine: MatchEngine;
  matches: MatchesService;
  balls: BallsService;
}

/** Wires the app together without opening a port, so tests can use it directly. */
export function createApp(deps: AppDependencies): Express {
  const { env, prisma, logger, engine, matches, balls } = deps;
  const tokens = createTokenService(env);
  const authenticate = createAuthenticate(tokens, createUsersService(prisma));

  const app = express();
  app.disable('x-powered-by');
  app.use(
    pinoHttp({
      logger,
      // Headers are left out: they are noisy and carry bearer tokens.
      serializers: {
        req: ({ id, method, url }: { id: unknown; method: string; url: string }) => ({
          id,
          method,
          url,
        }),
        res: ({ statusCode }: { statusCode: number }) => ({ statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS }));
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch (error) {
      req.log.error({ err: error }, 'Health check could not reach the database');
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.use('/api/auth', authRoutes(createAuthService(prisma, tokens)));
  app.use('/api/users', usersRoutes(authenticate));
  app.use(
    '/api/matches',
    matchesRoutes(
      {
        matches,
        balls,
        leaderboard: createLeaderboardService(prisma),
        predictions: createPredictionsService(),
        chat: createChatService(),
        ask: createAskService(),
        engine,
      },
      authenticate,
    ),
  );

  app.use(routeNotFound);
  app.use(errorHandler);
  return app;
}
