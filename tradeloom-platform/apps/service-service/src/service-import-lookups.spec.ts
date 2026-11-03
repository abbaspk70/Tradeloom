import { TakenCombinations } from './service-import-lookups';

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
