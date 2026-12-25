import { CHAT_MAX_LENGTH } from '@krikbuzz/shared';
import { z } from 'zod';
import { plainText } from '../../utils/validation.js';

export const chatMessageSchema = z.object({ text: plainText(CHAT_MAX_LENGTH) });

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;
