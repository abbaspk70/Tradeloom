import {
  campaignMoments,
  currentPrice,
  isCampaignActive,
  percentOff,
} from './campaign';

const start = new Date('2026-12-01T00:00:00.000Z');
const end = new Date('2026-12-15T00:00:00.000Z');
const repair = {
  price: 1299,
  campaignPrice: 999,
  campaignStartsAt: start,
  campaignEndsAt: end,
};
const at = (iso: string) => new Date(iso);

describe('currentPrice', () => {
  it('is the normal price before and after the campaign', () => {
    for (const moment of [
      '2026-11-30T23:59:59.999Z',
      '2026-12-15T00:00:00.000Z',
    ]) {
      expect(currentPrice(repair, at(moment))).toEqual({
        price: 1299,
        regularPrice: null,
        campaignEndsAt: null,
      });
    }
  });

  it('is the campaign price from its start, with the normal price and the end', () => {
    expect(currentPrice(repair, start)).toEqual({
      price: 999,
      regularPrice: 1299,
      campaignEndsAt: '2026-12-15T00:00:00.000Z',
    });
  });

  it('runs from now without a start and until removed without an end', () => {
    const open = { ...repair, campaignStartsAt: null, campaignEndsAt: null };
    expect(isCampaignActive(open, at('2020-01-01T00:00:00Z'))).toBe(true);
    expect(currentPrice(open, at('2030-01-01T00:00:00Z'))).toEqual({
      price: 999,
      regularPrice: 1299,
      campaignEndsAt: null,
    });
  });

  it('reads Decimal prices and has no campaign without a campaign price', () => {
    const decimal = (value: string) => ({ toString: () => value });
    expect(
      currentPrice(
        { ...repair, price: decimal('99.50'), campaignPrice: null },
        start,
      ).price,
    ).toBe(99.5);
  });
});

describe('percentOff', () => {
  it('rounds to whole units', () => {
    expect(percentOff(1299, 10)).toBe(1169);
    expect(percentOff(499, 15)).toBe(424);
    // a price with öre: 649.95 − 10 % = 584.955 → 585; 19.90 − 50 % = 9.95 → 10
    expect(percentOff(649.95, 10)).toBe(585);
    expect(percentOff(19.9, 50)).toBe(10);
  });
});

describe('campaignMoments', () => {
  it('lists the start and end still to come', () => {
    expect(campaignMoments(repair, at('2026-11-01T00:00:00Z'))).toEqual([
      start,
      end,
    ]);
    expect(campaignMoments(repair, at('2026-12-05T00:00:00Z'))).toEqual([end]);
    expect(campaignMoments({ ...repair, campaignPrice: null })).toEqual([]);
  });
});
