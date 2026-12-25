import type { AuthResponse, RoleName } from '@krikbuzz/shared';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/config/logger.js';
import { createRuntime, type RuntimeOptions } from '../../src/services/runtime.js';
import { connectTestDatabase, testDatabaseUrl } from './test-database.js';

export const testEnv = loadEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: testDatabaseUrl(),
  JWT_SECRET: 'test-only-secret-that-is-long-enough-to-pass',
  CORS_ORIGINS: 'http://localhost:3000',
  // Batches of commentary follow each other at once, so tests do not wait for a rate limit.
  COMMENTARY_RPM: '600',
});

type Options = Partial<Omit<RuntimeOptions, 'env' | 'logger'>>;

/** The whole app on the test database, without AI, Redis or push unless a test passes them in. */
export function createTestContext(options: Options = {}) {
  const logger = createLogger(testEnv);
  const runtime = createRuntime({
    env: testEnv,
    logger,
    prisma: options.prisma ?? connectTestDatabase(),
    processId: crypto.randomUUID(),
    ...options,
  });
  return { ...runtime, app: createApp(runtime) };
}

export type TestContext = ReturnType<typeof createTestContext>;

let counter = 0;

/** Signs up through the API. An admin is then promoted in the database, the only way to get one. */
export async function createAccount(
  { app, prisma }: Pick<TestContext, 'app' | 'prisma'>,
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
