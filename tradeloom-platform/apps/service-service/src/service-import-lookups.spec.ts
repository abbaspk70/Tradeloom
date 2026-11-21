import type { ServiceOption } from '@prisma/client';
import {
  optionOf,
  TakenCombinations,
  type TemplateWithOptions,
} from './service-import-lookups';

describe('optionOf', () => {
  const option = (id: string, label: string | null): ServiceOption =>
    ({
      id,
      label,
      key: label?.toLowerCase() ?? null,
      isActive: true,
    }) as ServiceOption;
  const template = (...options: ServiceOption[]) =>
    ({ name: 'Batteribyte', options }) as TemplateWithOptions;

  it('finds a type’s only, unnamed option by its id', () => {
    const unnamed = option('7c0e0a52-0000-4000-8000-000000000001', null);
    expect(optionOf(template(unnamed), unnamed.id, undefined)).toBe(unnamed);
    expect(
      optionOf(template(unnamed), unnamed.id.toUpperCase(), undefined),
    ).toBe(unnamed);
  });

  it('does not offer an inactive option by id', () => {
    const retired = { ...option('o-retired', 'Retired'), isActive: false };
    expect(
      optionOf(
        template(option('o1', 'Original'), retired),
        'o-retired',
        undefined,
      ),
    ).toBe('Invalid service variant "o-retired". Valid options: Original');
  });
});

describe('TakenCombinations', () => {
  const combination = (serviceOptionId: string) => ({
    entityId: 'e1',
    serviceTemplateId: 't1',
    serviceOptionId,
    entityVariantId: null,
  });

  it('frees a combination when its service moves to another', () => {
    const taken = new TakenCombinations([
      { id: 's1', name: 'Original', ...combination('o1') },
    ]);
    expect(taken.heldBy(combination('o1'))).toBe('Original');
    // A service does not collide with itself
    expect(taken.heldBy(combination('o1'), 's1')).toBeUndefined();

    taken.move(
      { id: 's1', name: 'Premium', ...combination('o2') },
      combination('o1'),
    );
    expect(taken.heldBy(combination('o1'))).toBeUndefined();
    expect(taken.heldBy(combination('o2'))).toBe('Premium');
  });
});
