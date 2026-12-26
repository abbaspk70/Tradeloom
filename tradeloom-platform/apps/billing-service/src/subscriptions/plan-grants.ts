import type { SubscriptionState } from '@app/shared';

// The states in which a shop holds its plan's features and allowance (docs/design/billing.md
// § 5): every state but `ended`. A pending shop holds them too (nobody can sign in yet), so
// approval needs no second write and the Signups screen shows what it will get.
export const HOLDING_STATES = [
  'pending',
  'trialing',
  'active',
  'past_due',
  'free',
] as const satisfies readonly SubscriptionState[];

export const holdsPlan = (state: SubscriptionState) =>
  (HOLDING_STATES as readonly SubscriptionState[]).includes(state);
