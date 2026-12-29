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
  throw new CsvFileError('notYesNo', { row: rowNumber, column, value: value ?? '' });
}

// A file's problem, shown in the reader's language (`csvErrors.<key>`, csvErrorText); the
// English message is for logs and tests
const CSV_ERRORS = {
  notYesNo: 'Row {row}: {column} "{value}" is not yes or no',
  needsHeaderAndRow: 'The CSV needs a header and at least one row',
  needsColumn: 'The CSV needs a {column} column',
  noRowWithKey: 'No row of the CSV has a key',
  notOneOf: 'Row {row}: {column} "{value}" is not one of {allowed}',
  notNumber: 'Row {row}: {column} "{value}" is not a number',
  notWholeNumber: 'Row {row}: {column} "{value}" is not a whole number',
  notPrice: 'Row {row}: {column} "{value}" is not a price',
  notDate: 'Row {row}: {column} "{value}" is not a date',
  notServiceId: 'Row {row}: ID "{value}" is not a service id',
  notJson: 'Row {row}: {column} is not valid JSON',
  needsColumns: 'The CSV needs the columns {columns}',
  needsOneOfColumns: 'The CSV needs one of the columns {columns}',
  noEntity: 'Row {row}: no entity',
} as const;
export type CsvErrorKey = keyof typeof CSV_ERRORS;
export type CsvErrorValues = Record<string, string | number>;

/** A CSV file the screen cannot read, with what is wrong and where */
export class CsvFileError extends Error {
  constructor(
    readonly key: CsvErrorKey,
    readonly values: CsvErrorValues = {},
  ) {
    super(CSV_ERRORS[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? '')));
  }
}
