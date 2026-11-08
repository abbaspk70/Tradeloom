import { describe, expect, it } from 'vitest';
import type { CustomField } from '@/types';
import { customFieldChanges, formatCustomFieldCell, parseCustomFieldCell } from './custom-field-values';

const field = (key: string, type: CustomField['type']) => ({ key, label: key, type }) as CustomField;

describe('custom field values', () => {
  it('sends every shown field, null when emptied, and drops blank list lines', () => {
    const fields = [field('note', 'text'), field('faults', 'textList'), field('empty', 'textList'), field('gone', 'text')];
    expect(customFieldChanges(fields, { note: 'x', faults: [' a ', '', 'b'], empty: [' '], hidden: 'kept' })).toEqual({
      note: 'x',
      faults: ['a', 'b'],
      empty: null,
      gone: null,
    });
  });

  it('formats cells for the CSV export', () => {
    expect(formatCustomFieldCell(['a', 'b'])).toBe('a | b');
    expect(formatCustomFieldCell(true)).toBe('yes');
    expect(formatCustomFieldCell(false)).toBe('no');
    expect(formatCustomFieldCell(12.5)).toBe('12.5');
    expect(formatCustomFieldCell(undefined)).toBe('');
  });

  it('reads cells back, accepting Swedish answers and decimal commas', () => {
    expect(parseCustomFieldCell(field('n', 'number'), '12,5')).toBe(12.5);
    expect(parseCustomFieldCell(field('b', 'boolean'), 'Ja')).toBe(true);
    expect(parseCustomFieldCell(field('b', 'boolean'), 'nej')).toBe(false);
    expect(parseCustomFieldCell(field('l', 'textList'), 'a | b |')).toEqual(['a', 'b']);
    expect(parseCustomFieldCell(field('t', 'text'), '  ')).toBeNull();
  });

  it('refuses a cell it cannot read', () => {
    expect(() => parseCustomFieldCell(field('n', 'number'), 'ten')).toThrow('n: "ten" is not a number');
    expect(() => parseCustomFieldCell(field('b', 'boolean'), 'kanske')).toThrow('is not yes or no');
  });
});
