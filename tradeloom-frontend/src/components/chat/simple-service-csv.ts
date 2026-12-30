import { SaveChatSimpleServiceSchema } from '@tradeloom/contracts';
import { normalizeHeader } from '@/lib/csv';
import type { ChatSimpleService, SaveChatSimpleServiceData } from '@/types';
import { parsePrice } from './chat-simple-service';

/**
 * The CSV file of a chat-only shop's services (docs/design/onboarding.md OB3): the export's
 * columns are the import's, so a shop can export, edit in a spreadsheet and import again.
 * Each row is the whole service: an empty cell clears its field.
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
  return SIMPLE_SERVICE_COLUMNS.find((column) => normalizeHeader(column.label) === normalized)?.key ?? ALIASES[normalized];
};

const YES = ['yes', 'ja', 'true', '1', 'x'];
const NO = ['no', 'nej', 'false', '0', ''];

/** The export: header labels and one row per service, prices with a decimal comma for a Swedish file */
export function simpleServiceCsv(services: ChatSimpleService[], decimalComma: boolean): { headers: string[]; rows: string[][] } {
  const price = (value: number | null) => (value == null ? '' : decimalComma ? String(value).replace('.', ',') : String(value));
  return {
    headers: SIMPLE_SERVICE_COLUMNS.map((column) => column.label),
    rows: services.map((service) => [
      service.name,
      service.category ?? '',
      price(service.price),
      price(service.priceTo),
      service.priceIsFrom ? 'yes' : 'no',
      service.duration ?? '',
      service.description ?? '',
      service.link ?? '',
      service.bookingLink ?? '',
    ]),
  };
}

/**
 * A problem with the file, as a message key of `chat.simpleServices.import.problems` and its
 * values; `column` is the file's own header (the CSV's headers are English in every
 * language), `message` a schema's message (shown through contractText)
 */
export type SimpleServiceCsvProblem =
  | { problem: 'noServiceColumn' | 'noServices' }
  | { problem: 'notANumber' | 'notYesNo'; row: number; value: string }
  | { problem: 'needsHttps' | 'isEmpty'; row: number; column: string }
  | { problem: 'invalid'; row: number; column: string; message: string };

export type SimpleServiceCsvResult = { rows: SaveChatSimpleServiceData[]; errors: SimpleServiceCsvProblem[] };

/**
 * A parsed CSV table (parseCSV: header first) as the import's rows, each checked with the
 * API's own schema; errors name the spreadsheet row (the header is row 1). Empty lines are skipped.
 */
export function readSimpleServiceCsv(table: string[][]): SimpleServiceCsvResult {
  const [header = [], ...lines] = table;
  const columns = header.map(columnOf);
  if (!columns.includes('name')) {
    return { rows: [], errors: [{ problem: 'noServiceColumn' }] };
  }
  const rows: SaveChatSimpleServiceData[] = [];
  const errors: SimpleServiceCsvProblem[] = [];
  lines.forEach((cells, index) => {
    const rowNumber = index + 2;
    if (cells.every((cell) => cell.trim() === '')) return;
    const cell = (key: ColumnKey) => {
      const at = columns.indexOf(key);
      return at === -1 ? '' : (cells[at] ?? '').trim();
    };
    const price = parsePrice(cell('price'));
    const priceTo = parsePrice(cell('priceTo'));
    if (price === undefined || priceTo === undefined) {
      const typed = price === undefined ? cell('price') : cell('priceTo');
      errors.push({ problem: 'notANumber', row: rowNumber, value: typed });
      return;
    }
    const from = cell('priceIsFrom').toLowerCase();
    if (!YES.includes(from) && !NO.includes(from)) {
      errors.push({ problem: 'notYesNo', row: rowNumber, value: cell('priceIsFrom') });
      return;
    }
    const data: SaveChatSimpleServiceData = {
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
      const column = SIMPLE_SERVICE_COLUMNS.find((entry) => entry.key === issue.path[0])?.label ?? 'Service';
      if (issue.path[0] === 'link' || issue.path[0] === 'bookingLink') errors.push({ problem: 'needsHttps', row: rowNumber, column });
      else if (issue.code === 'too_small') errors.push({ problem: 'isEmpty', row: rowNumber, column });
      else errors.push({ problem: 'invalid', row: rowNumber, column, message: issue.message });
      return;
    }
    rows.push(data);
  });
  if (rows.length === 0 && errors.length === 0) errors.push({ problem: 'noServices' });
  return { rows, errors };
}
