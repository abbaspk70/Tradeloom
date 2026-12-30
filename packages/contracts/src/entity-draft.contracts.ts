import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import {
  ContentChangeSetStatusValues,
  EntityChangeSetRecordSchema,
  EntityDraftRecordSchema,
} from './records.generated';
import {
  ImageUrlSchema,
  PageQuerySchema,
  paginatedResponse,
} from './common.contracts';
import { CreateEntitySchema, UpdateEntitySchema } from './entity.contracts';

// New entities (e.g. a shop's devices) drafted by an API client (the content agent)
// and created only when an admin approves the set (docs/design/content-agent.md,
// design 2c). Of an existing entity the image, its alt text (2026-12-14) and attribute
// values (2026-12-16) are drafted; a new entity's pages and services are drafted once
// it exists (a second round).

/** A new entity's own fields: what the screens' create takes, without its position */
export const NewEntityFieldsSchema = CreateEntitySchema.pick({
  name: true,
  slug: true,
  image: true,
  imageAltText: true,
  parentId: true,
  entityTypeId: true,
});

export const ENTITY_DRAFT_ATTRIBUTE_VALUES_MAX = 50;

/**
 * { attributeKey: value labels }: a label the attribute has is linked (case ignored), a
 * new one is created on the attribute. Attributes are never created here
 */
export const EntityDraftAttributesSchema = z.record(
  z.string().min(1),
  z
    .array(z.string().trim().min(1).max(100))
    .max(ENTITY_DRAFT_ATTRIBUTE_VALUES_MAX),
);

export const CreateEntityDraftSchema = z.strictObject({
  action: z.literal('createEntity'),
  entity: NewEntityFieldsSchema,
  attributes: EntityDraftAttributesSchema.prefault({}),
});
export type CreateEntityDraft = z.infer<typeof CreateEntityDraftSchema>;

/**
 * What a draft may change on an existing entity: its image (a web address, copied into
 * the tenant's folder when applied; a draft never removes one), the image's alt text
 * (null clears it: the store then gets the entity's name) and attribute values (each
 * attribute named gets exactly the labels given, [] removes its values; attributes not
 * named keep theirs)
 */
export const EntityDraftChangesSchema = UpdateEntitySchema.pick({
  imageAltText: true,
})
  .extend({
    image: ImageUrlSchema.optional(),
    attributes: EntityDraftAttributesSchema.optional(),
  })
  .refine(
    ({ attributes, ...fields }) =>
      Object.values(fields).some((value) => value !== undefined) ||
      Object.keys(attributes ?? {}).length > 0,
    { message: CONTRACT_MESSAGES.atLeastOneChange },
  );

export const UpdateEntityDraftSchema = z.strictObject({
  action: z.literal('updateEntity'),
  entityId: z.guid(),
  changes: EntityDraftChangesSchema,
});
export type UpdateEntityDraft = z.infer<typeof UpdateEntityDraftSchema>;

export const EntityDraftInputSchema = z.discriminatedUnion('action', [
  CreateEntityDraftSchema,
  UpdateEntityDraftSchema,
]);
export type EntityDraftInput = z.infer<typeof EntityDraftInputSchema>;

export const ENTITY_DRAFTS_PER_REQUEST = 100;

// POST /entity-drafts: a new change set (title and summary), or more drafts for a
// pending one (changeSetId; a title or summary given replaces the set's). A draft with
// the slug (new entities) or the entity (updates) of one the set has replaces it
export const CreateEntityDraftsSchema = z
  .strictObject({
    changeSetId: z.guid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().trim().min(1).max(10_000).optional(),
    drafts: z
      .array(EntityDraftInputSchema)
      .min(1)
      .max(ENTITY_DRAFTS_PER_REQUEST),
  })
  .refine((body) => body.changeSetId || (body.title && body.summary), {
    message: CONTRACT_MESSAGES.changeSetNeedsTitle,
  });
export type CreateEntityDraftsDto = z.infer<typeof CreateEntityDraftsSchema>;

export const EntityChangeSetQuerySchema = PageQuerySchema.extend({
  status: z.enum(ContentChangeSetStatusValues).optional(),
});
export type EntityChangeSetQuery = z.infer<typeof EntityChangeSetQuerySchema>;

export const ApproveEntityChangeSetSchema = z.strictObject({
  // Drafts the approver leaves out
  excludeDraftIds: z.array(z.guid()).max(ENTITY_DRAFTS_PER_REQUEST).default([]),
  // The set's updatedAt as the approver saw it: drafts added or replaced since make
  // the approval a 409, so nothing is created that the approver did not see
  seenUpdatedAt: z.iso.datetime(),
});
export type ApproveEntityChangeSetDto = z.infer<
  typeof ApproveEntityChangeSetSchema
>;

// ==================== Responses ====================

/** A drafted entity as shown: names, not ids, read when the set is shown */
export const EntityDraftViewSchema = z.object({
  /** A new entity's drafted name; an update's entity as it is named now */
  name: z.string(),
  slug: z.string(),
  /** The parent's path from the root, e.g. ["Apple", "iPhone"]; empty at the root */
  parentPath: z.array(z.string()),
  entityTypeLabel: z.string().nullable(),
  attributes: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      values: z.array(z.object({ label: z.string(), isNew: z.boolean() })),
    }),
  ),
  /**
   * updateEntity: the image, alt text and drafted attributes' value labels the entity
   * has now (null: a new entity)
   */
  current: z
    .object({
      image: z.string().nullable(),
      imageAltText: z.string().nullable(),
      attributes: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          labels: z.array(z.string()),
        }),
      ),
    })
    .nullable(),
});
export type EntityDraftView = z.infer<typeof EntityDraftViewSchema>;

export const EntityDraftSchema = EntityDraftRecordSchema.extend({
  payload: EntityDraftInputSchema,
  view: EntityDraftViewSchema,
});
export type EntityDraft = z.infer<typeof EntityDraftSchema>;

export const EntityChangeSetSummarySchema = EntityChangeSetRecordSchema.extend({
  draftCount: z.number().int(),
});
export type EntityChangeSetSummary = z.infer<
  typeof EntityChangeSetSummarySchema
>;

export const EntityChangeSetPageSchema = paginatedResponse(
  EntityChangeSetSummarySchema,
);

export const EntityChangeSetSchema = EntityChangeSetRecordSchema.extend({
  drafts: z.array(EntityDraftSchema),
});
export type EntityChangeSet = z.infer<typeof EntityChangeSetSchema>;
