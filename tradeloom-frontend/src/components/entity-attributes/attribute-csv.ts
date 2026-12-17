import { AttributeDataTypeValues } from '@tradeloom/contracts';
import { generateCSV, parseCSV } from '@/lib/csv';
import type { CsvSeparator } from '@/lib/csv';
import { optionalBoolean } from '@/components/import-export/cells';
import type { AttributeDataType, AttributeImportRow, EntityAttribute } from '@/types';

// One row per value; an attribute without values has one row with value and label empty
const COLUMNS = ['key', 'name', 'dataType', 'unit', 'isFilterable', 'singleValue', 'value', 'label'] as const;

/** The shop's attributes and values in the import's format, in their screen order */
export function attributesCSV(attributes: EntityAttribute[], separator: CsvSeparator = ','): string {
  const rows = attributes.flatMap((attribute) => {
    const own = [
      attribute.key, attribute.name, attribute.dataType, attribute.unit ?? '',
      String(attribute.isFilterable), String(attribute.singleValue),
    ];
    const values = attribute.values ?? [];
    return values.length === 0 ? [[...own, '', '']] : values.map((value) => [...own, value.value, value.label]);
  });
  return generateCSV([...COLUMNS], rows, separator);
}

export interface ParsedAttributeCSV {
  rows: AttributeImportRow[];
  // The spreadsheet row of each import row (the header is row 1), for the server's errors
  lines: number[];
}

/**
 * The import rows of an attribute CSV: rows without a key are skipped, empty cells left
 * out. Throws "Row n: ..." for a cell it cannot read.
 */
export function parseAttributeCSV(text: string): ParsedAttributeCSV {
  const [headerCells, ...lines] = parseCSV(text);
  if (!headerCells || lines.length === 0) throw new Error('The CSV needs a header and at least one row');
  const headers = headerCells.map((header) => header.trim());
  if (!headers.includes('key')) throw new Error('The CSV needs a key column');

  const parsed: ParsedAttributeCSV = { rows: [], lines: [] };
  lines.forEach((cells, index) => {
    const rowNumber = index + 2;
    const cell = (column: string) => {
      const at = headers.indexOf(column);
      const text = at >= 0 ? (cells[at] ?? '').trim() : '';
      return text || undefined;
    };
    const key = cell('key');
    if (!key) return;
    parsed.rows.push({
      key,
      name: cell('name'),
      dataType: dataTypeCell(cell('dataType'), rowNumber),
      unit: cell('unit'),
      isFilterable: optionalBoolean(cell('isFilterable'), 'isFilterable', rowNumber),
      singleValue: optionalBoolean(cell('singleValue'), 'singleValue', rowNumber),
      value: cell('value'),
      label: cell('label'),
    });
    parsed.lines.push(rowNumber);
  });
  if (parsed.rows.length === 0) throw new Error('No row of the CSV has a key');
  return parsed;
}

function dataTypeCell(text: string | undefined, rowNumber: number): AttributeDataType | undefined {
  if (!text) return undefined;
  const upper = text.toUpperCase();
  const known = AttributeDataTypeValues.find((type) => type === upper);
  if (!known) throw new Error(`Row ${rowNumber}: dataType "${text}" is not one of ${AttributeDataTypeValues.join(', ')}`);
  return known;
}
