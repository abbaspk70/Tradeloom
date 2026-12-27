import type { BillingCurrency, BillingInterval, PlanPrice, ShopBilling } from '@/types';
import { formatAmount } from '@/lib/plan-prices';

// Settings → Billing's words (docs/design/billing.md § 5, § 7); pure, tested

/** 2027-01-27T… → "27 Jan 2027" (the date Stripe gave, in UTC so it never shifts a day) */
export function billingDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** One line under the plan's name: what the shop pays and what happens next */
export function billingStatus(billing: ShopBilling): string {
  const until = billing.currentPeriodEnd ? billingDate(billing.currentPeriodEnd) : null;
  const trialEnd = billing.trialEndsAt ? billingDate(billing.trialEndsAt) : null;
  const paying = billing.price
    ? `${formatAmount(billing.price.amount, billing.price.currency)} a ${billing.price.interval} excl. VAT`
    : 'Paying';
  switch (billing.state) {
    case 'pending':
      return 'Waiting for approval';
    case 'free':
      return 'Free, given by Tradeloom';
    case 'trialing':
      // With a card the trial turns paid at its end; without one it ends
      if (billing.canChangePlan) return trialEnd ? `Trial until ${trialEnd}, then ${paying}` : 'Trial';
      return trialEnd ? `Free trial until ${trialEnd}: choose a plan to keep it` : 'Free trial';
    case 'active':
      if (!until) return paying;
      return billing.cancelAtPeriodEnd ? `${paying} · ends on ${until}` : `${paying} · renews on ${until}`;
    case 'past_due':
      return 'The last payment failed: update your card under Manage billing';
    case 'ended':
      return 'Ended: choose a plan to use Tradeloom again';
  }
}

/** The pack on offer: "1,000 extra chat messages for 149 kr excl. VAT" */
export function packOffer(billing: ShopBilling): string {
  const { messages, amount } = billing.pack;
  return `${messages.toLocaleString('en-GB')} extra chat messages for ${formatAmount(amount, billing.currency)} excl. VAT`;
}

/** This month's extra messages, or null before any are bought */
export function packsBought(billing: ShopBilling): string | null {
  const bought = billing.packMessagesThisMonth;
  return bought > 0 ? `${bought.toLocaleString('en-GB')} extra messages bought this month` : null;
}

/** The plan and interval the shop pays now, which Change plan does not offer again */
export function isCurrentChoice(billing: ShopBilling, planKey: string, interval: BillingInterval): boolean {
  return billing.canChangePlan && billing.plan.key === planKey && billing.price?.interval === interval;
}

const MONTH_WORDS = ['', 'one month', 'two months', 'three months', 'four months', 'five months', 'six months'];

/** What a year saves against 12 monthly payments in the currency; null without both prices or no saving */
export function yearlySaving(
  prices: readonly PlanPrice[],
  currency: BillingCurrency,
): { amount: number; months: number | null } | null {
  const month = prices.find((p) => p.currency === currency && p.interval === 'month')?.amount;
  const year = prices.find((p) => p.currency === currency && p.interval === 'year')?.amount;
  if (!month || !year || year >= month * 12) return null;
  const free = (month * 12 - year) / month;
  return { amount: month * 12 - year, months: Number.isInteger(free) ? free : null };
}

/** The toggle: "Yearly (two months free)" only when every plan shown saves the same whole months */
export function yearlyLabel(plans: readonly { prices: readonly PlanPrice[] }[], currency: BillingCurrency): string {
  const months = new Set(plans.map((plan) => yearlySaving(plan.prices, currency)?.months ?? null));
  const [only] = [...months];
  return months.size === 1 && only !== null && only < MONTH_WORDS.length ? `Yearly (${MONTH_WORDS[only]} free)` : 'Yearly';
}

/** Under a plan's yearly price: "Save 990 kr a year", null without a saving */
export function yearlySavingText(prices: readonly PlanPrice[], currency: BillingCurrency): string | null {
  const saving = yearlySaving(prices, currency);
  return saving ? `Save ${formatAmount(saving.amount, currency)} a year` : null;
}
