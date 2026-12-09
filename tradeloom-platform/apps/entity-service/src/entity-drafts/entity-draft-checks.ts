import { PrismaService } from '@app/shared';
import type { EntityDraftInput } from '@app/shared';
import { draftSlug, entityDraftLookup } from './entity-draft-lookup';

/** A submitted draft that passed the checks, with what is stored next to it */
export interface CheckedEntityDraft {
  input: EntityDraftInput;
  /** The new entity's slug: one draft per slug in a set */
  targetId: string;
  warnings: string[];
}

/**
 * Checks what can be checked without writing (docs/design/content-agent.md, design
 * 2c): parent, type and attributes exist in the tenant, the slug is free among the
 * tenant's entities and used once in the request. Errors refuse the whole request
 * (a draft with the slug of one the set has replaces that one, so the set's other
 * drafts are not checked again). No image, new attribute values and a type the
 * parent has no other child of are warnings.
 */
export async function checkEntityDrafts(
  prisma: PrismaService,
  tenantId: string,
  incoming: EntityDraftInput[],
): Promise<{ errors: string[]; checked: CheckedEntityDraft[] }> {
  const slugs = incoming.map(draftSlug);
  const parentIds = [
    ...new Set(
      incoming.flatMap((draft) =>
        draft.entity.parentId ? [draft.entity.parentId] : [],
      ),
    ),
  ];
  const [describe, taken, siblings] = await Promise.all([
    entityDraftLookup(prisma, tenantId, incoming),
    prisma.entity.findMany({
      where: { tenantId, slug: { in: slugs } },
      select: { slug: true, name: true },
    }),
    prisma.entity.findMany({
      where: { tenantId, parentId: { in: parentIds } },
      select: { parentId: true, entityTypeId: true },
    }),
  ]);
  const takenBy = new Map(taken.map((row) => [row.slug, row.name]));
  const siblingTypes = new Set(
    siblings.map((row) => `${row.parentId}:${row.entityTypeId}`),
  );

  const drafted = new Set<string>();
  const errors: string[] = [];
  const checked: CheckedEntityDraft[] = [];
  incoming.forEach((draft, index) => {
    const described = describe(draft);
    const problems = [...described.problems];
    const warnings: string[] = [];
    const { slug } = described;
    if (!slug) {
      problems.push('the name gives no slug; give one');
    } else if (drafted.has(slug)) {
      problems.push(
        `the request has another draft with the slug "${slug}"; one per entity`,
      );
    } else if (takenBy.has(slug)) {
      problems.push(
        `the slug "${slug}" is taken by the entity "${takenBy.get(slug)}"`,
      );
    }
    drafted.add(slug);

    if (!draft.entity.image) {
      warnings.push('No image: the store shows none until one is set');
    }
    const newValues = described.attributes.flatMap((attribute) =>
      attribute.values
        .filter((value) => value.attributeValueId === null)
        .map((value) => `${attribute.name} ${value.label}`),
    );
    if (newValues.length > 0) {
      warnings.push(`Creates new values: ${newValues.join(', ')}`);
    }
    const { parentId, entityTypeId } = draft.entity;
    if (
      parentId &&
      entityTypeId &&
      described.problems.length === 0 &&
      !siblingTypes.has(`${parentId}:${entityTypeId}`)
    ) {
      warnings.push(
        `${described.parentName} has no other ${described.entityTypeLabel ?? 'entity of this type'}`,
      );
    }

    if (problems.length > 0) {
      errors.push(
        `draft ${index + 1} (${draft.entity.name}): ${problems.join('; ')}`,
      );
    } else {
      checked.push({ input: draft, targetId: slug, warnings });
    }
  });
  return { errors, checked };
}
