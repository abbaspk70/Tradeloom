import { z } from 'zod';
import {
  CONTRACT_MESSAGES,
  contractMessage,
} from './contract-messages.contracts';
import {
  ImageUrlSchema,
  jsonObject,
  optionalNotNull,
  PageQuerySchema,
} from './common.contracts';
import { PartAvailabilityValues } from './records.generated';
import { CustomFieldChangesSchema } from './custom-field.contracts';
import { placeholdersIn, SERVICE_NAME_PLACEHOLDERS } from './placeholders';

// Conventions: see auth.contracts.ts. Nested objects are strict too: the global
// ValidationPipe applied whitelist/forbidNonWhitelisted to @ValidateNested DTOs.

// ==================== ServiceTemplate ====================

// Repair page details, entered on a template and overridable per part type or repair
export const WarrantyMonthsSchema = z.number().int().min(0).max(120);
// Up to 30 days
export const DurationMinutesSchema = z.number().int().min(1).max(43_200);
// durationMaxMinutes is the upper end of a range ("30–60 min"): it counts only on the
// level that sets durationMinutes and only when above it (repairDetails)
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

// A service type's options (a repair's part types), in display order: the first is
// listed first. A type has at least one; while it has one, it may be unnamed
export const ServiceOptionKeySchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,49}$/, CONTRACT_MESSAGES.optionKey);
export const SERVICE_OPTIONS_MAX = 50;
export const ServiceOptionInputSchema = z.strictObject({
  // An existing option; without, a new one
  id: z.guid().optional(),
  // Fixed once set; a new named option without one gets it from its label
  key: ServiceOptionKeySchema.nullish(),
  label: z.string().trim().min(1).max(100).nullish(),
  isActive: optionalNotNull(z.boolean()),
  warrantyMonths: WarrantyMonthsSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  durationMaxMinutes: DurationMinutesSchema.nullish(),
  // What the part type means, e.g. "Originaldel från Apple"; placeholders allowed
  description: z.string().max(1000).nullish(),
});
export type ServiceOptionInput = z.infer<typeof ServiceOptionInputSchema>;
export const ServiceOptionsSchema = z
  .array(ServiceOptionInputSchema)
  .min(1, CONTRACT_MESSAGES.atLeastOneOption)
  .max(SERVICE_OPTIONS_MAX)
  .refine(
    (options) =>
      options.length === 1 || options.every((option) => option.label),
    CONTRACT_MESSAGES.optionsNeedNames,
  )
  .refine((options) => {
    const labels = options.flatMap((option) =>
      option.label ? [option.label.toLowerCase()] : [],
    );
    return new Set(labels).size === labels.length;
  }, CONTRACT_MESSAGES.optionNamesRepeat);

// How a type names its services; {entity_name} keeps names (and slugs) apart per device
export const ServiceNamePatternSchema = z
  .string()
  .trim()
  .max(200)
  .refine(
    (pattern) => placeholdersIn(pattern).includes('entity_name'),
    contractMessage('namePatternNeeds', { placeholder: '{entity_name}' }),
  )
  .refine(
    (pattern) =>
      placeholdersIn(pattern).every((name) =>
        (SERVICE_NAME_PLACEHOLDERS as readonly string[]).includes(name),
      ),
    contractMessage('namePatternPlaceholders', {
      names: SERVICE_NAME_PLACEHOLDERS.map((name) => `{${name}}`).join(', '),
    }),
  );

export const DescriptionSchemaSchema = z.strictObject({
  html_template: z.string().nullish(),
  placeholders: z.array(z.string()).nullish(),
});
export type DescriptionSchemaDto = z.infer<typeof DescriptionSchemaSchema>;

const ServiceTemplateFlagsShape = {
  isActive: optionalNotNull(z.boolean()),
};

const ServiceTemplateSchemasShape = {
  description: DescriptionSchemaSchema.nullish(),
  // What its options are called, e.g. "Skärmtyp"
  optionsLabel: z.string().trim().max(100).nullish(),
  // null = the default pattern
  namePattern: ServiceNamePatternSchema.nullish(),
  // The whole list: options left out are deleted (refused while services use them)
  options: optionalNotNull(ServiceOptionsSchema),
  // Its icon; null or '' clears it
  iconUrl: ImageUrlSchema.nullish(),
  warrantyMonths: WarrantyMonthsSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  durationMaxMinutes: DurationMinutesSchema.nullish(),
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
  // Option names, e.g. "Original|Premium": names not on the type yet are added
  options: z.string().nullish(),
  optionsLabel: z.string().trim().max(100).nullish(),
  namePattern: ServiceNamePatternSchema.nullish(),
  iconUrl: ImageUrlSchema.nullish(),
  warrantyMonths: WarrantyMonthsSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  durationMaxMinutes: DurationMinutesSchema.nullish(),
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

/** A service's own description: a page's text, not a book */
export const SERVICE_DESCRIPTION_MAX = 20_000;

const ServiceContentShape = {
  slug: optionalNotNull(z.string()),
  sku: z.string().nullish(),
  // In the shop's currency (business profile)
  price: z.number().nullish(),
  // The price is a starting price: "från 1 990 kr" in texts and the store
  priceIsFrom: optionalNotNull(z.boolean()),
  seoTitle: z.string().nullish(),
  seoDescription: z.string().nullish(),
  // Its own description (HTML, placeholders allowed); null sends its type's
  descriptionHtml: z.string().max(SERVICE_DESCRIPTION_MAX).nullish(),
  // No image: a service's pages show its entity's (docs/design/images.md)
  isActive: optionalNotNull(z.boolean()),
  availability: optionalNotNull(PartAvailabilitySchema),
  leadTimeDays: LeadTimeDaysSchema.nullish(),
  durationMinutes: DurationMinutesSchema.nullish(),
  durationMaxMinutes: DurationMinutesSchema.nullish(),
  // A campaign: no start = from now, no end = until removed; null clears
  campaignPrice: CampaignPriceSchema.nullish(),
  campaignStartsAt: CampaignDateSchema.nullish(),
  campaignEndsAt: CampaignDateSchema.nullish(),
  customFields: optionalNotNull(CustomFieldChangesSchema),
};

export const CreateServiceSchema = z.strictObject({
  name: z.string(),
  // One of its type's options; may be left out when the type has only one
  serviceOptionId: optionalNotNull(z.guid()),
  ...ServiceContentShape,
  serviceTemplateId: z.string(),
  entityId: z.string(),
  entityVariantId: z.string().nullish(),
});
export type CreateServiceDto = z.infer<typeof CreateServiceSchema>;

export const UpdateServiceSchema = z.strictObject({
  name: optionalNotNull(z.string()),
  // Required with a new type that has more than one option
  serviceOptionId: optionalNotNull(z.guid()),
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

// A CSV row. Each reference takes the id, the unique handle or the name; a name that
// matches more than one record is the row's error.
export const BulkCreateServiceSchema = z.strictObject({
  // The service to update (the export writes it); without one, the service with the slug
  id: optionalNotNull(z.guid()),
  name: z.string(),
  // The option (part type) by id, name or key, e.g. "Original"; may be empty when the type has one
  serviceVariant: z.string().nullish(),
  ...ServiceContentShape,
  serviceTemplate: z.string(), // type id, key or name
  entity: z.string(), // entity id, slug or name
  entityVariant: z.string().nullish(), // entity variant id, slug or name, among the entity's own
});
export type BulkCreateServiceDto = z.infer<typeof BulkCreateServiceSchema>;

// Rows per request; larger files are sent in chunks
export const BULK_IMPORT_SERVICES_MAX = 1000;

export const BulkImportServicesSchema = z.strictObject({
  services: z.array(BulkCreateServiceSchema).max(BULK_IMPORT_SERVICES_MAX),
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
    .refine(endsAfterStart, CONTRACT_MESSAGES.campaignEnds),
  z
    .strictObject({
      mode: z.literal('percentOff'),
      percent: z.number().int().min(1).max(90),
      ...CampaignWindowShape,
    })
    .refine(endsAfterStart, CONTRACT_MESSAGES.campaignEnds),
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
      durationMaxMinutes: DurationMinutesSchema.nullish(),
      priceIsFrom: optionalNotNull(z.boolean()),
      campaign: BulkCampaignSchema.optional(),
    })
    .refine((data) => Object.values(data).some((v) => v !== undefined), {
      message: CONTRACT_MESSAGES.nothingToChange,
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

// GET /services/coverage/entities: the entities of the entity types services are linked
// to, and the service types each offers
export const CoverageGapValues = ['no-services', 'missing-type'] as const;
export const CoverageEntityQuerySchema = PageQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  // A top-level entity: only entities below it
  rootId: z.guid().optional(),
  // no-services: offers none; missing-type: offers some, but not serviceTemplateId (or not every active type)
  gap: z.enum(CoverageGapValues).optional(),
  serviceTemplateId: z.guid().optional(),
  // Only entities with an active page (node) of this type
  nodeTypeId: z.guid().optional(),
});
export type CoverageEntityQuery = z.infer<typeof CoverageEntityQuerySchema>;

// ==================== Renaming services ====================

// POST /services/rename/preview and /services/rename: the services of a type or of a
// device named from their type's pattern again; slugs (store URLs) only when asked
export const RenameServicesSchema = z
  .strictObject({
    serviceTemplateId: z.guid().optional(),
    entityId: z.guid().optional(),
    slugs: z.boolean().default(false),
  })
  .refine(
    (scope) => scope.serviceTemplateId || scope.entityId,
    CONTRACT_MESSAGES.serviceTypeOrEntity,
  );
export type RenameServicesDto = z.infer<typeof RenameServicesSchema>;

// ==================== Service Generation ====================

export const GenerateServiceRequestSchema = z.strictObject({
  entityIds: z.array(z.string()),
  templateIds: z.array(z.string()),
  // templateId -> selected option ids; may be left out for a type with one option
  optionSelections: z.record(z.string(), z.array(z.guid())).nullish(),
  // entityId -> selected entity variant IDs
  entityVariantSelections: z.record(z.string(), z.array(z.string())).nullish(),
  price: z.number().nullish(),
});
export type GenerateServiceRequestDto = z.infer<
  typeof GenerateServiceRequestSchema
>;
