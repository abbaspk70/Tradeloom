import { z } from 'zod';
import { jsonObject, paginatedResponse } from './common.contracts';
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
  metadata: jsonObject().nullable(),
  // create/update/delete include these for the sync event
  entityType: EntityTypeRecordSchema.nullish(),
  parent: EntityRecordSchema.pick({
    id: true,
    name: true,
    slug: true,
    image: true,
  }).nullish(),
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

export const BulkImportEntitiesResultSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  errors: z.array(z.object({ row: z.number().int(), error: z.string() })),
});
export type BulkImportEntitiesResult = z.infer<
  typeof BulkImportEntitiesResultSchema
>;
