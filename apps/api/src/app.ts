import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { createAuthenticate } from './middleware/auth.js';
import { errorHandler, routeNotFound } from './middleware/errors.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createTokenService } from './modules/auth/tokens.js';
import { matchesRoutes } from './modules/matches/matches.routes.js';
import { usersRoutes } from './modules/users/users.routes.js';
import { createUsersService } from './modules/users/users.service.js';
import type { Runtime } from './services/runtime.js';

/** Wires the app together without opening a port, so tests can use it directly. */
export function createApp(runtime: Runtime): Express {
  const { env, prisma, logger, limiter } = runtime;
  const tokens = createTokenService(env);
  const authenticate = createAuthenticate(tokens, createUsersService(prisma));

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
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

  app.get('/api/push/key', (_req, res) => {
    res.json({ publicKey: runtime.push.publicKey });
  });

  app.use('/api/auth', authRoutes(createAuthService(prisma, tokens), limiter));
  app.use('/api/users', usersRoutes(authenticate));
  app.use('/api/matches', matchesRoutes(runtime, authenticate));

  app.use(routeNotFound);
  app.use(errorHandler);
  return app;
}
