import { parseCSV, normalizeHeader } from '@/lib/csv';
import type { ImportRowError } from '@tradeloom/contracts';
import type { ColumnDef } from './types';

/** The file lacks required columns (their CSV headers), shown in the reader's language */
export class MissingColumnsError extends Error {
  constructor(readonly columns: string[]) {
    super(`Missing required column(s): ${columns.map(c => `"${c}"`).join(', ')}`);
  }
}

/** Rows of an import CSV keyed by canonical column key (headers matched by key, label or alias). */
export function parseCSVFile(
  text: string,
  importColumns: ColumnDef[],
): Record<string, string>[] {
  const lines = parseCSV(text);
  if (lines.length < 2) return [];

  const rawHeaders = lines[0].map(h => h.trim());
  const normalizedHeaders = rawHeaders.map(h => normalizeHeader(h));

  // Map canonical column key → CSV column index
  const columnIndexMap = new Map<string, number>();
  for (const col of importColumns) {
    const allAliases = [col.key, col.label, ...(col.aliases ?? [])].map(a =>
      normalizeHeader(a),
    );
    const idx = normalizedHeaders.findIndex(h => allAliases.includes(h));
    if (idx !== -1) {
      columnIndexMap.set(col.key, idx);
    }
  }

  // Validate required columns are present in the header
  const missingRequired = importColumns.filter(
    col => col.required && !columnIndexMap.has(col.key),
  );
  if (missingRequired.length > 0) {
    throw new MissingColumnsError(missingRequired.map(c => c.label));
  }

  // Discover dynamic attr: columns (e.g. 'attr:color', 'attr:storage')
  const attrColumns: Array<{ key: string; index: number }> = [];
  rawHeaders.forEach((h, idx) => {
    if (normalizeHeader(h).startsWith('attr:')) {
      attrColumns.push({ key: h.trim(), index: idx });
    }
  });

  // Determine which column to use for blank-row detection (first required column)
  const firstRequiredKey = importColumns.find(c => c.required)?.key;
  const firstRequiredIndex = firstRequiredKey ? columnIndexMap.get(firstRequiredKey) : undefined;

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i];

    // Skip blank rows (empty first-required-column value)
    if (firstRequiredIndex !== undefined && !values[firstRequiredIndex]?.trim()) {
      continue;
    }

    const row: Record<string, string> = {};
    for (const [key, idx] of columnIndexMap) {
      const val = values[idx]?.trim() ?? '';
      if (val) row[key] = val;
    }
    for (const attrCol of attrColumns) {
      const val = values[attrCol.index]?.trim() ?? '';
      if (val) row[attrCol.key] = val;
    }

    if (Object.keys(row).length > 0) {
      rows.push(row);
    }
  }

  return rows;
}

/**
 * Import errors with the row as the spreadsheet numbers it: the API counts the rows it
 * was sent from 1, the spreadsheet counts the header as row 1.
 */
export function spreadsheetRows(errors: ImportRowError[]): ImportRowError[] {
  return errors.map(({ row, error }) => ({ row: row + 1, error }));
}
