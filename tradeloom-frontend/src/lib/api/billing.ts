import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { ChangePaidPlanData, StartCheckoutData } from '@/types';

// Settings → Billing (docs/design/billing.md § 6, § 7): the shop's admins
export const billingApi = {
  get: (token: string) => fetchParsed(Contracts.ShopBillingSchema, '/billing', { token }),

  /** Stripe Checkout's address for the plan; what was paid arrives through Stripe */
  startCheckout: (token: string, data: StartCheckoutData) =>
    fetchParsed(Contracts.BillingRedirectSchema, '/billing/checkout', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  /** Stripe's portal: card, invoices, cancel */
  openPortal: (token: string) =>
    fetchParsed(Contracts.BillingRedirectSchema, '/billing/portal', { method: 'POST', token }),

  /** Stripe Checkout for one pack of extra chat messages this month */
  buyPack: (token: string) =>
    fetchParsed(Contracts.BillingRedirectSchema, '/billing/pack', { method: 'POST', token }),

  /** Another plan or interval for a paying shop; Stripe invoices the prorated difference at once */
  changePlan: (token: string, data: ChangePaidPlanData) =>
    fetchParsed(Contracts.ShopBillingSchema, '/billing/plan', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),
};
