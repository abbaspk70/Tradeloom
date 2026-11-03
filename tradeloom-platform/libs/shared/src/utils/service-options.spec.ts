import {
  compareServicesForSync,
  isOffered,
  isPageShown,
  optionsAsVariantSchema,
  templateOptionColumns,
} from './service-options';
import type { ServiceOptionFields } from './service-options';

const option = (fields: Partial<ServiceOptionFields>): ServiceOptionFields => ({
  key: null,
  label: null,
  position: 0,
  isActive: true,
  warrantyMonths: null,
  durationMinutes: null,
  durationMaxMinutes: null,
  description: null,
  ...fields,
});

describe('optionsAsVariantSchema', () => {
  it('is null while the type has only its unnamed option', () => {
    expect(optionsAsVariantSchema(null, [option({})])).toBeNull();
    expect(
      templateOptionColumns({ optionsLabel: null, options: [option({})] }),
    ).toEqual({
      hasVariants: false,
      variantSchema: null,
    });
  });

  it('sends named options in the old JSON shape, set values only', () => {
    expect(
      optionsAsVariantSchema('Skärmtyp', [
        option({
          key: 'original',
          label: 'Original',
          position: 3,
          warrantyMonths: 12,
        }),
        option({
          key: 'standard',
          label: 'Standard',
          position: 1,
          isActive: false,
          durationMinutes: 45,
          description: 'Kopia',
        }),
      ]),
    ).toEqual({
      label: 'Skärmtyp',
      options: [
        {
          key: 'original',
          label: 'Original',
          position: 3,
          active: true,
          warrantyMonths: 12,
        },
        {
          key: 'standard',
          label: 'Standard',
          position: 1,
          active: false,
          durationMinutes: 45,
          description: 'Kopia',
        },
      ],
    });
  });
});

describe('compareServicesForSync', () => {
  it('orders by template position, then option position, both descending', () => {
    const services = [
      {
        id: 'a',
        serviceTemplate: { position: 1 },
        serviceOption: { position: 1 },
      },
      {
        id: 'b',
        serviceTemplate: { position: 2 },
        serviceOption: { position: 0 },
      },
      {
        id: 'c',
        serviceTemplate: { position: 1 },
        serviceOption: { position: 5 },
      },
      // Sync data of device pages carries no option: template order only
      { id: 'd', serviceTemplate: { position: 1 } },
    ];
    expect(services.sort(compareServicesForSync).map((s) => s.id)).toEqual([
      'b',
      'c',
      'a',
      'd',
    ]);
  });
});

describe('isOffered and isPageShown', () => {
  it('offers a repair only while it and its type are active', () => {
    const repair = (isActive: boolean, typeActive: boolean) => ({
      isActive,
      serviceTemplate: { isActive: typeActive },
    });
    expect(isOffered(repair(true, true))).toBe(true);
    expect(isOffered(repair(false, true))).toBe(false);
    expect(isOffered(repair(true, false))).toBe(false);
  });

  it('shows a page unless the record is not offered or not active', () => {
    // A repair: isOffered decides, whatever its own isActive says
    expect(isPageShown({ isActive: true, isOffered: false })).toBe(false);
    expect(isPageShown({ isActive: true, isOffered: true })).toBe(true);
    // A node
    expect(isPageShown({ isActive: false })).toBe(false);
    // An entity has neither
    expect(isPageShown({ name: 'iPhone 15' })).toBe(true);
  });
});
