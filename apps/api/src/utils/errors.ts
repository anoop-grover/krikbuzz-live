import type { ErrorCode } from '@krikbuzz/shared';

/** An error whose message is safe to show to the client. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const unauthenticated = (message = 'Sign in to continue.') =>
  new AppError(401, 'UNAUTHENTICATED', message);

export const forbidden = () =>
  new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');

export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} not found.`);

export const rateLimited = (message: string, retryAfterMs: number) =>
  new AppError(429, 'RATE_LIMITED', message, {
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  });
