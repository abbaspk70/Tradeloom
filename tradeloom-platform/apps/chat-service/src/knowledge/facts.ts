import {
  DEFAULT_CURRENCY,
  bookingUrlFor,
  fillPlaceholders,
  placeholdersIn,
  formatMoney,
  isOffered,
  openingHoursLabel,
  profileLocale,
  repairDetails,
  toOpeningHours,
  shopDate,
} from '@app/shared';
import type { Locale, RepairDetailsSource, TradeInDevice } from '@app/shared';
import { createHash } from 'node:crypto';
import type { ChatKnowledgeSource } from '@prisma/client';
import { textParts } from './page-text';

// The chat's facts (docs/design/chatbot.md § 3): what the bot may say about a record,
// as text. Labels are English (the bot answers in the visitor's language); values are
// in the shop's own format, as its store shows them.

/** One row of the shop's knowledge copy, before it is stored */
export type KnowledgeFact = {
  sourceType: ChatKnowledgeSource;
  sourceId: string;
  groupId: string | null;
  title: string;
  body: string;
  // What a tool computes with (trade_in facts only)
  data?: TradeInEstimateData;
};

type Price = number | { toString(): string } | null;

/** The shop as every fact needs it: its business profile, or the defaults */
export type ShopContext = {
  tenantId: string;
  locale: Locale;
  currency: string;
  name: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  bookingUrl: string | null;
  // The chat settings: where a service is shown, and where a device's trade-in is made,
  // on the shop's website
  serviceLink: string | null;
  tradeInLink: string | null;
};

/** A shop without the chat's page links (a fact that uses neither) */
export const NO_LINKS = { serviceLink: null, tradeInLink: null };

export function shopContext(
  tenantId: string,
  profile: {
    name: string;
    website: string | null;
    email: string | null;
    phone: string | null;
    bookingUrl: string | null;
    locale: string;
    currency: string;
  } | null,
  links: { serviceLink: string | null; tradeInLink: string | null },
): ShopContext {
  return {
    tenantId,
    locale: profileLocale(profile),
    currency: profile?.currency ?? DEFAULT_CURRENCY,
    name: profile?.name ?? null,
    website: profile?.website ?? null,
    email: profile?.email ?? null,
    phone: profile?.phone ?? null,
    bookingUrl: profile?.bookingUrl ?? null,
    serviceLink: links.serviceLink,
    tradeInLink: links.tradeInLink,
  };
}

const money = (price: Price, shop: ShopContext) =>
  formatMoney(Number(price), shop.locale, shop.currency);

// The shop's date: a campaign from midnight on the 24th starts on the 24th
const day = (date: Date) => shopDate(date);

// "Label: value" lines, leaving out the empty ones
const lines = (entries: [string, string | null | undefined][]) =>
  entries
    .filter((entry): entry is [string, string] => !!entry[1])
    .map(([label, value]) => `${label}: ${value}`)
    .join('\n');

export interface ServiceFactSource extends RepairDetailsSource {
  id: string;
  name: string;
  slug: string;
  price: Price;
  priceIsFrom: boolean;
  isActive: boolean;
  campaignPrice: Price;
  campaignStartsAt: Date | null;
  campaignEndsAt: Date | null;
  entityId: string;
  entity: { name: string; slug: string };
  entityVariant: { name: string } | null;
  serviceOption: RepairDetailsSource['serviceOption'] & {
    label: string | null;
  };
  serviceTemplate: RepairDetailsSource['serviceTemplate'] & {
    name: string;
    isActive: boolean;
  };
}

/**
 * A service as the store offers it, or null when the store does not (inactive, or
 * of an inactive type). A campaign is written with its dates, not as the current
 * price: the copy is not rebuilt when a campaign starts or ends.
 */
export function serviceFact(
  service: ServiceFactSource,
  shop: ShopContext,
  at: Date = new Date(),
): KnowledgeFact | null {
  if (!isOffered(service)) return null;
  const details = repairDetails(service, shop.locale);
  const price =
    service.price == null
      ? null
      : `${service.priceIsFrom ? 'from ' : ''}${money(service.price, shop)}`;
  const campaignRuns =
    service.campaignPrice != null &&
    (!service.campaignEndsAt || at < service.campaignEndsAt);
  const campaign = campaignRuns
    ? [
        money(service.campaignPrice, shop),
        service.campaignStartsAt && service.campaignStartsAt > at
          ? `from ${day(service.campaignStartsAt)}`
          : null,
        service.campaignEndsAt
          ? `until ${day(service.campaignEndsAt)}`
          : 'until further notice',
      ]
        .filter(Boolean)
        .join(' ')
    : null;
  // The booking link and the service page link fill the same placeholders
  const linkValues = {
    serviceSlug: service.slug,
    serviceName: service.name,
    entitySlug: service.entity.slug,
    entityName: service.entity.name,
  };
  return {
    sourceType: 'service',
    sourceId: service.id,
    groupId: service.entityId,
    title: service.name,
    body: lines([
      ['For', service.entity.name],
      ['Variant', service.entityVariant?.name],
      ['Service type', service.serviceTemplate.name],
      ['Option', service.serviceOption.label],
      ['Price', price],
      ['Campaign price', campaign],
      ['Time', details.durationLabel],
      ['Warranty', details.warrantyLabel],
      ['Availability', details.availabilityLabel],
      ['Page', bookingUrlFor(shop.serviceLink, linkValues)],
      ['Booking', bookingUrlFor(shop.bookingUrl, linkValues)],
    ]),
  };
}

export interface LocationFactSource {
  id: string;
  name: string;
  street: string;
  district: string | null;
  postalCode: string;
  city: string;
  phone: string | null;
  email: string | null;
  openingHours: unknown;
  isActive: boolean;
}

/** An active location with its address, contacts (the shop's when empty) and hours */
export function locationFact(
  location: LocationFactSource,
  shop: ShopContext,
): KnowledgeFact | null {
  if (!location.isActive) return null;
  const hours = openingHoursLabel(
    toOpeningHours(location.openingHours),
    shop.locale,
  );
  return {
    sourceType: 'location',
    sourceId: location.id,
    groupId: null,
    title: location.name,
    body: [
      lines([
        [
          'Address',
          `${location.street}, ${location.postalCode} ${location.city}`,
        ],
        ['District', location.district],
        ['Phone', location.phone ?? shop.phone],
        ['Email', location.email ?? shop.email],
      ]),
      hours ? `Opening hours:\n${hours}` : 'Opening hours: not given',
    ].join('\n'),
  };
}

/** The shop itself, from its business profile; null without one */
export function businessFact(shop: ShopContext): KnowledgeFact | null {
  if (!shop.name) return null;
  return {
    sourceType: 'business',
    sourceId: shop.tenantId,
    groupId: null,
    title: shop.name,
    body: lines([
      ['Website', shop.website],
      ['Email', shop.email],
      ['Phone', shop.phone],
      // A link with a service's placeholders belongs to each service, not the shop
      ['Booking', shop.bookingUrl?.includes('{') ? null : shop.bookingUrl],
      ['Prices in', shop.currency],
    ]),
  };
}

export interface TradeInFactSource {
  id: string;
  name: string;
  slug: string;
}

/**
 * What the trade-in estimate tool computes with (ChatKnowledge.data of a trade_in fact):
 * the device's base prices and its questions with the percentage each answer takes off,
 * as the store's picker has them (loadTradeInDevice). Colour and other asked attributes
 * do not change the price and are left out.
 */
export type TradeInEstimateData = {
  // The shop's money format, for the estimate's figures
  locale: Locale;
  currency: string;
  roundingStep: number;
  storageLabel: string | null;
  prices: { storage: string | null; price: number }[];
  questions: {
    label: string;
    multiple: boolean;
    answers: { label: string; percent: number }[];
  }[];
};

/**
 * An entity's trade-in base prices (one, or one per value such as storage) and the
 * questions the estimate asks. The prices are the most the shop pays: the offer is
 * lower for faults and final when checked. The percentages stay out of the text (the
 * tool computes with them); the sale itself is made on the shop's trade-in page.
 */
export function tradeInFact(
  entity: TradeInFactSource,
  device: TradeInDevice,
  shop: ShopContext,
): KnowledgeFact | null {
  if (device.prices.length === 0) return null;
  const data: TradeInEstimateData = {
    locale: shop.locale,
    currency: shop.currency,
    roundingStep: device.roundingStep,
    storageLabel: device.storageLabel,
    prices: device.prices.map(({ storage, price }) => ({ storage, price })),
    questions: device.questions.map((question) => ({
      label: question.label,
      multiple: question.multiple,
      answers: question.answers.map(({ label, percent }) => ({
        label,
        percent,
      })),
    })),
  };
  const page = bookingUrlFor(shop.tradeInLink, {
    entitySlug: entity.slug,
    entityName: entity.name,
    serviceSlug: '',
    serviceName: '',
  });
  return {
    sourceType: 'trade_in',
    sourceId: entity.id,
    groupId: entity.id,
    title: `Trade-in: ${entity.name}`,
    body: [
      ...data.prices.map(
        (base) =>
          `${base.storage ?? 'Base price'}: up to ${money(base.price, shop)}`,
      ),
      'The base price is for one without faults; the offer is lower for faults and is final only when the shop has checked it.',
      ...(data.questions.length > 0
        ? [
            `Questions for an estimate${data.storageLabel && data.prices.length > 1 ? ` (after the ${data.storageLabel})` : ''}:`,
            ...data.questions.map(
              (question) =>
                `- ${question.label}${question.multiple ? ' (one or more)' : ''}: ${question.answers.map((answer) => answer.label).join(' / ')}`,
            ),
          ]
        : []),
      ...(page ? [`Trade-in page: ${page}`] : []),
    ].join('\n'),
    data,
  };
}

/** One of the shop's own questions and answers, as the bot reads it */
export function questionFact(row: {
  id: string;
  question: string;
  answer: string;
}): KnowledgeFact {
  return {
    sourceType: 'faq',
    sourceId: row.id,
    groupId: null,
    title: row.question,
    body: row.answer,
  };
}

export interface ServiceTypeFaqSource {
  id: string;
  name: string;
  // The stored FAQ column: [{ question, answer }] (checked on write); anything else is none
  faq: unknown;
}

// What a general entry may name: the type itself, and the device in general words (an
// entry about one repair's price, time, warranty or option is the service's own fact)
const GENERAL_PLACEHOLDERS = new Set(['template_name', 'entity_name']);
// A trade-in entry may name the device in general words only
const TRADE_IN_GENERAL_PLACEHOLDERS = new Set(['entity_name']);

type FaqEntry = { question: string; answer: string };

// The entries that say the same for every record they are shown on
const generalEntries = (
  faq: unknown,
  general: ReadonlySet<string> = GENERAL_PLACEHOLDERS,
): FaqEntry[] =>
  (Array.isArray(faq) ? faq : []).flatMap((item: unknown) => {
    const { question, answer } = (item ?? {}) as Record<string, unknown>;
    if (typeof question !== 'string' || typeof answer !== 'string') return [];
    if (!question.trim() || !answer.trim()) return [];
    return placeholdersIn(`${question} ${answer}`).every((name) =>
      general.has(name),
    )
      ? [{ question, answer }]
      : [];
  });

/**
 * The shop's service types' general questions and answers (their FAQ, shown on every
 * repair page of a type), one fact per distinct entry: several types with the same entry
 * ("Behöver jag boka tid?" on 16 of them) give one fact naming them, so a search is not
 * filled with copies. One type's entry: "Skärmbyte: Vad är skillnaden …?", its name in
 * {template_name}; a shared one says "the repair". {entity_name} becomes "the device".
 * An entry naming any other placeholder ({price}, {duration}, {warranty}, {variant_name},
 * an attribute) is about one repair and left out: the services' facts have those values.
 * The id is the entry's text, so the same text keeps its row's id across rebuilds.
 */
export function serviceTypeFaqFacts(
  templates: ServiceTypeFaqSource[],
): KnowledgeFact[] {
  const byText = new Map<string, { entry: FaqEntry; types: string[] }>();
  for (const template of templates) {
    for (const entry of generalEntries(template.faq)) {
      const key = `${entry.question}\n${entry.answer}`;
      const group = byText.get(key) ?? { entry, types: [] };
      if (!group.types.includes(template.name)) group.types.push(template.name);
      byText.set(key, group);
    }
  }
  return [...byText.entries()].map(([key, { entry, types }]) => {
    const values = {
      template_name: types.length === 1 ? types[0] : 'the repair',
      entity_name: 'the device',
    };
    const question = fillPlaceholders(entry.question, values);
    return {
      sourceType: 'service_type_faq' as const,
      sourceId: createHash('sha256').update(key).digest('hex').slice(0, 32),
      groupId: null,
      title: types.length === 1 ? `${types[0]}: ${question}` : question,
      body: [
        fillPlaceholders(entry.answer, values),
        `Service types: ${types.join(', ')}`,
      ].join('\n'),
    };
  });
}

/**
 * The trade-in pages' shared questions and answers (TradeInSettings.faq), one fact per
 * entry, titled "Trade-in: …". {entity_name} becomes "the device"; an entry naming any
 * other placeholder ({max_price}, the series or brand) is about one device and left out:
 * the trade-in facts and the estimate have its price. The id is the entry's text.
 */
export function tradeInFaqFacts(faq: unknown): KnowledgeFact[] {
  const values = { entity_name: 'the device' };
  // An entry saved twice is one fact (its id is its text)
  const byText = new Map(
    generalEntries(faq, TRADE_IN_GENERAL_PLACEHOLDERS).map((entry) => [
      `${entry.question}\n${entry.answer}`,
      entry,
    ]),
  );
  return [...byText.entries()].map(([key, entry]) => ({
    sourceType: 'trade_in_faq' as const,
    sourceId: createHash('sha256').update(key).digest('hex').slice(0, 32),
    groupId: null,
    title: `Trade-in: ${fillPlaceholders(entry.question, values)}`,
    body: fillPlaceholders(entry.answer, values),
  }));
}

export interface SimpleServiceFactSource {
  id: string;
  name: string;
  category: string | null;
  price: Price;
  priceIsFrom: boolean;
  priceTo: Price | null;
  duration: string | null;
  description: string | null;
  link: string | null;
  bookingLink: string | null;
}

/** "from 499 kr", "500–900 kr", "499 kr", or after a look at the job */
function simplePriceText(
  service: SimpleServiceFactSource,
  shop: ShopContext,
): string {
  if (service.price == null)
    return 'given after the shop has looked at the job';
  if (service.priceTo != null) {
    return `${money(service.price, shop)} to ${money(service.priceTo, shop)}`;
  }
  return `${service.priceIsFrom ? 'from ' : ''}${money(service.price, shop)}`;
}

/** A chat-only shop's own service (ChatSimpleService): what the bot says about it, like a service */
export function simpleServiceFact(
  service: SimpleServiceFactSource,
  shop: ShopContext,
): KnowledgeFact {
  return {
    sourceType: 'chat_service',
    sourceId: service.id,
    groupId: null,
    title: service.name,
    body: lines([
      ['Category', service.category],
      ['Price', simplePriceText(service, shop)],
      ['Time', service.duration],
      ['About', service.description?.replace(/\s+/g, ' ')],
      ['Page', service.link],
      // The service's own booking link, else the shop's; one with placeholders is filled per
      // catalog service, and these have no entity or slug
      [
        'Booking',
        service.bookingLink ??
          (shop.bookingUrl?.includes('{') ? null : shop.bookingUrl),
      ],
    ]),
  };
}

/**
 * A read web page's facts, one per part of its text (sourceId `<page>:<n>`, groupId the
 * page): the title says it is the shop's page, the body gives its address. None while it is
 * unticked or has no text.
 */
export function webPageFacts(page: {
  id: string;
  url: string;
  title: string | null;
  text: string | null;
  included: boolean;
}): KnowledgeFact[] {
  if (!page.included || !page.text) return [];
  const parts = textParts(page.text);
  const name = page.title || page.url;
  return parts.map((part, index) => ({
    sourceType: 'web_page',
    sourceId: `${page.id}:${index + 1}`,
    groupId: page.id,
    title:
      parts.length > 1
        ? `Web page: ${name} (part ${index + 1} of ${parts.length})`
        : `Web page: ${name}`,
    body: `Page: ${page.url}\n${part}`,
  }));
}
