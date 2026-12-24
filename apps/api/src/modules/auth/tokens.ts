import jwt from 'jsonwebtoken';
import type { Env } from '../../config/env.js';
import { AppError, unauthenticated } from '../../utils/errors.js';

const ISSUER = 'krikbuzz-api';
const ALGORITHM = 'HS256';

export function createTokenService(env: Pick<Env, 'JWT_SECRET' | 'JWT_EXPIRES_IN'>) {
  return {
    /** Holds only the user ID. The role is read from the database on every request. */
    issue: (userId: string): string =>
      jwt.sign({}, env.JWT_SECRET, {
        algorithm: ALGORITHM,
        issuer: ISSUER,
        subject: userId,
        expiresIn: env.JWT_EXPIRES_IN,
      }),

    /** Returns the user ID, or throws a 401. */
    verify(token: string): string {
      try {
        const payload = jwt.verify(token, env.JWT_SECRET, {
          algorithms: [ALGORITHM],
          issuer: ISSUER,
        });
        if (typeof payload === 'object' && payload.sub) return payload.sub;
      } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
          throw new AppError(401, 'TOKEN_EXPIRED', 'Your session has expired. Sign in again.');
        }
      }
      throw unauthenticated('The access token is invalid.');
    },
  };
}

export type TokenService = ReturnType<typeof createTokenService>;
