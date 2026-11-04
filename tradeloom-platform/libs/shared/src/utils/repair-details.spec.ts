import {
  availabilityLabel,
  durationLabel,
  repairDetails,
  warrantyLabel,
} from './repair-details';

const screen = {
  warrantyMonths: 3,
  durationMinutes: 30,
  durationMaxMinutes: null,
};
// The type's options (part types); unnamed = the only option of a type without any
const options = {
  original: {
    warrantyMonths: 12,
    durationMinutes: null,
    durationMaxMinutes: null,
  },
  standard: {
    warrantyMonths: 6,
    durationMinutes: 45,
    durationMaxMinutes: null,
  },
  premium: {
    warrantyMonths: null,
    durationMinutes: null,
    durationMaxMinutes: null,
  },
  unnamed: {
    warrantyMonths: null,
    durationMinutes: null,
    durationMaxMinutes: null,
  },
};
const repair = (
  option: keyof typeof options = 'unnamed',
  overrides: Partial<Parameters<typeof repairDetails>[0]> = {},
) => ({
  availability: 'in_stock' as const,
  leadTimeDays: null,
  durationMinutes: null,
  durationMaxMinutes: null,
  serviceOption: options[option],
  serviceTemplate: screen,
  ...overrides,
});

describe('repairDetails', () => {
  it('takes warranty from the part type, else the template', () => {
    expect(repairDetails(repair('standard')).warrantyMonths).toBe(6);
    expect(repairDetails(repair('premium')).warrantyMonths).toBe(3);
    expect(repairDetails(repair()).warrantyMonths).toBe(3);
    expect(
      repairDetails(
        repair('unnamed', {
          serviceTemplate: { ...screen, warrantyMonths: null },
        }),
      ),
    ).toMatchObject({ warrantyMonths: null, warrantyLabel: '' });
  });

  it('takes repair time from the repair, else the part type, else the template', () => {
    expect(
      repairDetails(repair('standard', { durationMinutes: 90 }))
        .durationMinutes,
    ).toBe(90);
    expect(repairDetails(repair('standard')).durationMinutes).toBe(45);
    expect(repairDetails(repair('original')).durationMinutes).toBe(30);
  });

  it('takes a range from the level that sets the time, never mixing levels', () => {
    const ranged = { ...screen, durationMaxMinutes: 60 };
    expect(
      repairDetails(repair('original', { serviceTemplate: ranged })),
    ).toMatchObject({
      durationMinutes: 30,
      durationMaxMinutes: 60,
      durationLabel: '30–60 min',
    });
    // The part type's own time wins, without the template's upper end
    expect(
      repairDetails(repair('standard', { serviceTemplate: ranged })),
    ).toMatchObject({ durationMinutes: 45, durationMaxMinutes: null });
    // An upper end without a time, or not above it, is no range
    expect(
      repairDetails(
        repair('original', {
          serviceTemplate: { ...screen, durationMaxMinutes: 20 },
        }),
      ),
    ).toMatchObject({ durationMaxMinutes: null, durationLabel: '30 min' });
    expect(
      repairDetails(repair('premium', { durationMaxMinutes: 90 })),
    ).toMatchObject({ durationMinutes: 30, durationMaxMinutes: null });
  });

  it('sends lead time only while the part is ordered', () => {
    expect(
      repairDetails(
        repair('unnamed', { availability: 'order', leadTimeDays: 3 }),
      ),
    ).toMatchObject({
      availability: 'order',
      availabilityLabel: 'Beställs, 3 dagar',
      leadTimeDays: 3,
    });
    expect(
      repairDetails(
        repair('unnamed', { availability: 'in_stock', leadTimeDays: 3 }),
      ),
    ).toMatchObject({
      availabilityLabel: 'I lager',
      leadTimeDays: null,
    });
  });

  it('resolves a whole repair', () => {
    expect(repairDetails(repair('original'))).toEqual({
      warrantyMonths: 12,
      warrantyLabel: '12 månaders garanti',
      durationMinutes: 30,
      durationMaxMinutes: null,
      durationLabel: '30 min',
      availability: 'in_stock',
      availabilityLabel: 'I lager',
      leadTimeDays: null,
    });
  });
});

describe('labels', () => {
  it('formats warranty', () => {
    expect([0, 1, 6, 24].map((months) => warrantyLabel(months))).toEqual([
      'Ingen garanti',
      '1 månads garanti',
      '6 månaders garanti',
      '24 månaders garanti',
    ]);
  });

  it('formats repair time in minutes, hours or days', () => {
    expect(
      [30, 59, 60, 90, 120, 1440, 2160, 4320].map((m) => durationLabel(m)),
    ).toEqual([
      '30 min',
      '59 min',
      '1 timme',
      '1,5 timmar',
      '2 timmar',
      '1 dag',
      '1,5 dagar',
      '3 dagar',
    ]);
  });

  it('formats a range in the lower end’s unit while it still reads well', () => {
    expect(durationLabel(30, 45)).toBe('30–45 min');
    expect(durationLabel(30, 60)).toBe('30–60 min');
    expect(durationLabel(30, 120)).toBe('30 min–2 timmar');
    expect(durationLabel(60, 120)).toBe('1–2 timmar');
    expect(durationLabel(90, 180)).toBe('1,5–3 timmar');
    expect(durationLabel(120, 1440)).toBe('2–24 timmar');
    expect(durationLabel(120, 2880)).toBe('2 timmar–2 dagar');
    expect(durationLabel(1440, 2880)).toBe('1–2 dagar');
    expect(durationLabel(30, 30)).toBe('30 min');
  });

  it('formats availability', () => {
    expect(availabilityLabel('order', null)).toBe('Beställs');
    expect(availabilityLabel('order', 1)).toBe('Beställs, 1 dag');
    expect(availabilityLabel('unavailable', null)).toBe('Ej tillgänglig');
  });
});

describe('labels in English (BusinessProfile.locale en-GB)', () => {
  it('formats warranty, repair time and availability', () => {
    expect(warrantyLabel(0, 'en-GB')).toBe('No warranty');
    expect(warrantyLabel(1, 'en-GB')).toBe('1 month’s warranty');
    expect(warrantyLabel(12, 'en-GB')).toBe('12 months’ warranty');
    expect(durationLabel(90, null, 'en-GB')).toBe('1.5 hours');
    expect(durationLabel(15, 30, 'en-GB')).toBe('15–30 min');
    expect(durationLabel(1440, 4320, 'en-GB')).toBe('1–3 days');
    expect(durationLabel(30, 120, 'en-GB')).toBe('30 min–2 hours');
    expect(availabilityLabel('in_stock', null, 'en-GB')).toBe('In stock');
    expect(availabilityLabel('order', 3, 'en-GB')).toBe('On order, 3 days');
    expect(availabilityLabel('unavailable', null, 'en-GB')).toBe('Unavailable');
  });
});
