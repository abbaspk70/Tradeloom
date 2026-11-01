import type { PartAvailability } from '@tradeloom/contracts';
import { findVariantOption } from './variant-options';

/**
 * What a repair page shows about one repair, resolved from the repair, its part type
 * and its template. A type, not an interface: sync data must stay a Record.
 */
export type RepairDetails = {
  warrantyMonths: number | null;
  warrantyLabel: string;
  durationMinutes: number | null;
  durationLabel: string;
  availability: PartAvailability;
  availabilityLabel: string;
  // Only while the part is ordered on demand
  leadTimeDays: number | null;
};

export interface RepairDetailsSource {
  variantKey: string | null;
  availability: PartAvailability;
  leadTimeDays: number | null;
  durationMinutes: number | null;
  serviceTemplate: {
    variantSchema: unknown;
    warrantyMonths: number | null;
    durationMinutes: number | null;
  };
}

/**
 * The repair's warranty (part type, else template), repair time (repair, else part
 * type, else template) and part availability. Labels are Swedish until the shop
 * profile has a locale (docs/design/repair-page-data.md, phase 4).
 */
export function repairDetails(service: RepairDetailsSource): RepairDetails {
  const template = service.serviceTemplate;
  const option = service.variantKey
    ? findVariantOption(service.variantKey, template.variantSchema)
    : undefined;
  const warrantyMonths = option?.warrantyMonths ?? template.warrantyMonths;
  const durationMinutes =
    service.durationMinutes ??
    option?.durationMinutes ??
    template.durationMinutes;
  const leadTimeDays =
    service.availability === 'order' ? service.leadTimeDays : null;
  return {
    warrantyMonths,
    warrantyLabel: warrantyLabel(warrantyMonths),
    durationMinutes,
    durationLabel: durationLabel(durationMinutes),
    availability: service.availability,
    availabilityLabel: availabilityLabel(service.availability, leadTimeDays),
    leadTimeDays,
  };
}

const decimal = (value: number): string =>
  value.toLocaleString('sv-SE', { maximumFractionDigits: 1 });

export function warrantyLabel(months: number | null): string {
  if (months == null) return '';
  if (months === 0) return 'Ingen garanti';
  return months === 1 ? '1 månads garanti' : `${months} månaders garanti`;
}

export function durationLabel(minutes: number | null): string {
  if (minutes == null) return '';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const hours = minutes / 60;
    return `${decimal(hours)} ${hours === 1 ? 'timme' : 'timmar'}`;
  }
  const days = minutes / (24 * 60);
  return `${decimal(days)} ${days === 1 ? 'dag' : 'dagar'}`;
}

export function availabilityLabel(
  availability: PartAvailability,
  leadTimeDays: number | null,
): string {
  switch (availability) {
    case 'in_stock':
      return 'I lager';
    case 'order':
      if (!leadTimeDays) return 'Beställs';
      return `Beställs, ${leadTimeDays} ${leadTimeDays === 1 ? 'dag' : 'dagar'}`;
    case 'unavailable':
      return 'Ej tillgänglig';
  }
}
