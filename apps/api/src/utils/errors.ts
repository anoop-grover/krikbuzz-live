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

/** For routes whose contract is fixed now but whose behaviour ships in a later phase. */
export const notImplemented = (feature: string, phase: number) =>
  new AppError(501, 'NOT_IMPLEMENTED', `${feature} is not available yet.`, { phase });
