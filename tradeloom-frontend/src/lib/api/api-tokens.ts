import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { CreateApiTokenData } from '@/types';

// Personal access tokens for API clients such as the content agent: admins manage the
// tenant's; everyone sees and revokes their own (Claude connections included)
export const apiTokenApi = {
  getAll: (token: string) => fetchParsed(Contracts.ApiTokenListSchema, '/auth/api-tokens', { token }),

  /** The response holds the token itself; the API never returns it again. */
  create: (token: string, data: CreateApiTokenData) =>
    fetchParsed(Contracts.CreatedApiTokenSchema, '/auth/api-tokens', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  revoke: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/auth/api-tokens/${id}`, { method: 'DELETE', token }),

  getMine: (token: string) => fetchParsed(Contracts.ApiTokenListSchema, '/auth/api-tokens/mine', { token }),

  revokeMine: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/auth/api-tokens/mine/${id}`, { method: 'DELETE', token }),
};
