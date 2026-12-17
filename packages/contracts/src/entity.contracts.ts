import { z } from 'zod';
import {
  jsonObject,
  optionalNotNull,
  PageQuerySchema,
  ImageUrlSchema,
} from './common.contracts';
import { AttributeDataTypeValues } from './records.generated';

// Conventions: see auth.contracts.ts.

const PositionSchema = z.number().int().min(0);
const UuidV4ListSchema = z.array(z.uuidv4());

// ==================== Entity ====================

export const CreateEntitySchema = z.strictObject({
  name: z.string().min(1),
  slug: optionalNotNull(z.string()), // Auto-generated if not provided
  image: ImageUrlSchema.nullish(),
  // Empty or null: the store gets its name
  imageAltText: z.string().max(500).nullish(),
  parentId: z.guid().nullish(),
  entityTypeId: z.guid().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type CreateEntityDto = z.infer<typeof CreateEntitySchema>;

export const UpdateEntitySchema = z.strictObject({
  name: optionalNotNull(z.string()),
  slug: optionalNotNull(z.string()),
  image: ImageUrlSchema.nullish(),
  // Empty or null: the store gets its name
  imageAltText: z.string().max(500).nullish(),
  parentId: z.guid().nullish(), // null to move to root
  entityTypeId: z.guid().nullish(), // null to remove type
  position: optionalNotNull(PositionSchema),
});
export type UpdateEntityDto = z.infer<typeof UpdateEntitySchema>;

export const ReorderEntitiesSchema = z.strictObject({
  entityIds: UuidV4ListSchema, // Ordered list of entity IDs
});
export type ReorderEntitiesDto = z.infer<typeof ReorderEntitiesSchema>;

// CSV import row. Rows are not validated at the gateway: the service reports
// problems per row instead of rejecting the whole import.
export interface BulkCreateEntityDto {
  name: string;
  slug?: string;
  image?: string;
  imageAltText?: string; // '' clears it
  parentName?: string; // Reference parent by name for CSV imports
  entityType?: string; // Entity type key for CSV imports
  // { attributeKey: comma-separated value labels }: replaces that attribute's values,
  // '' clears them; attributes not listed keep theirs
  attributes?: Record<string, string>;
  variants?: string; // Comma-separated variant names
}

export const BulkImportEntitiesSchema = z.strictObject({
  entities: z.array(jsonObject<BulkCreateEntityDto>()),
});
export type BulkImportEntitiesDto = z.infer<typeof BulkImportEntitiesSchema>;

// GET /entities: one page for pickers, lookups and counts (the tree has its own route)
export const EntityQuerySchema = PageQuerySchema.extend({
  // Matches name or slug
  search: z.string().trim().min(1).max(100).optional(),
  entityTypeId: z.guid().optional(),
  // Only entities without a parent
  roots: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  // Resolve known ids (e.g. a selected value): comma-separated, up to 100
  ids: z
    .string()
    .transform((value) => value.split(',').filter(Boolean))
    .pipe(z.array(z.guid()).min(1).max(100))
    .optional(),
  // name: alphabetical (pickers); recent: newest first (dashboard)
  sort: z.enum(['name', 'recent']).default('name'),
});
export type EntityQuery = z.infer<typeof EntityQuerySchema>;

// GET /entity-attribute-values: the values of several entities at once (CSV export)
export const ENTITY_ATTRIBUTE_VALUES_MAX_IDS = 100;
export const EntityAttributeValuesQuerySchema = z.object({
  // Comma-separated
  entityIds: z
    .string()
    .transform((value) => value.split(',').filter(Boolean))
    .pipe(z.array(z.guid()).min(1).max(ENTITY_ATTRIBUTE_VALUES_MAX_IDS)),
});
export type EntityAttributeValuesQuery = z.infer<
  typeof EntityAttributeValuesQuerySchema
>;

// ==================== EntityAttribute ====================

/**
 * An attribute's key: what an {attribute.<key>} placeholder can name (lower-case
 * letters, digits, underscores, starting with a letter; docs/design/attributes.md)
 */
export const ATTRIBUTE_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
const AttributeKeySchema = z
  .string()
  .regex(
    ATTRIBUTE_KEY_PATTERN,
    'Use lower-case letters, digits and underscores, starting with a letter (e.g. device_category)',
  );

export const CreateEntityAttributeSchema = z.strictObject({
  key: AttributeKeySchema,
  name: z.string().min(1),
  dataType: optionalNotNull(z.enum(AttributeDataTypeValues)),
  unit: z.string().nullish(),
  isFilterable: optionalNotNull(z.boolean()),
  isTradeinKey: optionalNotNull(z.boolean()),
  // Asked first in the trade-in picker (e.g. colour); no effect on the price
  tradeInAsked: optionalNotNull(z.boolean()),
  // An entity takes at most one value (e.g. device category)
  singleValue: optionalNotNull(z.boolean()),
  position: optionalNotNull(PositionSchema),
});
export type CreateEntityAttributeDto = z.infer<
  typeof CreateEntityAttributeSchema
>;

export const UpdateEntityAttributeSchema = z.strictObject({
  key: optionalNotNull(AttributeKeySchema),
  name: optionalNotNull(z.string()),
  dataType: optionalNotNull(z.enum(AttributeDataTypeValues)),
  unit: z.string().nullish(),
  isFilterable: optionalNotNull(z.boolean()),
  isTradeinKey: optionalNotNull(z.boolean()),
  // Asked first in the trade-in picker (e.g. colour); no effect on the price
  tradeInAsked: optionalNotNull(z.boolean()),
  // An entity takes at most one value (e.g. device category)
  singleValue: optionalNotNull(z.boolean()),
  position: optionalNotNull(PositionSchema),
});
export type UpdateEntityAttributeDto = z.infer<
  typeof UpdateEntityAttributeSchema
>;

export const ReorderEntityAttributesSchema = z.strictObject({
  attributeIds: UuidV4ListSchema,
});
export type ReorderEntityAttributesDto = z.infer<
  typeof ReorderEntityAttributesSchema
>;

export const ATTRIBUTE_IMPORT_ROWS_MAX = 5000;

/**
 * One row of the attribute import (Entity Attributes → Import CSV): one value of an
 * attribute, or an attribute without values (no value or label). The attribute's own
 * columns are read for a new attribute only; an existing one keeps its settings.
 * Value empty: made from the label like every import (`attributeValueKey`); label
 * empty: the value.
 */
export const AttributeImportRowSchema = z.strictObject({
  key: z.string().trim().min(1).max(100),
  name: z.string().trim().max(200).optional(),
  dataType: z.enum(AttributeDataTypeValues).optional(),
  unit: z.string().trim().max(50).optional(),
  isFilterable: z.boolean().optional(),
  singleValue: z.boolean().optional(),
  value: z.string().trim().max(100).optional(),
  label: z.string().trim().max(200).optional(),
});
export type AttributeImportRow = z.infer<typeof AttributeImportRowSchema>;

// dryRun: the plan only. Otherwise everything is written, or nothing when a row has an
// error. Only adds: existing attributes and values are never changed or removed
export const ImportEntityAttributesSchema = z.strictObject({
  rows: z.array(AttributeImportRowSchema).min(1).max(ATTRIBUTE_IMPORT_ROWS_MAX),
  dryRun: z.boolean().default(false),
});
export type ImportEntityAttributesDto = z.infer<
  typeof ImportEntityAttributesSchema
>;

// ==================== AttributeValue ====================

export const CreateAttributeValueSchema = z.strictObject({
  value: z.string().min(1),
  label: z.string().min(1),
  meta: jsonObject().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type CreateAttributeValueDto = z.infer<
  typeof CreateAttributeValueSchema
>;

export const UpdateAttributeValueSchema = z.strictObject({
  value: optionalNotNull(z.string()),
  label: optionalNotNull(z.string()),
  meta: jsonObject().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type UpdateAttributeValueDto = z.infer<
  typeof UpdateAttributeValueSchema
>;

export const ReorderAttributeValuesSchema = z.strictObject({
  valueIds: UuidV4ListSchema,
});
export type ReorderAttributeValuesDto = z.infer<
  typeof ReorderAttributeValuesSchema
>;

// ==================== EntityAttributeValue ====================

export const SetEntityAttributeValueSchema = z.strictObject({
  attributeValueId: z.guid(),
});
export type SetEntityAttributeValueDto = z.infer<
  typeof SetEntityAttributeValueSchema
>;

export const SetEntityAttributeValuesSchema = z.strictObject({
  attributeValueIds: UuidV4ListSchema,
});
export type SetEntityAttributeValuesDto = z.infer<
  typeof SetEntityAttributeValuesSchema
>;

// ==================== EntityType ====================

export const CreateEntityTypeSchema = z.strictObject({
  key: z.string().min(1), // "device", "brand", "series", etc.
  label: z.string().min(1),
  description: z.string().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type CreateEntityTypeDto = z.infer<typeof CreateEntityTypeSchema>;

export const UpdateEntityTypeSchema = z.strictObject({
  key: optionalNotNull(z.string()),
  label: optionalNotNull(z.string()),
  description: z.string().nullish(),
  position: optionalNotNull(PositionSchema),
});
export type UpdateEntityTypeDto = z.infer<typeof UpdateEntityTypeSchema>;

export const ReorderEntityTypesSchema = z.strictObject({
  typeIds: UuidV4ListSchema, // Ordered list of entity type IDs
});
export type ReorderEntityTypesDto = z.infer<typeof ReorderEntityTypesSchema>;

// ==================== EntityVariant ====================

export const CreateEntityVariantSchema = z.strictObject({
  name: z.string().min(1),
  slug: optionalNotNull(z.string()), // Auto-generated if not provided
  position: optionalNotNull(PositionSchema),
});
export type CreateEntityVariantDto = z.infer<typeof CreateEntityVariantSchema>;

export const UpdateEntityVariantSchema = z.strictObject({
  name: optionalNotNull(z.string()),
  slug: optionalNotNull(z.string()),
  position: optionalNotNull(PositionSchema),
});
export type UpdateEntityVariantDto = z.infer<typeof UpdateEntityVariantSchema>;

export const ReorderEntityVariantsSchema = z.strictObject({
  variantIds: UuidV4ListSchema, // Ordered list of entity variant IDs
});
export type ReorderEntityVariantsDto = z.infer<
  typeof ReorderEntityVariantsSchema
>;

export const LinkEntityToVariantSchema = z.strictObject({
  entityId: z.guid(),
  entityVariantId: z.guid(),
});
export type LinkEntityToVariantDto = z.infer<typeof LinkEntityToVariantSchema>;

export const SetEntityVariantsSchema = z.strictObject({
  variantIds: UuidV4ListSchema,
});
export type SetEntityVariantsDto = z.infer<typeof SetEntityVariantsSchema>;
