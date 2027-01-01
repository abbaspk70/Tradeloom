import { DemoInterestSchema, DemoLinkSecretSchema } from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';
import type { BillingCurrency, DemoInterestData, OfferedPlan } from '@/types';

// A demo's page (docs/design/go-to-market.md → M3b): the link's secret from the address's
// fragment, the lowest monthly price after the free months, and the I want this form

/** The secret in `#…`, or null when the address has none (or a broken one) */
export function secretFromHash(hash: string): string | null {
  const secret = hash.replace(/^#/, '');
  return DemoLinkSecretSchema.safeParse(secret).success ? secret : null;
}

/** The free months the page offers (decided 2027-01-01) */
export const FREE_MONTHS = 3;

/** The cheapest offered plan's monthly price in this currency, or null when none has one */
export function lowestMonthly(plans: readonly OfferedPlan[], currency: BillingCurrency): { plan: string; amount: number } | null {
  let lowest: { plan: string; amount: number } | null = null;
  for (const plan of plans) {
    const price = plan.prices.find((p) => p.currency === currency && p.interval === 'month');
    if (price && (!lowest || price.amount < lowest.amount)) lowest = { plan: plan.name, amount: price.amount };
  }
  return lowest;
}

const interestFields = z.object({ name: z.string(), email: z.string(), phone: z.string(), message: z.string() });
export type InterestForm = z.infer<typeof interestFields>;
export const EMPTY_INTEREST: InterestForm = { name: '', email: '', phone: '', message: '' };

export function toInterestRequest(secret: string, form: InterestForm): DemoInterestData {
  return {
    secret,
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim() || null,
    message: form.message.trim() || null,
  };
}

/** The form checked by the contract the gateway checks, the secret added */
export const interestFormSchema = (secret: string) => withContract(interestFields, DemoInterestSchema, (form) => toInterestRequest(secret, form));
