import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import {
  ContentChangeSetStatusValues,
  TradeInChangeSetRecordSchema,
  TradeInDraftRecordSchema,
} from './records.generated';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import { FaqSchema } from './service.contracts';
import {
  SaveTradeInPageTemplatesSchema,
  SaveTradeInPageTextSchema,
  SaveTradeInPricesSchema,
} from './trade-in.contracts';

// Trade-in base prices and page texts drafted by an API client (the content agent) and
// saved only when an admin approves the set (docs/design/content-agent.md, designs 2d
// and 2e). Questions, deductions and rounding are not drafted.

// One device's whole new price list, as the Trade-in screen saves it: sizes left out
// lose their price
export const SetTradeInPricesDraftSchema = z.strictObject({
  action: z.literal('setTradeInPrices'),
  entityId: z.uuid(),
  prices: SaveTradeInPricesSchema.shape.prices,
});
export type SetTradeInPricesDraft = z.infer<typeof SetTradeInPricesDraftSchema>;

const hasAField = (fields: readonly string[]) => (draft: object) =>
  fields.some(
    (field) => (draft as Record<string, unknown>)[field] !== undefined,
  );

export const TRADE_IN_PAGE_TEXT_FIELDS = [
  'description',
  'seoTitle',
  'seoDescription',
] as const;

// A device's own page texts: the fields given change, the others stay; null or empty
// drops the device's own text, so the template applies again
export const SetTradeInPageTextDraftSchema = z
  .strictObject({
    action: z.literal('setTradeInPageText'),
    entityId: z.uuid(),
    ...SaveTradeInPageTextSchema.shape,
  })
  .refine(hasAField(TRADE_IN_PAGE_TEXT_FIELDS), {
    message: CONTRACT_MESSAGES.tradeInPageField,
  });
export type SetTradeInPageTextDraft = z.infer<
  typeof SetTradeInPageTextDraftSchema
>;

export const TRADE_IN_PAGE_TEMPLATE_FIELDS = [
  'descriptionTemplate',
  'seoTitleTemplate',
  'seoDescriptionTemplate',
  'faq',
] as const;

// The texts every trade-in page uses unless the device has its own, and the shared
// FAQ (its whole list): the fields given change, the others stay
export const SetTradeInPageTemplatesDraftSchema = z
  .strictObject({
    action: z.literal('setTradeInPageTemplates'),
    ...SaveTradeInPageTemplatesSchema.shape,
    // The whole list; left out keeps it (a draft has no null for "keep")
    faq: FaqSchema.optional(),
  })
  .refine(hasAField(TRADE_IN_PAGE_TEMPLATE_FIELDS), {
    message:
      'Give at least one of descriptionTemplate, seoTitleTemplate, seoDescriptionTemplate, faq',
  });
export type SetTradeInPageTemplatesDraft = z.infer<
  typeof SetTradeInPageTemplatesDraftSchema
>;

export const TradeInDraftInputSchema = z.discriminatedUnion('action', [
  SetTradeInPricesDraftSchema,
  SetTradeInPageTextDraftSchema,
  SetTradeInPageTemplatesDraftSchema,
]);
export type TradeInDraftInput = z.infer<typeof TradeInDraftInputSchema>;

/** The target a draft replaces in its set: the device, or the shared templates */
export const TRADE_IN_TEMPLATES_TARGET = 'templates';
export const tradeInDraftTarget = (draft: TradeInDraftInput): string =>
  draft.action === 'setTradeInPageTemplates'
    ? TRADE_IN_TEMPLATES_TARGET
    : draft.entityId;

/** A device's prices when drafted (a price draft's `before`) */
export const TradeInPriceListSchema = SaveTradeInPricesSchema.shape.prices;
export type TradeInPriceList = z.infer<typeof TradeInPriceListSchema>;

/** A device's own page texts when drafted (a page text draft's `before`) */
export const TradeInOwnTextsSchema = z.object({
  description: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
});
export type TradeInOwnTexts = z.infer<typeof TradeInOwnTextsSchema>;

/** The templates and FAQ when drafted (a templates draft's `before`) */
export const TradeInTemplateTextsSchema = z.object({
  descriptionTemplate: z.string().nullable(),
  seoTitleTemplate: z.string().nullable(),
  seoDescriptionTemplate: z.string().nullable(),
  faq: FaqSchema,
});
export type TradeInTemplateTexts = z.infer<typeof TradeInTemplateTextsSchema>;

export const TradeInDraftBeforeSchema = z.union([
  TradeInPriceListSchema,
  TradeInOwnTextsSchema,
  TradeInTemplateTextsSchema,
]);

export const TRADE_IN_DRAFTS_PER_REQUEST = 200;

// POST /trade-in-drafts: a new change set (title and summary), or more drafts for a
// pending one (changeSetId; a title or summary given replaces the set's). A draft for
// a device the set has replaces it
export const CreateTradeInDraftsSchema = z
  .strictObject({
    changeSetId: z.guid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().trim().min(1).max(10_000).optional(),
    drafts: z
      .array(TradeInDraftInputSchema)
      .min(1)
      .max(TRADE_IN_DRAFTS_PER_REQUEST),
  })
  .refine((body) => body.changeSetId || (body.title && body.summary), {
    message: CONTRACT_MESSAGES.changeSetNeedsTitle,
  });
export type CreateTradeInDraftsDto = z.infer<typeof CreateTradeInDraftsSchema>;

export const TradeInChangeSetQuerySchema = PageQuerySchema.extend({
  status: z.enum(ContentChangeSetStatusValues).optional(),
});
export type TradeInChangeSetQuery = z.infer<typeof TradeInChangeSetQuerySchema>;

export const ApproveTradeInChangeSetSchema = z.strictObject({
  // Drafts the approver leaves out
  excludeDraftIds: z
    .array(z.guid())
    .max(TRADE_IN_DRAFTS_PER_REQUEST)
    .default([]),
  // The set's updatedAt as the approver saw it: drafts added or replaced since make
  // the approval a 409, so no price is saved that the approver did not see
  seenUpdatedAt: z.iso.datetime(),
});
export type ApproveTradeInChangeSetDto = z.infer<
  typeof ApproveTradeInChangeSetSchema
>;

// ==================== Responses ====================

/** A draft as shown: names, not ids, read when the set is shown */
export const TradeInDraftViewSchema = z.object({
  /** The device; for a templates draft "All trade-in pages" */
  entityName: z.string(),
  /** The device's parents from the root, e.g. ["Apple", "iPhone"] */
  parentPath: z.array(z.string()),
  /** The trade-in price attribute's name (e.g. "Storage"); null when none is marked */
  attributeName: z.string().nullable(),
  /** Per size (null: the one price of a device without sizes), the price when drafted and the drafted one; null = none */
  rows: z.array(
    z.object({
      size: z.string().nullable(),
      before: z.number().nullable(),
      after: z.number().nullable(),
    }),
  ),
  /** A text draft: each drafted text now → drafted (null: none, the template applies) */
  texts: z.array(
    z.object({
      field: z.string(),
      before: z.string().nullable(),
      after: z.string().nullable(),
    }),
  ),
  /** A templates draft that sets the FAQ: the list now → drafted */
  faq: z.object({ before: FaqSchema, after: FaqSchema }).nullable(),
  /** What the draft changes changed after drafting: approving skips the draft as stale */
  changedSince: z.boolean(),
});
export type TradeInDraftView = z.infer<typeof TradeInDraftViewSchema>;

export const TradeInDraftSchema = TradeInDraftRecordSchema.extend({
  before: TradeInDraftBeforeSchema,
  payload: TradeInDraftInputSchema,
  view: TradeInDraftViewSchema,
});
export type TradeInDraft = z.infer<typeof TradeInDraftSchema>;

export const TradeInChangeSetSummarySchema =
  TradeInChangeSetRecordSchema.extend({ draftCount: z.number().int() });
export type TradeInChangeSetSummary = z.infer<
  typeof TradeInChangeSetSummarySchema
>;

export const TradeInChangeSetPageSchema = paginatedResponse(
  TradeInChangeSetSummarySchema,
);

export const TradeInChangeSetSchema = TradeInChangeSetRecordSchema.extend({
  drafts: z.array(TradeInDraftSchema),
});
export type TradeInChangeSet = z.infer<typeof TradeInChangeSetSchema>;
