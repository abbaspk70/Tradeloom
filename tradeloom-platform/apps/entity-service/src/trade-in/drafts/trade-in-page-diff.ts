import {
  TRADE_IN_PAGE_TEMPLATE_FIELDS,
  TRADE_IN_PAGE_TEXT_FIELDS,
  TRADE_IN_PLACEHOLDERS,
  htmlOrNull,
  placeholdersIn,
  draftMessage,
} from '@app/shared';
import type {
  FaqItem,
  SetTradeInPageTemplatesDraft,
  SetTradeInPageTextDraft,
  TradeInOwnTexts,
  TradeInTemplateTexts,
} from '@app/shared';

/** One drafted text, now → drafted (null: none) */
export interface TextRow {
  field: string;
  before: string | null;
  after: string | null;
}

/** The templates draft's text fields (its FAQ is a list, compared apart) */
export const TEMPLATE_TEXT_FIELDS = TRADE_IN_PAGE_TEMPLATE_FIELDS.filter(
  (field): field is Exclude<typeof field, 'faq'> => field !== 'faq',
);

// As the Trade-in screen's save stores them: a blank text is none
const HTML_FIELDS = new Set<string>(['description', 'descriptionTemplate']);
const stored = (field: string, text: string | null | undefined) =>
  HTML_FIELDS.has(field) ? htmlOrNull(text) : text && text.trim() ? text : null;

/** The drafted text fields (those given), each now → drafted as it would be stored */
export function textRows<Field extends string>(
  before: Record<Field, string | null>,
  draft: Partial<Record<Field, string | null>>,
  fields: readonly Field[],
): TextRow[] {
  return fields
    .filter((field) => draft[field] !== undefined)
    .map((field) => ({
      field,
      before: before[field],
      after: stored(field, draft[field]),
    }));
}

// Field by field: the database returns JSON objects with their keys reordered
const sameFaq = (a: FaqItem[], b: FaqItem[]) =>
  a.length === b.length &&
  a.every(
    (item, index) =>
      item.question === b[index].question && item.answer === b[index].answer,
  );

/** Placeholders a text uses that trade-in pages do not fill */
const unknownPlaceholders = (text: string | null): string[] =>
  text === null
    ? []
    : placeholdersIn(text).filter((name) => !(name in TRADE_IN_PLACEHOLDERS));

function textWarnings(rows: TextRow[]): string[] {
  const warnings: string[] = [];
  for (const row of rows) {
    if (row.before === row.after)
      warnings.push(draftMessage('fieldUnchanged', { field: row.field }));
    const unknown = unknownPlaceholders(row.after);
    if (unknown.length > 0) {
      warnings.push(
        draftMessage('unknownPlaceholder', {
          field: row.field,
          names: unknown.map((name) => `{${name}}`).join(', '),
        }),
      );
    }
  }
  return warnings;
}

/** A device's own texts drafted: unchanged, unknown placeholders, no page yet */
export function pageTextWarnings(
  rows: TextRow[],
  device: { priced: boolean },
): string[] {
  const warnings = textWarnings(rows);
  for (const row of rows) {
    if (row.after === null && row.before !== null) {
      warnings.push(draftMessage('ownTextRemoved', { field: row.field }));
    }
  }
  if (!device.priced) {
    warnings.push(draftMessage('noTradeInPrice'));
  }
  return warnings;
}

/** The templates and FAQ drafted: every page changes, unchanged, removed questions */
export function templateWarnings(
  rows: TextRow[],
  faq: { before: FaqItem[]; after: FaqItem[] } | null,
  pricedDevices: number,
): string[] {
  const warnings = [
    pricedDevices === 1
      ? draftMessage('everyTradeInPageOne')
      : draftMessage('everyTradeInPage', { count: String(pricedDevices) }),
    ...textWarnings(rows),
  ];
  if (faq) {
    if (sameFaq(faq.before, faq.after))
      warnings.push(draftMessage('fieldUnchanged', { field: 'faq' }));
    const kept = new Set(faq.after.map((item) => item.question.trim()));
    const removed = faq.before.filter(
      (item) => !kept.has(item.question.trim()),
    );
    if (removed.length > 0) {
      warnings.push(
        draftMessage(
          removed.length === 1 ? 'faqQuestionRemoved' : 'faqQuestionsRemoved',
          {
            count: String(removed.length),
            questions: `${removed
              .slice(0, 3)
              .map((item) => `"${item.question}"`)
              .join(', ')}${removed.length > 3 ? ', …' : ''}`,
          },
        ),
      );
    }
    const unknown = [
      ...new Set(
        faq.after.flatMap((item) => [
          ...unknownPlaceholders(item.question),
          ...unknownPlaceholders(item.answer),
        ]),
      ),
    ];
    if (unknown.length > 0) {
      warnings.push(
        draftMessage('unknownPlaceholder', {
          field: 'faq',
          names: unknown.map((name) => `{${name}}`).join(', '),
        }),
      );
    }
  }
  return warnings;
}

/** Whether the texts a device's draft changes are still as they were when drafted */
export function sameOwnTexts(
  before: TradeInOwnTexts,
  now: TradeInOwnTexts,
  draft: SetTradeInPageTextDraft,
): boolean {
  return TRADE_IN_PAGE_TEXT_FIELDS.every(
    (field) => draft[field] === undefined || before[field] === now[field],
  );
}

/** Whether the templates (and FAQ) a draft changes are still as they were when drafted */
export function sameTemplates(
  before: TradeInTemplateTexts,
  now: TradeInTemplateTexts,
  draft: SetTradeInPageTemplatesDraft,
): boolean {
  return TRADE_IN_PAGE_TEMPLATE_FIELDS.every((field) => {
    if (draft[field] === undefined) return true;
    return field === 'faq'
      ? sameFaq(before.faq, now.faq)
      : before[field] === now[field];
  });
}
