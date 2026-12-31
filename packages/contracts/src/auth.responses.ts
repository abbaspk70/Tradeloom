import { z } from 'zod';
import { UiLanguageSchema } from './auth.contracts';
import { TenantFeatureValues, UserRecordSchema } from './records.generated';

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
  // Missing or null: follow the browser
  language: UiLanguageSchema.nullish(),
});
export type UserResponse = z.infer<typeof UserResponseSchema>;

// /auth/me: the user and what their shop's plan gives (docs/design/chatbot.md § 1)
export const CurrentUserResponseSchema = UserResponseSchema.extend({
  features: z.array(z.enum(TenantFeatureValues)),
  /** The shop's name, shown in the frame where a shop switcher would go */
  tenantName: z.string().optional(),
});
export type CurrentUserResponse = z.infer<typeof CurrentUserResponseSchema>;

export const MessageResponseSchema = z.object({ message: z.string() });

/** POST /auth/verify-email: `shopOpened` when confirming opened a waiting shop (signups not approved by hand) */
export const VerifyEmailResultSchema = MessageResponseSchema.extend({
  shopOpened: z.boolean().optional(),
});
export type VerifyEmailResult = z.infer<typeof VerifyEmailResultSchema>;
export type MessageResponse = z.infer<typeof MessageResponseSchema>;

// GET /auth/me/data: what Tradeloom keeps about the signed-in person (docs/design/personal-data.md →
// A person's own data). Never a hash: not the password's, not a token's.
export const MyDataResponseSchema = z.object({
  exportedAt: z.string(),
  account: z.object({
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    role: z.string(),
    isOwner: z.boolean(),
    isActive: z.boolean(),
    createdAt: z.string(),
    lastLoginAt: z.string().nullable(),
    emailVerifiedAt: z.string().nullable(),
  }),
  shop: z.object({ name: z.string(), slug: z.string() }),
  sessions: z.array(z.object({ createdAt: z.string(), expiresAt: z.string() })),
  apiTokens: z.array(
    z.object({
      name: z.string(),
      prefix: z.string(),
      scopes: z.array(z.string()),
      connectedApp: z.string().nullable(),
      createdAt: z.string(),
      lastUsedAt: z.string().nullable(),
      expiresAt: z.string(),
      revokedAt: z.string().nullable(),
    }),
  ),
  notes: z.array(z.string()),
});
export type MyDataResponse = z.infer<typeof MyDataResponseSchema>;
