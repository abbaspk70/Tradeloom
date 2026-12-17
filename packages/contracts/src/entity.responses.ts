import { z } from 'zod';
import {
  ImportRowErrorSchema,
  jsonObject,
  paginatedResponse,
} from './common.contracts';
import {
  AttributeValueRecordSchema,
  EntityAttributeRecordSchema,
  EntityAttributeValueRecordSchema,
  EntityRecordSchema,
  EntityTypeRecordSchema,
  EntityVariantRecordSchema,
} from './records.generated';

// Response shapes of the entity-service endpoints, composed from the generated
// records. Relations an endpoint only sometimes includes are optional, so one
// schema covers list, detail and write responses.

export const EntityTypeResponseSchema = EntityTypeRecordSchema;
export type EntityTypeResponse = z.infer<typeof EntityTypeResponseSchema>;

export const EntityVariantResponseSchema = EntityVariantRecordSchema;
export type EntityVariantResponse = z.infer<typeof EntityVariantResponseSchema>;

export const EntityResponseSchema = EntityRecordSchema.extend({
  // list and setVariants flatten the entity ↔ variant links into this
  variants: z.array(EntityVariantRecordSchema).optional(),
});
export type EntityResponse = z.infer<typeof EntityResponseSchema>;

export const EntityPageResponseSchema = paginatedResponse(EntityResponseSchema);
export type EntityPageResponse = z.infer<typeof EntityPageResponseSchema>;

export type EntityTreeNodeResponse = EntityResponse & {
  children: EntityTreeNodeResponse[];
};
export const EntityTreeNodeResponseSchema: z.ZodType<EntityTreeNodeResponse> =
  EntityResponseSchema.extend({
    get children() {
      return z.array(EntityTreeNodeResponseSchema);
    },
  });

export const AttributeValueResponseSchema = AttributeValueRecordSchema.extend({
  meta: jsonObject().nullable(),
});
export type AttributeValueResponse = z.infer<
  typeof AttributeValueResponseSchema
>;

export const EntityAttributeResponseSchema = EntityAttributeRecordSchema.extend(
  {
    values: z.array(AttributeValueResponseSchema).optional(),
  },
);
export type EntityAttributeResponse = z.infer<
  typeof EntityAttributeResponseSchema
>;

export const EntityAttributeValueResponseSchema =
  EntityAttributeValueRecordSchema.extend({
    attributeValue: AttributeValueResponseSchema.extend({
      attribute: EntityAttributeRecordSchema.pick({
        id: true,
        key: true,
        name: true,
        unit: true,
      }),
    }),
  });
export type EntityAttributeValueResponse = z.infer<
  typeof EntityAttributeValueResponseSchema
>;

/** One attribute named by the attribute import: whether it is new, and its new values */
export const AttributeImportPlanItemSchema = z.object({
  key: z.string(),
  name: z.string(),
  isNew: z.boolean(),
  newValues: z.array(z.object({ value: z.string(), label: z.string() })),
  // Values in the file the attribute already has (by value, or label case ignored)
  existingValues: z.number().int(),
});
export type AttributeImportPlanItem = z.infer<
  typeof AttributeImportPlanItemSchema
>;

export const AttributeImportResultSchema = z.object({
  attributes: z.array(AttributeImportPlanItemSchema),
  createdAttributes: z.number().int(),
  createdValues: z.number().int(),
  errors: z.array(ImportRowErrorSchema),
  // false for a dry run, or when an error kept everything from being written
  applied: z.boolean(),
});
export type AttributeImportResult = z.infer<typeof AttributeImportResultSchema>;

export const BulkImportEntitiesResultSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  errors: z.array(ImportRowErrorSchema),
});
export type BulkImportEntitiesResult = z.infer<
  typeof BulkImportEntitiesResultSchema
>;
