import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type { SignupReviewPageQuery } from '@/types';

// Signups waiting for approval (docs/design/signup-approval.md): super admins only.
// A shop's plan is set with ownerApi.setShopPlan (billing-service).
export const signupReviewApi = {
  getPage: (token: string, query: SignupReviewPageQuery = {}) =>
    fetchParsed(Contracts.SignupReviewPageSchema, `/signups${toQueryString(query)}`, { token }),

  approve: (token: string, tenantId: string) =>
    fetchParsed(Contracts.SignupReviewSchema, `/signups/${tenantId}/approve`, { method: 'POST', token }),

  reject: (token: string, tenantId: string) =>
    fetchParsed(Contracts.SignupReviewSchema, `/signups/${tenantId}/reject`, { method: 'POST', token }),
};
