import { generateCSV, normalizeHeader, parseCSV } from '@/lib/csv';
import type { CsvSeparator } from '@/lib/csv';
import { CsvFileError, isClearCell } from '@/components/import-export/cells';
import type { TradeInBasePrice, TradeInPriceImportRow } from '@/types';

// Trade-in base prices as a spreadsheet: one row per device and storage size.
// The import finds the device by entity_id, else entity_slug, else entity (its name).
export const TRADE_IN_PRICE_COLUMNS = ['entity_id', 'entity_slug', 'entity', 'storage', 'price'] as const;

export function tradeInPricesToCSV(prices: TradeInBasePrice[], separator: CsvSeparator = ','): string {
  return generateCSV(
    [...TRADE_IN_PRICE_COLUMNS],
    prices.map((row) => [
      row.entity.id,
      row.entity.slug,
      row.entity.name,
      row.attributeValue?.label ?? '',
      String(row.price),
    ]),
    separator,
  );
}

export interface ParsedTradeInPrices {
  rows: TradeInPriceImportRow[];
  /** The spreadsheet row (header = 1) of each request row, for the error messages */
  lineOf: number[];
}

/**
 * The rows to send. An empty price keeps the stored one (the row is skipped), `-`
 * removes it. Throws on a missing column or an unreadable price, naming the row.
 */
export function parseTradeInPricesCSV(text: string): ParsedTradeInPrices {
  const lines = parseCSV(text);
  if (lines.length < 2) return { rows: [], lineOf: [] };
  const headers = lines[0].map((h) => normalizeHeader(h.trim()));
  const column = (name: string) => headers.indexOf(normalizeHeader(name));
  const [idColumn, slugColumn, nameColumn, storageColumn, priceColumn] = TRADE_IN_PRICE_COLUMNS.map(column);
  if (priceColumn === -1) throw new CsvFileError('needsColumn', { column: 'price' });
  if (idColumn === -1 && slugColumn === -1 && nameColumn === -1) {
    throw new CsvFileError('needsOneOfColumns', { columns: 'entity_id, entity_slug, entity' });
  }

  const cell = (values: string[], index: number) => (index === -1 ? '' : (values[index] ?? '').trim());
  const result: ParsedTradeInPrices = { rows: [], lineOf: [] };
  lines.slice(1).forEach((values, index) => {
    const line = index + 2;
    const entity = cell(values, idColumn) || cell(values, slugColumn) || cell(values, nameColumn);
    const priceText = cell(values, priceColumn);
    if (!entity && !priceText) return;
    if (!entity) throw new CsvFileError('noEntity', { row: line });
    if (!priceText) return;
    let price: number | null = null;
    if (!isClearCell(priceText)) {
      // "4 200,50" and "4200.50" both read as 4200.5
      price = Number(priceText.replace(/\s/g, '').replace(',', '.'));
      if (!Number.isFinite(price) || price < 0) throw new CsvFileError('notPrice', { row: line, column: 'price', value: priceText });
    }
    result.rows.push({ entity, storage: cell(values, storageColumn), price });
    result.lineOf.push(line);
  });
  return result;
}
