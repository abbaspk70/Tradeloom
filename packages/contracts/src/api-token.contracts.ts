import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import { ApiTokenRecordSchema, TenantFeatureValues } from './records.generated';

type TenantFeature = (typeof TenantFeatureValues)[number];

// Personal access tokens: an API client (the content agent's connector) acts as the
// token's user, limited to its scopes. See docs/design/content-agent.md.

// What a token or a Claude connection may do (docs/design/content-agent.md, design 1a).
// Reading is the base; each kind of draft is its own scope, and price changes need
// services:draft as well. Approving is never a scope.
export const API_TOKEN_SCOPES = [
  'content:read',
  'pages:draft',
  'entities:draft',
  'services:draft',
  'prices:draft',
  'tradein:draft',
  'chat:draft',
] as const;
export const ApiTokenScopeSchema = z.enum(API_TOKEN_SCOPES);
export type ApiTokenScope = z.infer<typeof ApiTokenScopeSchema>;

/** The plan feature a draft scope's drafts belong to; reading is in every plan */
const SCOPE_FEATURE: Record<ApiTokenScope, TenantFeature | null> = {
  'content:read': null,
  'pages:draft': 'catalog',
  'entities:draft': 'catalog',
  'services:draft': 'catalog',
  'prices:draft': 'catalog',
  'tradein:draft': 'trade_in',
  'chat:draft': 'chat',
};

/** The scopes a shop's plan has a use for (the token form and Claude's consent page offer only these) */
export const scopesForPlan = (
  features: readonly TenantFeature[],
): ApiTokenScope[] =>
  API_TOKEN_SCOPES.filter((scope) => {
    const feature = SCOPE_FEATURE[scope];
    return feature === null || features.includes(feature);
  });

/** Scopes that only count together with another */
const SCOPE_NEEDS: Partial<Record<ApiTokenScope, ApiTokenScope>> = {
  'prices:draft': 'services:draft',
};

/** A scope list as tokens and connections store it: no repeats, prices with services */
export const ApiTokenScopesSchema = z
  .array(ApiTokenScopeSchema)
  .min(1)
  .refine((scopes) => new Set(scopes).size === scopes.length, {
    message: CONTRACT_MESSAGES.scopesRepeat,
  })
  .refine(
    (scopes) =>
      scopes.every((scope) => {
        const needed = SCOPE_NEEDS[scope];
        return !needed || scopes.includes(needed);
      }),
    { message: CONTRACT_MESSAGES.pricesNeedServices },
  );

/** Ticks or unticks a scope on a form, keeping the list valid (prices go with services) */
export function toggleScope(
  scopes: readonly ApiTokenScope[],
  scope: ApiTokenScope,
): ApiTokenScope[] {
  if (scopes.includes(scope)) {
    return scopes.filter(
      (current) => current !== scope && SCOPE_NEEDS[current] !== scope,
    );
  }
  const needed = SCOPE_NEEDS[scope];
  return API_TOKEN_SCOPES.filter(
    (current) =>
      scopes.includes(current) || current === scope || current === needed,
  );
}

/** Every token starts with this, so the gateway can tell it from a JWT. */
export const API_TOKEN_PREFIX = 'tl_pat_';
export const API_TOKEN_MAX_DAYS = 90;

export const CreateApiTokenSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  scopes: ApiTokenScopesSchema,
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
