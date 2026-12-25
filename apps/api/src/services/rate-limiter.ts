import type { Redis } from 'ioredis';
import type { Logger } from '../config/logger.js';

export interface RateLimit {
  /** Allowed hits in any window of this length. */
  limit: number;
  windowMs: number;
}

export interface RateLimiter {
  /** Records a hit and returns 0, or returns how many milliseconds to wait. Refusals do not count. */
  hit(key: string, rule: RateLimit): Promise<number>;
}

/** Remembers the time of each hit, so the limit holds in every window and not just on the clock. */
export function createMemoryRateLimiter(now: () => number = Date.now): RateLimiter {
  const hits = new Map<string, { times: number[]; expiresAt: number }>();
  let sweepAt = 0;

  return {
    async hit(key, { limit, windowMs }) {
      const time = now();
      if (time >= sweepAt) {
        for (const [oldKey, entry] of hits) if (entry.expiresAt <= time) hits.delete(oldKey);
        sweepAt = time + 60_000;
      }
      const times = (hits.get(key)?.times ?? []).filter((hit) => hit > time - windowMs);
      if (times.length >= limit) return times[0]! + windowMs - time;
      times.push(time);
      hits.set(key, { times, expiresAt: time + windowMs });
      return 0;
    },
  };
}

// The same algorithm inside Redis, which runs it in one step and keeps the time for every process.
const SCRIPT = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[1]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return math.max(1, tonumber(oldest[2]) + window - now)
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return 0`;

/** Shares limits between processes. If Redis fails, each process limits on its own. */
export function createRedisRateLimiter(redis: Redis, logger: Logger): RateLimiter {
  const fallback = createMemoryRateLimiter();
  return {
    async hit(key, rule) {
      try {
        const member = crypto.randomUUID();
        const args = [`krikbuzz:rate:${key}`, rule.limit, rule.windowMs, member] as const;
        return Number(await redis.eval(SCRIPT, 1, ...args));
      } catch (error) {
        logger.warn({ err: error }, 'Rate limiting without Redis');
        return fallback.hit(key, rule);
      }
    },
  };
}
