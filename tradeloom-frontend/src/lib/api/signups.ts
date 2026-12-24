import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type { SignupReviewPageQuery, TenantFeature } from '@/types';

// Signups waiting for approval (docs/design/signup-approval.md): super admins only
export const signupReviewApi = {
  getPage: (token: string, query: SignupReviewPageQuery = {}) =>
    fetchParsed(Contracts.SignupReviewPageSchema, `/signups${toQueryString(query)}`, { token }),

  approve: (token: string, tenantId: string) =>
    fetchParsed(Contracts.SignupReviewSchema, `/signups/${tenantId}/approve`, { method: 'POST', token }),

  reject: (token: string, tenantId: string) =>
    fetchParsed(Contracts.SignupReviewSchema, `/signups/${tenantId}/reject`, { method: 'POST', token }),

  /** The shop's plan: its whole list of features (docs/design/chatbot.md § 1) */
  setFeatures: (token: string, tenantId: string, features: TenantFeature[]) =>
    fetchParsed(Contracts.SignupReviewSchema, `/signups/${tenantId}/features`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ features }),
    }),
};
