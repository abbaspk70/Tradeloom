import {
  availabilityLabel,
  durationLabel,
  repairDetails,
  warrantyLabel,
} from './repair-details';

const screen = { warrantyMonths: 3, durationMinutes: 30 };
// The type's options (part types); unnamed = the only option of a type without any
const options = {
  original: { warrantyMonths: 12, durationMinutes: null },
  standard: { warrantyMonths: 6, durationMinutes: 45 },
  premium: { warrantyMonths: null, durationMinutes: null },
  unnamed: { warrantyMonths: null, durationMinutes: null },
};
const repair = (
  option: keyof typeof options = 'unnamed',
  overrides: Partial<Parameters<typeof repairDetails>[0]> = {},
) => ({
  availability: 'in_stock' as const,
  leadTimeDays: null,
  durationMinutes: null,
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
