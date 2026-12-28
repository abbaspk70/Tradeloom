import type Stripe from 'stripe';
import {
  decideSync,
  endsWithoutRenewal,
  itemOf,
  stateFromStripe,
  subscriptionIdOf,
} from './stripe-sync';

const event = (type: string, object: object) =>
  ({ id: 'evt_1', type, data: { object } }) as unknown as Stripe.Event;

describe('stripe-sync', () => {
  it('maps every Stripe status to a state, keeping the state while the first payment runs', () => {
    expect(stateFromStripe('active')).toBe('active');
    expect(stateFromStripe('trialing')).toBe('trialing');
    expect(stateFromStripe('past_due')).toBe('past_due');
    expect(stateFromStripe('unpaid')).toBe('past_due');
    expect(stateFromStripe('canceled')).toBe('ended');
    expect(stateFromStripe('incomplete_expired')).toBe('ended');
    expect(stateFromStripe('paused')).toBe('ended');
    expect(stateFromStripe('incomplete')).toBeNull();
  });

  it('finds the subscription of Checkout and subscription events, nothing else', () => {
    expect(
      subscriptionIdOf(
        event('checkout.session.completed', {
          mode: 'subscription',
          subscription: 'sub_1',
        }),
      ),
    ).toBe('sub_1');
    expect(
      subscriptionIdOf(
        event('checkout.session.completed', {
          mode: 'subscription',
          subscription: { id: 'sub_2' },
        }),
      ),
    ).toBe('sub_2');
    expect(
      subscriptionIdOf(
        event('checkout.session.completed', {
          mode: 'payment',
          subscription: null,
        }),
      ),
    ).toBeNull();
    expect(
      subscriptionIdOf(event('customer.subscription.deleted', { id: 'sub_3' })),
    ).toBe('sub_3');
    expect(subscriptionIdOf(event('invoice.paid', { id: 'in_1' }))).toBeNull();
  });

  it("reads the item's price and period end", () => {
    const subscription = {
      items: {
        data: [
          {
            id: 'si_1',
            price: { id: 'price_1' },
            current_period_end: 1_800_000_000,
          },
        ],
      },
    } as unknown as Stripe.Subscription;
    expect(itemOf(subscription)).toEqual({
      itemId: 'si_1',
      priceId: 'price_1',
      currentPeriodEnd: new Date(1_800_000_000_000),
    });
    expect(
      itemOf({ items: { data: [] } } as unknown as Stripe.Subscription),
    ).toBeNull();
  });

  it('counts a cancel by date (the portal) as ending, like cancel at period end', () => {
    expect(
      endsWithoutRenewal({ cancel_at_period_end: false, cancel_at: null }),
    ).toBe(false);
    expect(
      endsWithoutRenewal({ cancel_at_period_end: true, cancel_at: null }),
    ).toBe(true);
    expect(
      endsWithoutRenewal({
        cancel_at_period_end: false,
        cancel_at: 1_830_007_220,
      }),
    ).toBe(true);
  });

  describe('decideSync', () => {
    const row = {
      state: 'active' as const,
      stripeCustomerId: 'cus_1',
      stripeSubscriptionId: 'sub_1',
    };
    const sub = (
      id: string,
      status: Stripe.Subscription.Status = 'active',
    ) => ({
      id,
      status,
      customer: 'cus_1',
    });

    it("applies the shop's own subscription, and its first", () => {
      expect(decideSync(row, sub('sub_1'))).toBe('apply');
      expect(
        decideSync({ ...row, stripeSubscriptionId: null }, sub('sub_9')),
      ).toBe('apply');
    });

    it('never applies another customer', () => {
      expect(decideSync(row, { ...sub('sub_1'), customer: 'cus_other' })).toBe(
        'customer_mismatch',
      );
      expect(decideSync({ ...row, stripeCustomerId: null }, sub('sub_1'))).toBe(
        'customer_mismatch',
      );
    });

    it('ignores an older subscription that ended, applies a new one after the last ended', () => {
      expect(decideSync(row, sub('sub_old', 'canceled'))).toBe('ignore_old');
      expect(decideSync({ ...row, state: 'ended' }, sub('sub_2'))).toBe(
        'apply',
      );
    });

    it('refuses a second running subscription', () => {
      expect(decideSync(row, sub('sub_2'))).toBe('second_subscription');
    });
  });
});
