import { fillPlaceholders } from '@tradeloom/contracts';
import type {
  FaqItem,
  Locale,
  TradeInDevice,
  TradeInPageTexts,
  TradeInPlaceholder,
} from '@tradeloom/contracts';
import { formatMoney } from './store-labels';

/** A trade-in answer as stored, with where it applies and its per-entity percentages. */
export interface TradeInAnswerSource {
  key: string;
  label: string;
  deductionPercent: number;
  appliesToAll: boolean;
  entityIds: string[];
  deductions: { entityId: string; deductionPercent: number }[];
}

/** A trade-in question as stored, its answers in display order. */
export interface TradeInQuestionSource {
  key: string;
  label: string;
  multiple: boolean;
  appliesToAll: boolean;
  entityIds: string[];
  answers: TradeInAnswerSource[];
}

/**
 * An entity and its ancestors, nearest first (the device, its series, its brand).
 * Stops at a missing parent and at a repeated id, so a parent cycle cannot loop.
 */
export function entityChain(
  entityId: string,
  parentOf: (id: string) => string | null | undefined,
): string[] {
  const chain: string[] = [];
  let current: string | null | undefined = entityId;
  while (current && !chain.includes(current)) {
    chain.push(current);
    current = parentOf(current);
  }
  return chain;
}

const appliesTo = (
  item: { appliesToAll: boolean; entityIds: string[] },
  chain: string[],
) => item.appliesToAll || item.entityIds.some((id) => chain.includes(id));

/**
 * The questions asked for one device, each with the answers offered for it and the
 * percentage that applies: the one set on the nearest entity in its chain, else the
 * answer's own. A question left without answers is not asked.
 */
export function resolveTradeInQuestions(
  questions: TradeInQuestionSource[],
  chain: string[],
): TradeInDevice['questions'] {
  return questions
    .filter((question) => appliesTo(question, chain))
    .map((question) => ({
      key: question.key,
      label: question.label,
      multiple: question.multiple,
      answers: question.answers
        .filter((answer) => appliesTo(answer, chain))
        .map((answer) => {
          const nearest = chain
            .map((id) => answer.deductions.find((d) => d.entityId === id))
            .find((deduction) => deduction !== undefined);
          return {
            key: answer.key,
            label: answer.label,
            percent: nearest?.deductionPercent ?? answer.deductionPercent,
          };
        }),
    }))
    .filter((question) => question.answers.length > 0);
}

/** What a trade-in page's placeholders are filled with. */
export interface TradeInPlaceholderSource {
  // The device and its chain's names, nearest first (device, series, brand)
  chainNames: string[];
  maxPrice: number;
  locale: Locale;
  currency: string;
}

export function tradeInPlaceholderValues(
  source: TradeInPlaceholderSource,
): Record<TradeInPlaceholder, string> {
  const names = source.chainNames;
  return {
    entity_name: names[0] ?? '',
    parent_name: names[1] ?? '',
    top_entity_name: names[names.length - 1] ?? '',
    max_price: formatMoney(source.maxPrice, source.locale, source.currency),
  };
}

/** The tenant's templates and the device's own texts, as stored. */
export interface TradeInPageTextSource {
  templates: {
    descriptionTemplate: string | null;
    seoTitleTemplate: string | null;
    seoDescriptionTemplate: string | null;
    faq: unknown;
  } | null;
  own: {
    description: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
  } | null;
}

const textOrNull = (text: string | null | undefined): string | null =>
  text && text.trim() ? text : null;

/** HTML with visible text, else null (an empty rich-text editor leaves "<p><br></p>"). */
export const htmlOrNull = (html: string | null | undefined): string | null =>
  html && html.replace(/<[^>]*>|&nbsp;/g, '').trim() ? html : null;

// The stored faq column (checked on write); anything else counts as none
const faqOf = (faq: unknown): FaqItem[] =>
  Array.isArray(faq) ? (faq as FaqItem[]) : [];

/**
 * A trade-in page's texts as the store gets them: the device's own where set, else
 * the template, placeholders filled (values escaped in HTML). Null when neither.
 */
export function tradeInPageTexts(
  source: TradeInPageTextSource,
  values: Record<TradeInPlaceholder, string>,
): TradeInPageTexts {
  const { templates, own } = source;
  const fill = (text: string | null) =>
    text === null ? null : textOrNull(fillPlaceholders(text, values));
  const description =
    htmlOrNull(own?.description) ?? htmlOrNull(templates?.descriptionTemplate);
  return {
    description:
      description === null
        ? null
        : fillPlaceholders(description, values, { html: true }),
    seoTitle: fill(
      textOrNull(own?.seoTitle) ?? textOrNull(templates?.seoTitleTemplate),
    ),
    seoDescription: fill(
      textOrNull(own?.seoDescription) ??
        textOrNull(templates?.seoDescriptionTemplate),
    ),
    // Answers may hold simple HTML, so their values are escaped
    faq: faqOf(templates?.faq).map((item) => ({
      question: fillPlaceholders(item.question, values),
      answer: fillPlaceholders(item.answer, values, { html: true }),
    })),
  };
}
