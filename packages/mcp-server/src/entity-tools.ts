import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CreateEntityDraftSchema,
  CreateEntityDraftsSchema,
  ENTITY_DRAFTS_PER_REQUEST,
  EntityAttributeResponseSchema,
  EntityChangeSetSchema,
  EntityTypeResponseSchema,
  UpdateEntityDraftSchema,
} from '@tradeloom/contracts';
import type { EntityChangeSet, EntityDraftInput } from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { asJson, guarded } from './format';

// Entities (e.g. a shop's devices): their types and attributes, drafting new ones and
// new images and attribute values of existing ones (docs/design/content-agent.md,
// design 2c). A new
// entity's pages and services are drafted once it exists, in a second round.

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const DRAFTING = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const { changeSetId, title, summary } = CreateEntityDraftsSchema.shape;
const NewEntitySchema = CreateEntityDraftSchema.omit({ action: true });
const EntityUpdateSchema = UpdateEntityDraftSchema.omit({ action: true });

/** A set's drafts as the agent reads them: the new entity's id once created */
const draftsOf = (set: EntityChangeSet) =>
  set.drafts.map((draft) => ({
    position: draft.position,
    action: draft.payload.action,
    name: draft.view.name,
    slug: draft.view.slug,
    ...(draft.payload.action === 'updateEntity' && {
      changes: draft.payload.changes,
      now: draft.view.current,
    }),
    parentPath: draft.view.parentPath,
    entityType: draft.view.entityTypeLabel,
    attributes: Object.fromEntries(
      draft.view.attributes.map((attribute) => [
        attribute.key,
        attribute.values.map((value) =>
          value.isNew ? `${value.label} (new)` : value.label,
        ),
      ]),
    ),
    status: draft.status,
    error: draft.error,
    warnings: draft.warnings,
    entityId: draft.entityId,
  }));

export function registerEntityTools(
  server: McpServer,
  api: TradeloomApi,
  allowed: { draft: boolean } = { draft: true },
): void {
  server.registerTool(
    'list_entity_types_and_attributes',
    {
      title: 'Entity types and attributes',
      description:
        'The entity types (e.g. brand, series, device) with ids, and the attributes entities carry (e.g. colour, storage) with their keys, the value labels they have and singleValue (true: an entity takes exactly one of its values, e.g. device category). A drafted entity names its type by id and its values by attribute key and label.',
      annotations: READ_ONLY,
    },
    () =>
      guarded(async () => {
        const [types, attributes] = await Promise.all([
          api.get(z.array(EntityTypeResponseSchema), '/entity-types'),
          api.get(z.array(EntityAttributeResponseSchema), '/entity-attributes'),
        ]);
        return asJson({
          entityTypes: types.map(({ id, key, label }) => ({ id, key, label })),
          attributes: attributes.map((attribute) => ({
            key: attribute.key,
            name: attribute.name,
            // One value per entity: a draft naming two is refused
            singleValue: attribute.singleValue,
            values: (attribute.values ?? []).map((value) => value.label),
          })),
        });
      }),
  );

  server.registerTool(
    'get_entity_change_set',
    {
      title: 'Get an entity change set',
      description:
        "An entity change set's status and each draft's outcome (pending, applied with the entityId, stale (the entity was edited after drafting), failed with its error, left out), with warnings. Use the entityIds of applied new entities to draft their pages and services.",
      inputSchema: { id: z.guid() },
      annotations: READ_ONLY,
    },
    ({ id }) =>
      guarded(async () => {
        const set = await api.get(
          EntityChangeSetSchema,
          `/entity-drafts/${id}`,
        );
        return asJson({
          id: set.id,
          title: set.title,
          status: set.status,
          error: set.error,
          decidedAt: set.decidedAt,
          drafts: draftsOf(set),
        });
      }),
  );

  if (!allowed.draft) return;

  server.registerTool(
    'draft_new_entities',
    {
      title: 'Draft new entities',
      description:
        "Draft new entities (e.g. devices): per entity its entity fields (name, slug (from the name when left out), parentId, entityTypeId, image (a web address of a picture the shop may use), imageAltText) and attributes ({ attributeKey: [value labels] }: existing labels are linked, new ones created; attributes are never created). Nothing is created until an admin approves the set; then draft the new entities' pages and services with the entityIds get_entity_change_set shows. Drafting the same slug again (same changeSetId) replaces its draft whole.",
      inputSchema: {
        changeSetId: changeSetId.describe(
          'The entity change set to add to (from the first call of the task). Leave out only on the first call.',
        ),
        title: title.describe(
          'A new set: a short title, e.g. "iPhone 17 models". On a later call, replaces it.',
        ),
        summary: summary.describe(
          'A new set: what it adds and why, where each value comes from (the person, the manufacturer, a sibling entity), and anything uncertain.',
        ),
        entities: z
          .array(NewEntitySchema)
          .min(1)
          .max(ENTITY_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ entities, ...fields }) =>
      guarded(async () => {
        if (!fields.changeSetId && !(fields.title && fields.summary)) {
          throw new Error(
            'The first entity draft call of a task needs a title and a summary; later calls pass changeSetId.',
          );
        }
        const drafts: EntityDraftInput[] = entities.map((entity) => ({
          action: 'createEntity',
          ...entity,
        }));
        const set = await api.post(EntityChangeSetSchema, '/entity-drafts', {
          ...fields,
          drafts,
        });
        return asJson({
          changeSetId: set.id,
          title: set.title,
          status: set.status,
          draftsInSet: set.drafts.length,
          drafts: draftsOf(set),
          next: 'Pass changeSetId to further entity draft calls. Nothing is created until an admin approves the set in Tradeloom → Drafts (Entities). Then use get_entity_change_set for the new entityIds and draft their pages and services.',
        });
      }),
  );

  server.registerTool(
    'draft_entity_updates',
    {
      title: 'Draft entity image and attribute changes',
      description:
        "Draft changes to existing entities (e.g. devices): per entity its entityId (from find_devices, which shows its image and attribute values now) and changes, any of: image (a web address of a picture the shop may use; copied into the shop's image storage when approved; a draft never removes an image), imageAltText (what the picture shows; null clears it, the store then gets the entity's name), attributes ({ attributeKey: [value labels] }, keys from list_entity_types_and_attributes: each attribute named gets exactly these values, existing labels linked, new ones created; [] removes its values; attributes not named keep theirs; attributes are never created). Fill an attribute without values freely; replace values the entity has only when they are wrong, and say why in the summary. Name, parent and type are not changed here. Pages without their own image show their entity's, so the new image reaches those pages too. Nothing changes until an admin approves the set; an entity edited after drafting is skipped. One set with draft_new_entities (same changeSetId); drafting the same entity again replaces its draft whole.",
      inputSchema: {
        changeSetId: changeSetId.describe(
          'The entity change set to add to (from the first call of the task). Leave out only on the first call.',
        ),
        title: title.describe(
          'A new set: a short title, e.g. "New photos for iPhone 16 models" or "Screen types of iPhone models". On a later call, replaces it.',
        ),
        summary: summary.describe(
          'A new set: what changes and why, where each picture and value comes from (the person, the manufacturer), and anything uncertain.',
        ),
        updates: z
          .array(EntityUpdateSchema)
          .min(1)
          .max(ENTITY_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ updates, ...fields }) =>
      guarded(async () => {
        if (!fields.changeSetId && !(fields.title && fields.summary)) {
          throw new Error(
            'The first entity draft call of a task needs a title and a summary; later calls pass changeSetId.',
          );
        }
        const drafts: EntityDraftInput[] = updates.map((update) => ({
          action: 'updateEntity',
          ...update,
        }));
        const set = await api.post(EntityChangeSetSchema, '/entity-drafts', {
          ...fields,
          drafts,
        });
        return asJson({
          changeSetId: set.id,
          title: set.title,
          status: set.status,
          draftsInSet: set.drafts.length,
          drafts: draftsOf(set),
          next: 'Pass changeSetId to further entity draft calls. Nothing changes until an admin approves the set in Tradeloom → Drafts (Entities).',
        });
      }),
  );
}
