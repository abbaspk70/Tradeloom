import { CreateApiTokenSchema, type ApiTokenScope } from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';
import type { ApiToken, CreateApiTokenData } from '@/types';

// Settings → API tokens: a token's state for its badge, and the New token form on the form
// pattern (the days typed as text, checked as a whole number by the contract the gateway checks)

export type TokenState = 'active' | 'expired' | 'revoked';

/** Revoked first: a revoked token that has also run out still says it was revoked */
export function tokenState(apiToken: Pick<ApiToken, 'revokedAt' | 'expiresAt'>, now = new Date()): TokenState {
  if (apiToken.revokedAt) return 'revoked';
  return new Date(apiToken.expiresAt) <= now ? 'expired' : 'active';
}

const tokenFields = z.object({ name: z.string(), scopes: z.array(z.custom<ApiTokenScope>()), expiresInDays: z.string() });
export type TokenForm = z.infer<typeof tokenFields>;

export const NEW_TOKEN_FORM: TokenForm = { name: '', scopes: ['content:read'], expiresInDays: '30' };

export function toTokenRequest(form: TokenForm): CreateApiTokenData {
  const days = form.expiresInDays.trim();
  return { name: form.name, scopes: form.scopes, expiresInDays: days ? Number(days) : Number.NaN };
}

export const tokenFormSchema = withContract(tokenFields, CreateApiTokenSchema, toTokenRequest);
