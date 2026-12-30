import { PrismaService, draftMessage } from '@app/shared';
import type { CreateEntityDraft, EntityDraftInput } from '@app/shared';
import {
  draftSlug,
  entityDraftLookup,
  type CurrentAttribute,
  type ResolvedAttribute,
} from './entity-draft-lookup';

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
 * child of, an update that changes nothing, and an update replacing or removing an
 * attribute's values are warnings (filling an attribute without values is not).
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
        warnings: [
          ...unchangedWarnings(draft.changes, described.current),
          ...newValueWarnings(described.attributes),
          ...attributeChangeWarnings(
            described.attributes,
            described.current.attributes,
          ),
        ],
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
      warnings.push(draftMessage('noImage'));
    }
    warnings.push(...newValueWarnings(described.attributes));
    const { parentId, entityTypeId } = draft.entity;
    if (
      parentId &&
      entityTypeId &&
      described.problems.length === 0 &&
      !siblingTypes.has(`${parentId}:${entityTypeId}`)
    ) {
      warnings.push(
        described.entityTypeLabel
          ? draftMessage('onlyOneOfType', {
              parent: described.parentName ?? '',
              type: described.entityTypeLabel,
            })
          : draftMessage('onlyOneEntity', {
              parent: described.parentName ?? '',
            }),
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
    warnings.push(draftMessage('sameImage'));
  }
  if (
    changes.imageAltText !== undefined &&
    (changes.imageAltText?.trim() || null) === current.imageAltText
  ) {
    warnings.push(draftMessage('sameAltText'));
  }
  return warnings;
}

/** Labels the drafted attributes do not have yet: created on approval */
function newValueWarnings(attributes: ResolvedAttribute[]): string[] {
  const newValues = attributes.flatMap((attribute) =>
    attribute.values
      .filter((value) => value.attributeValueId === null)
      .map((value) => `${attribute.name} ${value.label}`),
  );
  return newValues.length > 0
    ? [draftMessage('newValues', { values: newValues.join(', ') })]
    : [];
}

/**
 * Per drafted attribute of an existing entity: the same values, or values that replace
 * or remove the ones it has (filling an attribute without values says nothing)
 */
function attributeChangeWarnings(
  drafted: ResolvedAttribute[],
  current: CurrentAttribute[],
): string[] {
  return drafted.flatMap((attribute) => {
    const now = current.find((row) => row.key === attribute.key)?.labels ?? [];
    const next = attribute.values.map((value) => value.label);
    const same = (labels: string[]) =>
      new Set(labels.map((label) => label.toLowerCase()));
    const [nowSet, nextSet] = [same(now), same(next)];
    if (
      nowSet.size === nextSet.size &&
      [...nowSet].every((label) => nextSet.has(label))
    ) {
      return [
        draftMessage('sameAttributeValues', { attribute: attribute.name }),
      ];
    }
    if (now.length === 0) return [];
    return next.length === 0
      ? [
          draftMessage('attributeRemoved', {
            attribute: attribute.name,
            values: now.join(', '),
          }),
        ]
      : [
          draftMessage('attributeReplaced', {
            attribute: attribute.name,
            values: now.join(', '),
          }),
        ];
  });
}
