import type { ShopBilling } from '@/types';

// The billing banner over every dashboard screen (docs/design/billing.md § 5, § 7), for a
// shop's admins: a trial's days left, a failed payment, or a plan that ended. Pure, tested.

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BillingBanner {
  tone: 'info' | 'warning' | 'danger';
  text: string;
  action: string;
}

/** The banner the shop's billing calls for now; null when nothing needs doing */
export function billingBanner(billing: ShopBilling, now: Date = new Date()): BillingBanner | null {
  if (billing.payments === 'off') return null;
  switch (billing.state) {
    case 'trialing': {
      // A trial with a card already paid (Stripe charges at its end): nothing to do
      if (billing.canChangePlan || !billing.trialEndsAt) return null;
      const days = Math.ceil((new Date(billing.trialEndsAt).getTime() - now.getTime()) / DAY_MS);
      const left = days <= 1 ? 'ends today' : `ends in ${days} days`;
      return {
        tone: days <= 3 ? 'warning' : 'info',
        text: `Your free trial of ${billing.plan.name} ${left}. Choose a plan to keep it.`,
        action: 'Choose a plan',
      };
    }
    case 'past_due':
      return {
        tone: 'warning',
        text: 'Your last payment failed. Update your card to keep your plan.',
        action: 'Update payment',
      };
    case 'ended':
      return {
        tone: 'danger',
        text: `Your ${billing.plan.name} plan has ended. Choose a plan to use Tradeloom again.`,
        action: 'Choose a plan',
      };
    default:
      return null;
  }
}
