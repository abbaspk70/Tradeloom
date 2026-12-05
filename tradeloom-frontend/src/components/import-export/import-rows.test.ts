import { describe, expect, it } from 'vitest';
import { toEntityImportRow, toNodeImportRow } from './import-rows';

describe('toEntityImportRow', () => {
  it('sends a "-" cell as empty (cleared) and collects attr: columns', () => {
    expect(toEntityImportRow({ name: 'iPhone 15', image: '-', imageAltText: '-', parentName: '-', entityType: 'device', 'attr:color': 'Svart' })).toEqual({
      name: 'iPhone 15',
      slug: undefined,
      image: '',
      imageAltText: '',
      parentName: '',
      entityType: 'device',
      variants: undefined,
      attributes: { color: 'Svart' },
    });
  });

  it('sends only the attributes a row fills: "-" clears one, an empty cell keeps it', () => {
    expect(toEntityImportRow({ name: 'iPhone 15', 'attr:color': '-', 'attr:storage': '', 'attr:model': 'A3090' }).attributes).toEqual({
      color: '',
      model: 'A3090',
    });
    expect(toEntityImportRow({ name: 'iPhone 15', 'attr:color': '' }).attributes).toBeUndefined();
  });
});

describe('toNodeImportRow', () => {
  it('clears with "-", keeps with an empty cell and reads yes/no', () => {
    const row = toNodeImportRow({ name: 'Laga iPhone 15', title: '-', seoTitle: 'Ny', entityName: '-', isActive: 'nej' }, 0);
    expect(row).toMatchObject({ title: '', seoTitle: 'Ny', entityName: '', isActive: false });
    expect(row.shortDescription).toBeUndefined();
  });

  it('refuses an unreadable yes/no cell with the spreadsheet row', () => {
    expect(() => toNodeImportRow({ name: 'x', isMenuItem: 'kanske' }, 4)).toThrow('Row 6: Menu Item "kanske" is not yes or no');
  });
});
