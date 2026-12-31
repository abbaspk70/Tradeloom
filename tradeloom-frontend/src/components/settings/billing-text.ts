import type { BillingCurrency, BillingInterval, PlanPrice, ShopBilling } from '@/types';
import { formatAmount } from '@/lib/plan-prices';

// Settings → Billing's words as message keys and formatted values (settings.billing.*;
// docs/design/billing.md § 5, § 7); pure, tested

/** 2027-01-27T… → "27 Jan 2027" / "27 jan. 2027" (the date Stripe gave, in UTC so it never shifts a day) */
export function billingDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** The price an amount is paid at: an amount and month or year, or null when it pays without one */
export type BillingPaying = { amount: string; interval: BillingInterval } | null;

/**
 * One line under the plan's name: what the shop pays and what happens next, as the
 * message settings.billing.status.<key> with its dates and price
 */
export type BillingStatus =
  | { key: 'pending' | 'free' | 'trial' | 'freeTrial' | 'pastDue' | 'ended' }
  | { key: 'trialThenPaying' | 'activeEnds' | 'activeRenews'; date: string; paying: BillingPaying }
  | { key: 'freeTrialUntil'; date: string }
  | { key: 'active'; paying: BillingPaying };

export function billingStatus(billing: ShopBilling, locale: string): BillingStatus {
  const until = billing.currentPeriodEnd ? billingDate(billing.currentPeriodEnd, locale) : null;
  const trialEnd = billing.trialEndsAt ? billingDate(billing.trialEndsAt, locale) : null;
  const paying: BillingPaying = billing.price
    ? { amount: formatAmount(billing.price.amount, billing.price.currency, locale), interval: billing.price.interval }
    : null;
  switch (billing.state) {
    case 'pending':
      return { key: 'pending' };
    case 'free':
      return { key: 'free' };
    case 'trialing':
      // With a card the trial turns paid at its end; without one it ends
      if (billing.canChangePlan) return trialEnd ? { key: 'trialThenPaying', date: trialEnd, paying } : { key: 'trial' };
      return trialEnd ? { key: 'freeTrialUntil', date: trialEnd } : { key: 'freeTrial' };
    case 'active':
      if (!until) return { key: 'active', paying };
      return { key: billing.cancelAtPeriodEnd ? 'activeEnds' : 'activeRenews', date: until, paying };
    case 'past_due':
      return { key: 'pastDue' };
    case 'ended':
      return { key: 'ended' };
  }
}

/** The pack on offer: its messages and price, written for the reader */
export function packOffer(billing: ShopBilling, locale: string): { messages: string; amount: string } {
  const { messages, amount } = billing.pack;
  return { messages: messages.toLocaleString(locale), amount: formatAmount(amount, billing.currency, locale) };
}

/** This month's extra messages, or null before any are bought */
export function packsBought(billing: ShopBilling, locale: string): string | null {
  const bought = billing.packMessagesThisMonth;
  return bought > 0 ? bought.toLocaleString(locale) : null;
}

/** The plan and interval the shop pays now, which Change plan does not offer again */
export function isCurrentChoice(billing: ShopBilling, planKey: string, interval: BillingInterval): boolean {
  return billing.canChangePlan && billing.plan.key === planKey && billing.price?.interval === interval;
}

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

/** The toggle says "Yearly (two months free)" only when every plan shown saves the same whole months: those months, else null */
export function yearlyFreeMonths(plans: readonly { prices: readonly PlanPrice[] }[], currency: BillingCurrency): number | null {
  const months = new Set(plans.map((plan) => yearlySaving(plan.prices, currency)?.months ?? null));
  const [only] = [...months];
  return months.size === 1 && only !== null ? only : null;
}

/** Under a plan's yearly price, "Save 990 kr a year": the amount saved, null without a saving */
export function yearlySavingAmount(prices: readonly PlanPrice[], currency: BillingCurrency, locale: string): string | null {
  const saving = yearlySaving(prices, currency);
  return saving ? formatAmount(saving.amount, currency, locale) : null;
}

/** A plan's price in this currency and interval, written for the reader; null without one */
export function planAmount(
  prices: readonly PlanPrice[],
  currency: BillingCurrency,
  interval: BillingInterval,
  locale: string,
): string | null {
  const price = prices.find((p) => p.currency === currency && p.interval === interval);
  return price ? formatAmount(price.amount, currency, locale) : null;
}

/** What Stripe sent the admin back from: a plan's Checkout or a pack's */
export type StripeReturn = 'checkout' | 'pack';
export type StripeReturnState = 'confirming' | 'confirmed' | 'notConfirmed';
/** How many times the tab reads billing again before it says the payment has not arrived yet */
export const CONFIRM_READS = 10;

/**
 * After Stripe's page: whether the payment has arrived (Stripe's webhook marks it paid a few
 * seconds later; a pack has arrived once this month has extra messages), else whether the
 * tab is still waiting after `reads` reads
 */
export function afterStripe(billing: Pick<ShopBilling, 'canChangePlan' | 'packMessagesThisMonth'>, from: StripeReturn, reads: number): StripeReturnState {
  const arrived = from === 'pack' ? billing.packMessagesThisMonth > 0 : billing.canChangePlan;
  if (arrived) return 'confirmed';
  return reads > CONFIRM_READS ? 'notConfirmed' : 'confirming';
}
