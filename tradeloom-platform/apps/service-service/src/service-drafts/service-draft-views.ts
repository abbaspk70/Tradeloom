import { Prisma } from '@prisma/client';
import { PrismaService } from '@app/shared';
import type { ServiceDraftInput, ServiceDraftView } from '@app/shared';
import { createDrafts, newServiceLookup } from './new-service-drafts';

const serviceViewInclude = {
  entity: { select: { name: true } },
  serviceTemplate: { select: { name: true } },
  serviceOption: { select: { label: true } },
  entityVariant: { select: { name: true } },
} satisfies Prisma.ServiceInclude;

const optionViewInclude = {
  serviceTemplate: { select: { name: true } },
} satisfies Prisma.ServiceOptionInclude;

/** Decimals as numbers, dates as ISO strings: what the screen compares with the draft */
function plain(value: unknown): unknown {
  if (value instanceof Prisma.Decimal) return value.toNumber();
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** The record's current value of each field the draft changes */
function currentOf(
  record: Record<string, unknown>,
  changes: object,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(changes).map((key) => [key, plain(record[key] ?? null)]),
  );
}

const ids = (
  drafts: ServiceDraftInput[],
  action: ServiceDraftInput['action'],
) =>
  drafts.flatMap((draft) => {
    if (draft.action !== action) return [];
    if (draft.action === 'updateService') return [draft.serviceId];
    if (draft.action === 'updateServiceType') return [draft.serviceTemplateId];
    if (draft.action === 'updateServiceOption') return [draft.serviceOptionId];
    return [];
  });

/**
 * What each draft changes, read when the set is shown: the record by name and its
 * current values; a new service by the name its type's pattern gives it. A record
 * deleted since shows its id and no current values.
 */
export async function serviceDraftViews(
  prisma: PrismaService,
  tenantId: string,
  drafts: ServiceDraftInput[],
): Promise<ServiceDraftView[]> {
  const [services, templates, options, describe] = await Promise.all([
    prisma.service.findMany({
      where: { tenantId, id: { in: ids(drafts, 'updateService') } },
      include: serviceViewInclude,
    }),
    prisma.serviceTemplate.findMany({
      where: { tenantId, id: { in: ids(drafts, 'updateServiceType') } },
    }),
    prisma.serviceOption.findMany({
      where: { tenantId, id: { in: ids(drafts, 'updateServiceOption') } },
      include: optionViewInclude,
    }),
    newServiceLookup(prisma, tenantId, createDrafts(drafts)),
  ]);
  const serviceById = new Map(services.map((row) => [row.id, row]));
  const templateById = new Map(templates.map((row) => [row.id, row]));
  const optionById = new Map(options.map((row) => [row.id, row]));

  return drafts.map((draft): ServiceDraftView => {
    switch (draft.action) {
      case 'createService': {
        const described = describe(draft);
        if ('problem' in described) {
          return { ...missing(draft.entityId), target: described.problem };
        }
        return {
          target: described.name,
          entityName: described.entityName,
          serviceTypeName: described.serviceTypeName,
          optionLabel: described.optionLabel,
          current: {},
        };
      }
      case 'updateService': {
        const service = serviceById.get(draft.serviceId);
        if (!service) return missing(draft.serviceId);
        const optionLabel = service.serviceOption.label;
        return {
          target: [
            service.entity.name,
            service.entityVariant?.name,
            service.serviceTemplate.name,
            optionLabel,
          ]
            .filter(Boolean)
            .join(' · '),
          entityName: service.entity.name,
          serviceTypeName: service.serviceTemplate.name,
          optionLabel,
          current: currentOf(service, draft.changes),
        };
      }
      case 'updateServiceType': {
        const template = templateById.get(draft.serviceTemplateId);
        if (!template) return missing(draft.serviceTemplateId);
        return {
          target: template.name,
          entityName: null,
          serviceTypeName: template.name,
          optionLabel: null,
          current: currentOf(template, draft.changes),
        };
      }
      case 'updateServiceOption': {
        const option = optionById.get(draft.serviceOptionId);
        if (!option) return missing(draft.serviceOptionId);
        return {
          target: `${option.serviceTemplate.name} · ${option.label ?? '(unnamed option)'}`,
          entityName: null,
          serviceTypeName: option.serviceTemplate.name,
          optionLabel: option.label,
          current: currentOf(option, draft.changes),
        };
      }
    }
  });
}

const missing = (id: string): ServiceDraftView => ({
  target: `${id} (deleted)`,
  entityName: null,
  serviceTypeName: null,
  optionLabel: null,
  current: {},
});
