import {
  DEFAULT_LOCALE,
  attributePlaceholderValues,
  emptyAttributePlaceholder,
  fillPlaceholders,
} from '@tradeloom/contracts';
import type {
  CustomFieldValues,
  FaqItem,
  Locale,
  PlaceholderValues,
} from '@tradeloom/contracts';
import { resolveCustomFields } from './custom-fields';
import { STORE_LABELS, formatMoney, formatPrice } from './store-labels';

/** What a repair's placeholders are filled with: values its sync data already holds. */
export interface RepairPlaceholderSource {
  name: string;
  price?: number | null;
  // A starting price: {price} and {price_from} say "från"
  priceIsFrom?: boolean;
  // The lowest and highest price of its type for its device and variant, itself included
  priceFrom?: number | null;
  priceTo?: number | null;
  // Its currency (SEK when not sent)
  currency?: string;
  // The repair's booking link, filled in (bookingUrlFor)
  bookingUrl?: string | null;
  // The shop's language (BusinessProfile.locale)
  business?: { locale: Locale } | null;
  variantLabel?: string | null;
  warrantyLabel?: string;
  durationLabel?: string;
  // attributes: its device's value labels per attribute key, for {attribute.<key>}
  entity?: { name: string; attributes?: Record<string, string[]> } | null;
  entityVariant?: { name: string } | null;
  serviceTemplate?: { name: string } | null;
}

// "från 1 290 kr" when its type's options differ in price or its price is a starting
// price, "2 400 kr" otherwise
const priceFromText = (
  data: RepairPlaceholderSource,
  locale: Locale,
): string => {
  const { priceFrom, priceTo } = data;
  if (priceFrom == null) return '';
  const text = formatMoney(priceFrom, locale, data.currency ?? 'SEK');
  return data.priceIsFrom || (priceTo != null && priceTo > priceFrom)
    ? `${STORE_LABELS[locale].from} ${text}`
    : text;
};

// "1 299", or "från 1 299" for a starting price (templates write "{price} kr")
const priceText = (data: RepairPlaceholderSource, locale: Locale): string => {
  if (data.price == null) return '';
  const text = formatPrice(data.price, locale);
  return data.priceIsFrom ? `${STORE_LABELS[locale].from} ${text}` : text;
};

export function repairPlaceholderValues(
  data: RepairPlaceholderSource,
): PlaceholderValues {
  const locale = data.business?.locale ?? DEFAULT_LOCALE;
  return {
    service_name: data.name,
    template_name: data.serviceTemplate?.name ?? '',
    entity_name: data.entity?.name ?? '',
    entity_variant_name: data.entityVariant?.name ?? '',
    variant_name: data.variantLabel ?? '',
    price: priceText(data, locale),
    price_from: priceFromText(data, locale),
    booking_url: data.bookingUrl ?? '',
    warranty: data.warrantyLabel ?? '',
    duration: data.durationLabel ?? '',
    ...attributePlaceholderValues(data.entity?.attributes),
  };
}

/**
 * A repair's texts as it sends them, placeholders filled. A type, not an
 * interface: sync data must stay a Record.
 */
export type RepairTexts = {
  // The repair's own description, else its repair type's
  descriptionHtml: string;
  // The part type's description
  partDescription: string;
  // The repair's own, else from the repair type's template; null when neither is set
  seoTitle: string | null;
  seoDescription: string | null;
  // The repair's custom field values over its type's, text filled
  customFields: CustomFieldValues;
  // The repair type's questions and answers
  faq: FaqItem[];
};

export interface RepairTextsSource {
  // Its part type
  serviceOption: { description: string | null };
  seoTitle: string | null;
  seoDescription: string | null;
  // Its own description (HTML); empty sends the template's
  descriptionHtml: string | null;
  customFields: unknown;
  serviceTemplate: {
    description: unknown;
    seoTitleTemplate: string | null;
    seoDescriptionTemplate: string | null;
    customFields: unknown;
    faq: unknown;
  };
}

// A description is stored as { html_template, placeholders }
const descriptionHtmlOf = (description: unknown): string => {
  const html = (description as { html_template?: unknown } | null)
    ?.html_template;
  return typeof html === 'string' ? html : '';
};

const orNull = (text: string): string | null => (text.trim() ? text : null);

// The stored faq column (checked on write); anything else counts as none
const faqOf = (faq: unknown): FaqItem[] =>
  Array.isArray(faq) ? (faq as FaqItem[]) : [];

export function repairTexts(
  service: RepairTextsSource,
  values: PlaceholderValues,
): RepairTexts {
  const template = service.serviceTemplate;
  // An attribute the device has no value for is filled empty
  const fallback = emptyAttributePlaceholder;
  const fill = (text: string | null | undefined) =>
    text ? fillPlaceholders(text, values, { fallback }) : '';
  const customFields = Object.fromEntries(
    Object.entries(
      resolveCustomFields(template.customFields, service.customFields),
    ).map(([key, value]) => [
      key,
      typeof value === 'string'
        ? fill(value)
        : Array.isArray(value)
          ? value.map((item) => fill(item))
          : value,
    ]),
  );
  return {
    descriptionHtml: fillPlaceholders(
      service.descriptionHtml?.trim()
        ? service.descriptionHtml
        : descriptionHtmlOf(template.description),
      values,
      { html: true, fallback },
    ),
    partDescription: fill(service.serviceOption.description),
    seoTitle: orNull(service.seoTitle || fill(template.seoTitleTemplate)),
    seoDescription: orNull(
      service.seoDescription || fill(template.seoDescriptionTemplate),
    ),
    customFields,
    // Answers may hold simple HTML, so their values are escaped
    faq: faqOf(template.faq).map((item) => ({
      question: fill(item.question),
      answer: fillPlaceholders(item.answer, values, { html: true, fallback }),
    })),
  };
}
