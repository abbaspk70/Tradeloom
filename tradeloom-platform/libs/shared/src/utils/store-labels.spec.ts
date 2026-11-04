import { formatMoney, formatPrice } from './store-labels';

describe('formatPrice', () => {
  it('writes a number the locale’s way, öre only when there are some', () => {
    expect(formatPrice(1299, 'sv-SE')).toBe('1 299');
    expect(formatPrice(99.5, 'sv-SE')).toBe('99,50');
    expect(formatPrice(1299, 'en-GB')).toBe('1,299');
  });
});

describe('formatMoney', () => {
  it('writes a price with the repair’s currency in the locale’s way', () => {
    expect(formatMoney(1290, 'sv-SE', 'SEK')).toBe('1 290 kr');
    expect(formatMoney(1290, 'en-GB', 'SEK')).toBe('SEK 1,290');
    expect(formatMoney(99.5, 'sv-SE', 'EUR')).toBe('99,50 €');
    expect(formatMoney(1290, 'en-GB', 'GBP')).toBe('£1,290');
  });

  it('never throws on a stored value that is no currency code', () => {
    expect(formatMoney(1290, 'sv-SE', 'kr')).toBe('1\u00a0290 kr');
  });
});
