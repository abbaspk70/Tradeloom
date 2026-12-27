import type { BillingCurrency, PlanPrice, SubscriptionState } from '@tradeloom/contracts';
import { formatAmount } from '@/lib/plan-prices';

// The owner's Billing screen (docs/design/billing.md § 1, B6c): amounts are minor units

/** "2026-12" → "December 2026" */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "495 kr a month"; "Not paid yet" without a price */
export function paysText(price: PlanPrice | null): string {
  if (!price) return 'Not paid yet';
  return `${formatAmount(price.amount, price.currency)} a ${price.interval}`;
}

type IncomeLine = { currency: BillingCurrency; plans: number; packs: number; refunded: number; tax: number };

/** A month's income kept, excl. VAT: what was paid, less refunds, less the VAT left in it (tax is net of refunds) */
export const keptExcludingVat = (line: IncomeLine) => line.plans + line.packs - line.refunded - line.tax;

/** Each currency's income summed over the months shown, refunds taken off, VAT included and excluded */
export function incomeTotals(
  income: readonly IncomeLine[],
): { currency: BillingCurrency; paid: number; excludingVat: number }[] {
  const totals = new Map<BillingCurrency, { paid: number; tax: number }>();
  for (const line of income) {
    const total = totals.get(line.currency) ?? { paid: 0, tax: 0 };
    total.paid += line.plans + line.packs - line.refunded;
    total.tax += line.tax;
    totals.set(line.currency, total);
  }
  return [...totals].map(([currency, { paid, tax }]) => ({ currency, paid, excludingVat: paid - tax }));
}

/** How a paying shop stands: "Paying", "Payment failed", "Trial until 5 Jan 2027, then paying"; and a cancellation */
export function payingStateText(shop: {
  state: SubscriptionState;
  trialEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}): string {
  const base =
    shop.state === 'past_due'
      ? 'Payment failed'
      : shop.state === 'trialing'
        ? `Trial${shop.trialEndsAt ? ` until ${dateText(shop.trialEndsAt)}` : ''}, then paying`
        : 'Paying';
  if (!shop.cancelAtPeriodEnd) return base;
  return `${base} · cancelled${shop.currentPeriodEnd ? `, ends ${dateText(shop.currentPeriodEnd)}` : ''}`;
}

/** "5 Jan 2027" */
export const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
