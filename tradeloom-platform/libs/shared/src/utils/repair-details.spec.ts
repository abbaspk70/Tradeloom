import {
  availabilityLabel,
  durationLabel,
  repairDetails,
  warrantyLabel,
} from './repair-details';

const screen = {
  variantSchema: {
    options: [
      { key: 'original', label: 'Original', warrantyMonths: 12 },
      {
        key: 'standard',
        label: 'Standard',
        warrantyMonths: 6,
        durationMinutes: 45,
      },
      { key: 'premium', label: 'Premium' },
    ],
  },
  warrantyMonths: 3,
  durationMinutes: 30,
};
const repair = (
  overrides: Partial<Parameters<typeof repairDetails>[0]> = {},
) => ({
  variantKey: null,
  availability: 'in_stock' as const,
  leadTimeDays: null,
  durationMinutes: null,
  serviceTemplate: screen,
  ...overrides,
});

describe('repairDetails', () => {
  it('takes warranty from the part type, else the template', () => {
    expect(
      repairDetails(repair({ variantKey: 'standard' })).warrantyMonths,
    ).toBe(6);
    expect(
      repairDetails(repair({ variantKey: 'premium' })).warrantyMonths,
    ).toBe(3);
    expect(repairDetails(repair()).warrantyMonths).toBe(3);
    expect(
      repairDetails(
        repair({ serviceTemplate: { ...screen, warrantyMonths: null } }),
      ),
    ).toMatchObject({ warrantyMonths: null, warrantyLabel: '' });
  });

  it('takes repair time from the repair, else the part type, else the template', () => {
    expect(
      repairDetails(repair({ variantKey: 'standard', durationMinutes: 90 }))
        .durationMinutes,
    ).toBe(90);
    expect(
      repairDetails(repair({ variantKey: 'standard' })).durationMinutes,
    ).toBe(45);
    expect(
      repairDetails(repair({ variantKey: 'original' })).durationMinutes,
    ).toBe(30);
  });

  it('sends lead time only while the part is ordered', () => {
    expect(
      repairDetails(repair({ availability: 'order', leadTimeDays: 3 })),
    ).toMatchObject({
      availability: 'order',
      availabilityLabel: 'Beställs, 3 dagar',
      leadTimeDays: 3,
    });
    expect(
      repairDetails(repair({ availability: 'in_stock', leadTimeDays: 3 })),
    ).toMatchObject({
      availabilityLabel: 'I lager',
      leadTimeDays: null,
    });
  });

  it('resolves a whole repair', () => {
    expect(repairDetails(repair({ variantKey: 'original' }))).toEqual({
      warrantyMonths: 12,
      warrantyLabel: '12 månaders garanti',
      durationMinutes: 30,
      durationLabel: '30 min',
      availability: 'in_stock',
      availabilityLabel: 'I lager',
      leadTimeDays: null,
    });
  });
});

describe('labels', () => {
  it('formats warranty', () => {
    expect([0, 1, 6, 24].map(warrantyLabel)).toEqual([
      'Ingen garanti',
      '1 månads garanti',
      '6 månaders garanti',
      '24 månaders garanti',
    ]);
  });

  it('formats repair time in minutes, hours or days', () => {
    expect([30, 59, 60, 90, 120, 1440, 2160, 4320].map(durationLabel)).toEqual([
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

  it('formats availability', () => {
    expect(availabilityLabel('order', null)).toBe('Beställs');
    expect(availabilityLabel('order', 1)).toBe('Beställs, 1 dag');
    expect(availabilityLabel('unavailable', null)).toBe('Ej tillgänglig');
  });
});
