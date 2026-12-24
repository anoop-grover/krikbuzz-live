import { PREDICTION_BUCKETS } from '@krikbuzz/shared';
import { z } from 'zod';
import { MAX_INT } from '../../utils/validation.js';

export const predictionSchema = z.object({
  innings: z.number().int().min(1).max(MAX_INT),
  over: z.number().int().min(1).max(MAX_INT),
  bucket: z.enum(PREDICTION_BUCKETS),
});

export type PredictionInput = z.infer<typeof predictionSchema>;
