import { describe, expect, it } from 'vitest';
import type { ShopBilling } from '@/types';
import { billingBanner } from './billing-banner';

const now = new Date('2027-01-10T12:00:00Z');
const trial: ShopBilling = {
  payments: 'test',
  plan: { key: 'chat', name: 'Chat' },
  state: 'trialing',
  price: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  trialEndsAt: '2027-01-20T12:00:00.000Z',
  currency: 'SEK',
  canCheckout: true,
  canChangePlan: false,
  canManage: false,
  plans: [],
  pack: { messages: 1000, amount: 14900 },
  canBuyPack: true,
  packMessagesThisMonth: 0,
};

describe('billingBanner', () => {
  it("counts a trial's days left, a warning from 3 days", () => {
    expect(billingBanner(trial, now)).toEqual({
      tone: 'info',
      text: 'Your free trial of Chat ends in 10 days. Choose a plan to keep it.',
      action: 'Choose a plan',
    });
    expect(billingBanner({ ...trial, trialEndsAt: '2027-01-13T11:00:00.000Z' }, now)?.tone).toBe('warning');
    expect(billingBanner({ ...trial, trialEndsAt: '2027-01-10T20:00:00.000Z' }, now)?.text).toContain('ends today');
  });

  it('says nothing for a trial already paid with a card, a paying or free shop, or with payments off', () => {
    expect(billingBanner({ ...trial, canChangePlan: true, canCheckout: false }, now)).toBeNull();
    expect(billingBanner({ ...trial, state: 'active' }, now)).toBeNull();
    expect(billingBanner({ ...trial, state: 'free' }, now)).toBeNull();
    expect(billingBanner({ ...trial, payments: 'off' }, now)).toBeNull();
  });

  it('asks for a new card after a failed payment and for a plan after the end', () => {
    expect(billingBanner({ ...trial, state: 'past_due' }, now)).toMatchObject({
      tone: 'warning',
      action: 'Update payment',
    });
    expect(billingBanner({ ...trial, state: 'ended' }, now)).toEqual({
      tone: 'danger',
      text: 'Your Chat plan has ended. Choose a plan to use Tradeloom again.',
      action: 'Choose a plan',
    });
  });
});
