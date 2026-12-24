import type { AuthResponse, RoleName } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/config/logger.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createMatchesService } from '../../src/modules/matches/matches.service.js';
import { MatchEngine } from '../../src/services/match-engine.js';
import { MatchHub } from '../../src/services/match-hub.js';
import { connectTestDatabase, testDatabaseUrl } from './test-database.js';

export const testEnv = loadEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: testDatabaseUrl(),
  JWT_SECRET: 'test-only-secret-that-is-long-enough-to-pass',
  CORS_ORIGINS: 'http://localhost:3000',
});

/** The app wired to the test database. Pass another client to simulate a broken one. */
export function createTestContext(prisma: PrismaClient = connectTestDatabase()) {
  const logger = createLogger(testEnv);
  const hub = new MatchHub();
  const engine = new MatchEngine(prisma, hub);
  const matches = createMatchesService(prisma);
  const balls = createBallsService(prisma);
  const app: Express = createApp({ env: testEnv, prisma, logger, engine, matches, balls });
  return { app, prisma, logger, hub, engine, matches, balls };
}

export type TestContext = ReturnType<typeof createTestContext>;

let counter = 0;

/** Signs up through the API. An admin is then promoted in the database, the only way to get one. */
export async function createAccount(
  { app, prisma }: TestContext,
  role: RoleName = 'FAN',
): Promise<AuthResponse & { password: string }> {
  counter += 1;
  const password = 'correct horse battery';
  const response = await request(app)
    .post('/api/auth/signup')
    .send({ email: `user${counter}@example.com`, password, name: `User ${counter}` })
    .expect(201);
  const account = response.body as AuthResponse;
  if (role === 'ADMIN') {
    await prisma.user.update({ where: { id: account.user.id }, data: { roleName: 'ADMIN' } });
  }
  return { ...account, password };
}
