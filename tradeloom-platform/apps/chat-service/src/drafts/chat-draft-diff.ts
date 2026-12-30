import type { ChatQuestion, ChatSimpleService } from '@prisma/client';
import type {
  ChatDraftInput,
  ChatDraftView,
  ChatQuestionFields,
  ChatServiceFields,
} from '@app/shared';

type Fields = ChatQuestionFields | ChatServiceFields;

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

/**
 * What a draft makes of the question or service; null for a removal. A drafted service is
 * the whole service: a field left out is empty (priceIsFrom: no), as a CSV row's is
 */
export function draftedFields(draft: ChatDraftInput): Fields | null {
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
    case 'deleteQuestion':
    case 'deleteService':
      return null;
  }
}

const isQuestionDraft = (draft: ChatDraftInput) =>
  draft.action.endsWith('Question');

/** Whether two field sets are the same (a stale check: the record as drafted against now) */
export function sameFields(before: Fields | null, now: Fields | null): boolean {
  if (before === null || now === null) return before === now;
  const keys = Object.keys(before) as (keyof Fields)[];
  return keys.every((key) => before[key] === now[key]);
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
  const after = draftedFields(draft);
  const shown = (after ?? before)!;
  const keys = Object.keys(shown) as (keyof Fields)[];
  const fields = keys
    .map((field) => ({
      field,
      before: before?.[field] ?? null,
      after: after?.[field] ?? null,
    }))
    .filter((row) =>
      before && after
        ? row.before !== row.after
        : row.before !== null || row.after !== null,
    )
    // "No" for priceIsFrom on a new or removed service says nothing
    .filter((row) => (before && after) || (row.before ?? row.after) !== false);
  return {
    kind: isQuestionDraft(draft) ? 'question' : 'service',
    name: 'question' in shown ? shown.question : shown.name,
    fields,
    changedSince,
  };
}
