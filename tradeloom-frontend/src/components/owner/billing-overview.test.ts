import { describe, expect, it } from 'vitest';
import { incomeTotals, monthLabel, payingStateText, paysText } from './billing-overview';

describe('monthLabel', () => {
  it('names the month', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(monthLabel('2027-01')).toBe('January 2027');
  });
});

describe('paysText', () => {
  it('shows the price and interval, or that nothing is paid yet', () => {
    expect(paysText({ currency: 'SEK', interval: 'month', amount: 49500 })).toBe('495 kr a month');
    expect(paysText({ currency: 'EUR', interval: 'year', amount: 45000 })).toBe('€450 a year');
    expect(paysText(null)).toBe('Not paid yet');
  });
});

describe('incomeTotals', () => {
  it('sums each currency over the months, with and without VAT', () => {
    expect(
      incomeTotals([
        { currency: 'SEK', plans: 61875, packs: 18625, tax: 16100 },
        { currency: 'EUR', plans: 5625, packs: 0, tax: 1125 },
        { currency: 'SEK', plans: 61875, packs: 0, tax: 12375 },
      ]),
    ).toEqual([
      { currency: 'SEK', paid: 142375, excludingVat: 113900 },
      { currency: 'EUR', paid: 5625, excludingVat: 4500 },
    ]);
  });
});

describe('payingStateText', () => {
  const shop = { state: 'active' as const, trialEndsAt: null, cancelAtPeriodEnd: false, currentPeriodEnd: null };
  it('says how the shop stands', () => {
    expect(payingStateText(shop)).toBe('Paying');
    expect(payingStateText({ ...shop, state: 'past_due' })).toBe('Payment failed');
    expect(payingStateText({ ...shop, state: 'trialing', trialEndsAt: '2027-01-05T10:00:00.000Z' })).toBe(
      'Trial until 5 Jan 2027, then paying',
    );
  });

  it('adds a cancellation with its end', () => {
    expect(payingStateText({ ...shop, cancelAtPeriodEnd: true, currentPeriodEnd: '2027-01-31T00:00:00.000Z' })).toBe(
      'Paying · cancelled, ends 31 Jan 2027',
    );
  });
});
