import type { ShopBilling } from '@/types';

// The billing banner over every dashboard screen (docs/design/billing.md § 5, § 7), for a
// shop's admins: a trial's days left, a failed payment, or a plan that ended. Pure, tested.

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BillingBanner {
  tone: 'info' | 'warning' | 'danger';
  // Message keys under `billingBanner` (src/i18n/messages), filled with `values`
  message: 'trial' | 'pastDue' | 'ended';
  action: 'choosePlan' | 'updatePayment';
  values: { plan: string; days: number };
}

/** The banner the shop's billing calls for now; null when nothing needs doing */
export function billingBanner(billing: ShopBilling, now: Date = new Date()): BillingBanner | null {
  if (billing.payments === 'off') return null;
  const plan = billing.plan.name;
  switch (billing.state) {
    case 'trialing': {
      // A trial with a card already paid (Stripe charges at its end): nothing to do
      if (billing.canChangePlan || !billing.trialEndsAt) return null;
      // Days left; 0 when it ends today
      const days = Math.max(0, Math.ceil((new Date(billing.trialEndsAt).getTime() - now.getTime()) / DAY_MS));
      return { tone: days <= 3 ? 'warning' : 'info', message: 'trial', action: 'choosePlan', values: { plan, days: days <= 1 ? 0 : days } };
    }
    case 'past_due':
      return { tone: 'warning', message: 'pastDue', action: 'updatePayment', values: { plan, days: 0 } };
    case 'ended':
      return { tone: 'danger', message: 'ended', action: 'choosePlan', values: { plan, days: 0 } };
    default:
      return null;
  }
}
