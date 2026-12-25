import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const valid = {
  DATABASE_URL: 'postgresql://user:hunter2@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults and splits CORS origins', () => {
    const env = loadEnv({ ...valid, CORS_ORIGINS: 'https://a.example, https://b.example' });
    expect(env).toMatchObject({ PORT: 4000, JWT_EXPIRES_IN: '1d' });
    expect(env.CORS_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('reports every problem without printing values', () => {
    const load = () =>
      loadEnv({ DATABASE_URL: 'mysql://root:hunter2@host/db', JWT_SECRET: 'short' });
    expect(load).toThrow(/DATABASE_URL[\s\S]*JWT_SECRET/);
    expect(load).not.toThrow(/hunter2|short\b/);
  });

  it('treats an empty value as missing', () => {
    expect(loadEnv({ ...valid, REDIS_URL: '', GEMINI_API_KEY: '', PORT: '' })).toMatchObject({
      PORT: 4000,
    });
  });

  it.each([
    ['LLM_BASE_URL', 'https://llm.example/v1'],
    ['VAPID_PUBLIC_KEY', 'only-half-a-pair'],
    ['REDIS_URL', 'http://localhost'],
    ['JWT_EXPIRES_IN', 'forever'],
    ['CORS_ORIGINS', '*'],
    ['PORT', '99999'],
  ])('rejects %s=%s', (key, value) => {
    expect(() => loadEnv({ ...valid, [key]: value })).toThrow(key);
  });
});
