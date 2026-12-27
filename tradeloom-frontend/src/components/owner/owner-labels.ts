import { SUBSCRIPTION_STATE_LABELS, TENANT_FEATURE_LABELS } from '@tradeloom/contracts';
import type { BillingCurrency, BillingInterval, PlanPrice } from '@tradeloom/contracts';
import type { ShopDeal, ShopPlan } from '@/types';
import { amountInput, formatAmount, parseAmount } from '@/lib/plan-prices';

/** "Chat Pro" and its state ("Free"); "No plan yet" before billing-service made one */
export function shopPlanText(plan: ShopPlan | null): { name: string; state: string; deal: string } {
  if (!plan) return { name: 'No plan yet', state: '', deal: '' };
  return { name: plan.name, state: SUBSCRIPTION_STATE_LABELS[plan.state], deal: dealText(plan.deal) };
}

/** "Own deal: 2,000 messages · Chat, Catalog · Partner shop"; '' without one */
export function dealText(deal: ShopDeal | null): string {
  if (!deal) return '';
  const parts = [
    deal.messages !== null && `${deal.messages.toLocaleString('en-GB')} messages`,
    deal.features.length > 0 && deal.features.map((feature) => TENANT_FEATURE_LABELS[feature]).join(', '),
    ...deal.prices.map((price) => `${formatAmount(price.amount, price.currency)} a ${price.interval}`),
    deal.note,
  ].filter(Boolean);
  return `Own deal: ${parts.join(' · ')}`;
}

/** The own price fields, in the Plans screen's order */
export const PRICE_SLOTS: readonly { currency: BillingCurrency; interval: BillingInterval }[] = [
  { currency: 'SEK', interval: 'month' },
  { currency: 'SEK', interval: 'year' },
  { currency: 'EUR', interval: 'month' },
  { currency: 'EUR', interval: 'year' },
];

export const slotKey = (slot: { currency: BillingCurrency; interval: BillingInterval }) =>
  `${slot.currency}|${slot.interval}`;

/** The deal's own prices as the fields show them ("99", "9.50"); blank: the plan's */
export function priceInputs(prices: readonly PlanPrice[]): Record<string, string> {
  return Object.fromEntries(prices.map((price) => [slotKey(price), amountInput(price.amount)]));
}

/** The filled-in price fields as own prices; null when one is not an amount */
export function ownPricesFromInputs(inputs: Record<string, string>): PlanPrice[] | null {
  const prices: PlanPrice[] = [];
  for (const slot of PRICE_SLOTS) {
    const text = inputs[slotKey(slot)]?.trim() ?? '';
    if (text === '') continue;
    const amount = parseAmount(text);
    if (amount === null || amount <= 0) return null;
    prices.push({ ...slot, amount });
  }
  return prices;
}

/** The modal's fields as the deal sent: blank messages, no own features and no own prices are the plan's; nothing set is no deal */
export function dealFromForm(form: {
  messages: string;
  ownFeatures: boolean;
  features: ShopDeal['features'];
  note: string;
  prices: PlanPrice[];
}): ShopDeal | null {
  const messages = form.messages.trim() === '' ? null : Number(form.messages);
  const features = form.ownFeatures ? form.features : [];
  const note = form.note.trim() || null;
  if (messages === null && features.length === 0 && note === null && form.prices.length === 0) return null;
  return { messages, features, note, prices: form.prices };
}

/** "412 of 5,000", or "No chat" for a shop without it */
export function chatMessagesText(messages: number, allowance: number | null): string {
  if (allowance === null) return messages > 0 ? `${messages.toLocaleString('en-GB')} (no chat now)` : 'No chat';
  return `${messages.toLocaleString('en-GB')} of ${allowance.toLocaleString('en-GB')}`;
}

/** "Today", "Yesterday", "5 days ago", then the date; "Never" without a sign-in */
export function lastActiveText(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'Never';
  const at = new Date(iso);
  const days = Math.floor((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

const startOfDay = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
