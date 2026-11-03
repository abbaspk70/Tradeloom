import { Service, ServiceOption, ServiceTemplate } from '@prisma/client';
import type { ServiceCombination } from './service-integrity';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isGuid = (text: string) => GUID.test(text);

export type TemplateWithOptions = ServiceTemplate & {
  options: ServiceOption[];
};
export interface NamedRecord {
  id: string;
  name: string;
  // The unique handle a file may use instead of the name: a type's key, a slug
  handle: string;
}

/**
 * The records a CSV column may name, found by id, then by handle, then by name (all
 * case-insensitive). A name several records share is ambiguous: the row must use the
 * handle or id.
 */
export class RecordIndex<T extends NamedRecord> {
  private readonly byId = new Map<string, T>();
  private readonly byHandle = new Map<string, T>();
  private readonly byName = new Map<string, T[]>();

  constructor(records: T[]) {
    for (const record of records) {
      this.byId.set(record.id.toLowerCase(), record);
      this.byHandle.set(record.handle.toLowerCase(), record);
      const name = record.name.toLowerCase();
      this.byName.set(name, [...(this.byName.get(name) ?? []), record]);
    }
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
  if (result === undefined) return `${what} "${cell}" not found`;
  if (!Array.isArray(result)) return result;
  return `${what} "${cell}" matches ${result.length}: ${result
    .map((record) => record.handle)
    .join(', ')}; use the ${handleName} or id`;
}

/**
 * A row's option: by id, name or key among its type's active named options; without
 * one, the row's current option (same type) or the type's only option. A string is the
 * row's error.
 */
export function optionOf(
  template: TemplateWithOptions,
  cell: string | null | undefined,
  current: string | undefined,
): ServiceOption | string {
  // Named options a row may choose
  const choosable = template.options.filter(
    (option) => option.label && option.isActive,
  );
  const names = choosable.map((option) => option.label).join(', ');
  if (cell) {
    const wanted = cell.trim().toLowerCase();
    return (
      choosable.find(
        (option) =>
          option.id === wanted ||
          option.label?.toLowerCase() === wanted ||
          option.key === wanted,
      ) ?? `Invalid service variant "${cell}". Valid options: ${names}`
    );
  }
  const kept = template.options.find((option) => option.id === current);
  if (kept) return kept;
  if (template.options.length === 1) return template.options[0];
  return `Template "${template.name}" has options; choose one of ${names}`;
}

const combinationKey = (combination: ServiceCombination) =>
  [
    combination.entityId,
    combination.serviceTemplateId,
    combination.serviceOptionId,
    combination.entityVariantId ?? '',
  ].join('|');

type CombinationHolder = ServiceCombination & Pick<Service, 'id' | 'name'>;

/**
 * Which service holds each combination while an import runs: the database's at the
 * start, moved as rows are written (rows are written in file order).
 */
export class TakenCombinations {
  private readonly holders = new Map<string, Pick<Service, 'id' | 'name'>>();

  constructor(services: CombinationHolder[]) {
    for (const service of services) this.take(service);
  }

  /** The name of another service holding the combination. */
  heldBy(combination: ServiceCombination, serviceId?: string) {
    const holder = this.holders.get(combinationKey(combination));
    return holder && holder.id !== serviceId ? holder.name : undefined;
  }

  /** A service written: it holds its new combination and no longer its old one. */
  move(service: CombinationHolder, previous?: ServiceCombination) {
    if (previous) {
      const key = combinationKey(previous);
      if (this.holders.get(key)?.id === service.id) this.holders.delete(key);
    }
    this.take(service);
  }

  private take(service: CombinationHolder) {
    this.holders.set(combinationKey(service), {
      id: service.id,
      name: service.name,
    });
  }
}
