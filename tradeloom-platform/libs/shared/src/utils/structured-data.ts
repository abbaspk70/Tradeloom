import type { FaqItem, PartAvailability } from '@tradeloom/contracts';

// Structured data (schema.org JSON-LD) Tradeloom builds for a page; the store only
// prints it in a <script type="application/ld+json"> (docs/design/repair-page-data.md).
export type JsonLd = Record<string, unknown>;

const SCHEMA = 'https://schema.org';

const AVAILABILITY: Record<PartAvailability, string> = {
  in_stock: `${SCHEMA}/InStock`,
  order: `${SCHEMA}/BackOrder`,
  unavailable: `${SCHEMA}/OutOfStock`,
};

// An offer's price: exact, or for a starting price the lowest it can be (schema.org
// price is the exact amount, so a starting price goes in a PriceSpecification)
function offerPrice(price: number, currency: string, isFrom?: boolean): JsonLd {
  return isFrom
    ? {
        priceSpecification: {
          '@type': 'PriceSpecification',
          minPrice: price,
          priceCurrency: currency,
        },
        priceCurrency: currency,
      }
    : { price, priceCurrency: currency };
}

export interface RepairJsonLdSource {
  name: string;
  price?: number | null;
  // A starting price ("från 1 990 kr")
  priceIsFrom?: boolean;
  currency: string;
  // ISO 8601: the running campaign's end, so the offer says until when it holds
  campaignEndsAt?: string | null;
  availability: PartAvailability;
  warrantyMonths: number | null;
  seoDescription: string | null;
  faq: FaqItem[];
  serviceTemplate: { name: string };
  // The shop, as the offer's provider (organizationJsonLd); null without a profile
  provider?: JsonLd | null;
  // The active locations it is offered at (locationPlace)
  availableAtOrFrom?: JsonLd[];
}

/** A repair page: the repair as a Service with its Offer, and its FAQ. */
export function repairJsonLd(repair: RepairJsonLdSource): JsonLd {
  const service: JsonLd = {
    '@type': 'Service',
    name: repair.name,
    serviceType: repair.serviceTemplate.name,
    ...(repair.provider && { provider: repair.provider }),
    ...(repair.seoDescription && { description: repair.seoDescription }),
    ...(repair.price != null && {
      offers: {
        '@type': 'Offer',
        ...offerPrice(repair.price, repair.currency, repair.priceIsFrom),
        availability: AVAILABILITY[repair.availability],
        ...(repair.campaignEndsAt && {
          priceValidUntil: repair.campaignEndsAt.slice(0, 10),
        }),
        ...(repair.availableAtOrFrom?.length && {
          availableAtOrFrom: repair.availableAtOrFrom,
        }),
        ...(repair.warrantyMonths && {
          warranty: {
            '@type': 'WarrantyPromise',
            durationOfWarranty: {
              '@type': 'QuantitativeValue',
              value: repair.warrantyMonths,
              unitCode: 'MON',
            },
          },
        }),
      },
    }),
  };
  const faq: JsonLd[] =
    repair.faq.length > 0
      ? [
          {
            '@type': 'FAQPage',
            mainEntity: repair.faq.map((item) => ({
              '@type': 'Question',
              name: item.question,
              acceptedAnswer: { '@type': 'Answer', text: item.answer },
            })),
          },
        ]
      : [];
  return { '@context': SCHEMA, '@graph': [service, ...faq] };
}

export interface PricedRepair {
  name: string;
  price?: number | null;
  priceIsFrom?: boolean;
  currency: string;
  isActive: boolean;
}

// Only active repairs with a price are offered
const offered = (repairs: PricedRepair[]) =>
  repairs.filter(
    (repair): repair is PricedRepair & { price: number } =>
      repair.isActive && repair.price != null,
  );

/**
 * What a device's repair-price page shows about its repairs: the lowest price of
 * its active repairs ("från 499 kr") and how many there are. A type, not an
 * interface: sync data must stay a Record.
 */
export type RepairPriceSummary = {
  priceFrom: number | null;
  repairCount: number;
};

/** The lowest and highest of the prices set; null when none is. */
export function priceRange(prices: (number | null | undefined)[]): {
  priceFrom: number | null;
  priceTo: number | null;
} {
  const set = prices.filter((price): price is number => price != null);
  return set.length > 0
    ? { priceFrom: Math.min(...set), priceTo: Math.max(...set) }
    : { priceFrom: null, priceTo: null };
}

export function repairPriceSummary(
  repairs: PricedRepair[],
): RepairPriceSummary {
  return {
    priceFrom: priceRange(offered(repairs).map((repair) => repair.price))
      .priceFrom,
    repairCount: repairs.filter((repair) => repair.isActive).length,
  };
}

/**
 * A device's repair-price page: one Service named like the page, with the price
 * range of its repairs and each repair as an offer. Null without a priced repair.
 * `availableAtOrFrom`: the active locations (locationPlace), where every repair is offered.
 */
export function deviceRepairsJsonLd(
  pageName: string,
  repairs: PricedRepair[],
  provider: JsonLd | null = null,
  availableAtOrFrom: JsonLd[] = [],
): JsonLd | null {
  const priced = offered(repairs);
  if (priced.length === 0) return null;
  const prices = priced.map((repair) => repair.price);
  const currency = priced[0].currency;
  return {
    '@context': SCHEMA,
    '@type': 'Service',
    name: pageName,
    ...(provider && { provider }),
    offers: {
      '@type': 'AggregateOffer',
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      priceCurrency: currency,
      offerCount: priced.length,
      ...(availableAtOrFrom.length > 0 && { availableAtOrFrom }),
    },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: pageName,
      itemListElement: priced.map((repair) => ({
        '@type': 'Offer',
        ...offerPrice(repair.price, repair.currency, repair.priceIsFrom),
        itemOffered: { '@type': 'Service', name: repair.name },
      })),
    },
  };
}
