import { OpeningHoursSchema, WEEKDAYS } from '@tradeloom/contracts';
import type { Locale, OpeningHours, Weekday } from '@tradeloom/contracts';
import { STORE_LABELS } from './store-labels';
import { organizationJsonLd } from './business';
import type { BusinessSyncData } from './business';
import type { JsonLd } from './structured-data';

/** A stored openingHours value; anything unreadable counts as no hours. */
export function toOpeningHours(value: unknown): OpeningHours {
  const parsed = OpeningHoursSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

const periodsText = (hours: OpeningHours, day: Weekday, locale: Locale) => {
  const periods = hours[day] ?? [];
  return periods.length === 0
    ? STORE_LABELS[locale].closed
    : periods.map((p) => `${p.opens} – ${p.closes}`).join(', ');
};

/**
 * One line per run of days with the same hours, Monday first:
 * "Måndag – Fredag: 10:00 – 18:00\nLördag: 11:00 – 16:00\nSöndag: Stängt".
 * Empty when no day has hours.
 */
export function openingHoursLabel(hours: OpeningHours, locale: Locale): string {
  if (WEEKDAYS.every((day) => (hours[day] ?? []).length === 0)) return '';
  const names = STORE_LABELS[locale].weekdays;
  const lines: string[] = [];
  let start = 0;
  for (let i = 1; i <= WEEKDAYS.length; i++) {
    const text = periodsText(hours, WEEKDAYS[start], locale);
    if (i < WEEKDAYS.length && periodsText(hours, WEEKDAYS[i], locale) === text)
      continue;
    const days =
      i - 1 === start
        ? names[WEEKDAYS[start]]
        : `${names[WEEKDAYS[start]]} – ${names[WEEKDAYS[i - 1]]}`;
    lines.push(`${days}: ${text}`);
    start = i;
  }
  return lines.join('\n');
}

export interface LocationJsonLdSource {
  name: string;
  slug: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  email: string | null;
  openingHours: OpeningHours;
}

const DAY_OF_WEEK: Record<Weekday, string> = {
  monday: 'https://schema.org/Monday',
  tuesday: 'https://schema.org/Tuesday',
  wednesday: 'https://schema.org/Wednesday',
  thursday: 'https://schema.org/Thursday',
  friday: 'https://schema.org/Friday',
  saturday: 'https://schema.org/Saturday',
  sunday: 'https://schema.org/Sunday',
};

/** Where a repair is offered: a location named and placed, for an Offer's availableAtOrFrom. */
export function locationPlace(location: LocationJsonLdSource): JsonLd {
  return {
    '@type': 'LocalBusiness',
    name: location.name,
    address: {
      '@type': 'PostalAddress',
      streetAddress: location.street,
      postalCode: location.postalCode,
      addressLocality: location.city,
      addressCountry: location.country,
    },
  };
}

/** A location page: a LocalBusiness of the business Organization, with its hours. */
export function locationJsonLd(
  location: LocationJsonLdSource,
  business: BusinessSyncData,
): JsonLd {
  const organization = organizationJsonLd(business);
  const specification = WEEKDAYS.flatMap((day) =>
    (location.openingHours[day] ?? []).map((period) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: DAY_OF_WEEK[day],
      opens: period.opens,
      closes: period.closes,
    })),
  );
  return {
    '@context': 'https://schema.org',
    ...locationPlace(location),
    ...(location.latitude != null &&
      location.longitude != null && {
        geo: {
          '@type': 'GeoCoordinates',
          latitude: location.latitude,
          longitude: location.longitude,
        },
      }),
    ...(location.phone && { telephone: location.phone }),
    ...(location.email && { email: location.email }),
    ...(specification.length > 0 && {
      openingHoursSpecification: specification,
    }),
    ...(organization && { parentOrganization: organization }),
  };
}
