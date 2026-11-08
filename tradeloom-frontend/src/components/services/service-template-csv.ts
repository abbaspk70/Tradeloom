import type { FaqItem } from '@tradeloom/contracts';
import { generateCSV, parseCSV } from '@/lib/csv';
import type { CsvSeparator } from '@/lib/csv';
import type { BulkImportServiceTemplateRow, CustomField, ServiceTemplate } from '@/types';
import {
  customFieldColumnKey,
  formatCustomFieldCell,
  parseCustomFieldCell,
} from '@/components/custom-fields/custom-field-values';

// The export's columns, which the import reads by name (any order, any subset but key and name)
const COLUMNS = [
  'key', 'slug', 'name', 'isActive', 'isPrimary', 'description', 'options', 'optionsLabel', 'ui',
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
    t.key, t.slug, t.name, String(t.isActive), String(t.isPrimary),
    JSON.stringify(t.description), t.options.flatMap((o) => o.label ?? []).join('|'), t.optionsLabel ?? '', JSON.stringify(t.ui),
    numberText(t.warrantyMonths), numberText(t.durationMinutes), numberText(t.durationMaxMinutes),
    t.seoTitleTemplate ?? '', t.seoDescriptionTemplate ?? '', JSON.stringify(t.faq),
    ...fields.map((f) => formatCustomFieldCell(t.customFields[f.key])),
  ]);
  return generateCSV(headers, rows, separator);
}

const YES = ['true', 'yes', 'ja', '1'];
const NO = ['false', 'no', 'nej', '0'];

/**
 * The bulk-import rows of a service type CSV. A column missing from the file keeps the
 * stored values; rows without key or name are skipped. Throws "Row n: ..." for a cell
 * it cannot read instead of sending a guess.
 */
export function parseServiceTemplateCSV(text: string, fields: CustomField[]): BulkImportServiceTemplateRow[] {
  const [headerCells, ...lines] = parseCSV(text);
  if (!headerCells || lines.length === 0) throw new Error('CSV needs header and data');
  const headers = headerCells.map((header) => header.trim());
  if (!headers.includes('key') || !headers.includes('name')) throw new Error('CSV needs key and name columns');

  const customColumns = fields
    .map((field) => ({ field, index: headers.indexOf(customFieldColumnKey(field)) }))
    .filter((column) => column.index >= 0);

  return lines.flatMap((cells, index) => {
    // Row 1 is the header
    const rowNumber = index + 2;
    const has = (column: string) => headers.includes(column);
    const cell = (column: string) => (cells[headers.indexOf(column)] ?? '').trim();
    const key = cell('key');
    const name = cell('name');
    if (!key || !name) return [];

    try {
      const row: BulkImportServiceTemplateRow = {
        key,
        name,
        slug: has('slug') ? cell('slug') : undefined,
        // An empty cell keeps the stored value
        isActive: has('isActive') ? optionalBoolean(cell('isActive'), 'isActive') : undefined,
        isPrimary: has('isPrimary') ? optionalBoolean(cell('isPrimary'), 'isPrimary') : undefined,
        description: has('description') ? cell('description') : undefined,
        // Option names, e.g. "Original|Premium": names the type lacks are added
        options: has('options') ? cell('options') || undefined : undefined,
        optionsLabel: has('optionsLabel') ? cell('optionsLabel') || null : undefined,
        ui: has('ui') ? cell('ui') : undefined,
        // An empty cell clears these
        warrantyMonths: has('warrantyMonths') ? wholeNumberOrNull(cell('warrantyMonths'), 'warrantyMonths') : undefined,
        durationMinutes: has('durationMinutes') ? wholeNumberOrNull(cell('durationMinutes'), 'durationMinutes') : undefined,
        durationMaxMinutes: has('durationMaxMinutes')
          ? wholeNumberOrNull(cell('durationMaxMinutes'), 'durationMaxMinutes')
          : undefined,
        seoTitleTemplate: has('seoTitleTemplate') ? cell('seoTitleTemplate') || null : undefined,
        seoDescriptionTemplate: has('seoDescriptionTemplate') ? cell('seoDescriptionTemplate') || null : undefined,
        // A JSON list of { question, answer }; the server checks each item
        faq: has('faq') && cell('faq') ? (JSON.parse(cell('faq')) as FaqItem[]) : undefined,
        customFields: customColumns.length
          ? Object.fromEntries(
              customColumns.map(({ field, index: column }) => [field.key, parseCustomFieldCell(field, cells[column] ?? '')]),
            )
          : undefined,
      };
      return [row];
    } catch (err) {
      throw new Error(`Row ${rowNumber}: ${err instanceof Error ? err.message : 'unreadable cell'}`);
    }
  });
}

function optionalBoolean(text: string, column: string): boolean | undefined {
  if (!text) return undefined;
  const answer = text.toLowerCase();
  if (YES.includes(answer)) return true;
  if (NO.includes(answer)) return false;
  throw new Error(`${column} "${text}" is not true or false`);
}

function wholeNumberOrNull(text: string, column: string): number | null {
  if (!text) return null;
  if (!/^\d+$/.test(text)) throw new Error(`${column} "${text}" is not a whole number`);
  return Number(text);
}
