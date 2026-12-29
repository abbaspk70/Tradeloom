import type { FaqItem } from '@tradeloom/contracts';
import { generateCSV, parseCSV } from '@/lib/csv';
import { CsvFileError, clearable, isClearCell, optionalBoolean } from '@/components/import-export/cells';
import type { CsvSeparator } from '@/lib/csv';
import type { BulkImportServiceTemplateRow, CustomField, ServiceTemplate } from '@/types';
import {
  customFieldColumnKey,
  formatCustomFieldCell,
  parseCustomFieldCell,
} from '@/components/custom-fields/custom-field-values';

// The export's columns, which the import reads by name (any order, any subset but key and name)
const COLUMNS = [
  'key', 'slug', 'name', 'isActive', 'description', 'options', 'optionsLabel', 'iconUrl',
  'warrantyMonths', 'durationMinutes', 'durationMaxMinutes', 'seoTitleTemplate', 'seoDescriptionTemplate', 'faq',
] as const;

const numberText = (value: number | null | undefined): string => (value == null ? '' : String(value));

/** The service types as a CSV file, one column per custom field after the fixed ones. */
export function serviceTemplatesCSV(
  templates: ServiceTemplate[],
  fields: CustomField[],
  separator: CsvSeparator = ',',
): string {
  const headers = [...COLUMNS, ...fields.map(customFieldColumnKey)];
  const rows = templates.map((t) => [
    t.key, t.slug, t.name, String(t.isActive),
    JSON.stringify(t.description), t.options.flatMap((o) => o.label ?? []).join('|'), t.optionsLabel ?? '', t.iconUrl ?? '',
    numberText(t.warrantyMonths), numberText(t.durationMinutes), numberText(t.durationMaxMinutes),
    t.seoTitleTemplate ?? '', t.seoDescriptionTemplate ?? '', JSON.stringify(t.faq),
    ...fields.map((f) => formatCustomFieldCell(t.customFields[f.key])),
  ]);
  return generateCSV(headers, rows, separator);
}

/**
 * The bulk-import rows of a service type CSV. A column missing from the file keeps the
 * stored values; rows without key or name are skipped. Throws a CsvFileError naming the
 * row and column for a cell it cannot read instead of sending a guess.
 */
export function parseServiceTemplateCSV(text: string, fields: CustomField[]): BulkImportServiceTemplateRow[] {
  const [headerCells, ...lines] = parseCSV(text);
  if (!headerCells || lines.length === 0) throw new CsvFileError('needsHeaderAndRow');
  const headers = headerCells.map((header) => header.trim());
  if (!headers.includes('key') || !headers.includes('name')) throw new CsvFileError('needsColumns', { columns: 'key, name' });

  const customColumns = fields
    .map((field) => ({ field, index: headers.indexOf(customFieldColumnKey(field)) }))
    .filter((column) => column.index >= 0);

  return lines.flatMap((cells, index) => {
    // Row 1 is the header
    const rowNumber = index + 2;
    // A column missing from the file reads as empty: kept
    const cell = (column: string) => (headers.includes(column) ? (cells[headers.indexOf(column)] ?? '') : '').trim();
    const key = cell('key');
    const name = cell('name');
    if (!key || !name) return [];

    const row: BulkImportServiceTemplateRow = {
      key,
      name,
      slug: cell('slug') || undefined,
      // Like every import: an empty cell keeps the stored value, '-' clears it
      isActive: optionalBoolean(cell('isActive'), 'isActive', rowNumber),
      description: jsonCell(cell('description'), 'description', rowNumber),
      // Option names, e.g. "Original|Premium": names the type lacks are added
      options: cell('options') || undefined,
      optionsLabel: clearable(cell('optionsLabel'), (v) => v || undefined),
      iconUrl: clearable(cell('iconUrl'), (v) => v || undefined),
      warrantyMonths: clearable(cell('warrantyMonths'), (v) => wholeNumber(v, 'warrantyMonths', rowNumber)),
      durationMinutes: clearable(cell('durationMinutes'), (v) => wholeNumber(v, 'durationMinutes', rowNumber)),
      durationMaxMinutes: clearable(cell('durationMaxMinutes'), (v) => wholeNumber(v, 'durationMaxMinutes', rowNumber)),
      seoTitleTemplate: clearable(cell('seoTitleTemplate'), (v) => v || undefined),
      seoDescriptionTemplate: clearable(cell('seoDescriptionTemplate'), (v) => v || undefined),
      // A JSON list of { question, answer }; the server checks each item; '-' empties it
      faq: isClearCell(cell('faq')) ? [] : faqCell(cell('faq'), rowNumber),
      customFields: customColumns.length ? customFieldCells(customColumns, cells, rowNumber) : undefined,
    };
    return [row];
  });
}

// A JSON cell (description, faq) as the export writes it; refused when unreadable
function jsonCell(text: string, column: string, rowNumber: number): string | undefined {
  if (!text) return undefined;
  try {
    JSON.parse(text);
  } catch {
    throw new CsvFileError('notJson', { row: rowNumber, column });
  }
  return text;
}

// The FAQ goes as a list (description as the JSON text the server parses)
function faqCell(text: string, rowNumber: number): FaqItem[] | undefined {
  const json = jsonCell(text, 'faq', rowNumber);
  return json === undefined ? undefined : (JSON.parse(json) as FaqItem[]);
}

function wholeNumber(text: string | undefined, column: string, rowNumber: number): number | undefined {
  if (!text) return undefined;
  if (!/^\d+$/.test(text)) throw new CsvFileError('notWholeNumber', { row: rowNumber, column, value: text });
  return Number(text);
}

// The custom field cells in the file: empty keeps, '-' clears
function customFieldCells(columns: Array<{ field: CustomField; index: number }>, cells: string[], rowNumber: number) {
  const values = columns.flatMap(({ field, index }) => {
    const text = (cells[index] ?? '').trim();
    if (!text) return [];
    return [[field.key, isClearCell(text) ? null : parseCustomFieldCell(field, text, rowNumber)] as const];
  });
  return values.length > 0 ? Object.fromEntries(values) : undefined;
}
