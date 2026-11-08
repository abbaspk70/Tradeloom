import { z } from 'zod';
import {
  ImportRowErrorSchema,
  jsonObject,
  paginatedResponse,
} from './common.contracts';
import { EntityResponseSchema } from './entity.responses';
import { CustomFieldValuesSchema } from './custom-field.contracts';
import { FaqSchema } from './service.contracts';
import {
  EntityVariantRecordSchema,
  ServiceOptionRecordSchema,
  ServiceRecordSchema,
  ServiceTemplateRecordSchema,
} from './records.generated';

// Response shapes of the service-service endpoints. Conventions: see entity.responses.ts.

export const ServiceTemplateResponseSchema = ServiceTemplateRecordSchema.extend(
  {
    description: jsonObject(),
    ui: jsonObject(),
    customFields: CustomFieldValuesSchema,
    faq: FaqSchema,
    // Display order (position desc)
    options: z.array(ServiceOptionRecordSchema),
  },
);
export type ServiceTemplateResponse = z.infer<
  typeof ServiceTemplateResponseSchema
>;

export const ServiceResponseSchema = ServiceRecordSchema.extend({
  customFields: CustomFieldValuesSchema,
  // Reads, create and update include these (the type without its options)
  serviceTemplate: ServiceTemplateResponseSchema.extend({
    options: z.array(ServiceOptionRecordSchema).optional(),
  }).optional(),
  serviceOption: ServiceOptionRecordSchema.optional(),
  entity: EntityResponseSchema.optional(),
  entityVariant: EntityVariantRecordSchema.nullish(),
});
export type ServiceResponse = z.infer<typeof ServiceResponseSchema>;

export const ServicePageResponseSchema = paginatedResponse(
  ServiceResponseSchema,
);
export type ServicePageResponse = z.infer<typeof ServicePageResponseSchema>;

// GET /services/coverage: which entities offer services. Offered = active, of an active type
export const CoverageSummarySchema = z.object({
  // The entity types services are linked to; their entities are the ones counted
  entityTypes: z.array(z.object({ id: z.string(), label: z.string() })),
  entities: z.number().int(),
  withServices: z.number().int(),
  // Per top-level entity (its ancestor without a parent), in name order
  roots: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      // Its entity type's label
      entityType: z.string().nullable(),
      entities: z.number().int(),
      withServices: z.number().int(),
    }),
  ),
  // Per active service type, in display order: the entities offering it
  serviceTemplates: z.array(
    z.object({ id: z.string(), name: z.string(), entities: z.number().int() }),
  ),
  // Per page (node) type: active pages linked to an entity that offers no service
  pagesWithoutServices: z.array(
    z.object({
      nodeTypeId: z.string(),
      label: z.string(),
      pages: z.number().int(),
    }),
  ),
});
export type CoverageSummary = z.infer<typeof CoverageSummarySchema>;

export const CoverageEntitySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  rootName: z.string().nullable(),
  // The active service types it offers
  serviceTemplateIds: z.array(z.string()),
  pages: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      // Its page type's label
      nodeType: z.string().nullable(),
      isActive: z.boolean(),
    }),
  ),
});
export type CoverageEntity = z.infer<typeof CoverageEntitySchema>;

export const CoverageEntityPageSchema = paginatedResponse(CoverageEntitySchema);
export type CoverageEntityPage = z.infer<typeof CoverageEntityPageSchema>;

// Service imports report errors as messages, not per-row objects like entity/node imports
export const BulkImportServicesResultSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  errors: z.array(ImportRowErrorSchema),
});
export type BulkImportServicesResult = z.infer<
  typeof BulkImportServicesResultSchema
>;

export const BulkUpdateServicesResultSchema = z.object({
  updated: z.number().int(),
  // Left unchanged: the change would leave a campaign price not below the price
  skipped: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type BulkUpdateServicesResult = z.infer<
  typeof BulkUpdateServicesResultSchema
>;

export const GenerateServicesResultSchema = z.object({
  created: z.number().int(),
  errors: z.array(z.string()),
});
export type GenerateServicesResult = z.infer<
  typeof GenerateServicesResultSchema
>;

// The preview lists the first changes; the rename applies all of them
export const RENAME_PREVIEW_MAX = 100;
export const RenameServicesPreviewSchema = z.object({
  total: z.number().int(),
  changes: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      newName: z.string(),
      slug: z.string(),
      newSlug: z.string(),
    }),
  ),
});
export type RenameServicesPreview = z.infer<typeof RenameServicesPreviewSchema>;

export const RenameServicesResultSchema = z.object({
  renamed: z.number().int(),
  // A service whose new slug another service has keeps its name and slug
  skipped: z.array(z.string()),
});
export type RenameServicesResult = z.infer<typeof RenameServicesResultSchema>;
