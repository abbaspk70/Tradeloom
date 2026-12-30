import type {
  ChatQuestion,
  ChatSimpleService,
  ChatWebPage,
} from '@prisma/client';
import { chatPageAddress } from '@app/shared';
import type {
  ChatDraftInput,
  ChatDraftView,
  ChatQuestionFields,
  ChatServiceFields,
  ChatWebPageFields,
} from '@app/shared';

export type ChatDraftFields =
  ChatQuestionFields | ChatServiceFields | ChatWebPageFields;
type Fields = ChatDraftFields;
type FieldKey =
  keyof ChatQuestionFields | keyof ChatServiceFields | keyof ChatWebPageFields;
type FieldValue = string | number | boolean | null;
const valueOf = (fields: Fields, key: FieldKey): FieldValue =>
  (fields as Record<string, FieldValue>)[key] ?? null;

/** A question as a draft keeps it */
export const questionFields = (row: ChatQuestion): ChatQuestionFields => ({
  question: row.question,
  answer: row.answer,
});

/** A service as a draft keeps it (prices as numbers) */
export const serviceFields = (row: ChatSimpleService): ChatServiceFields => ({
  name: row.name,
  category: row.category,
  price: row.price === null ? null : Number(row.price),
  priceIsFrom: row.priceIsFrom,
  priceTo: row.priceTo === null ? null : Number(row.priceTo),
  duration: row.duration,
  description: row.description,
  link: row.link,
  bookingLink: row.bookingLink,
});

/** A web page as a draft keeps it (its title changes with every read, so it is not compared) */
export const webPageFields = (
  row: Pick<ChatWebPage, 'url' | 'included'>,
): ChatWebPageFields => ({
  url: row.url,
  included: row.included,
});

/**
 * What a draft makes of the question, service or page; null for a removal. A drafted service
 * is the whole service: a field left out is empty (priceIsFrom: no), as a CSV row's is. A
 * page's tick keeps the page's address (`before`)
 */
export function draftedFields(
  draft: ChatDraftInput,
  before: Fields | null = null,
): Fields | null {
  switch (draft.action) {
    case 'createQuestion':
    case 'updateQuestion':
      return { question: draft.question, answer: draft.answer };
    case 'createService':
    case 'updateService': {
      const { service } = draft;
      return {
        name: service.name,
        category: service.category || null,
        price: service.price ?? null,
        priceIsFrom: service.priceIsFrom ?? false,
        priceTo: service.priceTo ?? null,
        duration: service.duration || null,
        description: service.description || null,
        link: service.link ?? null,
        bookingLink: service.bookingLink ?? null,
      };
    }
    case 'addWebPage':
      return { url: chatPageAddress(draft.url), included: true };
    case 'updateWebPage':
      return {
        url: before && 'url' in before ? before.url : '',
        included: draft.included,
      };
    case 'deleteQuestion':
    case 'deleteService':
    case 'deleteWebPage':
      return null;
  }
}

const kindOf = (draft: ChatDraftInput): ChatDraftView['kind'] =>
  draft.action.endsWith('Question')
    ? 'question'
    : draft.action.endsWith('Service')
      ? 'service'
      : 'webPage';

const nameOf = (fields: Fields): string =>
  'question' in fields
    ? fields.question
    : 'name' in fields
      ? fields.name
      : fields.url;

/** Whether two field sets are the same (a stale check: the record as drafted against now) */
export function sameFields(before: Fields | null, now: Fields | null): boolean {
  if (before === null || now === null) return before === now;
  const keys = Object.keys(before) as FieldKey[];
  return keys.every((key) => valueOf(before, key) === valueOf(now, key));
}

/**
 * The draft as the Drafts screen shows it: for a change the fields it changes, for a new
 * record or a removal every field that has a value
 */
export function draftView(
  draft: ChatDraftInput,
  before: Fields | null,
  changedSince: boolean,
): ChatDraftView {
  const after = draftedFields(draft, before);
  const shown = (after ?? before)!;
  const keys = Object.keys(shown) as FieldKey[];
  const fields = keys
    .map((field) => ({
      field,
      before: before ? valueOf(before, field) : null,
      after: after ? valueOf(after, field) : null,
    }))
    .filter((row) =>
      before && after
        ? row.before !== row.after
        : row.before !== null || row.after !== null,
    )
    // "No" for priceIsFrom on a new or removed service says nothing
    .filter((row) => (before && after) || (row.before ?? row.after) !== false);
  return {
    kind: kindOf(draft),
    name: nameOf(shown),
    fields,
    changedSince,
  };
}
