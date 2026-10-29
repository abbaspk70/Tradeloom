import { z } from 'zod';
import { UserRecordSchema } from './records.generated';

// Response shapes of the auth endpoints. Conventions: see entity.responses.ts.

export const TokenResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int(), // seconds
});
export type TokenResponse = z.infer<typeof TokenResponseSchema>;

// /auth/me and profile updates: the user row without its password hash. Unknown
// keys are allowed elsewhere, so the hash is rejected explicitly here.
export const UserResponseSchema = UserRecordSchema.extend({
  password: z.never().optional(),
});
export type UserResponse = z.infer<typeof UserResponseSchema>;

export const MessageResponseSchema = z.object({ message: z.string() });
export type MessageResponse = z.infer<typeof MessageResponseSchema>;
