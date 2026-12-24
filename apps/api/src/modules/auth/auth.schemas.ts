import { z } from 'zod';
import { plainText } from '../../utils/validation.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

// Unknown keys such as `role` are dropped, so signup cannot influence the role.
export const signupSchema = z.object({
  email,
  password: z.string().min(8, 'must be at least 8 characters').max(128),
  name: plainText(60),
});

// Deliberately looser: password rules must not lock out an existing account.
export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'is required').max(128),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
