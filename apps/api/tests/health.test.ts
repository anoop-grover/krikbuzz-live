import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { createTestContext, testEnv } from './helpers/context.js';

const ctx = createTestContext();
afterAll(() => ctx.prisma.$disconnect());

describe('GET /api/health', () => {
  it('returns ok when the database answers', async () => {
    const response = await request(ctx.app).get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns 503 when the database is unreachable', async () => {
    const prisma = createPrisma({ url: 'postgresql://nobody@127.0.0.1:1/none', poolMax: 1 });
    const app = createApp({ env: testEnv, prisma, logger: createLogger(testEnv) });
    const response = await request(app).get('/api/health').expect(503);
    expect(response.body).toEqual({ status: 'unavailable' });
    await prisma.$disconnect();
  });
});

describe('HTTP basics', () => {
  it('sets security headers and hides the framework', async () => {
    const { headers } = await request(ctx.app).get('/api/health');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toBeDefined();
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('allows only configured CORS origins', async () => {
    const allowed = await request(ctx.app)
      .get('/api/health')
      .set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const other = await request(ctx.app).get('/api/health').set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(other.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('returns the standard error body for unknown routes', async () => {
    const response = await request(ctx.app).get('/api/nope').expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 for malformed JSON and 413 for oversized bodies', async () => {
    const malformed = await request(ctx.app)
      .post('/api/auth/login')
      .type('json')
      .send('{"email":')
      .expect(400);
    expect(malformed.body.error.code).toBe('BAD_REQUEST');

    const oversized = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'a'.repeat(20_000) })
      .expect(413);
    expect(oversized.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
