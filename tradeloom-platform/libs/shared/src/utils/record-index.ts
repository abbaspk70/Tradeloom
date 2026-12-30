import { importMessage } from '@tradeloom/contracts';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isGuid = (text: string) => GUID.test(text);

export interface NamedRecord {
  id: string;
  name: string;
  // The unique handle a file may use instead of the name: a key, a slug (the id
  // when the record has none)
  handle: string;
}

/**
 * The records a CSV column may name, found by id, then by handle, then by name (all
 * case-insensitive). A name several records share is ambiguous: the row must use the
 * handle or id. Used by the service, entity and node imports.
 */
export class RecordIndex<T extends NamedRecord> {
  private readonly byId = new Map<string, T>();
  private readonly byHandle = new Map<string, T>();
  private readonly byName = new Map<string, T[]>();

  constructor(records: T[]) {
    for (const record of records) this.add(record);
  }

  /** A record written by the import, so later rows can name it. */
  add(record: T): void {
    this.byId.set(record.id.toLowerCase(), record);
    this.byHandle.set(record.handle.toLowerCase(), record);
    const name = record.name.toLowerCase();
    this.byName.set(name, [...(this.byName.get(name) ?? []), record]);
  }

  /** The record, every record sharing the name (ambiguous), or undefined. */
  find(cell: string): T | T[] | undefined {
    const text = cell.trim().toLowerCase();
    const named = this.byName.get(text) ?? [];
    return (
      this.byId.get(text) ??
      this.byHandle.get(text) ??
      (named.length > 1 ? named : named[0])
    );
  }
}

/** A find's record, or the row's error. */
export function found<T extends NamedRecord>(
  result: T | T[] | undefined,
  cell: string,
  what: string,
  handleName: string,
): T | string {
  if (result === undefined)
    return importMessage('recordNotFound', { what, cell });
  if (!Array.isArray(result)) return result;
  const values = {
    what,
    cell,
    count: String(result.length),
    handles: result.map((record) => record.handle).join(', '),
    handleName,
  };
  return handleName === 'id'
    ? importMessage('recordAmbiguousId', values)
    : importMessage('recordAmbiguous', values);
}

/**
 * The id of the record a cell names, null for an empty cell; throws the row's error
 * (imports that collect thrown errors per row).
 */
export function idOfCell<T extends NamedRecord>(
  index: RecordIndex<T>,
  cell: string | null | undefined,
  what: string,
  handleName: string,
): string | null {
  const text = cell?.trim();
  if (!text) return null;
  const record = found(index.find(text), text, what, handleName);
  if (typeof record === 'string') throw new Error(record);
  return record.id;
}
