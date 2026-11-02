import { z } from 'zod';
import {
  jsonObject,
  optionalNotNull,
  PageQuerySchema,
} from './common.contracts';
import { PartAvailabilityValues } from './records.generated';
import { CustomFieldChangesSchema } from './custom-field.contracts';

// Conventions: see auth.contracts.ts. Nested objects are strict too: the global
// ValidationPipe applied whitelist/forbidNonWhitelisted to @ValidateNested DTOs.

// ==================== ServiceTemplate ====================

// Repair page details, entered on a template and overridable per part type or repair
export const WarrantyMonthsSchema = z.number().int().min(0).max(120);
// Up to 30 days
export const DurationMinutesSchema = z.number().int().min(1).max(43_200);
export const LeadTimeDaysSchema = z.number().int().min(0).max(365);
export const PartAvailabilitySchema = z.enum(PartAvailabilityValues);
export const CampaignPriceSchema = z.number().min(0);
const CampaignDateSchema = z.iso.datetime({ offset: true });
export type PartAvailability = z.infer<typeof PartAvailabilitySchema>;

export const SeoTemplateSchema = z.string().max(500);

// A repair type's questions and answers; answers allow simple HTML, both placeholders
export const FaqItemSchema = z.strictObject({
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().min(1).max(5000),
});
export const FAQ_MAX = 30;
export const FaqSchema = z.array(FaqItemSchema).max(FAQ_MAX);
export type FaqItem = z.infer<typeof FaqItemSchema>;

export const VariantSchemaOptionSchema = z.strictObject({
  key: z.string(),
  label: z.string(),
  warrantyMonths: WarrantyMonthsSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  // What the part type means, e.g. "Originaldel från Apple"; placeholders allowed
  description: z.string().max(1000).nullish(),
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
  warrantyMonths: WarrantyMonthsSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  // A repair's SEO title and description, unless it sets its own; placeholders allowed
  seoTitleTemplate: SeoTemplateSchema.nullish(),
  seoDescriptionTemplate: SeoTemplateSchema.nullish(),
  faq: optionalNotNull(FaqSchema),
  customFields: optionalNotNull(CustomFieldChangesSchema),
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
  // JSON-encoded strings from CSV cells; the service parses them (invalid JSON → {})
  description: z.string().nullish(),
  variantSchema: z.string().nullish(), // ignored if hasVariants is false
  ui: z.string().nullish(),
  warrantyMonths: WarrantyMonthsSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  seoTitleTemplate: SeoTemplateSchema.nullish(),
  seoDescriptionTemplate: SeoTemplateSchema.nullish(),
  faq: optionalNotNull(FaqSchema),
  customFields: optionalNotNull(CustomFieldChangesSchema),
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
  availability: optionalNotNull(PartAvailabilitySchema),
  leadTimeDays: LeadTimeDaysSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  // A campaign: no start = from now, no end = until removed; null clears
  campaignPrice: CampaignPriceSchema.nullish(),
  campaignStartsAt: CampaignDateSchema.nullish(),
  campaignEndsAt: CampaignDateSchema.nullish(),
  customFields: optionalNotNull(CustomFieldChangesSchema),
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

// POST /services/bulk-update: the same change to many services (e.g. all Standard
// screens are ordered on demand). Larger selections are sent in chunks.
export const BULK_UPDATE_SERVICES_MAX = 500;

// A campaign on many repairs: one price for all, a percentage off each repair's
// price (rounded to whole units), or removing it
const CampaignWindowShape = {
  startsAt: CampaignDateSchema.nullish(),
  endsAt: CampaignDateSchema.nullish(),
};
const endsAfterStart = (window: {
  startsAt?: string | null;
  endsAt?: string | null;
}) =>
  !window.startsAt ||
  !window.endsAt ||
  Date.parse(window.endsAt) > Date.parse(window.startsAt);
export const BulkCampaignSchema = z.discriminatedUnion('mode', [
  z
    .strictObject({
      mode: z.literal('price'),
      price: CampaignPriceSchema,
      ...CampaignWindowShape,
    })
    .refine(endsAfterStart, 'The campaign must end after it starts'),
  z
    .strictObject({
      mode: z.literal('percentOff'),
      percent: z.number().int().min(1).max(90),
      ...CampaignWindowShape,
    })
    .refine(endsAfterStart, 'The campaign must end after it starts'),
  z.strictObject({ mode: z.literal('clear') }),
]);
export type BulkCampaignDto = z.infer<typeof BulkCampaignSchema>;
export const BulkUpdateServicesSchema = z.strictObject({
  ids: z.array(z.guid()).min(1).max(BULK_UPDATE_SERVICES_MAX),
  data: z
    .strictObject({
      availability: optionalNotNull(PartAvailabilitySchema),
      leadTimeDays: LeadTimeDaysSchema.nullish(),
      durationMinutes: DurationMinutesSchema.nullish(),
      campaign: BulkCampaignSchema.optional(),
    })
    .refine((data) => Object.values(data).some((v) => v !== undefined), {
      message: 'Nothing to change',
    }),
});
export type BulkUpdateServicesDto = z.infer<typeof BulkUpdateServicesSchema>;

// GET /services: one page, filtered and searched in the database
export const ServiceQuerySchema = PageQuerySchema.extend({
  // Matches name, slug or SKU
  search: z.string().trim().min(1).max(100).optional(),
  serviceTemplateId: z.guid().optional(),
  entityId: z.guid().optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  availability: PartAvailabilitySchema.optional(),
});
export type ServiceQuery = z.infer<typeof ServiceQuerySchema>;

// ==================== Service Generation ====================

export const GenerateServiceRequestSchema = z.strictObject({
  entityIds: z.array(z.string()),
  templateIds: z.array(z.string()),
  // templateId -> selected variant option keys
  variantSelections: z.record(z.string(), z.array(z.string())).nullish(),
  // entityId -> selected entity variant IDs
  entityVariantSelections: z.record(z.string(), z.array(z.string())).nullish(),
  price: z.number().nullish(),
  currency: optionalNotNull(z.string()),
});
export type GenerateServiceRequestDto = z.infer<
  typeof GenerateServiceRequestSchema
>;
