import { fillPlaceholders } from '@tradeloom/contracts';
import type {
  CustomFieldValues,
  FaqItem,
  PlaceholderValues,
} from '@tradeloom/contracts';
import { resolveCustomFields } from './custom-fields';

/** What a repair's placeholders are filled with: values its sync data already holds. */
export interface RepairPlaceholderSource {
  name: string;
  price?: number | null;
  // The lowest and highest price of its type for its device and variant, itself included
  priceFrom?: number | null;
  priceTo?: number | null;
  variantLabel?: string | null;
  warrantyLabel?: string;
  durationLabel?: string;
  entity?: { name: string } | null;
  entityVariant?: { name: string } | null;
  serviceTemplate?: { name: string } | null;
}

// "1 299", or "99,50" when the price has öre
const formatPrice = (price: number): string => {
  const decimals = Number.isInteger(price) ? 0 : 2;
  return price.toLocaleString('sv-SE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

// "från 1 290 kr" when its type's options differ in price, "2 400 kr" when they do not
const priceFromText = (
  priceFrom: number | null | undefined,
  priceTo: number | null | undefined,
): string => {
  if (priceFrom == null) return '';
  const text = `${formatPrice(priceFrom)} kr`;
  return priceTo != null && priceTo > priceFrom ? `från ${text}` : text;
};

export function repairPlaceholderValues(
  data: RepairPlaceholderSource,
): PlaceholderValues {
  return {
    service_name: data.name,
    template_name: data.serviceTemplate?.name ?? '',
    entity_name: data.entity?.name ?? '',
    entity_variant_name: data.entityVariant?.name ?? '',
    variant_name: data.variantLabel ?? '',
    price: data.price != null ? formatPrice(data.price) : '',
    price_from: priceFromText(data.priceFrom, data.priceTo),
    warranty: data.warrantyLabel ?? '',
    duration: data.durationLabel ?? '',
  };
}

/**
 * A repair's texts as it sends them, placeholders filled. A type, not an
 * interface: sync data must stay a Record.
 */
export type RepairTexts = {
  // The repair type's description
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
  const fill = (text: string | null | undefined) =>
    text ? fillPlaceholders(text, values) : '';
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
      descriptionHtmlOf(template.description),
      values,
      { html: true },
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
      answer: fillPlaceholders(item.answer, values, { html: true }),
    })),
  };
}
