import { Router } from 'express';
import { limitByAddress } from '../../middleware/rate-limit.js';
import type { RateLimiter } from '../../services/rate-limiter.js';
import { rateLimited } from '../../utils/errors.js';
import { validate } from '../../utils/validation.js';
import { loginSchema, signupSchema } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

const FIFTEEN_MINUTES = 15 * 60_000;
const PER_ADDRESS = { limit: 500, windowMs: FIFTEEN_MINUTES };
/** Slows down guessing one account's password, without letting a stranger lock its owner out. */
const PER_ACCOUNT_AND_ADDRESS = { limit: 20, windowMs: FIFTEEN_MINUTES };

export function authRoutes(auth: AuthService, limiter: RateLimiter): Router {
  const router = Router();
  router.use(limitByAddress(limiter, 'auth', PER_ADDRESS));

  router.post('/signup', async (req, res) => {
    res.status(201).json(await auth.signup(validate(signupSchema, req.body)));
  });

  router.post('/login', async (req, res) => {
    const input = validate(loginSchema, req.body);
    const wait = await limiter.hit(`login:${input.email}:${req.ip}`, PER_ACCOUNT_AND_ADDRESS);
    if (wait > 0) throw rateLimited('Too many attempts to log in. Try again later.', wait);
    res.json(await auth.login(input));
  });

  return router;
}
