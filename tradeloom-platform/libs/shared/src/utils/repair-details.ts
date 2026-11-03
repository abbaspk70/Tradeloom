import type { PartAvailability } from '@tradeloom/contracts';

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
 * part availability. Labels are Swedish until the shop
 * profile has a locale (docs/design/repair-page-data.md, phase 4).
 */
export function repairDetails(service: RepairDetailsSource): RepairDetails {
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
    warrantyLabel: warrantyLabel(warrantyMonths),
    durationMinutes,
    durationMaxMinutes,
    durationLabel: durationLabel(durationMinutes, durationMaxMinutes),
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

const UNITS = [
  { minutes: 1, one: 'min', many: 'min' },
  { minutes: 60, one: 'timme', many: 'timmar' },
  { minutes: 24 * 60, one: 'dag', many: 'dagar' },
];

// A time in the largest unit it reaches: 45 min, 1,5 timmar, 2 dagar
const unitOf = (minutes: number) =>
  [...UNITS].reverse().find((unit) => minutes >= unit.minutes) ?? UNITS[0];

const inUnit = (minutes: number, unit: (typeof UNITS)[number]) =>
  decimal(minutes / unit.minutes);

const withUnit = (minutes: number, unit = unitOf(minutes)) => {
  const value = minutes / unit.minutes;
  return `${inUnit(minutes, unit)} ${value === 1 ? unit.one : unit.many}`;
};

/**
 * "30 min", or a range: in the lower end's unit while the upper end is at most one
 * of the next unit ("30–60 min", "2–24 timmar"), else each end in its own
 * ("30 min–2 timmar", "1–2 dagar").
 */
export function durationLabel(
  minutes: number | null,
  maxMinutes: number | null = null,
): string {
  if (minutes == null) return '';
  if (maxMinutes == null || maxMinutes <= minutes) return withUnit(minutes);
  const low = unitOf(minutes);
  const next = UNITS[UNITS.indexOf(low) + 1];
  const high = !next || maxMinutes <= next.minutes ? low : unitOf(maxMinutes);
  return high === low
    ? `${inUnit(minutes, low)}–${inUnit(maxMinutes, low)} ${low.many}`
    : `${withUnit(minutes)}–${withUnit(maxMinutes)}`;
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
