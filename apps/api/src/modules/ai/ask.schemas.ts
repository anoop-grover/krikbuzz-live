import { QUESTION_MAX_LENGTH } from '@krikbuzz/shared';
import { z } from 'zod';
import { plainText } from '../../utils/validation.js';

export const askSchema = z.object({ question: plainText(QUESTION_MAX_LENGTH) });

export type AskInput = z.infer<typeof askSchema>;
