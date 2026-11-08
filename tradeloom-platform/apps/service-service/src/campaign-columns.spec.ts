import { Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import {
  assertCampaignBelowPrice,
  campaignColumns,
  campaignNotBelowPrice,
} from './campaign-columns';

describe('campaignColumns', () => {
  it('writes only the fields sent; null clears', () => {
    expect(campaignColumns({ campaignPrice: 999 })).toEqual({
      campaignPrice: 999,
    });
    expect(
      campaignColumns({ campaignPrice: null, campaignEndsAt: null }),
    ).toEqual({ campaignPrice: null, campaignEndsAt: null });
  });

  it('refuses a campaign ending before it starts, counting the stored dates', () => {
    const stored = {
      campaignStartsAt: new Date('2026-12-10T00:00:00Z'),
      campaignEndsAt: null,
    };
    expect(() =>
      campaignColumns({ campaignEndsAt: '2026-12-01T00:00:00Z' }, stored),
    ).toThrow(BadRequestException);
    expect(
      campaignColumns({ campaignEndsAt: '2026-12-20T00:00:00Z' }, stored),
    ).toEqual({ campaignEndsAt: new Date('2026-12-20T00:00:00Z') });
  });
});

describe('campaignNotBelowPrice', () => {
  it('accepts a campaign below the price, and no campaign or no price', () => {
    expect(campaignNotBelowPrice(new Prisma.Decimal('1299'), 999)).toBeNull();
    expect(campaignNotBelowPrice(1299, null)).toBeNull();
    expect(campaignNotBelowPrice(null, 999)).toBeNull();
  });

  it('refuses a campaign at or above the price', () => {
    expect(campaignNotBelowPrice(1299, new Prisma.Decimal('1299'))).toBe(
      'The campaign price (1299) must be below the price (1299)',
    );
    expect(() => assertCampaignBelowPrice(499, 599)).toThrow(
      BadRequestException,
    );
  });
});
