import { z } from 'zod';
import { plainText } from '../../utils/validation.js';

export const chatMessageSchema = z.object({ text: plainText(500) });

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;
