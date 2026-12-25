import { z } from 'zod';
import { MAX_INT } from '../../utils/validation.js';

const wholeNumber = z.string().regex(/^\d+$/, 'must be a whole number').transform(Number);

export const matchIdSchema = z.string().regex(/^[\w-]{1,64}$/, 'is not a valid match ID');

/** A ball number in a query string. */
export const seqSchema = wholeNumber.pipe(z.number().max(MAX_INT));

export const ballsQuerySchema = z.object({
  since: seqSchema.default(0),
  /** Without a limit, every ball is returned. */
  limit: wholeNumber.pipe(z.number().min(1).max(1000)).optional(),
});

export const simulateSchema = z
  .object({ balls: z.number().int().min(1).max(30).default(1) })
  .default({ balls: 1 });
