import { SUBSCRIPTION_STATE_LABELS } from '@tradeloom/contracts';
import type { ShopPlan } from '@/types';

/** "Chat Pro" and its state ("Free"); "No plan yet" before billing-service made one */
export function shopPlanText(plan: ShopPlan | null): { name: string; state: string } {
  if (!plan) return { name: 'No plan yet', state: '' };
  return { name: plan.name, state: SUBSCRIPTION_STATE_LABELS[plan.state] };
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
