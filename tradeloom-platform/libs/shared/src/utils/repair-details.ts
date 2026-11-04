import { DEFAULT_LOCALE } from '@tradeloom/contracts';
import type { Locale, PartAvailability } from '@tradeloom/contracts';
import { STORE_LABELS } from './store-labels';

/**
 * What a repair page shows about one repair, resolved from the repair, its part type
 * and its template. A type, not an interface: sync data must stay a Record.
 */
export type RepairDetails = {
  warrantyMonths: number | null;
  warrantyLabel: string;
  durationMinutes: number | null;
  // Upper end of a range ("30–60 min"); null for a single time
  durationMaxMinutes: number | null;
  durationLabel: string;
  availability: PartAvailability;
  availabilityLabel: string;
  // Only while the part is ordered on demand
  leadTimeDays: number | null;
};

interface Duration {
  durationMinutes: number | null;
  durationMaxMinutes: number | null;
}

export interface RepairDetailsSource extends Duration {
  availability: PartAvailability;
  leadTimeDays: number | null;
  // Its part type
  serviceOption: Duration & { warrantyMonths: number | null };
  serviceTemplate: Duration & { warrantyMonths: number | null };
}

/**
 * The repair's warranty (part type, else template), repair time (repair, else part
 * type, else template; a range when that level has an upper end above its time) and
 * part availability, labelled in the shop's language (BusinessProfile.locale).
 */
export function repairDetails(
  service: RepairDetailsSource,
  locale: Locale = DEFAULT_LOCALE,
): RepairDetails {
  const template = service.serviceTemplate;
  const option = service.serviceOption;
  const warrantyMonths = option.warrantyMonths ?? template.warrantyMonths;
  // Minimum and maximum come from the same level: a part type's "60 min" is not
  // the upper end of the template's "30–45 min"
  const level = [service, option, template].find(
    (candidate) => candidate.durationMinutes != null,
  );
  const durationMinutes = level?.durationMinutes ?? null;
  const durationMaxMinutes =
    durationMinutes != null &&
    level?.durationMaxMinutes != null &&
    level.durationMaxMinutes > durationMinutes
      ? level.durationMaxMinutes
      : null;
  const leadTimeDays =
    service.availability === 'order' ? service.leadTimeDays : null;
  return {
    warrantyMonths,
    warrantyLabel: warrantyLabel(warrantyMonths, locale),
    durationMinutes,
    durationMaxMinutes,
    durationLabel: durationLabel(durationMinutes, durationMaxMinutes, locale),
    availability: service.availability,
    availabilityLabel: availabilityLabel(
      service.availability,
      leadTimeDays,
      locale,
    ),
    leadTimeDays,
  };
}

const decimal = (value: number, locale: Locale): string =>
  value.toLocaleString(locale, { maximumFractionDigits: 1 });

export function warrantyLabel(
  months: number | null,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (months == null) return '';
  const labels = STORE_LABELS[locale];
  return months === 0 ? labels.noWarranty : labels.warranty(months);
}

type Unit = (typeof STORE_LABELS)[Locale]['units'][number];

// A time in the largest unit it reaches: 45 min, 1,5 timmar, 2 dagar
const unitOf = (minutes: number, units: Unit[]) =>
  [...units].reverse().find((unit) => minutes >= unit.minutes) ?? units[0];

/**
 * "30 min", or a range: in the lower end's unit while the upper end is at most one
 * of the next unit ("30–60 min", "2–24 timmar"), else each end in its own
 * ("30 min–2 timmar", "1–2 dagar").
 */
export function durationLabel(
  minutes: number | null,
  maxMinutes: number | null = null,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (minutes == null) return '';
  const units = STORE_LABELS[locale].units;
  const inUnit = (value: number, unit: Unit) =>
    decimal(value / unit.minutes, locale);
  const withUnit = (value: number, unit = unitOf(value, units)) =>
    `${inUnit(value, unit)} ${value / unit.minutes === 1 ? unit.one : unit.many}`;
  if (maxMinutes == null || maxMinutes <= minutes) return withUnit(minutes);
  const low = unitOf(minutes, units);
  const next = units[units.indexOf(low) + 1];
  const high =
    !next || maxMinutes <= next.minutes ? low : unitOf(maxMinutes, units);
  return high === low
    ? `${inUnit(minutes, low)}–${inUnit(maxMinutes, low)} ${low.many}`
    : `${withUnit(minutes)}–${withUnit(maxMinutes)}`;
}

export function availabilityLabel(
  availability: PartAvailability,
  leadTimeDays: number | null,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const labels = STORE_LABELS[locale];
  switch (availability) {
    case 'in_stock':
      return labels.inStock;
    case 'order':
      return leadTimeDays ? labels.onOrderDays(leadTimeDays) : labels.onOrder;
    case 'unavailable':
      return labels.unavailable;
  }
}
