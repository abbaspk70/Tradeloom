import { describe, expect, it } from 'vitest';
import type { EntityAttribute } from '@/types';
import { attributesCSV, parseAttributeCSV } from './attribute-csv';

const attribute = (key: string, values: Array<{ value: string; label: string }>) =>
  ({
    key,
    name: key.toUpperCase(),
    dataType: 'STRING',
    unit: null,
    isFilterable: true,
    singleValue: key === 'model_number',
    values,
  }) as unknown as EntityAttribute;

describe('attributesCSV', () => {
  it('writes one row per value, and one for an attribute without values', () => {
    const csv = attributesCSV([
      attribute('color', [
        { value: 'black', label: 'Black' },
        { value: 'blue', label: 'Blue' },
      ]),
      attribute('model_number', []),
    ]);
    // Every cell is quoted
    expect(csv.trim().replace(/"/g, '').split(/\r?\n/)).toEqual([
      'key,name,dataType,unit,isFilterable,singleValue,value,label',
      'color,COLOR,STRING,,true,false,black,Black',
      'color,COLOR,STRING,,true,false,blue,Blue',
      'model_number,MODEL_NUMBER,STRING,,true,true,,',
    ]);
  });

  it('reads back what it writes', () => {
    const { rows } = parseAttributeCSV(attributesCSV([attribute('color', [{ value: 'black', label: 'Black' }])]));
    expect(rows).toEqual([
      {
        key: 'color',
        name: 'COLOR',
        dataType: 'STRING',
        unit: undefined,
        isFilterable: true,
        singleValue: false,
        value: 'black',
        label: 'Black',
      },
    ]);
  });
});

describe('parseAttributeCSV', () => {
  it('skips rows without a key and keeps each row’s spreadsheet number', () => {
    const parsed = parseAttributeCSV('key;name;label\ndevice_category;Enhetstyp;mobil\n;Note;\ndevice_category;;surfplatta\n');
    expect(parsed.rows.map((row) => row.label)).toEqual(['mobil', 'surfplatta']);
    expect(parsed.lines).toEqual([2, 4]);
  });

  it('reads yes/no in Swedish and data types in any case, and refuses what it cannot read', () => {
    const { rows } = parseAttributeCSV('key,name,dataType,isFilterable\nscreen,Skärm,number,nej\n');
    expect(rows[0]).toMatchObject({ dataType: 'NUMBER', isFilterable: false });
    expect(() => parseAttributeCSV('key,dataType\nscreen,text\n')).toThrow('Row 2: dataType "text"');
    expect(() => parseAttributeCSV('name\nScreen\n')).toThrow('needs a key column');
  });
});
