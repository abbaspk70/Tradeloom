import { CONTRACT_MESSAGES, CreateShopLocationSchema, WEEKDAYS, type OpeningPeriod } from '@tradeloom/contracts';
import { z } from 'zod';
import { contractText } from '@/lib/api/error-text';
import { addContractIssues } from '@/lib/form-contract';
import type { CreateShopLocationData, OpeningHours, ShopLocation, Weekday } from '@/types';

// Settings → Locations: a location's form (ui-rules.md → 5). Opening hours are one row per day:
// the form edits a day's first period and keeps the further ones the API may hold.

const dayFields = z.object({
  open: z.boolean(),
  opens: z.string(),
  closes: z.string(),
  /** The day's further periods, kept as they are */
  more: z.array(z.object({ opens: z.string(), closes: z.string() })),
});
export type DayForm = z.infer<typeof dayFields>;

const locationFields = z.object({
  name: z.string(),
  slug: z.string(),
  street: z.string(),
  district: z.string(),
  postalCode: z.string(),
  city: z.string(),
  country: z.string(),
  phone: z.string(),
  email: z.string(),
  latitude: z.string(),
  longitude: z.string(),
  isActive: z.boolean(),
  hours: z.object(Object.fromEntries(WEEKDAYS.map((day) => [day, dayFields])) as Record<Weekday, typeof dayFields>),
});
export type LocationForm = z.infer<typeof locationFields>;

// A day opened in the form starts with these
export const DEFAULT_OPENS = '10:00';
export const DEFAULT_CLOSES = '18:00';

function toDayForm(periods: OpeningPeriod[] | undefined): DayForm {
  const [first, ...more] = periods ?? [];
  return { open: !!first, opens: first?.opens ?? DEFAULT_OPENS, closes: first?.closes ?? DEFAULT_CLOSES, more };
}

/** A location as the form shows it, or a new one (open nowhere yet, in Sweden, active) */
export function toLocationForm(location: ShopLocation | null): LocationForm {
  const hours = (location?.openingHours ?? {}) as OpeningHours;
  return {
    name: location?.name ?? '',
    slug: location?.slug ?? '',
    street: location?.street ?? '',
    district: location?.district ?? '',
    postalCode: location?.postalCode ?? '',
    city: location?.city ?? '',
    country: location?.country ?? 'SE',
    phone: location?.phone ?? '',
    email: location?.email ?? '',
    latitude: location?.latitude?.toString() ?? '',
    longitude: location?.longitude?.toString() ?? '',
    isActive: location?.isActive ?? true,
    hours: Object.fromEntries(WEEKDAYS.map((day) => [day, toDayForm(hours[day])])) as Record<Weekday, DayForm>,
  };
}

const orNull = (value: string) => value.trim() || null;
// A comma is the Swedish decimal sign
const coordinate = (value: string) => (value.trim() ? Number(value.trim().replace(',', '.')) : null);

/** The form as POST /locations takes it (PUT /locations/:id takes the same fields); an empty slug is made from the name */
export function toLocationRequest(form: LocationForm): CreateShopLocationData {
  const openingHours = Object.fromEntries(
    WEEKDAYS.map((day) => {
      const row = form.hours[day];
      return [day, row.open ? [{ opens: row.opens, closes: row.closes }, ...row.more] : []];
    }),
  ) as OpeningHours;
  return {
    name: form.name,
    slug: form.slug.trim() || undefined,
    street: form.street,
    district: orNull(form.district),
    postalCode: form.postalCode,
    city: form.city,
    country: form.country.trim().toUpperCase(),
    phone: orNull(form.phone),
    email: orNull(form.email),
    latitude: coordinate(form.latitude),
    longitude: coordinate(form.longitude),
    openingHours,
    isActive: form.isActive,
  };
}

/**
 * The contract's check, with a day's hours checked on its own row first (the contract would only
 * say that some period closes too early); anything else about the hours goes under all of them
 */
export const locationFormSchema = locationFields.superRefine((form, ctx) => {
  let daysFine = true;
  for (const day of WEEKDAYS) {
    const row = form.hours[day];
    if (row.open && !(row.opens < row.closes)) {
      daysFine = false;
      ctx.addIssue({ code: 'custom', path: ['hours', day], message: contractText(CONTRACT_MESSAGES.periodCloses) });
    }
  }
  const request = toLocationRequest(form);
  // The hours are optional in the contract: left out when a row already has its issue
  addContractIssues(CreateShopLocationSchema, daysFine ? request : { ...request, openingHours: undefined }, ctx, (key) => (key === 'openingHours' ? 'hours' : key));
});

/** "mån 10:00–18:00 · lör 11:00–16:00": every period of each open day; null when it is open no day */
export function hoursSummary(hours: OpeningHours, dayName: (day: Weekday) => string): string | null {
  const open = WEEKDAYS.filter((day) => (hours[day] ?? []).length > 0);
  if (open.length === 0) return null;
  return open.map((day) => `${dayName(day)} ${(hours[day] ?? []).map((period) => `${period.opens}–${period.closes}`).join(', ')}`).join(' · ');
}
