import { describe, expect, it } from 'vitest';
import type { PriceMoveShop } from '@tradeloom/contracts';
import { moveStateText, moveText, toStart } from './price-moves';

const shop = (overrides: Partial<PriceMoveShop> = {}): PriceMoveShop => ({
  tenantId: 't1',
  name: 'Fix Shop',
  from: { currency: 'SEK', interval: 'month', amount: 39500 },
  to: { currency: 'SEK', interval: 'month', amount: 49500 },
  ownPrice: false,
  movesAt: null,
  ...overrides,
});

describe('price moves', () => {
  it('starts only shops not told yet that have a price to move to', () => {
    const shops = [
      shop({ tenantId: 'a' }),
      shop({ tenantId: 'b', movesAt: '2027-02-09T12:00:00.000Z' }),
      shop({ tenantId: 'c', to: null }),
    ];
    expect(toStart(shops).map((s) => s.tenantId)).toEqual(['a']);
  });

  it('shows the old and new price, and an own price', () => {
    expect(moveText(shop())).toBe('395 kr a month → 495 kr a month');
    expect(moveText(shop({ ownPrice: true, to: { currency: 'SEK', interval: 'month', amount: 29500 } }))).toBe(
      '395 kr a month → 295 kr a month (own price)',
    );
    expect(moveText(shop({ to: null }))).toBe('395 kr a month → no current price in SEK');
  });

  it('says whether the shop was told and when it moves', () => {
    expect(moveStateText(shop())).toBe('Not told yet');
    expect(moveStateText(shop({ movesAt: '2027-02-09T12:00:00.000Z' }))).toBe('Told · moves on 9 Feb 2027');
    expect(moveStateText(shop({ to: null }))).toMatch(/^Cannot move/);
  });
});
