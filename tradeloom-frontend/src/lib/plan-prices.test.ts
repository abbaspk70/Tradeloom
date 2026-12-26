import { describe, expect, it } from 'vitest';
import { amountInput, formatAmount, parseAmount, priceText } from './plan-prices';

describe('formatAmount', () => {
  it('shows kronor after and euros before, cents only when there are some', () => {
    expect(formatAmount(49500, 'SEK')).toBe('495 kr');
    expect(formatAmount(199500, 'SEK')).toBe('1,995 kr');
    expect(formatAmount(4550, 'EUR')).toBe('€45.50');
    expect(formatAmount(4500, 'EUR')).toBe('€45');
  });
});

describe('priceText', () => {
  const prices = [
    { currency: 'SEK' as const, interval: 'month' as const, amount: 49500 },
    { currency: 'SEK' as const, interval: 'year' as const, amount: 495000 },
  ];
  it('finds the price for the currency and interval', () => {
    expect(priceText(prices, 'SEK', 'month')).toBe('495 kr a month');
    expect(priceText(prices, 'SEK', 'year')).toBe('4,950 kr a year');
    expect(priceText(prices, 'EUR', 'month')).toBeNull();
  });
});

describe('parseAmount', () => {
  it('reads whole and decimal amounts with a comma or a dot, and spaces', () => {
    expect(parseAmount('495')).toBe(49500);
    expect(parseAmount('45,50')).toBe(4550);
    expect(parseAmount('45.5')).toBe(4550);
    expect(parseAmount('1 995')).toBe(199500);
    expect(parseAmount('0')).toBe(0);
  });
  it('refuses what is not an amount', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('4.555')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
  it('round-trips with amountInput', () => {
    expect(parseAmount(amountInput(4550))).toBe(4550);
    expect(amountInput(49500)).toBe('495');
  });
});
