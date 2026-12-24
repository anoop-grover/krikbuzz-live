import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccount, createTestContext, testEnv } from './helpers/context.js';
import { resetDatabase } from './helpers/test-database.js';

const ctx = createTestContext();
const { app, prisma } = ctx;

beforeAll(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

const signup = (body: object) => request(app).post('/api/auth/signup').send(body);
const login = (body: object) => request(app).post('/api/auth/login').send(body);
const me = (token: string) =>
  request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);

describe('POST /api/auth/signup', () => {
  it('creates a fan, returns the contract shape and stores only a hash', async () => {
    const response = await signup({
      email: '  Asha@Example.com ',
      password: 'a-good-password',
      name: ' Asha ',
    }).expect(201);

    expect(response.body).toEqual({
      token: expect.any(String),
      user: { id: expect.any(String), name: 'Asha', email: 'asha@example.com', role: 'FAN' },
    });
    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'asha@example.com' } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('ignores a role sent by the client', async () => {
    const response = await signup({
      email: 'sneaky@example.com',
      password: 'a-good-password',
      name: 'Sneaky',
      role: 'ADMIN',
      roleName: 'ADMIN',
    }).expect(201);

    expect(response.body.user.role).toBe('FAN');
    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'sneaky@example.com' } });
    expect(stored.roleName).toBe('FAN');
  });

  it('rejects a duplicate email regardless of case', async () => {
    const body = { email: 'dup@example.com', password: 'a-good-password', name: 'Dup' };
    await signup(body).expect(201);
    const response = await signup({ ...body, email: 'DUP@example.com' }).expect(409);
    expect(response.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('lets only one of several simultaneous signups win', async () => {
    const body = { email: 'race@example.com', password: 'a-good-password', name: 'Race' };
    const statuses = await Promise.all([1, 2, 3, 4].map(async () => (await signup(body)).status));
    expect(statuses.sort()).toEqual([201, 409, 409, 409]);
  });

  it.each([
    ['email', { email: 'not-an-email', password: 'a-good-password', name: 'A' }],
    ['password', { email: 'a@example.com', password: 'short', name: 'A' }],
    ['name', { email: 'a@example.com', password: 'a-good-password', name: '   ' }],
    ['name', { email: 'a@example.com', password: 'a-good-password', name: 'nul\u0000byte' }],
    ['email', { password: 'a-good-password', name: 'A' }],
  ])('rejects an invalid %s', async (field, body) => {
    const response = await signup(body).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([{ field, message: expect.any(String) }]);
  });

  it('rejects a request with no body', async () => {
    const response = await request(app).post('/api/auth/signup').expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/login', () => {
  it('returns a working token', async () => {
    const { user, password } = await createAccount(ctx);
    const response = await login({ email: user.email.toUpperCase(), password }).expect(200);
    expect(response.body.user).toEqual(user);

    const profile = await me(response.body.token).expect(200);
    expect(profile.body).toEqual({ user });
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { user } = await createAccount(ctx);
    const wrong = await login({ email: user.email, password: 'wrong-password' }).expect(401);
    const unknown = await login({ email: 'ghost@example.com', password: 'whatever' }).expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body).toEqual(wrong.body);
  });
});

describe('bearer tokens', () => {
  it('rejects missing and malformed headers', async () => {
    const missing = await request(app).get('/api/users/me').expect(401);
    expect(missing.body.error.code).toBe('UNAUTHENTICATED');
    await request(app).get('/api/users/me').set('Authorization', 'Basic abc').expect(401);
    await me('garbage').expect(401);
  });

  it('reports an expired token separately', async () => {
    const { user } = await createAccount(ctx);
    const token = jwt.sign({}, testEnv.JWT_SECRET, {
      subject: user.id,
      issuer: 'krikbuzz-api',
      expiresIn: -1,
    });
    const response = await me(token).expect(401);
    expect(response.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('rejects forged tokens', async () => {
    const { user } = await createAccount(ctx);
    const claims = { subject: user.id, issuer: 'krikbuzz-api' };
    await me(jwt.sign({}, 'some-other-secret', claims)).expect(401);
    await me(jwt.sign({}, '', { ...claims, algorithm: 'none' })).expect(401);
    await me(jwt.sign({}, testEnv.JWT_SECRET, { ...claims, issuer: 'elsewhere' })).expect(401);
  });

  it('rejects the token of a deleted user', async () => {
    const { user, token } = await createAccount(ctx);
    await prisma.user.delete({ where: { id: user.id } });
    await me(token).expect(401);
  });
});
