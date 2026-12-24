import { Router } from 'express';
import { validate } from '../../utils/validation.js';
import { loginSchema, signupSchema } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post('/signup', async (req, res) => {
    res.status(201).json(await auth.signup(validate(signupSchema, req.body)));
  });

  router.post('/login', async (req, res) => {
    res.json(await auth.login(validate(loginSchema, req.body)));
  });

  return router;
}
