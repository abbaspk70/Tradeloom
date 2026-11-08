/**
 * Shared CSV parsing and generation utilities.
 * Used by the ImportExportDrawer for all domains.
 */

/**
 * Rows of a CSV file. Quoted cells may hold commas, doubled quotes and line breaks (the
 * export writes them that way). Accepts what spreadsheet programs save: a UTF-8 byte
 * order mark, CRLF line ends, and a semicolon separator (Swedish Excel), detected from
 * the header line.
 */
export function parseCSV(text: string): string[][] {
  const content = text.replace(/^\uFEFF/, '');
  const separator = detectSeparator(content);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (inQuotes) {
      if (char === '"' && content[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && content[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell);
  rows.push(row);
  // Blank lines (also the one after a final line break) are not rows
  return rows.filter((cells) => cells.some((value) => value.trim()));
}

// The separator the header line uses outside quotes: a comma unless it has only semicolons
function detectSeparator(content: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (const char of content) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (char === '\n' || char === '\r')) break;
    else if (!inQuotes && char === ',') commas++;
    else if (!inQuotes && char === ';') semicolons++;
  }
  return semicolons > commas ? ';' : ',';
}

/** Normalizes a header string: lowercase, strips whitespace and underscores. */
export function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[\s_]/g, '');
}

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
