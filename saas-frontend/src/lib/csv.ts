/**
 * Shared CSV parsing and generation utilities.
 * Used by the ImportExportDrawer for all domains.
 */

/** Parses a single CSV line, correctly handling quoted values with embedded commas. */
export function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        // Escaped double-quote inside a quoted field
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

/** Normalizes a header string: lowercase, strips whitespace and underscores. */
export function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[\s_]/g, '');
}

/** Escapes a single value for safe CSV output (wraps in quotes, escapes inner quotes). */
export function escapeCSVValue(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

/** Generates a CSV string from a header row and data rows. */
export function generateCSV(headers: string[], rows: string[][]): string {
  const headerLine = headers.join(',');
  const rowLines = rows.map(row => row.map(val => escapeCSVValue(val)).join(','));
  return [headerLine, ...rowLines].join('\n');
}

/** Triggers a browser file download with the given CSV content. */
export function downloadCSV(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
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
