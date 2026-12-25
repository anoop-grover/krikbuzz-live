import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ErrorResponse } from '@krikbuzz/shared';
import { AppError, notFound } from '../utils/errors.js';

export const routeNotFound: RequestHandler = () => {
  throw notFound('Route');
};

/** Express and body-parser attach a 4xx `status` to errors the client caused. */
function fromHttpError(error: unknown): AppError | null {
  const status = error instanceof Error && 'status' in error ? error.status : undefined;
  if (status === 413) {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
  }
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AppError(status, 'BAD_REQUEST', 'The request could not be read.');
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  let known = error instanceof AppError ? error : fromHttpError(error);
  if (!known) {
    req.log.error({ err: error }, 'Unhandled error');
    known = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Try again.');
  }

  const { status, code, message, details } = known;
  if (status === 401) res.set('WWW-Authenticate', 'Bearer');
  if (code === 'RATE_LIMITED') {
    res.set('Retry-After', String((details as { retryAfterSeconds: number }).retryAfterSeconds));
  }
  const body: ErrorResponse = {
    error: { code, message, ...(details !== undefined && { details }) },
  };
  res.status(status).json(body);
};
