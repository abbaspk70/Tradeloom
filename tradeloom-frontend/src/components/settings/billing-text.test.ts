import { describe, expect, it } from 'vitest';
import type { ShopBilling } from '@/types';
import {
  afterStripe,
  billingDate,
  CONFIRM_READS,
  billingStatus,
  isCurrentChoice,
  packOffer,
  packsBought,
  planAmount,
  yearlyFreeMonths,
  yearlySaving,
  yearlySavingAmount,
} from './billing-text';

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
  pack: { messages: 1000, amount: 14900 },
  canBuyPack: true,
  packMessagesThisMonth: 0,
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

const sv = 'sv-SE';
const en = 'en-GB';
const sek495 = { amount: '495 kr', interval: 'month' as const };

describe('billingStatus', () => {
  it('says what a paying shop pays and when it renews or ends', () => {
    expect(billingStatus(paying, en)).toEqual({ key: 'activeRenews', date: '27 Jan 2027', paying: sek495 });
    expect(billingStatus({ ...paying, cancelAtPeriodEnd: true }, en)).toEqual({ key: 'activeEnds', date: '27 Jan 2027', paying: sek495 });
    expect(billingStatus({ ...paying, currentPeriodEnd: null }, en)).toEqual({ key: 'active', paying: sek495 });
  });

  it('names every other state', () => {
    expect(billingStatus(base, en)).toEqual({ key: 'free' });
    expect(billingStatus({ ...base, state: 'pending' }, en)).toEqual({ key: 'pending' });
    expect(billingStatus({ ...base, state: 'past_due' }, en)).toEqual({ key: 'pastDue' });
    expect(billingStatus({ ...base, state: 'ended' }, en)).toEqual({ key: 'ended' });
  });

  it('says whether a trial ends or turns paid', () => {
    const trial = { ...base, state: 'trialing' as const, trialEndsAt: '2027-01-10T00:00:00.000Z' };
    expect(billingStatus(trial, en)).toEqual({ key: 'freeTrialUntil', date: '10 Jan 2027' });
    expect(billingStatus({ ...trial, trialEndsAt: null }, en)).toEqual({ key: 'freeTrial' });
    expect(billingStatus({ ...paying, state: 'trialing', trialEndsAt: trial.trialEndsAt }, en)).toEqual({
      key: 'trialThenPaying',
      date: '10 Jan 2027',
      paying: sek495,
    });
  });
});

describe('billingDate', () => {
  it('keeps the UTC day, in the reader’s language', () => {
    expect(billingDate('2027-01-27T23:30:00.000Z', en)).toBe('27 Jan 2027');
    expect(billingDate('2027-01-27T23:30:00.000Z', sv)).toBe('27 jan. 2027');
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

describe('packs', () => {
  it('offers the pack in the shop’s currency and the reader’s numbers', () => {
    expect(packOffer(base, en)).toEqual({ messages: '1,000', amount: '149 kr' });
    expect(packOffer(base, sv)).toEqual({ messages: '1 000', amount: '149 kr' });
    expect(packOffer({ ...base, currency: 'EUR', pack: { messages: 1000, amount: 1400 } }, en)).toEqual({ messages: '1,000', amount: '€14' });
  });

  it('says how many extra messages this month has', () => {
    expect(packsBought(base, en)).toBeNull();
    expect(packsBought({ ...base, packMessagesThisMonth: 2000 }, en)).toBe('2,000');
  });
});

describe('the yearly price', () => {
  const prices = (month: number, year: number) => [
    { currency: 'SEK' as const, interval: 'month' as const, amount: month },
    { currency: 'SEK' as const, interval: 'year' as const, amount: year },
  ];
  it('names the months free only when every plan saves the same whole months', () => {
    expect(yearlyFreeMonths([{ prices: prices(49500, 495000) }, { prices: prices(99500, 995000) }], 'SEK')).toBe(2);
    expect(yearlyFreeMonths([{ prices: prices(49500, 495000) }, { prices: prices(29500, 324500) }], 'SEK')).toBeNull();
    expect(yearlyFreeMonths([{ prices: prices(49500, 500000) }], 'SEK')).toBeNull();
    expect(yearlyFreeMonths([{ prices: prices(49500, 594000) }], 'SEK')).toBeNull();
    expect(yearlyFreeMonths([{ prices: prices(49500, 495000) }], 'EUR')).toBeNull();
  });
  it('says what a year saves, nothing when it saves nothing', () => {
    expect(yearlySaving(prices(49500, 495000), 'SEK')).toEqual({ amount: 99000, months: 2 });
    expect(yearlySaving(prices(49500, 500000), 'SEK')).toEqual({ amount: 94000, months: null });
    expect(yearlySavingAmount(prices(49500, 495000), 'SEK', en)).toBe('990 kr');
    expect(yearlySavingAmount(prices(49500, 594000), 'SEK', en)).toBeNull();
  });
  it('gives a plan’s price in the currency and interval', () => {
    expect(planAmount(prices(49500, 495000), 'SEK', 'year', sv)).toBe('4 950 kr');
    expect(planAmount(prices(49500, 495000), 'EUR', 'month', en)).toBeNull();
  });
});

describe('afterStripe', () => {
  it('waits for the webhook, then says it has not arrived after the last read', () => {
    expect(afterStripe({ canChangePlan: false, packMessagesThisMonth: 0 }, 'checkout', 1)).toBe('confirming');
    expect(afterStripe({ canChangePlan: true, packMessagesThisMonth: 0 }, 'checkout', 3)).toBe('confirmed');
    expect(afterStripe({ canChangePlan: false, packMessagesThisMonth: 0 }, 'checkout', CONFIRM_READS + 1)).toBe('notConfirmed');
  });

  it('a pack has arrived once the month has extra messages, whatever the plan', () => {
    expect(afterStripe({ canChangePlan: true, packMessagesThisMonth: 0 }, 'pack', 1)).toBe('confirming');
    expect(afterStripe({ canChangePlan: true, packMessagesThisMonth: 1000 }, 'pack', 1)).toBe('confirmed');
  });
});
