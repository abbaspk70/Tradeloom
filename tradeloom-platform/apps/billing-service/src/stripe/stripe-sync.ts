import type Stripe from 'stripe';
import type { SubscriptionState } from '@app/shared';

// Pure helpers: what a Stripe subscription or webhook event means for a shop's
// Subscription (docs/design/billing.md § 5, § 6). Stripe is the truth for what was paid.

/**
 * Our state for a Stripe subscription status; null keeps the shop's state (`incomplete`:
 * the first payment is not done yet, Checkout still decides).
 */
export function stateFromStripe(
  status: Stripe.Subscription.Status,
): SubscriptionState | null {
  switch (status) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trialing';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    case 'canceled':
    case 'incomplete_expired':
    case 'paused':
      return 'ended';
    default:
      return null;
  }
}

/** A status after which the subscription never pays again */
export const isFinished = (status: Stripe.Subscription.Status) =>
  stateFromStripe(status) === 'ended';

/** The subscription a webhook event is about; null for events that change nothing here */
export function subscriptionIdOf(event: Stripe.Event): string | null {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      if (session.mode !== 'subscription') return null;
      return idOf(session.subscription);
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      return event.data.object.id;
    default:
      return null;
  }
}

/** An expandable Stripe field's id */
export function idOf(value: string | { id: string } | null): string | null {
  if (value === null) return null;
  return typeof value === 'string' ? value : value.id;
}

/** The subscription's one item: its Stripe price and the period it is paid for */
export function itemOf(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  if (!item) return null;
  return {
    itemId: item.id,
    priceId: item.price.id,
    currentPeriodEnd: new Date(item.current_period_end * 1000),
  };
}

/**
 * Whether the subscription stops instead of renewing. Stripe's customer portal cancels by
 * setting `cancel_at` (the period's end) and leaves `cancel_at_period_end` false, so both
 * mean the same here.
 */
export const endsWithoutRenewal = (
  subscription: Pick<Stripe.Subscription, 'cancel_at_period_end' | 'cancel_at'>,
) => subscription.cancel_at_period_end || subscription.cancel_at !== null;

/** What the shop's row says before a Stripe subscription is applied to it */
export interface PaidRow {
  state: SubscriptionState;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export type SyncDecision =
  /** Write it: the shop's subscription, or a new one after the last ended */
  | 'apply'
  /** An older subscription of the shop (e.g. its late `deleted` event): nothing to do */
  | 'ignore_old'
  /** A second paying subscription while one is running: never applied, refund by hand */
  | 'second_subscription'
  /** Not this shop's Stripe customer (its metadata names another shop): never applied */
  | 'customer_mismatch';

export function decideSync(
  row: PaidRow,
  subscription: Pick<Stripe.Subscription, 'id' | 'customer' | 'status'>,
): SyncDecision {
  if (idOf(subscription.customer) !== row.stripeCustomerId) {
    return 'customer_mismatch';
  }
  if (
    row.stripeSubscriptionId === null ||
    row.stripeSubscriptionId === subscription.id
  ) {
    return 'apply';
  }
  if (isFinished(subscription.status)) return 'ignore_old';
  return row.state === 'ended' ? 'apply' : 'second_subscription';
}
