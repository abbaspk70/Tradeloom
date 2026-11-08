// How every CSV import reads a cell: empty keeps the stored value, CLEAR_CELL clears it,
// anything unreadable stops the import with the row instead of being dropped

/**
 * A cell holding only this clears the value. An empty cell keeps it, so a file with
 * fewer columns or rows cannot wipe data.
 */
export const CLEAR_CELL = '-';

export const isClearCell = (value: string | undefined): boolean => value?.trim() === CLEAR_CELL;

/** null when the cell clears the value, else what `read` makes of it */
export function clearable<T>(value: string | undefined, read: (value: string | undefined) => T): T | null {
  return isClearCell(value) ? null : read(value);
}

/**
 * For the entity and node imports, whose API clears a column it gets as an empty string
 * (references and texts) and keeps one it does not get.
 */
export const clearedAsEmpty = (value: string | undefined): string | undefined => (isClearCell(value) ? '' : value);

const YES = ['true', 'yes', 'ja', '1'];
const NO = ['false', 'no', 'nej', '0'];

/** A yes/no cell, also in Swedish; empty keeps the stored value */
export function optionalBoolean(value: string | undefined, column: string, rowNumber: number): boolean | undefined {
  const text = value?.trim().toLowerCase();
  if (!text) return undefined;
  if (YES.includes(text)) return true;
  if (NO.includes(text)) return false;
  throw new Error(`Row ${rowNumber}: ${column} "${value}" is not yes or no`);
}
