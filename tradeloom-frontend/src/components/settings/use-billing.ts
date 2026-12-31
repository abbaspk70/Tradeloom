'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { billingApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import type { ChangePaidPlanData, ShopBilling } from '@/types';
import { afterStripe, type StripeReturn } from './billing-text';

// Settings → Billing's reads and changes (ui-rules.md → 10)

const BILLING = 'billing';
/** After Stripe's page, its webhook confirms the payment a few seconds later */
const CONFIRM_POLL_MS = 2_000;

/**
 * The shop's billing; after Stripe's page (`from`) it reads again every 2 s until the payment
 * has arrived or CONFIRM_READS reads have passed. `reads` counts the answers so far.
 */
export function useBilling(from: StripeReturn | null) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  const queryKey = tenantKey(tenantId, BILLING);
  const query = useQuery({
    queryKey,
    queryFn: withToken<ShopBilling>(billingApi.get),
    enabled: !!tenantId,
    refetchInterval: (current) => {
      const data = current.state.data;
      return from && data && afterStripe(data, from, current.state.dataUpdateCount) === 'confirming' ? CONFIRM_POLL_MS : false;
    },
  });
  const reads = queryClient.getQueryState(queryKey)?.dataUpdateCount ?? 0;
  return { ...query, reads };
}

/** Change plan (a paying shop): the answer is the billing after the change */
export function useChangePlan() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: ChangePaidPlanData) => withToken((token) => billingApi.changePlan(token, data))(),
    onSuccess: (billing: ShopBilling) => queryClient.setQueryData(tenantKey(tenantId, BILLING), billing),
  });
}
