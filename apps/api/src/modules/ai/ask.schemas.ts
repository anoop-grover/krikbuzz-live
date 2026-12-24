import { z } from 'zod';
import { plainText } from '../../utils/validation.js';

export const askSchema = z.object({ question: plainText(300) });

export type AskInput = z.infer<typeof askSchema>;
