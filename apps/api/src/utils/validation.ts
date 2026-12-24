import { z } from 'zod';
import { AppError } from './errors.js';

/** Largest value a PostgreSQL integer column accepts. */
export const MAX_INT = 2_147_483_647;

/** Printable text. PostgreSQL rejects NUL, and other control characters have no use here. */
export const plainText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'is required')
    .max(max)
    // eslint-disable-next-line no-control-regex
    .refine((value) => !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value), {
      error: 'contains characters that are not allowed',
    });

export function validate<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError(
    400,
    'VALIDATION_ERROR',
    'The request is invalid.',
    result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
  );
}
