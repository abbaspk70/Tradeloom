import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CreateEntityDraftSchema,
  CreateEntityDraftsSchema,
  ENTITY_DRAFTS_PER_REQUEST,
  EntityAttributeResponseSchema,
  EntityChangeSetSchema,
  EntityTypeResponseSchema,
} from '@tradeloom/contracts';
import type { EntityChangeSet, EntityDraftInput } from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { asJson, guarded } from './format';

// Entities (e.g. a shop's devices): their types and attributes, and drafting new ones
// (docs/design/content-agent.md, design 2c). A new entity's pages and services are
// drafted once it exists, in a second round.

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const DRAFTING = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const { changeSetId, title, summary } = CreateEntityDraftsSchema.shape;
const NewEntitySchema = CreateEntityDraftSchema.omit({ action: true });

/** A set's drafts as the agent reads them: the new entity's id once created */
const draftsOf = (set: EntityChangeSet) =>
  set.drafts.map((draft) => ({
    position: draft.position,
    name: draft.payload.entity.name,
    slug: draft.view.slug,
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
        'The entity types (e.g. brand, series, device) with ids, and the attributes entities carry (e.g. colour, storage) with their keys and the value labels they have. A drafted entity names its type by id and its values by attribute key and label.',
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
        "An entity change set's status and each new entity's outcome (pending, applied with the new entityId, failed with its error, left out), with warnings. Use the entityIds of applied drafts to draft the new entities' pages and services.",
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
}
