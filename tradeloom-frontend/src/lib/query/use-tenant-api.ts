'use client';

import { useAuth } from '@/contexts/AuthContext';

/**
 * What a moved screen's query hooks need (ui-rules.md → 10): the shop's id for the keys
 * (`tenantKey`) and `withToken`, which calls the API with the signed-in person's token, or
 * fails when they were signed out meanwhile (the query shows its error state)
 */
export function useTenantApi() {
  const { user, getToken } = useAuth();
  const tenantId = user?.tenantId ?? '';
  const withToken =
    <T,>(call: (token: string) => Promise<T>) =>
    () => {
      const token = getToken();
      if (!token) return Promise.reject(new Error('Not signed in'));
      return call(token);
    };
  return { tenantId, withToken };
}
