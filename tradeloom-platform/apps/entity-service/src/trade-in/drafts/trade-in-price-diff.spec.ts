import { priceRows, priceWarnings, samePrices } from './trade-in-price-diff';

const sizes = [
  { id: 'gb512', label: '512 GB' },
  { id: 'gb256', label: '256 GB' },
  { id: 'gb128', label: '128 GB' },
];

describe('samePrices', () => {
  it('compares prices per size, in any order', () => {
    const a = [
      { attributeValueId: 'gb128', price: 1000 },
      { attributeValueId: 'gb256', price: 1200 },
    ];
    expect(samePrices(a, [...a].reverse())).toBe(true);
    expect(samePrices(a, [{ ...a[0], price: 900 }, a[1]])).toBe(false);
    expect(samePrices(a, a.slice(0, 1))).toBe(false);
    expect(samePrices([], [])).toBe(true);
  });
});

describe('priceRows', () => {
  it('lists every size priced before or after, in the attribute’s order', () => {
    expect(
      priceRows(
        [
          { attributeValueId: 'gb128', price: 1000 },
          { attributeValueId: 'gb512', price: 1500 },
        ],
        [
          { attributeValueId: 'gb128', price: 900 },
          { attributeValueId: 'gb256', price: 1100 },
        ],
        sizes,
      ),
    ).toEqual([
      { size: '512 GB', before: 1500, after: null },
      { size: '256 GB', before: null, after: 1100 },
      { size: '128 GB', before: 1000, after: 900 },
    ]);
  });

  it('shows a device’s one price without a size', () => {
    expect(
      priceRows(
        [{ attributeValueId: null, price: 300 }],
        [{ attributeValueId: null, price: 250 }],
        sizes,
      ),
    ).toEqual([{ size: null, before: 300, after: 250 }]);
  });
});

describe('priceWarnings', () => {
  it('says when nothing changes', () => {
    expect(
      priceWarnings([{ size: '128 GB', before: 1000, after: 1000 }]),
    ).toEqual(['Same prices as now: approving changes nothing']);
  });

  it('says when every price goes', () => {
    expect(
      priceWarnings([{ size: '128 GB', before: 1000, after: null }]),
    ).toEqual([
      'Removes every trade-in price: the device leaves the store’s trade-in',
    ]);
  });

  it('names removed sizes and changes over 25%, not smaller ones', () => {
    expect(
      priceWarnings([
        { size: '512 GB', before: 1500, after: null },
        { size: '256 GB', before: 1000, after: 1300 },
        { size: '128 GB', before: 1000, after: 900 },
        { size: '64 GB', before: null, after: 500 },
      ]),
    ).toEqual(['Removes the price for 512 GB', '256 GB: 1000 → 1300 (+30%)']);
  });
});
