import type { CustomField, CustomFieldChanges, CustomFieldValue, CustomFieldValues } from '@/types';
import { CsvFileError } from '@/components/import-export/cells';

// A list cell in CSV files: "Sprucken skärm | Touch svarar inte"
const LIST_SEPARATOR = '|';

/**
 * What a form sends for its fields: every shown field, null when emptied, so a
 * cleared value is removed. Fields not shown keep their stored values.
 */
export function customFieldChanges(fields: CustomField[], values: CustomFieldValues): CustomFieldChanges {
  return Object.fromEntries(fields.map((field) => [field.key, cleaned(values[field.key])]));
}

// Lists are edited line by line: blank lines are dropped, empty lists cleared
function cleaned(value: CustomFieldValue | undefined): CustomFieldValue | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return value;
  const items = value.map((item) => item.trim()).filter(Boolean);
  return items.length > 0 ? items : null;
}

export function formatCustomFieldCell(value: CustomFieldValue | undefined): string {
  if (value === undefined) return '';
  if (Array.isArray(value)) return value.join(` ${LIST_SEPARATOR} `);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return String(value);
}

const YES = ['yes', 'true', 'ja', '1'];
const NO = ['no', 'false', 'nej', '0'];

/** A CSV cell as the field's value: null for an empty cell; throws a CsvFileError naming the row when it cannot be read. */
export function parseCustomFieldCell(field: CustomField, text: string, rowNumber: number): CustomFieldValue | null {
  const cell = text.trim();
  if (!cell) return null;
  switch (field.type) {
    case 'text':
      return cell;
    case 'number': {
      const number = Number(cell.replace(',', '.'));
      if (!Number.isFinite(number)) throw new CsvFileError('notNumber', { row: rowNumber, column: field.label, value: cell });
      return number;
    }
    case 'boolean': {
      const answer = cell.toLowerCase();
      if (YES.includes(answer)) return true;
      if (NO.includes(answer)) return false;
      throw new CsvFileError('notYesNo', { row: rowNumber, column: field.label, value: cell });
    }
    case 'textList':
      return cell.split(LIST_SEPARATOR).map((item) => item.trim()).filter(Boolean);
  }
}

// CSV column key of a custom field (next to the fixed columns)
export const customFieldColumnKey = (field: CustomField) => `custom.${field.key}`;
