import { z } from 'zod';
import { unchecked, optionalNotNull } from './common.contracts';

// Conventions: see auth.contracts.ts. Nested objects are strict too: the global
// ValidationPipe applied whitelist/forbidNonWhitelisted to @ValidateNested DTOs.

// ==================== ServiceTemplate ====================

export const VariantSchemaOptionSchema = z.strictObject({
  key: z.string(),
  label: z.string(),
  warranty: z.string().nullish(),
  position: z.number().nullish(),
  active: z.boolean().nullish(),
});
export type VariantSchemaOptionDto = z.infer<typeof VariantSchemaOptionSchema>;

export const VariantSchemaSchema = z.strictObject({
  type: z.string().nullish(), // 'enum', 'boolean', 'string'
  key: z.string().nullish(),
  label: z.string().nullish(),
  options: z.array(VariantSchemaOptionSchema).nullish(),
});
export type VariantSchemaDto = z.infer<typeof VariantSchemaSchema>;

export const DescriptionSchemaSchema = z.strictObject({
  html_template: z.string().nullish(),
  placeholders: z.array(z.string()).nullish(),
});
export type DescriptionSchemaDto = z.infer<typeof DescriptionSchemaSchema>;

export const UiSchemaSchema = z.strictObject({
  icon: z.string().nullish(),
  badge: z.string().nullish(),
  color: z.string().nullish(),
});
export type UiSchemaDto = z.infer<typeof UiSchemaSchema>;

const ServiceTemplateFlagsShape = {
  isActive: optionalNotNull(z.boolean()),
  isPrimary: optionalNotNull(z.boolean()),
  hasVariants: optionalNotNull(z.boolean()),
};

const ServiceTemplateSchemasShape = {
  description: DescriptionSchemaSchema.nullish(),
  variantSchema: VariantSchemaSchema.nullish(),
  ui: UiSchemaSchema.nullish(),
  // Not type-checked by the original DTO (bare @IsOptional)
  metadata: unchecked<Record<string, unknown>>().optional(),
};

export const CreateServiceTemplateSchema = z.strictObject({
  key: z.string(),
  slug: optionalNotNull(z.string()),
  name: z.string(),
  ...ServiceTemplateFlagsShape,
  ...ServiceTemplateSchemasShape,
});
export type CreateServiceTemplateDto = z.infer<
  typeof CreateServiceTemplateSchema
>;

export const UpdateServiceTemplateSchema = z.strictObject({
  key: optionalNotNull(z.string()),
  slug: optionalNotNull(z.string()),
  name: optionalNotNull(z.string()),
  ...ServiceTemplateFlagsShape,
  ...ServiceTemplateSchemasShape,
});
export type UpdateServiceTemplateDto = z.infer<
  typeof UpdateServiceTemplateSchema
>;

export const ReorderServiceTemplatesSchema = z.strictObject({
  templateIds: z.array(z.string()),
});
export type ReorderServiceTemplatesDto = z.infer<
  typeof ReorderServiceTemplatesSchema
>;

export const BulkCreateServiceTemplateSchema = z.strictObject({
  key: z.string(),
  slug: optionalNotNull(z.string()),
  name: z.string(),
  ...ServiceTemplateFlagsShape,
  // JSON strings for CSV import; not type-checked by the original DTO
  description: unchecked<string>().optional(),
  variantSchema: unchecked<string>().optional(), // null if hasVariants is false
  ui: unchecked<string>().optional(),
  metadata: unchecked<string>().optional(),
});
export type BulkCreateServiceTemplateDto = z.infer<
  typeof BulkCreateServiceTemplateSchema
>;

export const BulkImportServiceTemplatesSchema = z.strictObject({
  templates: z.array(BulkCreateServiceTemplateSchema),
});
export type BulkImportServiceTemplatesDto = z.infer<
  typeof BulkImportServiceTemplatesSchema
>;

// ==================== Service ====================

const ServiceContentShape = {
  slug: optionalNotNull(z.string()),
  sku: z.string().nullish(),
  price: z.number().nullish(),
  currency: optionalNotNull(z.string()),
  seoTitle: z.string().nullish(),
  seoDescription: z.string().nullish(),
  image: z.string().nullish(),
  icon: z.string().nullish(),
  isActive: optionalNotNull(z.boolean()),
};

export const CreateServiceSchema = z.strictObject({
  name: z.string(),
  variantKey: z.string().nullish(),
  ...ServiceContentShape,
  serviceTemplateId: z.string(),
  entityId: z.string(),
  entityVariantId: z.string().nullish(),
});
export type CreateServiceDto = z.infer<typeof CreateServiceSchema>;

export const UpdateServiceSchema = z.strictObject({
  name: optionalNotNull(z.string()),
  variantKey: z.string().nullish(),
  ...ServiceContentShape,
  serviceTemplateId: optionalNotNull(z.string()),
  entityId: optionalNotNull(z.string()),
  entityVariantId: z.string().nullish(),
});
export type UpdateServiceDto = z.infer<typeof UpdateServiceSchema>;

export const ReorderServicesSchema = z.strictObject({
  serviceIds: z.array(z.string()),
});
export type ReorderServicesDto = z.infer<typeof ReorderServicesSchema>;

export const BulkCreateServiceSchema = z.strictObject({
  name: z.string(),
  // Template variant option label (e.g., "Original", "Premium")
  serviceVariant: z.string().nullish(),
  ...ServiceContentShape,
  serviceTemplate: z.string(), // template name (CSV import)
  entity: z.string(), // entity name (CSV import)
  entityVariant: z.string().nullish(), // entity variant name (CSV import)
});
export type BulkCreateServiceDto = z.infer<typeof BulkCreateServiceSchema>;

export const BulkImportServicesSchema = z.strictObject({
  services: z.array(BulkCreateServiceSchema),
});
export type BulkImportServicesDto = z.infer<typeof BulkImportServicesSchema>;

// ==================== Service Generation ====================

export const GenerateServiceRequestSchema = z.strictObject({
  entityIds: z.array(z.string()),
  templateIds: z.array(z.string()),
  // templateId -> selected variant option keys. Not type-checked by the original DTO.
  variantSelections: unchecked<Record<string, string[]>>().optional(),
  // entityId -> selected entity variant IDs. Not type-checked by the original DTO.
  entityVariantSelections: unchecked<Record<string, string[]>>().optional(),
  price: z.number().nullish(),
  currency: optionalNotNull(z.string()),
});
export type GenerateServiceRequestDto = z.infer<
  typeof GenerateServiceRequestSchema
>;
