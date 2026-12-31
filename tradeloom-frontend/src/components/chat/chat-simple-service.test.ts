import { describe, expect, it } from 'vitest';
import { EMPTY_SIMPLE_SERVICE, byCategory, parsePrice, simplePrice, simpleServiceData, simpleServiceFormSchema } from './chat-simple-service';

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
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: 'gratis?' })).toEqual({ error: 'priceUnreadable' });
  });

  it('takes a category and a range, never “from” with a range', () => {
    const range = simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', category: ' Skärm ', price: '500', priceTo: '900', priceIsFrom: true });
    expect(range).toMatchObject({ data: { category: 'Skärm', price: 500, priceTo: 900, priceIsFrom: false } });
  });

  it('refuses a range without a price or not above it', () => {
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', priceTo: '900' })).toEqual({ error: 'rangeInvalid' });
    expect(simpleServiceData({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: '900', priceTo: '500' })).toEqual({ error: 'rangeInvalid' });
  });
});

describe('simplePrice', () => {
  it('shows a range, “from”, a price or after a look, in the reader’s numbers', () => {
    expect(simplePrice({ price: 500, priceTo: 900, priceIsFrom: false }, 'sv-SE')).toEqual({ key: 'range', values: { from: '500', to: '900' } });
    expect(simplePrice({ price: 1990, priceTo: null, priceIsFrom: true }, 'sv-SE')).toEqual({ key: 'from', values: { amount: '1\u00a0990' } });
    expect(simplePrice({ price: 1990, priceTo: null, priceIsFrom: false }, 'en-GB')).toEqual({ key: 'exact', values: { amount: '1,990' } });
    expect(simplePrice({ price: null, priceTo: null, priceIsFrom: false }, 'sv-SE')).toEqual({ key: 'afterLook', values: {} });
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

describe('simpleServiceFormSchema', () => {
  const schema = simpleServiceFormSchema((error) => error);
  const fields = (form: typeof EMPTY_SIMPLE_SERVICE) => schema.safeParse(form).error?.issues.map((issue) => [issue.path[0], issue.message]);

  it('accepts a service and puts each problem on its field', () => {
    expect(schema.safeParse({ ...EMPTY_SIMPLE_SERVICE, name: 'Däckbyte', price: '499' }).success).toBe(true);
    expect(fields({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: 'gratis' })).toEqual([['price', 'priceUnreadable']]);
    expect(fields({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: '500', priceTo: 'mycket' })).toEqual([['priceTo', 'priceUnreadable']]);
    expect(fields({ ...EMPTY_SIMPLE_SERVICE, name: 'X', price: '900', priceTo: '500' })).toEqual([['priceTo', 'rangeInvalid']]);
  });

  it('checks the rest with the contract', () => {
    const issues = fields({ ...EMPTY_SIMPLE_SERVICE, name: ' ', link: 'http://example.se/a' });
    expect(new Set(issues?.map(([field]) => field))).toEqual(new Set(['name', 'link']));
  });
});
