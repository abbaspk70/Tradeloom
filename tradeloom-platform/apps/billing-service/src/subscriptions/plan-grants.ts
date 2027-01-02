import type { SubscriptionState, TenantFeature } from '@app/shared';

// What a shop's state gives it (docs/design/billing.md § 5). Every state but `ended` holds
// the plan's features. A pending shop holds them too (nobody can sign in yet), so approval
// needs no second write and the Signups screen shows what it will get. A trial gets the
// trial's messages (BillingSettings.trialMessages) instead of the plan's. A shop's own
// deal (B6a) replaces the plan's messages (also in a trial) and, when it names any, its
// features. An ended shop keeps only its chat's contact form, when its plan had the chat.
export const HOLDING_STATES = [
  'pending',
  'trialing',
  'active',
  'past_due',
  'free',
] as const satisfies readonly SubscriptionState[];

/** States with a Stripe subscription running: the shops that pay, or will at a trial's end */
export const PAYING_STATES: SubscriptionState[] = [
  'trialing',
  'active',
  'past_due',
];

export const holdsPlan = (state: SubscriptionState) =>
  (HOLDING_STATES as readonly SubscriptionState[]).includes(state);

export interface Grants {
  features: TenantFeature[];
  chatMessages: number;
  /** The chat's own services it may keep: always the plan's (an ended shop keeps its list) */
  chatServices: number;
  /** Ended with the chat in its plan: the website's chat takes contact requests only */
  chatContactOnly: boolean;
}

/** The subscription's state and own deal, as grants need them */
export interface GrantSubject {
  state: SubscriptionState;
  dealMessages: number | null;
  dealFeatures: TenantFeature[];
}

/** What of a plan its grants need */
export interface GrantPlan {
  features: TenantFeature[];
  monthlyMessages: number;
  chatServices: number;
}

/** The shop's features and monthly allowance in its state, with its own deal */
export function grantsFor(
  subject: GrantSubject,
  plan: GrantPlan,
  trialMessages: number,
): Grants {
  const features =
    subject.dealFeatures.length > 0 ? subject.dealFeatures : plan.features;
  if (!holdsPlan(subject.state)) {
    return {
      features: [],
      chatMessages: 0,
      chatServices: plan.chatServices,
      chatContactOnly: features.includes('chat'),
    };
  }
  const planMessages =
    subject.state === 'trialing' ? trialMessages : plan.monthlyMessages;
  return {
    features,
    chatMessages: subject.dealMessages ?? planMessages,
    chatServices: plan.chatServices,
    chatContactOnly: false,
  };
}
