import { BadRequestException } from '@nestjs/common';
import { campaignColumns } from './campaign-columns';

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
