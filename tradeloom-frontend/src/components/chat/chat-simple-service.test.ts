import { describe, expect, it } from 'vitest';
import { EMPTY_SIMPLE_SERVICE, parsePrice, simpleServiceData } from './chat-simple-service';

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
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: ' Däckbyte ', priceIsFrom: true, duration: ' ' })).toEqual({
      name: 'Däckbyte',
      price: null,
      priceIsFrom: false,
      duration: null,
      description: null,
      link: null,
    });
  });

  it('keeps “from” with a price, and gives null for an unreadable price', () => {
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: '499', priceIsFrom: true })?.priceIsFrom).toBe(true);
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: 'gratis?' })).toBeNull();
  });
});
