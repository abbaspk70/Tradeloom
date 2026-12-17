import { planAttributeImport } from './attribute-import';

const existing = [
  {
    key: 'color',
    name: 'Färg',
    values: [{ value: 'black', label: 'Black' }],
  },
];

describe('planAttributeImport', () => {
  it('adds new attributes and the values an attribute lacks, in file order', () => {
    const plan = planAttributeImport(
      [
        {
          key: 'device_category',
          name: 'Enhetstyp',
          value: 'phone',
          label: 'mobil',
        },
        { key: 'device_category', label: 'Surfplatta' },
        { key: 'color', name: 'Ignored', label: 'black' },
        { key: 'color', label: 'Cosmic Orange' },
        {
          key: 'screen_size',
          name: 'Skärmstorlek',
          unit: 'tum',
          isFilterable: false,
        },
      ],
      existing,
    );
    expect(plan.errors).toEqual([]);
    expect(plan.items).toEqual([
      {
        key: 'device_category',
        name: 'Enhetstyp',
        isNew: true,
        newValues: [
          { value: 'phone', label: 'mobil' },
          { value: 'surfplatta', label: 'Surfplatta' },
        ],
        existingValues: 0,
      },
      {
        key: 'color',
        name: 'Färg',
        isNew: false,
        newValues: [{ value: 'cosmic-orange', label: 'Cosmic Orange' }],
        existingValues: 1,
      },
      {
        key: 'screen_size',
        name: 'Skärmstorlek',
        isNew: true,
        newValues: [],
        existingValues: 0,
      },
    ]);
    expect(plan.settings.get('screen_size')).toEqual({
      dataType: undefined,
      unit: 'tum',
      isFilterable: false,
      singleValue: undefined,
    });
    // An existing attribute's own columns are not read
    expect(plan.settings.has('color')).toBe(false);
  });

  it('takes a repeated value once and the label from the value when empty', () => {
    const plan = planAttributeImport(
      [
        { key: 'storage', name: 'Lagring', value: '128', label: '128 GB' },
        { key: 'storage', value: '128', label: '128 gb' },
        { key: 'storage', value: '1tb' },
      ],
      [],
    );
    expect(plan.errors).toEqual([]);
    expect(plan.items[0].newValues).toEqual([
      { value: '128', label: '128 GB' },
      { value: '1tb', label: '1tb' },
    ]);
  });

  it('lists every problem by row', () => {
    const plan = planAttributeImport(
      [
        { key: 'Bad-Key', label: 'x' },
        { key: 'storage', name: 'Lagring', value: '128', label: '128 GB' },
        { key: 'storage', name: 'Storage', value: '128', label: '128 GiB' },
        { key: 'storage', value: '256', label: '128 GB' },
      ],
      [],
    );
    expect(plan.errors).toEqual([
      {
        row: 1,
        error:
          'Key "Bad-Key" may hold only lower-case letters, digits and underscores, and starts with a letter',
      },
      { row: 1, error: 'The new attribute "Bad-Key" needs a name' },
      {
        row: 3,
        error:
          'name "Storage" differs from row 2 ("Lagring") for the new attribute "storage"',
      },
      { row: 3, error: 'Value "128" is also on row 2, labelled "128 GB"' },
      { row: 4, error: 'Label "128 GB" is also on row 2, with value "128"' },
    ]);
  });
});
