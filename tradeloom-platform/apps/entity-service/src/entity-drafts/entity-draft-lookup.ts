import { PrismaService, toSlug } from '@app/shared';
import type {
  CreateEntityDraft,
  EntityDraftInput,
  EntityDraftView,
} from '@app/shared';
import { attributeValueKey } from '../attribute-value-key';

/** Ancestors are read level by level; a deeper chain than this is cut (cycle-safe) */
const MAX_DEPTH = 20;

/** A drafted value: an existing one by id, or a label to create */
export interface ResolvedValue {
  label: string;
  attributeValueId: string | null;
}

export interface ResolvedAttribute {
  attributeId: string;
  key: string;
  name: string;
  values: ResolvedValue[];
}

/** An attribute's value labels on an entity now */
export interface CurrentAttribute {
  key: string;
  name: string;
  labels: string[];
}

/** An entity an update draft changes, as it is now */
export interface DraftedEntityNow {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  imageAltText: string | null;
  updatedAt: Date;
  /** The values of the attributes the draft names, in the draft's order */
  attributes: CurrentAttribute[];
}

/** A drafted entity as it would be created or changed, with what is wrong with it */
export interface DescribedEntityDraft {
  name: string;
  slug: string;
  parentPath: string[];
  parentName: string | null;
  entityTypeLabel: string | null;
  attributes: ResolvedAttribute[];
  /** updateEntity: the entity now (null when it is not in the tenant, or a new entity) */
  current: DraftedEntityNow | null;
  problems: string[];
}

export type EntityDraftLookup = (
  draft: EntityDraftInput,
) => DescribedEntityDraft;

export const draftSlug = (draft: CreateEntityDraft) =>
  draft.entity.slug || toSlug(draft.entity.name);

/** The view the screen and the agent read: names, not ids */
export function toEntityDraftView(
  described: DescribedEntityDraft,
): EntityDraftView {
  return {
    name: described.name,
    slug: described.slug,
    parentPath: described.parentPath,
    entityTypeLabel: described.entityTypeLabel,
    attributes: described.attributes.map((attribute) => ({
      key: attribute.key,
      name: attribute.name,
      values: attribute.values.map((value) => ({
        label: value.label,
        isNew: value.attributeValueId === null,
      })),
    })),
    current: described.current && {
      image: described.current.image,
      imageAltText: described.current.imageAltText,
      attributes: described.current.attributes,
    },
  };
}

/**
 * Reads, once for all of them, what entity drafts name (parents with their ancestors,
 * entity types, the tenant's attributes and values, the entities updates change) and
 * describes each: a new entity's slug, parent path, type and attribute values
 * (existing ones by id, new labels to create); an update's entity as it is now, with
 * its path, type and the values of the attributes it names, and its drafted values;
 * and what does not exist in the tenant.
 */
export async function entityDraftLookup(
  prisma: PrismaService,
  tenantId: string,
  drafts: EntityDraftInput[],
): Promise<EntityDraftLookup> {
  const creates = drafts.filter(
    (draft): draft is CreateEntityDraft => draft.action === 'createEntity',
  );
  const updatedIds = drafts.flatMap((draft) =>
    draft.action === 'updateEntity' ? [draft.entityId] : [],
  );
  const updated = updatedIds.length
    ? await prisma.entity.findMany({
        where: { tenantId, id: { in: updatedIds } },
        select: {
          id: true,
          name: true,
          slug: true,
          image: true,
          imageAltText: true,
          updatedAt: true,
          parentId: true,
          entityTypeId: true,
          attributeValues: {
            where: { tenantId },
            select: {
              attributeValue: {
                select: { label: true, position: true, attributeId: true },
              },
            },
          },
        },
      })
    : [];
  const updatedById = new Map(updated.map((row) => [row.id, row]));
  const parentIds = new Set([
    ...creates.flatMap((draft) =>
      draft.entity.parentId ? [draft.entity.parentId] : [],
    ),
    ...updated.flatMap((row) => (row.parentId ? [row.parentId] : [])),
  ]);
  const typeIds = [
    ...creates.flatMap((draft) =>
      draft.entity.entityTypeId ? [draft.entity.entityTypeId] : [],
    ),
    ...updated.flatMap((row) => (row.entityTypeId ? [row.entityTypeId] : [])),
  ];
  const [ancestors, types, attributes] = await Promise.all([
    ancestorsOf(prisma, tenantId, [...parentIds]),
    prisma.entityType.findMany({
      where: { tenantId, id: { in: typeIds } },
      select: { id: true, label: true },
    }),
    // A tenant has a few attributes (colour, storage); their values are read to match labels
    prisma.entityAttribute.findMany({
      where: { tenantId },
      select: {
        id: true,
        key: true,
        name: true,
        singleValue: true,
        values: {
          where: { tenantId },
          select: { id: true, value: true, label: true },
        },
      },
    }),
  ]);
  const typeById = new Map(types.map((type) => [type.id, type.label]));
  const attributeByKey = new Map(
    attributes.map((attribute) => [attribute.key.toLowerCase(), attribute]),
  );

  const pathOf = (id: string) => pathFrom(ancestors, id);

  /** Drafted labels per attribute key: existing values by id, new labels to create */
  const resolveAttributes = (
    labelsByKey: Record<string, string[]>,
    problems: string[],
  ): ResolvedAttribute[] => {
    const resolved: ResolvedAttribute[] = [];
    for (const [key, labels] of Object.entries(labelsByKey)) {
      const attribute = attributeByKey.get(key.toLowerCase());
      if (!attribute) {
        problems.push(
          `attribute "${key}" not found (drafts never create attributes)`,
        );
        continue;
      }
      const seen = new Set<string>();
      const values: ResolvedValue[] = [];
      for (const label of labels) {
        const wanted = label.toLowerCase();
        if (seen.has(wanted)) continue;
        seen.add(wanted);
        const existing = attribute.values.find(
          (value) =>
            value.label.toLowerCase() === wanted ||
            value.value === attributeValueKey(label),
        );
        values.push(
          existing
            ? { label: existing.label, attributeValueId: existing.id }
            : { label, attributeValueId: null },
        );
      }
      if (attribute.singleValue && values.length > 1) {
        problems.push(
          `attribute "${attribute.key}" takes one value per entity (drafted: ${values
            .map((value) => value.label)
            .join(', ')})`,
        );
        continue;
      }
      resolved.push({
        attributeId: attribute.id,
        key: attribute.key,
        name: attribute.name,
        values,
      });
    }
    return resolved;
  };

  const describeUpdate = (
    draft: Extract<EntityDraftInput, { action: 'updateEntity' }>,
  ): DescribedEntityDraft => {
    const row = updatedById.get(draft.entityId);
    if (!row) {
      return {
        name: '',
        slug: '',
        parentPath: [],
        parentName: null,
        entityTypeLabel: null,
        attributes: [],
        current: null,
        problems: [`entity ${draft.entityId} not found`],
      };
    }
    const problems: string[] = [];
    const attributes = resolveAttributes(
      draft.changes.attributes ?? {},
      problems,
    );
    const { parentId, entityTypeId, attributeValues, ...entity } = row;
    const current: DraftedEntityNow = {
      ...entity,
      attributes: attributes.map((attribute) => ({
        key: attribute.key,
        name: attribute.name,
        labels: attributeValues
          .map((link) => link.attributeValue)
          .filter((value) => value.attributeId === attribute.attributeId)
          .sort((a, b) => a.position - b.position)
          .map((value) => value.label),
      })),
    };
    return {
      name: row.name,
      slug: row.slug,
      parentPath: parentId ? pathOf(parentId) : [],
      parentName: parentId ? (ancestors.get(parentId)?.name ?? null) : null,
      entityTypeLabel: entityTypeId
        ? (typeById.get(entityTypeId) ?? null)
        : null,
      attributes,
      current,
      problems,
    };
  };

  return (draft) => {
    if (draft.action === 'updateEntity') return describeUpdate(draft);
    const problems: string[] = [];
    const { parentId, entityTypeId } = draft.entity;
    const parent = parentId ? ancestors.get(parentId) : undefined;
    if (parentId && !parent) problems.push(`parent ${parentId} not found`);
    const entityTypeLabel = entityTypeId
      ? (typeById.get(entityTypeId) ?? null)
      : null;
    if (entityTypeId && entityTypeLabel === null) {
      problems.push(`entity type ${entityTypeId} not found`);
    }

    const resolved = resolveAttributes(draft.attributes, problems);

    return {
      name: draft.entity.name,
      slug: draftSlug(draft),
      parentPath: parentId ? pathOf(parentId) : [],
      parentName: parent?.name ?? null,
      entityTypeLabel,
      attributes: resolved,
      current: null,
      problems,
    };
  };
}

type Ancestors = Map<string, { name: string; parentId: string | null }>;

/** Names from the root down to the entity, itself included (ancestorsOf read it) */
export function pathFrom(ancestors: Ancestors, id: string): string[] {
  const path: string[] = [];
  let current = ancestors.get(id);
  while (current && path.length < MAX_DEPTH) {
    path.unshift(current.name);
    current = current.parentId ? ancestors.get(current.parentId) : undefined;
  }
  return path;
}

/** The tenant's entities from the given ones up to their roots, by id */
export async function ancestorsOf(
  prisma: PrismaService,
  tenantId: string,
  ids: string[],
): Promise<Ancestors> {
  const found: Ancestors = new Map();
  let wanted = ids;
  for (let depth = 0; depth < MAX_DEPTH && wanted.length > 0; depth++) {
    const rows = await prisma.entity.findMany({
      where: { tenantId, id: { in: wanted } },
      select: { id: true, name: true, parentId: true },
    });
    for (const row of rows) found.set(row.id, row);
    wanted = [
      ...new Set(
        rows.flatMap((row) =>
          row.parentId && !found.has(row.parentId) ? [row.parentId] : [],
        ),
      ),
    ];
  }
  return found;
}
