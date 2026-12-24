import { Router, type RequestHandler } from 'express';
import { currentUser } from '../../middleware/auth.js';

export function usersRoutes(authenticate: RequestHandler): Router {
  return Router().get('/me', authenticate, (_req, res) => {
    res.json({ user: currentUser(res) });
  });
}
