import {
  DEFAULT_LOCALE,
  LOCALES,
  fillPlaceholders,
} from '@tradeloom/contracts';
import type { Locale } from '@tradeloom/contracts';
import type { JsonLd } from './structured-data';

/**
 * The shop's business profile as repairs' and pages' sync data carry it. A tenant
 * without a profile sends no business and the default language. A type, not an
 * interface: sync data must stay a Record.
 */
export type BusinessSyncData = {
  name: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  locale: Locale;
};

export interface BusinessProfileRow {
  name: string;
  website: string | null;
  email: string | null;
  phone: string | null;
  bookingUrl: string | null;
  locale: string;
}

const isLocale = (locale: string): locale is Locale =>
  (LOCALES as readonly string[]).includes(locale);

export function toBusinessSyncData(
  profile: BusinessProfileRow | null,
): BusinessSyncData {
  return {
    name: profile?.name ?? null,
    website: profile?.website ?? null,
    email: profile?.email ?? null,
    phone: profile?.phone ?? null,
    locale:
      profile && isLocale(profile.locale) ? profile.locale : DEFAULT_LOCALE,
  };
}

/** A repair's booking link: the profile's, with its service and entity filled in. */
export function bookingUrlFor(
  template: string | null | undefined,
  values: { serviceSlug: string; entitySlug: string },
): string | null {
  if (!template) return null;
  return fillPlaceholders(
    template,
    {},
    {
      fallback: (name) =>
        name === 'service_slug'
          ? encodeURIComponent(values.serviceSlug)
          : name === 'entity_slug'
            ? encodeURIComponent(values.entitySlug)
            : undefined,
    },
  );
}

/**
 * The business as a schema.org Organization, for a page's `provider`; null without
 * a profile. Its `@id` lets the locations (phase 5, next step) point to it.
 */
export function organizationJsonLd(business: BusinessSyncData): JsonLd | null {
  if (!business.name) return null;
  return {
    '@type': 'Organization',
    ...(business.website && { '@id': `${business.website}#organization` }),
    name: business.name,
    ...(business.website && { url: business.website }),
    ...(business.phone && { telephone: business.phone }),
    ...(business.email && { email: business.email }),
  };
}
