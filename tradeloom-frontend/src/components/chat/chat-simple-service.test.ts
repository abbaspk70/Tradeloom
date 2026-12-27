import { describe, expect, it } from 'vitest';
import { EMPTY_SIMPLE_SERVICE, byCategory, parsePrice, simplePriceText, simpleServiceData } from './chat-simple-service';

describe('parsePrice', () => {
  it('reads prices as shops type them', () => {
    expect(parsePrice('1 990 kr')).toBe(1990);
    expect(parsePrice('499,50')).toBe(499.5);
    expect(parsePrice('350:-')).toBe(350);
    expect(parsePrice(' ')).toBeNull();
  });

  it('refuses what is not a price', () => {
    expect(parsePrice('cirka 500')).toBeUndefined();
    expect(parsePrice('12.345')).toBeUndefined();
    expect(parsePrice('-5')).toBeUndefined();
  });
});

describe('simpleServiceData', () => {
  it('trims, clears empty fields and drops “from” without a price', () => {
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: ' Däckbyte ', category: ' ', priceIsFrom: true, duration: ' ' })).toEqual({
      data: {
        name: 'Däckbyte',
        category: null,
        price: null,
        priceIsFrom: false,
        priceTo: null,
        duration: null,
        description: null,
        link: null,
        bookingLink: null,
      },
    });
  });

  it('keeps “from” with a price, and names an unreadable price', () => {
    const from = simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: '499', priceIsFrom: true });
    expect('data' in from && from.data.priceIsFrom).toBe(true);
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: 'gratis?' })).toEqual({ error: 'A price like 499 or 499,50' });
  });

  it('takes a category and a range, never “from” with a range', () => {
    const range = simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', category: ' Skärm ', price: '500', priceTo: '900', priceIsFrom: true });
    expect(range).toMatchObject({ data: { category: 'Skärm', price: 500, priceTo: 900, priceIsFrom: false } });
  });

  it('refuses a range without a price or not above it', () => {
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', priceTo: '900' })).toHaveProperty('error');
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: '900', priceTo: '500' })).toHaveProperty('error');
  });
});

describe('simplePriceText', () => {
  it('shows a range, “from”, a price or after a look', () => {
    expect(simplePriceText({ price: 500, priceTo: 900, priceIsFrom: false })).toBe('500–900');
    expect(simplePriceText({ price: 1990, priceTo: null, priceIsFrom: true })).toBe('from 1\u00a0990');
    expect(simplePriceText({ price: null, priceTo: null, priceIsFrom: false })).toBe('After a look');
  });
});

describe('byCategory', () => {
  it('groups in the order categories first appear, services without one last', () => {
    const groups = byCategory([
      { id: 1, category: null },
      { id: 2, category: 'Skärm' },
      { id: 3, category: 'Batteri' },
      { id: 4, category: 'Skärm' },
    ]);
    expect(groups.map((group) => [group.category, group.services.map((s) => s.id)])).toEqual([
      ['Skärm', [2, 4]],
      ['Batteri', [3]],
      [null, [1]],
    ]);
  });
});
