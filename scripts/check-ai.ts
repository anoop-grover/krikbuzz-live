// Tests the AI settings in .env with one real request: npm run ai:check
import { existsSync } from 'node:fs';
import { loadEnv } from '../apps/api/src/config/env.js';
import { createLogger } from '../apps/api/src/config/logger.js';
import { createModeration } from '../apps/api/src/modules/chat/moderation.js';
import { llmFromEnv } from '../apps/api/src/services/llm.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = loadEnv();
const llm = llmFromEnv(env, createLogger({ ...env, LOG_LEVEL: 'silent' }));

if (!llm) {
  console.log('No AI key is set. Add GEMINI_API_KEY to .env.');
  process.exit(1);
}
const failures: unknown[] = [];
const logger = { warn: ({ err }: { err: unknown }) => failures.push(err) };
const moderate = createModeration(llm, logger as never);
const kind = await moderate('What a catch! Well played.');
const cruel = await moderate('You are a worthless idiot and everyone hates you.');

if (failures.length > 0) {
  console.log(
    'The AI did not answer:',
    failures[0] instanceof Error ? failures[0].message : failures,
  );
  process.exit(1);
}
console.log(
  `The AI answers. Friendly message allowed: ${kind}. Abusive message allowed: ${cruel}.`,
);
if (!kind || cruel) process.exit(1);
