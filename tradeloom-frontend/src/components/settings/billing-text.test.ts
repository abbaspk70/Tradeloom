import { describe, expect, it } from 'vitest';
import type { ShopBilling } from '@/types';
import { billingDate, billingStatus, isCurrentChoice } from './billing-text';

const base: ShopBilling = {
  payments: 'test',
  plan: { key: 'chat', name: 'Chat' },
  state: 'free',
  price: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  trialEndsAt: null,
  currency: 'SEK',
  canCheckout: true,
  canChangePlan: false,
  canManage: false,
  plans: [],
};
const paying: ShopBilling = {
  ...base,
  state: 'active',
  price: { currency: 'SEK', interval: 'month', amount: 49500 },
  currentPeriodEnd: '2027-01-27T00:00:00.000Z',
  canCheckout: false,
  canChangePlan: true,
  canManage: true,
};

describe('billingStatus', () => {
  it('says what a paying shop pays and when it renews or ends', () => {
    expect(billingStatus(paying)).toBe('495 kr a month excl. VAT · renews on 27 Jan 2027');
    expect(billingStatus({ ...paying, cancelAtPeriodEnd: true })).toBe(
      '495 kr a month excl. VAT · ends on 27 Jan 2027',
    );
  });

  it('names every other state', () => {
    expect(billingStatus(base)).toBe('Free, given by Tradeloom');
    expect(billingStatus({ ...base, state: 'pending' })).toBe('Waiting for approval');
    expect(billingStatus({ ...base, state: 'past_due' })).toMatch(/update your card/);
    expect(billingStatus({ ...base, state: 'ended' })).toMatch(/^Ended/);
  });

  it('says whether a trial ends or turns paid', () => {
    const trial = { ...base, state: 'trialing' as const, trialEndsAt: '2027-01-10T00:00:00.000Z' };
    expect(billingStatus(trial)).toBe('Free trial until 10 Jan 2027: choose a plan to keep it');
    expect(billingStatus({ ...paying, state: 'trialing', trialEndsAt: trial.trialEndsAt })).toBe(
      'Trial until 10 Jan 2027, then 495 kr a month excl. VAT',
    );
  });
});

describe('billingDate', () => {
  it('keeps the UTC day', () => {
    expect(billingDate('2027-01-27T23:30:00.000Z')).toBe('27 Jan 2027');
  });
});

describe('isCurrentChoice', () => {
  it('is the plan and interval paid now, only while paying', () => {
    expect(isCurrentChoice(paying, 'chat', 'month')).toBe(true);
    expect(isCurrentChoice(paying, 'chat', 'year')).toBe(false);
    expect(isCurrentChoice(paying, 'tradeloom', 'month')).toBe(false);
    expect(isCurrentChoice(base, 'chat', 'month')).toBe(false);
  });
});
