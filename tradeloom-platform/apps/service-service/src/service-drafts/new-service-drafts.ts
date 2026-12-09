import { Prisma } from '@prisma/client';
import {
  PrismaService,
  serviceCombinationKey,
  serviceName,
  toSlug,
} from '@app/shared';
import type { CreateServiceDraft, ServiceDraftInput } from '@app/shared';

const entitySelect = {
  id: true,
  name: true,
  entityVariants: {
    select: { entityVariant: { select: { id: true, name: true } } },
  },
} satisfies Prisma.EntitySelect;

const templateSelect = {
  id: true,
  name: true,
  namePattern: true,
  options: { select: { id: true, label: true } },
} satisfies Prisma.ServiceTemplateSelect;

/** A new service as it would be created: its name and slug from its type's pattern */
export interface NewServiceDescription {
  name: string;
  slug: string;
  entityName: string;
  serviceTypeName: string;
  optionLabel: string | null;
  entityVariantName: string | null;
}

export type NewServiceLookup = (
  draft: CreateServiceDraft,
) => NewServiceDescription | { problem: string };

export const createDrafts = (drafts: ServiceDraftInput[]) =>
  drafts.flatMap((draft) => (draft.action === 'createService' ? [draft] : []));

/**
 * Reads, once for all of them, the entities, types, options and entity variants new
 * service drafts name, and describes each draft: what it would create, or why it
 * cannot (a record not in the tenant, an option of another type, an entity variant
 * not linked to the entity).
 */
export async function newServiceLookup(
  prisma: PrismaService,
  tenantId: string,
  drafts: CreateServiceDraft[],
): Promise<NewServiceLookup> {
  if (drafts.length === 0) {
    return () => ({ problem: 'no new service' });
  }
  const [entities, templates] = await Promise.all([
    prisma.entity.findMany({
      where: {
        tenantId,
        id: { in: [...new Set(drafts.map((draft) => draft.entityId))] },
      },
      select: {
        ...entitySelect,
        entityVariants: { ...entitySelect.entityVariants, where: { tenantId } },
      },
    }),
    prisma.serviceTemplate.findMany({
      where: {
        tenantId,
        id: {
          in: [...new Set(drafts.map((draft) => draft.serviceTemplateId))],
        },
      },
      select: {
        ...templateSelect,
        options: { ...templateSelect.options, where: { tenantId } },
      },
    }),
  ]);
  const entityById = new Map(entities.map((row) => [row.id, row]));
  const templateById = new Map(templates.map((row) => [row.id, row]));

  return (draft) => {
    const entity = entityById.get(draft.entityId);
    if (!entity) return { problem: `entity ${draft.entityId} not found` };
    const template = templateById.get(draft.serviceTemplateId);
    if (!template) {
      return { problem: `service type ${draft.serviceTemplateId} not found` };
    }
    const option = template.options.find(
      (candidate) => candidate.id === draft.serviceOptionId,
    );
    if (!option) {
      return {
        problem: `option ${draft.serviceOptionId} is not one of ${template.name}'s options`,
      };
    }
    let entityVariantName: string | null = null;
    if (draft.entityVariantId) {
      const link = entity.entityVariants.find(
        ({ entityVariant }) => entityVariant.id === draft.entityVariantId,
      );
      if (!link) {
        return {
          problem: `entity variant ${draft.entityVariantId} is not linked to ${entity.name}`,
        };
      }
      entityVariantName = link.entityVariant.name;
    }
    const name = serviceName(template.namePattern, {
      entity_name: entity.name,
      entity_variant_name: entityVariantName ?? undefined,
      template_name: template.name,
      variant_name: option.label ?? undefined,
    });
    return {
      name,
      slug: toSlug(name),
      entityName: entity.name,
      serviceTypeName: template.name,
      optionLabel: option.label,
      entityVariantName,
    };
  };
}

/** The services that already have one of the drafts' combinations, by serviceDraftTargetId */
export async function takenCombinations(
  prisma: PrismaService,
  tenantId: string,
  drafts: CreateServiceDraft[],
): Promise<Map<string, string>> {
  if (drafts.length === 0) return new Map();
  const services = await prisma.service.findMany({
    where: {
      tenantId,
      OR: drafts.map((draft) => ({
        entityId: draft.entityId,
        serviceTemplateId: draft.serviceTemplateId,
        serviceOptionId: draft.serviceOptionId,
        entityVariantId: draft.entityVariantId ?? null,
      })),
    },
    select: {
      name: true,
      entityId: true,
      serviceTemplateId: true,
      serviceOptionId: true,
      entityVariantId: true,
    },
  });
  return new Map(
    services.map((service) => [serviceCombinationKey(service), service.name]),
  );
}
