import type { BillingCurrency, BillingInterval, PlanPrice } from '@tradeloom/contracts';

// Plan prices are stored in minor units (öre, cents), excl. VAT (docs/design/billing.md § 2)

const SYMBOLS: Record<BillingCurrency, { before: string; after: string }> = {
  SEK: { before: '', after: ' kr' },
  EUR: { before: '€', after: '' },
};

/** 49500 SEK → "495 kr", 4550 EUR → "€45.50"; in a locale's numbers (sv-SE: "1 995 kr") */
export function formatAmount(amount: number, currency: BillingCurrency, locale = 'en-GB'): string {
  const whole = amount % 100 === 0;
  const number = (amount / 100).toLocaleString(locale, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${SYMBOLS[currency].before}${number}${SYMBOLS[currency].after}`;
}

/** "495 kr a month" for the plan's price in this currency and interval, null without one */
export function priceText(
  prices: readonly PlanPrice[],
  currency: BillingCurrency,
  interval: BillingInterval,
): string | null {
  const price = prices.find((p) => p.currency === currency && p.interval === interval);
  if (!price) return null;
  return `${formatAmount(price.amount, currency)} a ${interval}`;
}

/** What the owner types ("495", "45,50", "1 995") in minor units; null when it is not an amount */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[\s ]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/** Minor units as the owner edits them: "495", "45.50" */
export function amountInput(amount: number): string {
  return amount % 100 === 0 ? String(amount / 100) : (amount / 100).toFixed(2);
}
