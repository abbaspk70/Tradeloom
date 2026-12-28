import {
  SaveRetentionSettingsSchema,
  afterDays,
  afterMonths,
  retentionTakesEffectAt,
} from './retention.contracts';

describe('retention contracts', () => {
  it('counts months to the same day and time, or the last day of a short month', () => {
    const at = new Date('2026-01-31T10:15:00.000Z');
    expect(afterMonths(at, 1).toISOString()).toBe('2026-02-28T10:15:00.000Z');
    expect(afterMonths(at, 3).toISOString()).toBe('2026-04-30T10:15:00.000Z');
    expect(afterMonths(at, 12).toISOString()).toBe('2027-01-31T10:15:00.000Z');
    expect(
      afterMonths(new Date('2028-03-31T00:00:00Z'), -1).toISOString(),
    ).toBe('2028-02-29T00:00:00.000Z');
    expect(
      afterMonths(new Date('2027-02-15T08:00:00Z'), -3).toISOString(),
    ).toBe('2026-11-15T08:00:00.000Z');
  });

  it('counts days and the delay as periods of time', () => {
    const at = new Date('2026-03-28T12:00:00.000Z');
    expect(afterDays(at, 2).toISOString()).toBe('2026-03-30T12:00:00.000Z');
    expect(retentionTakesEffectAt(at).toISOString()).toBe(
      '2026-03-29T12:00:00.000Z',
    );
  });

  it('takes null for never, but always a trade-in period for closed requests', () => {
    const base = {
      rejectedSignupDays: null,
      endedShopMonths: null,
      tradeInClosedMonths: 3,
      tradeInOpenMonths: null,
    };
    expect(SaveRetentionSettingsSchema.safeParse(base).success).toBe(true);
    expect(
      SaveRetentionSettingsSchema.safeParse({
        ...base,
        tradeInClosedMonths: null,
      }).success,
    ).toBe(false);
    expect(
      SaveRetentionSettingsSchema.safeParse({ ...base, rejectedSignupDays: 0 })
        .success,
    ).toBe(false);
    expect(
      SaveRetentionSettingsSchema.safeParse({ ...base, endedShopMonths: 1.5 })
        .success,
    ).toBe(false);
    expect(
      SaveRetentionSettingsSchema.safeParse({ ...base, extra: 1 }).success,
    ).toBe(false);
  });
});
