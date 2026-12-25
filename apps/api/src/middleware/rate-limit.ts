import type { RequestHandler } from 'express';
import type { RateLimit, RateLimiter } from '../services/rate-limiter.js';
import { rateLimited } from '../utils/errors.js';

/** Limits by client address. Generous on purpose: a whole campus can share one address. */
export const limitByAddress =
  (limiter: RateLimiter, name: string, rule: RateLimit): RequestHandler =>
  async (req, _res, next) => {
    const wait = await limiter.hit(`${name}:${req.ip}`, rule);
    if (wait > 0) throw rateLimited('Too many requests. Wait a moment and try again.', wait);
    next();
  };
