import {
  found,
  RecordIndex,
  TakenCombinations,
} from './service-import-lookups';

describe('RecordIndex', () => {
  const index = new RecordIndex([
    { id: 'a1', name: 'iPhone SE', handle: 'iphone-se-2020' },
    { id: 'a2', name: 'iPhone SE', handle: 'iphone-se-2022' },
    // A name that is another record's handle
    { id: 'a3', name: 'iphone-se-2020', handle: 'odd' },
  ]);

  it('finds by id, then handle, then name, ignoring case', () => {
    expect(index.find('A2')).toMatchObject({ id: 'a2' });
    expect(index.find(' IPHONE-SE-2020 ')).toMatchObject({ id: 'a1' });
    expect(index.find('odd')).toMatchObject({ id: 'a3' });
  });

  it('returns every record sharing a name, and the row’s error for it', () => {
    const result = index.find('iphone se');
    expect(Array.isArray(result) && result.map((r) => r.id)).toEqual([
      'a1',
      'a2',
    ]);
    expect(found(result, 'iphone se', 'Entity', 'slug')).toBe(
      'Entity "iphone se" matches 2: iphone-se-2020, iphone-se-2022; use the slug or id',
    );
    expect(found(index.find('nope'), 'nope', 'Entity', 'slug')).toBe(
      'Entity "nope" not found',
    );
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
