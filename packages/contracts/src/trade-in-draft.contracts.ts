import { z } from 'zod';
import {
  ContentChangeSetStatusValues,
  TradeInChangeSetRecordSchema,
  TradeInDraftRecordSchema,
} from './records.generated';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import { SaveTradeInPricesSchema } from './trade-in.contracts';

// Trade-in base prices drafted by an API client (the content agent) and saved only
// when an admin approves the set (docs/design/content-agent.md, design 2d). Questions,
// deductions, rounding and page texts are not drafted.

// One device's whole new price list, as the Trade-in screen saves it: sizes left out
// lose their price
export const SetTradeInPricesDraftSchema = z.strictObject({
  action: z.literal('setTradeInPrices'),
  entityId: z.uuid(),
  prices: SaveTradeInPricesSchema.shape.prices,
});
export type SetTradeInPricesDraft = z.infer<typeof SetTradeInPricesDraftSchema>;

export const TradeInDraftInputSchema = z.discriminatedUnion('action', [
  SetTradeInPricesDraftSchema,
]);
export type TradeInDraftInput = z.infer<typeof TradeInDraftInputSchema>;

/** A device's prices when drafted (the draft's `before`) */
export const TradeInPriceListSchema = SaveTradeInPricesSchema.shape.prices;
export type TradeInPriceList = z.infer<typeof TradeInPriceListSchema>;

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
    message: 'A new change set needs a title and a summary',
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

/** A drafted price list as shown: names, not ids, read when the set is shown */
export const TradeInDraftViewSchema = z.object({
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
  /** The device's prices changed after drafting: approving skips the draft as stale */
  changedSince: z.boolean(),
});
export type TradeInDraftView = z.infer<typeof TradeInDraftViewSchema>;

export const TradeInDraftSchema = TradeInDraftRecordSchema.extend({
  before: TradeInPriceListSchema,
  payload: TradeInDraftInputSchema,
  view: TradeInDraftViewSchema,
});
export type TradeInDraft = z.infer<typeof TradeInDraftSchema>;

export const TradeInChangeSetSummarySchema = TradeInChangeSetRecordSchema.extend(
  { draftCount: z.number().int() },
);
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
