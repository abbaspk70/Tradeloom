import { z } from 'zod';
import {
  ImportRowErrorSchema,
  PageQuerySchema,
  paginatedResponse,
} from './common.contracts';
import { CustomFieldKeySchema } from './custom-field.contracts';
import {
  TradeInQuestionRecordSchema,
  TradeInSettingsRecordSchema,
} from './records.generated';

// Conventions: see auth.contracts.ts.

// Trade-in (docs/design/trade-in.md): what the shop pays for a device is its base
// price for a storage size, minus the percentage of each answer the customer picks.

export const TRADE_IN_ANSWERS_MAX = 50;
export const TRADE_IN_ENTITIES_MAX = 500;
export const TRADE_IN_PRICES_PER_ENTITY_MAX = 50;
export const BULK_IMPORT_TRADE_IN_PRICES_MAX = 1000;

const LabelSchema = z.string().trim().min(1).max(200);
const PercentSchema = z.number().min(0).max(100);
const PriceSchema = z.number().min(0).max(10_000_000);
const EntityIdsSchema = z.array(z.uuid()).max(TRADE_IN_ENTITIES_MAX);

// ==================== Settings ====================

export const SaveTradeInSettingsSchema = z.strictObject({
  // Offers are rounded down to a multiple of this; 1 = whole kronor
  roundingStep: z.number().int().min(1).max(10_000),
});
export type SaveTradeInSettingsDto = z.infer<typeof SaveTradeInSettingsSchema>;

export const TradeInSettingsResponseSchema = TradeInSettingsRecordSchema.pick({
  roundingStep: true,
});
export type TradeInSettingsResponse = z.infer<
  typeof TradeInSettingsResponseSchema
>;

// ==================== Questions ====================

// An entity's percentage for one answer (it and everything under it)
export const TradeInDeductionInputSchema = z.strictObject({
  entityId: z.uuid(),
  deductionPercent: PercentSchema,
});

export const TradeInAnswerInputSchema = z.strictObject({
  // A saved answer keeps its id (and key); without one it is new
  id: z.uuid().optional(),
  label: LabelSchema,
  deductionPercent: PercentSchema,
  appliesToAll: z.boolean(),
  // Used when appliesToAll is false: offered for these entities and those under them
  entityIds: EntityIdsSchema,
  deductions: z.array(TradeInDeductionInputSchema).max(TRADE_IN_ENTITIES_MAX),
});
export type TradeInAnswerInput = z.infer<typeof TradeInAnswerInputSchema>;

const questionShape = {
  label: LabelSchema,
  multiple: z.boolean(),
  appliesToAll: z.boolean(),
  entityIds: EntityIdsSchema,
  // The whole list, in display order: answers left out are deleted
  answers: z.array(TradeInAnswerInputSchema).min(1).max(TRADE_IN_ANSWERS_MAX),
};

export const CreateTradeInQuestionSchema = z.strictObject({
  key: CustomFieldKeySchema,
  ...questionShape,
});
export type CreateTradeInQuestionDto = z.infer<
  typeof CreateTradeInQuestionSchema
>;

// The key is fixed: requests and the store's picker refer to it
export const UpdateTradeInQuestionSchema = z.strictObject(questionShape);
export type UpdateTradeInQuestionDto = z.infer<
  typeof UpdateTradeInQuestionSchema
>;

export const ReorderTradeInQuestionsSchema = z.strictObject({
  ids: z.array(z.uuid()).max(1000),
});
export type ReorderTradeInQuestionsDto = z.infer<
  typeof ReorderTradeInQuestionsSchema
>;

const EntityRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
});
export type TradeInEntityRef = z.infer<typeof EntityRefSchema>;

export const TradeInAnswerResponseSchema = z.object({
  id: z.string(),
  key: z.string(),
  label: z.string(),
  deductionPercent: z.number(),
  appliesToAll: z.boolean(),
  entities: z.array(EntityRefSchema),
  deductions: z.array(
    z.object({ entity: EntityRefSchema, deductionPercent: z.number() }),
  ),
});

export const TradeInQuestionResponseSchema = TradeInQuestionRecordSchema.pick({
  id: true,
  key: true,
  label: true,
  multiple: true,
  appliesToAll: true,
  position: true,
}).extend({
  entities: z.array(EntityRefSchema),
  answers: z.array(TradeInAnswerResponseSchema),
});
export type TradeInQuestionResponse = z.infer<
  typeof TradeInQuestionResponseSchema
>;

// ==================== Base prices ====================

export const TradeInBasePriceInputSchema = z.strictObject({
  // A value of the trade-in attribute (storage); null for a device with one price
  attributeValueId: z.uuid().nullable(),
  price: PriceSchema,
});

// The entity's whole list: sizes left out lose their price
export const SaveTradeInPricesSchema = z.strictObject({
  prices: z
    .array(TradeInBasePriceInputSchema)
    .max(TRADE_IN_PRICES_PER_ENTITY_MAX),
});
export type SaveTradeInPricesDto = z.infer<typeof SaveTradeInPricesSchema>;

export const TradeInPriceQuerySchema = PageQuerySchema.extend({
  entityId: z.uuid().optional(),
});
export type TradeInPriceQuery = z.infer<typeof TradeInPriceQuerySchema>;

export const TradeInBasePriceResponseSchema = z.object({
  id: z.string(),
  entity: EntityRefSchema,
  attributeValue: z
    .object({ id: z.string(), value: z.string(), label: z.string() })
    .nullable(),
  price: z.number(),
});
export type TradeInBasePriceResponse = z.infer<
  typeof TradeInBasePriceResponseSchema
>;
export const TradeInBasePricePageSchema = paginatedResponse(
  TradeInBasePriceResponseSchema,
);

// CSV: the entity by id, slug or name; the storage by its value or label (empty for a
// device with one price); an empty price removes that row's price
export const TradeInPriceImportRowSchema = z.strictObject({
  entity: z.string().trim().min(1).max(300),
  storage: z.string().trim().max(100),
  price: PriceSchema.nullable(),
});
export const BulkImportTradeInPricesSchema = z.strictObject({
  rows: z
    .array(TradeInPriceImportRowSchema)
    .min(1)
    .max(BULK_IMPORT_TRADE_IN_PRICES_MAX),
});
export type BulkImportTradeInPricesDto = z.infer<
  typeof BulkImportTradeInPricesSchema
>;

export const TradeInPriceImportResultSchema = z.object({
  saved: z.number().int(),
  removed: z.number().int(),
  errors: z.array(ImportRowErrorSchema),
});
export type TradeInPriceImportResult = z.infer<
  typeof TradeInPriceImportResultSchema
>;

// ==================== One device, resolved ====================

// What a device's picker needs, in the order it asks: the asked attributes (colour),
// the storage size (its base prices), then the questions with the percentage that
// applies to it. Also what its sync data will send (step 2).
export const TradeInDeviceSchema = z.object({
  roundingStep: z.number().int(),
  // Asked first (e.g. colour), with the device's own values; no effect on the price
  attributes: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      values: z.array(z.object({ value: z.string(), label: z.string() })),
    }),
  ),
  // What the storage sizes are called (the trade-in attribute's name), then its prices
  storageLabel: z.string().nullable(),
  prices: z.array(
    z.object({
      attributeValueId: z.string().nullable(),
      storage: z.string().nullable(),
      price: z.number(),
    }),
  ),
  questions: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      multiple: z.boolean(),
      answers: z.array(
        z.object({ key: z.string(), label: z.string(), percent: z.number() }),
      ),
    }),
  ),
});
export type TradeInDevice = z.infer<typeof TradeInDeviceSchema>;

/**
 * The offer for a base price and the chosen answers' percentages: rounded down to the
 * step, never below 0 (answers adding up to 100 % or more give 0).
 */
export function tradeInOffer(
  basePrice: number,
  percents: number[],
  roundingStep: number,
): number {
  const deducted = percents.reduce((sum, percent) => sum + percent, 0);
  const offer = Math.max(0, basePrice * (1 - deducted / 100));
  const step = roundingStep > 0 ? roundingStep : 1;
  // A tiny epsilon keeps 4800.0000001 from rounding to 4790 because of floats
  return Math.floor(offer / step + 1e-9) * step;
}
