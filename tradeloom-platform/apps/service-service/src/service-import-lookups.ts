import { Service, ServiceOption, ServiceTemplate } from '@prisma/client';
import type { ServiceCombination } from './service-integrity';

export type TemplateWithOptions = ServiceTemplate & {
  options: ServiceOption[];
};

/**
 * A row's option: by id among its type's active options (an unnamed one has only its id),
 * by name or key among the named ones; without one, the row's current option (same type)
 * or the type's only option. A string is the row's error.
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
      template.options.find(
        (option) => option.isActive && option.id.toLowerCase() === wanted,
      ) ??
      choosable.find(
        (option) =>
          option.label?.toLowerCase() === wanted || option.key === wanted,
      ) ??
      `Invalid service variant "${cell}". Valid options: ${names}`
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
