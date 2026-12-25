import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { llmFromEnv } from '../src/services/llm.js';
import { testEnv } from './helpers/context.js';

const logger = createLogger(testEnv);
const base = { DATABASE_URL: testEnv.DATABASE_URL, JWT_SECRET: testEnv.JWT_SECRET };
const question = {
  system: 'Rules',
  data: { a: 1 },
  schema: z.object({ ok: z.boolean() }),
  timeoutMs: 2_000,
};

let seen: { req: IncomingMessage; body: Record<string, unknown> };
const server = createServer((req, res) => {
  let text = '';
  req.on('data', (chunk) => (text += chunk));
  req.on('end', () => {
    seen = { req, body: JSON.parse(text) };
    res.end(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }));
  });
});
beforeAll(() => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)));
afterAll(() => void server.close());
afterEach(() => vi.unstubAllGlobals());

it('is absent without a key', () => {
  expect(llmFromEnv(loadEnv(base), logger)).toBeUndefined();
});

it('talks to any OpenAI-compatible service', async () => {
  const env = loadEnv({
    ...base,
    LLM_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/`,
    LLM_API_KEY: 'k',
    LLM_MODEL: 'm',
  });
  expect(await llmFromEnv(env, logger)!.ask(question)).toEqual({ ok: true });
  expect(seen.req.url).toBe('/v1/chat/completions');
  expect(seen.req.headers.authorization).toBe('Bearer k');
  expect(seen.body).toMatchObject({
    model: 'm',
    messages: [
      { role: 'system', content: 'Rules' },
      { role: 'user', content: '{"a":1}' },
    ],
  });
});

it('talks to Gemini, with the key in a header and never in the address', async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      candidates: [{ content: { parts: [{ text: '{"ok":' }, { text: 'true}' }] } }],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const env = loadEnv({ ...base, GEMINI_API_KEY: 'secret' });
  expect(await llmFromEnv(env, logger)!.ask(question)).toEqual({ ok: true });
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toBe(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
  );
  expect(init.headers).toMatchObject({ 'x-goog-api-key': 'secret' });
});
