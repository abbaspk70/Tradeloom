import { BillingCurrencyValues, BillingIntervalValues, MAX_PLAN_CHAT_SERVICES } from '@tradeloom/contracts';
import { amountInput, parseAmount } from '@/lib/plan-prices';
import type {
  BillingCurrency,
  BillingInterval,
  OwnerPlan,
  PlanPriceInput,
  SavePlanData,
  TenantFeature,
} from '@/types';

// The Plans screen's form (docs/design/billing.md § 2): a plan's fields and its four prices
// as typed text, and back to what the API takes

export type PriceSlot = `${BillingCurrency}|${BillingInterval}`;

export const PRICE_SLOTS: { slot: PriceSlot; currency: BillingCurrency; interval: BillingInterval }[] =
  BillingCurrencyValues.flatMap((currency) =>
    BillingIntervalValues.map((interval) => ({ slot: `${currency}|${interval}` as PriceSlot, currency, interval })),
  );

export interface PlanForm {
  key: string;
  name: string;
  features: TenantFeature[];
  monthlyMessages: string;
  /** The chat's own services a shop may keep */
  chatServices: string;
  offered: boolean;
  prices: Record<PriceSlot, string>;
}

export function planFormFrom(plan: OwnerPlan | null): PlanForm {
  const prices = Object.fromEntries(PRICE_SLOTS.map(({ slot }) => [slot, ''])) as Record<PriceSlot, string>;
  for (const price of plan?.prices ?? []) prices[`${price.currency}|${price.interval}`] = amountInput(price.amount);
  return {
    key: plan?.key ?? '',
    name: plan?.name ?? '',
    features: plan ? [...plan.features] : ['chat'],
    monthlyMessages: String(plan?.monthlyMessages ?? 1000),
    chatServices: String(plan?.chatServices ?? 200),
    offered: plan?.offered ?? false,
    prices,
  };
}

export type PlanRequests =
  | { ok: true; plan: SavePlanData; prices: PlanPriceInput[] }
  | { ok: false; error: string };

/** The form as the API takes it; an existing price cannot be emptied (shops may pay it) */
export function planRequests(form: PlanForm, existing: OwnerPlan | null): PlanRequests {
  if (!form.name.trim()) return { ok: false, error: 'Give the plan a name' };
  const messages = Number(form.monthlyMessages);
  if (!/^\d+$/.test(form.monthlyMessages.trim()) || messages > 1_000_000) {
    return { ok: false, error: 'Chat messages a month: a whole number up to 1,000,000' };
  }
  const services = Number(form.chatServices);
  if (!/^\d+$/.test(form.chatServices.trim()) || services > MAX_PLAN_CHAT_SERVICES) {
    return { ok: false, error: `Chat services: a whole number up to ${MAX_PLAN_CHAT_SERVICES.toLocaleString('en-GB')}` };
  }
  const prices: PlanPriceInput[] = [];
  for (const { slot, currency, interval } of PRICE_SLOTS) {
    const text = form.prices[slot].trim();
    const had = existing?.prices.some((price) => price.currency === currency && price.interval === interval);
    if (!text) {
      if (had) return { ok: false, error: `The ${currency} ${interval} price cannot be removed, only changed` };
      continue;
    }
    const amount = parseAmount(text);
    if (amount === null) return { ok: false, error: `The ${currency} ${interval} price is not an amount` };
    prices.push({ currency, interval, amount });
  }
  if (prices.length === 0) return { ok: false, error: 'Give the plan at least one price' };
  return {
    ok: true,
    plan: {
      name: form.name.trim(),
      features: form.features,
      monthlyMessages: messages,
      chatServices: services,
      offered: form.offered,
    },
    prices,
  };
}

/** Whether saving changes what the shops on the plan have (features, messages or services) */
export function changesShops(existing: OwnerPlan, plan: SavePlanData): boolean {
  const before = new Set(existing.features);
  const after = plan.features ?? [];
  const sameFeatures = before.size === after.length && after.every((feature) => before.has(feature));
  return (
    !sameFeatures || existing.monthlyMessages !== plan.monthlyMessages || existing.chatServices !== plan.chatServices
  );
}

/** The keys with one plan moved up (-1) or down (+1) */
export function movedKeys(keys: readonly string[], index: number, step: -1 | 1): string[] {
  const target = index + step;
  if (target < 0 || target >= keys.length) return [...keys];
  const moved = [...keys];
  [moved[index], moved[target]] = [moved[target], moved[index]];
  return moved;
}
