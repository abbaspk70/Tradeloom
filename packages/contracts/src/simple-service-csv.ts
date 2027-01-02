import { z } from 'zod';
import { SaveChatSimpleServiceSchema } from './chat.contracts';
import type { SaveChatSimpleServiceDto } from './chat.contracts';
import { normalizeHeader } from './csv';

/**
 * The CSV file of a chat-only shop's services (docs/design/onboarding.md OB3), read by the
 * dashboard's Import CSV and by chat-service's price list from a link (docs/design/chatbot.md
 * L6). The export's columns are the import's, so a shop can export, edit in a spreadsheet and
 * import again. Each row is the whole service: an empty cell clears its field.
 */
export const SIMPLE_SERVICE_COLUMNS = [
  { key: 'name', label: 'Service' },
  { key: 'category', label: 'Category' },
  { key: 'price', label: 'Price' },
  { key: 'priceTo', label: 'Price to' },
  { key: 'priceIsFrom', label: 'From price' },
  { key: 'duration', label: 'Time' },
  { key: 'description', label: 'Description' },
  { key: 'link', label: 'Link' },
  { key: 'bookingLink', label: 'Booking link' },
] as const;
type ColumnKey = (typeof SIMPLE_SERVICE_COLUMNS)[number]['key'];

// Headers the import also reads: the keys, and the Swedish a shop may type
const ALIASES: Record<string, ColumnKey> = {
  name: 'name',
  tjänst: 'name',
  kategori: 'category',
  pris: 'price',
  pristill: 'priceTo',
  priceto: 'priceTo',
  priceisfrom: 'priceIsFrom',
  frånpris: 'priceIsFrom',
  duration: 'duration',
  tid: 'duration',
  beskrivning: 'description',
  länk: 'link',
  url: 'link',
  bokningslänk: 'bookingLink',
  bookinglink: 'bookingLink',
};
const columnOf = (header: string): ColumnKey | undefined => {
  const normalized = normalizeHeader(header);
  return (
    SIMPLE_SERVICE_COLUMNS.find(
      (column) => normalizeHeader(column.label) === normalized,
    )?.key ?? ALIASES[normalized]
  );
};

const YES = ['yes', 'ja', 'true', '1', 'x'];
const NO = ['no', 'nej', 'false', '0', ''];

/**
 * A typed price as a number: spaces and a currency word are ignored, a comma is the decimal
 * mark ("1 990 kr", "499,50"); empty is no price (given after a look at the job); anything
 * else is undefined, so the form can say so.
 */
export function parseSimplePrice(text: string): number | null | undefined {
  const cleaned = text.replace(/\s|kr|sek|:-/gi, '').replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Number(cleaned);
}

/**
 * A problem with the file, as a message key of `chat.simpleServices.import.problems` and its
 * values; `column` is the file's own header (the CSV's headers are English in every
 * language), `message` a schema's message (shown through contractText)
 */
export const SimpleServiceCsvProblemSchema = z.union([
  z.object({ problem: z.enum(['noServiceColumn', 'noServices']) }),
  z.object({
    problem: z.enum(['notANumber', 'notYesNo']),
    row: z.number().int(),
    value: z.string(),
  }),
  z.object({
    problem: z.enum(['needsHttps', 'isEmpty']),
    row: z.number().int(),
    column: z.string(),
  }),
  z.object({
    problem: z.literal('invalid'),
    row: z.number().int(),
    column: z.string(),
    message: z.string(),
  }),
]);
export type SimpleServiceCsvProblem = z.infer<
  typeof SimpleServiceCsvProblemSchema
>;

export type SimpleServiceCsvResult = {
  rows: SaveChatSimpleServiceDto[];
  errors: SimpleServiceCsvProblem[];
};

/**
 * A parsed CSV table (parseCSV: header first) as the import's rows, each checked with the
 * API's own schema; errors name the spreadsheet row (the header is row 1). Empty lines are skipped.
 */
export function readSimpleServiceCsv(
  table: string[][],
): SimpleServiceCsvResult {
  const [header = [], ...lines] = table;
  const columns = header.map(columnOf);
  if (!columns.includes('name')) {
    return { rows: [], errors: [{ problem: 'noServiceColumn' }] };
  }
  const rows: SaveChatSimpleServiceDto[] = [];
  const errors: SimpleServiceCsvProblem[] = [];
  lines.forEach((cells, index) => {
    const rowNumber = index + 2;
    if (cells.every((cell) => cell.trim() === '')) return;
    const cell = (key: ColumnKey) => {
      const at = columns.indexOf(key);
      return at === -1 ? '' : (cells[at] ?? '').trim();
    };
    const price = parseSimplePrice(cell('price'));
    const priceTo = parseSimplePrice(cell('priceTo'));
    if (price === undefined || priceTo === undefined) {
      const typed = price === undefined ? cell('price') : cell('priceTo');
      errors.push({ problem: 'notANumber', row: rowNumber, value: typed });
      return;
    }
    const from = cell('priceIsFrom').toLowerCase();
    if (!YES.includes(from) && !NO.includes(from)) {
      errors.push({
        problem: 'notYesNo',
        row: rowNumber,
        value: cell('priceIsFrom'),
      });
      return;
    }
    const data: SaveChatSimpleServiceDto = {
      name: cell('name'),
      category: cell('category') || null,
      price,
      // A range is never "from"
      priceIsFrom: price != null && priceTo == null && YES.includes(from),
      priceTo,
      duration: cell('duration') || null,
      description: cell('description') || null,
      link: cell('link') || null,
      bookingLink: cell('bookingLink') || null,
    };
    const checked = SaveChatSimpleServiceSchema.safeParse(data);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      const column =
        SIMPLE_SERVICE_COLUMNS.find((entry) => entry.key === issue.path[0])
          ?.label ?? 'Service';
      if (issue.path[0] === 'link' || issue.path[0] === 'bookingLink')
        errors.push({ problem: 'needsHttps', row: rowNumber, column });
      else if (issue.code === 'too_small')
        errors.push({ problem: 'isEmpty', row: rowNumber, column });
      else
        errors.push({
          problem: 'invalid',
          row: rowNumber,
          column,
          message: issue.message,
        });
      return;
    }
    rows.push(data);
  });
  if (rows.length === 0 && errors.length === 0)
    errors.push({ problem: 'noServices' });
  return { rows, errors };
}
