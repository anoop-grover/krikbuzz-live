import type { RequestHandler, Response } from 'express';
import type { PublicUser } from '@krikbuzz/shared';
import type { TokenService } from '../modules/auth/tokens.js';
import type { UsersService } from '../modules/users/users.service.js';
import { forbidden, unauthenticated } from '../utils/errors.js';

/**
 * Verifies the bearer token, then loads the user. The lookup means a role change
 * or account deletion takes effect immediately, not when the token expires.
 */
export function createAuthenticate(tokens: TokenService, users: UsersService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw unauthenticated();

    const user = await users.findPublicById(tokens.verify(token));
    if (!user) throw unauthenticated('The access token is invalid.');

    res.locals.user = user;
    next();
  };
}

/** Must run after authenticate. */
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (currentUser(res).role !== 'ADMIN') throw forbidden();
  next();
};

export function currentUser(res: Response): PublicUser {
  if (!res.locals.user) throw unauthenticated();
  return res.locals.user;
}
