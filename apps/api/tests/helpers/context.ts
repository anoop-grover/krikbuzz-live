import type { AuthResponse, RoleName } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/config/logger.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { connectTestDatabase, testDatabaseUrl } from './test-database.js';

export const testEnv = loadEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: testDatabaseUrl(),
  JWT_SECRET: 'test-only-secret-that-is-long-enough-to-pass',
  CORS_ORIGINS: 'http://localhost:3000',
});

export interface TestContext {
  app: Express;
  prisma: PrismaClient;
}

export function createTestContext(): TestContext {
  const prisma = connectTestDatabase();
  return { prisma, app: createApp({ env: testEnv, prisma, logger: createLogger(testEnv) }) };
}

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
