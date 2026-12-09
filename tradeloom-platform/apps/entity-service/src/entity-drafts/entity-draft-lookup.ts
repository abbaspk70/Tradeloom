import { PrismaService, toSlug } from '@app/shared';
import type { CreateEntityDraft, EntityDraftView } from '@app/shared';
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

/** A drafted entity as it would be created, with what is wrong with it */
export interface DescribedEntityDraft {
  slug: string;
  parentPath: string[];
  parentName: string | null;
  entityTypeLabel: string | null;
  attributes: ResolvedAttribute[];
  problems: string[];
}

export type EntityDraftLookup = (
  draft: CreateEntityDraft,
) => DescribedEntityDraft;

export const draftSlug = (draft: CreateEntityDraft) =>
  draft.entity.slug || toSlug(draft.entity.name);

/** The view the screen and the agent read: names, not ids */
export function toEntityDraftView(
  described: DescribedEntityDraft,
): EntityDraftView {
  return {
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
  };
}

/**
 * Reads, once for all of them, what new entity drafts name (parents with their
 * ancestors, entity types, the tenant's attributes and values) and describes each:
 * its slug, parent path, type and attribute values (existing ones by id, new labels
 * to create), and what does not exist in the tenant.
 */
export async function entityDraftLookup(
  prisma: PrismaService,
  tenantId: string,
  drafts: CreateEntityDraft[],
): Promise<EntityDraftLookup> {
  const parentIds = new Set(
    drafts.flatMap((draft) =>
      draft.entity.parentId ? [draft.entity.parentId] : [],
    ),
  );
  const typeIds = drafts.flatMap((draft) =>
    draft.entity.entityTypeId ? [draft.entity.entityTypeId] : [],
  );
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

  return (draft) => {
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

    const resolved: ResolvedAttribute[] = [];
    for (const [key, labels] of Object.entries(draft.attributes)) {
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
      resolved.push({
        attributeId: attribute.id,
        key: attribute.key,
        name: attribute.name,
        values,
      });
    }

    return {
      slug: draftSlug(draft),
      parentPath: parentId ? pathOf(parentId) : [],
      parentName: parent?.name ?? null,
      entityTypeLabel,
      attributes: resolved,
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
