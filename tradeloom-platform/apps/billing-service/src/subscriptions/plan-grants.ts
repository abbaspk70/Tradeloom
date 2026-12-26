import type { SubscriptionState, TenantFeature } from '@app/shared';

// What a shop's state gives it (docs/design/billing.md § 5). Every state but `ended` holds
// the plan's features. A pending shop holds them too (nobody can sign in yet), so approval
// needs no second write and the Signups screen shows what it will get. A trial gets the
// trial's messages (BillingSettings.trialMessages) instead of the plan's.
export const HOLDING_STATES = [
  'pending',
  'trialing',
  'active',
  'past_due',
  'free',
] as const satisfies readonly SubscriptionState[];

export const holdsPlan = (state: SubscriptionState) =>
  (HOLDING_STATES as readonly SubscriptionState[]).includes(state);

/** Holding states whose allowance is the plan's monthly messages */
export const PLAN_MESSAGE_STATES = HOLDING_STATES.filter(
  (state) => state !== 'trialing',
);

export interface Grants {
  features: TenantFeature[];
  chatMessages: number;
}

/** The shop's features and monthly allowance in this state */
export function grantsFor(
  state: SubscriptionState,
  plan: { features: TenantFeature[]; monthlyMessages: number },
  trialMessages: number,
): Grants {
  if (!holdsPlan(state)) return { features: [], chatMessages: 0 };
  return {
    features: plan.features,
    chatMessages: state === 'trialing' ? trialMessages : plan.monthlyMessages,
  };
}
