import { PrismaService } from '@app/shared';
import type { CreateEntityDraft, EntityDraftInput } from '@app/shared';
import { draftSlug, entityDraftLookup } from './entity-draft-lookup';

/** A submitted draft that passed the checks, with what is stored next to it */
export interface CheckedEntityDraft {
  input: EntityDraftInput;
  /** The new entity's slug, or the updated entity's id: one draft per target in a set */
  targetId: string;
  /** updateEntity: the entity's updatedAt now; changed before approval → stale */
  baseUpdatedAt: Date | null;
  warnings: string[];
}

/**
 * Checks what can be checked without writing (docs/design/content-agent.md, design
 * 2c): parent, type and attributes exist in the tenant, the slug is free among the
 * tenant's entities and used once in the request; an updated entity exists in the
 * tenant and is drafted once in the request. Errors refuse the whole request (a draft
 * with the target of one the set has replaces that one, so the set's other drafts are
 * not checked again). No image, new attribute values, a type the parent has no other
 * child of, and an update that changes nothing are warnings.
 */
export async function checkEntityDrafts(
  prisma: PrismaService,
  tenantId: string,
  incoming: EntityDraftInput[],
): Promise<{ errors: string[]; checked: CheckedEntityDraft[] }> {
  const creates = incoming.filter(
    (draft): draft is CreateEntityDraft => draft.action === 'createEntity',
  );
  const slugs = creates.map(draftSlug);
  const parentIds = [
    ...new Set(
      creates.flatMap((draft) =>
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
    if (draft.action === 'updateEntity') {
      const problems = [...described.problems];
      if (drafted.has(draft.entityId)) {
        problems.push(
          'the request has another draft for this entity; one per entity',
        );
      }
      drafted.add(draft.entityId);
      if (problems.length > 0 || !described.current) {
        errors.push(`draft ${index + 1}: ${problems.join('; ')}`);
        return;
      }
      checked.push({
        input: draft,
        targetId: draft.entityId,
        baseUpdatedAt: described.current.updatedAt,
        warnings: unchangedWarnings(draft.changes, described.current),
      });
      return;
    }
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
      checked.push({
        input: draft,
        targetId: slug,
        baseUpdatedAt: null,
        warnings,
      });
    }
  });
  return { errors, checked };
}

/** An update that leaves the image or the alt text as it is says so */
function unchangedWarnings(
  changes: { image?: string; imageAltText?: string | null },
  current: { image: string | null; imageAltText: string | null },
): string[] {
  const warnings: string[] = [];
  if (changes.image !== undefined && changes.image === current.image) {
    warnings.push('The image is the one the entity has now');
  }
  if (
    changes.imageAltText !== undefined &&
    (changes.imageAltText?.trim() || null) === current.imageAltText
  ) {
    warnings.push('The alt text is the one the entity has now');
  }
  return warnings;
}
