import { z } from 'zod';

const settings = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// URL' }),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  JWT_SECRET: z.string({ error: 'is required' }).min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN: z
    .templateLiteral([z.number().int().positive(), z.enum(['s', 'm', 'h', 'd'])], {
      error: 'must look like 30m, 12h or 1d',
    })
    .default('1d'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.url({ protocol: /^https?$/, error: 'must be a list of http(s) origins' }))),
  SIMULATOR_ENABLED: z.stringbool().default(true),
  // The demo match promises a ball at least every 3 seconds; the default leaves some slack.
  BALL_INTERVAL_MS: z.coerce.number().int().min(100).max(3000).default(2500),
  /** 0 keeps every ball for good. Otherwise whole innings older than this are deleted. */
  BALL_RETENTION_DAYS: z.coerce.number().int().min(0).default(0),
  /** Connects several API processes. Without it, run exactly one. */
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'must be a redis:// URL' }).optional(),
  /** How many proxies sit in front of the API, so that it sees the real client address. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  /** Any OpenAI-compatible service (Groq, OpenRouter...). Takes the place of Gemini when set. */
  LLM_BASE_URL: z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' }).optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  /** Requests per minute for commentary. Each request covers every ball that is waiting. */
  COMMENTARY_RPM: z.coerce.number().int().min(1).max(600).default(10),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@example.com'),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const envSchema = settings
  .refine((env) => !env.LLM_BASE_URL || (env.LLM_API_KEY && env.LLM_MODEL), {
    path: ['LLM_BASE_URL'],
    error: 'needs LLM_API_KEY and LLM_MODEL as well',
  })
  .refine((env) => Boolean(env.VAPID_PUBLIC_KEY) === Boolean(env.VAPID_PRIVATE_KEY), {
    path: ['VAPID_PUBLIC_KEY'],
    error: 'and VAPID_PRIVATE_KEY must be set together',
  });

export type Env = z.infer<typeof envSchema>;

/** Names every bad variable at once, and never prints their values. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // `NAME=""` in an env file means the same as leaving it out.
  const given = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(given);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
  }
  return result.data;
}
