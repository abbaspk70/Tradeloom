import { z } from 'zod';
import {
  ContentChangeSetStatusValues,
  ServiceChangeSetRecordSchema,
  ServiceDraftRecordSchema,
} from './records.generated';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import {
  ServiceOptionInputSchema,
  UpdateServiceSchema,
  UpdateServiceTemplateSchema,
} from './service.contracts';

// Changes to existing services, service types and options, drafted by an API client
// (the content agent) and applied only when an admin approves the set
// (docs/design/content-agent.md, design 2b). Nothing here creates or deletes, and
// nothing changes what a service is (its entity, type, option, name or slug).

const atLeastOne = (changes: object) => Object.keys(changes).length > 0;
const NAME_A_CHANGE = 'Name at least one change';

/** What a draft may change on a service (a repair) */
export const ServiceDraftChangesSchema = UpdateServiceSchema.pick({
  price: true,
  campaignPrice: true,
  campaignStartsAt: true,
  campaignEndsAt: true,
  availability: true,
  leadTimeDays: true,
  durationMinutes: true,
  durationMaxMinutes: true,
  seoTitle: true,
  seoDescription: true,
  customFields: true,
  isActive: true,
});

/** Service fields that are prices: drafting them needs the prices:draft scope too */
export const SERVICE_PRICE_FIELDS = [
  'price',
  'campaignPrice',
  'campaignStartsAt',
  'campaignEndsAt',
] as const;

/** The price fields a draft changes (none for types and options) */
export function draftedPriceFields(draft: ServiceDraftInput): string[] {
  if (draft.action !== 'updateService') return [];
  return SERVICE_PRICE_FIELDS.filter(
    (field) => draft.changes[field] !== undefined,
  );
}

/** What a draft may change on a service type */
export const ServiceTypeDraftChangesSchema = UpdateServiceTemplateSchema.pick({
  description: true,
  faq: true,
  seoTitleTemplate: true,
  seoDescriptionTemplate: true,
  warrantyMonths: true,
  durationMinutes: true,
  durationMaxMinutes: true,
  customFields: true,
});

/** What a draft may change on a service type's option (a part type) */
export const ServiceOptionDraftChangesSchema = ServiceOptionInputSchema.pick({
  description: true,
  warrantyMonths: true,
  durationMinutes: true,
  durationMaxMinutes: true,
});

export const UpdateServiceDraftSchema = z.strictObject({
  action: z.literal('updateService'),
  serviceId: z.guid(),
  changes: ServiceDraftChangesSchema.refine(atLeastOne, NAME_A_CHANGE),
});

export const UpdateServiceTypeDraftSchema = z.strictObject({
  action: z.literal('updateServiceType'),
  serviceTemplateId: z.guid(),
  changes: ServiceTypeDraftChangesSchema.refine(atLeastOne, NAME_A_CHANGE),
});

export const UpdateServiceOptionDraftSchema = z.strictObject({
  action: z.literal('updateServiceOption'),
  serviceOptionId: z.guid(),
  changes: ServiceOptionDraftChangesSchema.refine(atLeastOne, NAME_A_CHANGE),
});

export const ServiceDraftInputSchema = z.discriminatedUnion('action', [
  UpdateServiceDraftSchema,
  UpdateServiceTypeDraftSchema,
  UpdateServiceOptionDraftSchema,
]);
export type ServiceDraftInput = z.infer<typeof ServiceDraftInputSchema>;
export type UpdateServiceDraft = z.infer<typeof UpdateServiceDraftSchema>;
export type UpdateServiceTypeDraft = z.infer<
  typeof UpdateServiceTypeDraftSchema
>;
export type UpdateServiceOptionDraft = z.infer<
  typeof UpdateServiceOptionDraftSchema
>;

/** The record a draft changes */
export function serviceDraftTargetId(draft: ServiceDraftInput): string {
  switch (draft.action) {
    case 'updateService':
      return draft.serviceId;
    case 'updateServiceType':
      return draft.serviceTemplateId;
    case 'updateServiceOption':
      return draft.serviceOptionId;
  }
}

export const SERVICE_DRAFTS_PER_REQUEST = 500;

// POST /service-drafts: a new change set (title and summary), or more drafts for a
// pending one (changeSetId; a title or summary given replaces the set's)
export const CreateServiceDraftsSchema = z
  .strictObject({
    changeSetId: z.guid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().trim().min(1).max(10_000).optional(),
    drafts: z
      .array(ServiceDraftInputSchema)
      .min(1)
      .max(SERVICE_DRAFTS_PER_REQUEST),
  })
  .refine((body) => body.changeSetId || (body.title && body.summary), {
    message: 'A new change set needs a title and a summary',
  });
export type CreateServiceDraftsDto = z.infer<typeof CreateServiceDraftsSchema>;

export const ServiceChangeSetQuerySchema = PageQuerySchema.extend({
  status: z.enum(ContentChangeSetStatusValues).optional(),
});
export type ServiceChangeSetQuery = z.infer<typeof ServiceChangeSetQuerySchema>;

export const ApproveServiceChangeSetSchema = z.strictObject({
  // Drafts the approver leaves out
  excludeDraftIds: z
    .array(z.guid())
    .max(SERVICE_DRAFTS_PER_REQUEST)
    .default([]),
  // The set's updatedAt as the approver saw it: drafts added or replaced since make
  // the approval a 409, so nothing is applied that the approver did not see
  seenUpdatedAt: z.iso.datetime(),
});
export type ApproveServiceChangeSetDto = z.infer<
  typeof ApproveServiceChangeSetSchema
>;

// PUT /service-drafts/:id/drafts/:draftId: an admin edits a draft before approving
// (same record and action; checked as when drafted). Only at the set's version the
// admin saw: drafts added or replaced since make it a 409
export const EditServiceDraftSchema = z.strictObject({
  draft: ServiceDraftInputSchema,
  seenUpdatedAt: z.iso.datetime(),
});
export type EditServiceDraftDto = z.infer<typeof EditServiceDraftSchema>;

// ==================== Responses ====================

/** What a draft changes, read when shown: names, not ids. */
export const ServiceDraftViewSchema = z.object({
  /** The record by name: "iPhone 13 · Skärmbyte · Original", a type's or an option's name */
  target: z.string(),
  /** updateService: the entity, type and option names; the others: the type */
  entityName: z.string().nullable(),
  serviceTypeName: z.string().nullable(),
  optionLabel: z.string().nullable(),
  /** The record's current value of each changed field (prices as numbers) */
  current: z.record(z.string(), z.unknown()),
});
export type ServiceDraftView = z.infer<typeof ServiceDraftViewSchema>;

export const ServiceDraftSchema = ServiceDraftRecordSchema.extend({
  payload: ServiceDraftInputSchema,
  view: ServiceDraftViewSchema,
});
export type ServiceDraft = z.infer<typeof ServiceDraftSchema>;

export const ServiceChangeSetSummarySchema =
  ServiceChangeSetRecordSchema.extend({ draftCount: z.number().int() });
export type ServiceChangeSetSummary = z.infer<
  typeof ServiceChangeSetSummarySchema
>;

export const ServiceChangeSetPageSchema = paginatedResponse(
  ServiceChangeSetSummarySchema,
);

export const ServiceChangeSetSchema = ServiceChangeSetRecordSchema.extend({
  drafts: z.array(ServiceDraftSchema),
});
export type ServiceChangeSet = z.infer<typeof ServiceChangeSetSchema>;
