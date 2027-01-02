/**
 * Shared CSV parsing and generation utilities.
 * Used by the ImportExportDrawer for all domains.
 */

// The reading is shared with the server (chat-service reads a shop's price list from a link)
export { normalizeHeader, parseCSV } from '@tradeloom/contracts';

/** Escapes a single value for safe CSV output (wraps in quotes, escapes inner quotes). */
export function escapeCSVValue(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export type CsvSeparator = ',' | ';';

/**
 * The separator Excel expects for the shop's language: Swedish Excel splits CSV files on
 * ';' (the decimal separator is ','), English on ','. The import reads either.
 */
export const separatorForLocale = (locale: string): CsvSeparator => (locale === 'sv-SE' ? ';' : ',');

/** Generates a CSV string from a header row and data rows. */
export function generateCSV(headers: string[], rows: string[][], separator: CsvSeparator = ','): string {
  const headerLine = headers.map(escapeCSVValue).join(separator);
  const rowLines = rows.map(row => row.map(val => escapeCSVValue(val)).join(separator));
  return [headerLine, ...rowLines].join('\n');
}

/**
 * Triggers a browser file download with the given CSV content. The UTF-8 byte order
 * mark makes Excel read å, ä and ö correctly (without it, it guesses the old Windows
 * encoding); parseCSV drops it again on import.
 */
export function downloadCSV(content: string, filename: string): void {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Parses a string as boolean. Returns undefined if value is empty or unrecognised. */
export function parseBooleanValue(value: string | undefined): boolean | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return undefined;
}
