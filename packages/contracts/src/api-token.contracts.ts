import { z } from 'zod';
import { ApiTokenRecordSchema } from './records.generated';

// Personal access tokens: an API client (the content agent's connector) acts as the
// token's user, limited to its scopes. See docs/design/content-agent.md.

export const API_TOKEN_SCOPES = ['content:read', 'content:draft'] as const;
export const ApiTokenScopeSchema = z.enum(API_TOKEN_SCOPES);
export type ApiTokenScope = z.infer<typeof ApiTokenScopeSchema>;

/** Every token starts with this, so the gateway can tell it from a JWT. */
export const API_TOKEN_PREFIX = 'tl_pat_';
export const API_TOKEN_MAX_DAYS = 90;

export const CreateApiTokenSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  scopes: z
    .array(ApiTokenScopeSchema)
    .min(1)
    .refine((scopes) => new Set(scopes).size === scopes.length, {
      message: 'Scopes must not repeat',
    }),
  expiresInDays: z.number().int().min(1).max(API_TOKEN_MAX_DAYS),
});
export type CreateApiTokenDto = z.infer<typeof CreateApiTokenSchema>;

// Responses

export const ApiTokenSchema = ApiTokenRecordSchema.extend({
  scopes: z.array(ApiTokenScopeSchema),
});
export type ApiToken = z.infer<typeof ApiTokenSchema>;

export const ApiTokenListSchema = z.array(ApiTokenSchema);

/** The token itself is returned once, on creation; only its hash is stored. */
export const CreatedApiTokenSchema = z.object({
  token: z.string().startsWith(API_TOKEN_PREFIX),
  apiToken: ApiTokenSchema,
});
export type CreatedApiToken = z.infer<typeof CreatedApiTokenSchema>;
