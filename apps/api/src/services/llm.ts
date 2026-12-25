import { z } from 'zod';
import type { Env } from '../config/env.js';
import type { Logger } from '../config/logger.js';

export interface LlmRequest<T extends z.ZodType> {
  /** The rules. Must describe the JSON to return. */
  system: string;
  /** Data for the model. Sent as JSON and never mixed into the rules. */
  data: unknown;
  /** Checks the answer. Anything else counts as a failure. */
  schema: T;
  timeoutMs: number;
}

/** Every caller must work without an answer: this can fail at any time. */
export interface Llm {
  ask<T extends z.ZodType>(request: LlmRequest<T>): Promise<z.output<T>>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

type Complete = (system: string, user: string, signal: AbortSignal) => Promise<string>;

const MAX_OUTPUT_TOKENS = 2048;
const PAUSE_AFTER_LIMIT_MS = 60_000;
const PAUSE_AFTER_REFUSAL_MS = 5 * 60_000;
const ATTEMPTS = 2;

async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const text = (await response.text().catch(() => '')).slice(0, 300);
    const retryAfter = Number(response.headers.get('retry-after'));
    throw new LlmError(
      `LLM answered ${response.status}: ${text}`,
      response.status,
      retryAfter > 0 ? retryAfter * 1000 : undefined,
    );
  }
  return response.json();
}

const geminiAnswer = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string() })) }) }))
    .min(1),
});

const createGemini =
  (apiKey: string, model: string): Complete =>
  async (system, user, signal) => {
    const answer = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': apiKey },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        },
      },
      signal,
    );
    return geminiAnswer
      .parse(answer)
      .candidates[0]!.content.parts.map((part) => part.text)
      .join('');
  };

const openAiAnswer = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

const createOpenAiCompatible =
  (baseUrl: string, apiKey: string, model: string): Complete =>
  async (system, user, signal) => {
    const answer = await post(
      `${baseUrl.replace(/\/$/, '')}/chat/completions`,
      { Authorization: `Bearer ${apiKey}` },
      {
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      },
      signal,
    );
    return openAiAnswer.parse(answer).choices[0]!.message.content;
  };

/**
 * Adds a time limit, one retry and a pause. After a rate limit or a refused key, calls fail at once
 * for a while instead of making every caller wait for the same error.
 */
export function createLlm(complete: Complete, logger: Logger, now: () => number = Date.now): Llm {
  let pausedUntil = 0;

  return {
    async ask({ system, data, schema, timeoutMs }) {
      if (now() < pausedUntil) throw new LlmError('LLM is paused after an earlier failure');
      // One deadline covers both attempts, so callers know the longest they can wait.
      const signal = AbortSignal.timeout(timeoutMs);

      for (let attempt = 1; ; attempt += 1) {
        try {
          return schema.parse(JSON.parse(await complete(system, JSON.stringify(data), signal)));
        } catch (error) {
          const status = error instanceof LlmError ? error.status : undefined;
          if (status === 429) {
            const wait = error instanceof LlmError ? error.retryAfterMs : undefined;
            pausedUntil = now() + (wait ?? PAUSE_AFTER_LIMIT_MS);
            logger.warn({ pausedMs: pausedUntil - now() }, 'LLM rate limit reached');
          } else if (status !== undefined && status >= 400 && status < 500) {
            pausedUntil = now() + PAUSE_AFTER_REFUSAL_MS;
            logger.error({ err: error }, 'LLM refused the request. Check the key and model name');
          }
          const isFinal = status !== undefined && status < 500;
          if (isFinal || signal.aborted || attempt === ATTEMPTS) throw error;
        }
      }
    },
  };
}

/** Undefined when no key is set. The app then runs on its own rules. */
export function llmFromEnv(env: Env, logger: Logger): Llm | undefined {
  if (env.LLM_BASE_URL && env.LLM_API_KEY && env.LLM_MODEL) {
    return createLlm(
      createOpenAiCompatible(env.LLM_BASE_URL, env.LLM_API_KEY, env.LLM_MODEL),
      logger,
    );
  }
  if (env.GEMINI_API_KEY) {
    return createLlm(createGemini(env.GEMINI_API_KEY, env.GEMINI_MODEL), logger);
  }
  return undefined;
}
