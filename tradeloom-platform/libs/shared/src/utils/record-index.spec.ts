import { found, idOfCell, RecordIndex } from './record-index';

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

describe('RecordIndex.add', () => {
  it('finds a record added after the index was built', () => {
    const index = new RecordIndex([
      { id: 'n1', name: 'Repairs', handle: 'repairs' },
    ]);
    index.add({ id: 'n2', name: 'Phones', handle: 'phones' });
    expect(index.find('phones')).toMatchObject({ id: 'n2' });
  });

  it('asks for the id when the id is the only handle', () => {
    const index = new RecordIndex([
      { id: 'g1', name: 'Tillbehör', handle: 'g1' },
      { id: 'g2', name: 'Tillbehör', handle: 'g2' },
    ]);
    expect(
      found(index.find('tillbehör'), 'Tillbehör', 'Node group', 'id'),
    ).toBe('Node group "Tillbehör" matches 2: g1, g2; use the id');
  });
});

describe('idOfCell', () => {
  const index = new RecordIndex([
    { id: 'e1', name: 'iPhone SE', handle: 'iphone-se-2020' },
    { id: 'e2', name: 'iPhone SE', handle: 'iphone-se-2022' },
  ]);

  it('is null for an empty cell, the id for a match', () => {
    expect(idOfCell(index, '  ', 'Entity', 'slug')).toBeNull();
    expect(idOfCell(index, undefined, 'Entity', 'slug')).toBeNull();
    expect(idOfCell(index, 'iphone-se-2022', 'Entity', 'slug')).toBe('e2');
  });

  it('throws the row’s error for a shared name or no match', () => {
    expect(() => idOfCell(index, 'iPhone SE', 'Entity', 'slug')).toThrow(
      'Entity "iPhone SE" matches 2: iphone-se-2020, iphone-se-2022; use the slug or id',
    );
    expect(() => idOfCell(index, 'Pixel', 'Entity', 'slug')).toThrow(
      'Entity "Pixel" not found',
    );
  });
});
