import { Injectable } from '@nestjs/common';
import {
  PrismaService,
  offeredServiceWhere,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  CoverageDevicePage,
  CoverageDeviceQuery,
  CoverageSummary,
} from '@app/shared';
import { Prisma } from '@prisma/client';

interface TreeEntry {
  name: string;
  parentId: string | null;
}

const offeredTemplateSelect = {
  where: offeredServiceWhere,
  select: { serviceTemplateId: true },
} satisfies Prisma.Entity$servicesArgs;

/**
 * Which devices offer repairs, so the shop sees the gaps: devices without repairs,
 * devices missing a repair type, and pages whose device offers nothing. A device is a
 * record of an entity type that repairs are made for. Reads entities and nodes; never
 * writes them.
 */
@Injectable()
export class ServiceCoverageService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(tenantId: string): Promise<CoverageSummary> {
    const deviceTypeIds = await this.deviceTypeIds(tenantId);
    const [tree, devices, templates, pageCounts] = await Promise.all([
      this.tree(tenantId),
      this.prisma.entity.findMany({
        where: { tenantId, entityTypeId: { in: deviceTypeIds } },
        select: { id: true, services: offeredTemplateSelect },
      }),
      this.prisma.serviceTemplate.findMany({
        where: { tenantId, isActive: true },
        orderBy: [{ position: 'desc' }, { id: 'asc' }],
        select: { id: true, name: true },
      }),
      this.prisma.node.groupBy({
        by: ['nodeTypeId'],
        where: {
          tenantId,
          isActive: true,
          entity: {
            tenantId,
            entityTypeId: { in: deviceTypeIds },
            services: { none: offeredServiceWhere },
          },
        },
        _count: { _all: true },
      }),
    ]);

    const roots = new Map<string, CoverageSummary['roots'][number]>();
    const devicesPerTemplate = new Map<string, number>();
    for (const device of devices) {
      const offers = device.services.length > 0;
      const rootId = rootOf(device.id, tree);
      if (rootId) {
        const root = roots.get(rootId) ?? {
          id: rootId,
          name: tree.get(rootId)?.name ?? '',
          devices: 0,
          withRepairs: 0,
        };
        root.devices += 1;
        if (offers) root.withRepairs += 1;
        roots.set(rootId, root);
      }
      for (const templateId of new Set(
        device.services.map((service) => service.serviceTemplateId),
      )) {
        devicesPerTemplate.set(
          templateId,
          (devicesPerTemplate.get(templateId) ?? 0) + 1,
        );
      }
    }

    const nodeTypes = await this.prisma.nodeType.findMany({
      where: {
        tenantId,
        id: {
          in: pageCounts.flatMap((count) =>
            count.nodeTypeId ? [count.nodeTypeId] : [],
          ),
        },
      },
      select: { id: true, label: true },
    });
    return {
      devices: devices.length,
      withRepairs: devices.filter((device) => device.services.length > 0)
        .length,
      roots: [...roots.values()].sort((a, b) => a.name.localeCompare(b.name)),
      serviceTemplates: templates.map((template) => ({
        ...template,
        devices: devicesPerTemplate.get(template.id) ?? 0,
      })),
      pagesWithoutRepairs: nodeTypes
        .map((nodeType) => ({
          nodeTypeId: nodeType.id,
          label: nodeType.label,
          pages:
            pageCounts.find((count) => count.nodeTypeId === nodeType.id)?._count
              ._all ?? 0,
        }))
        .sort((a, b) => b.pages - a.pages),
    };
  }

  async devices(
    tenantId: string,
    query: CoverageDeviceQuery,
  ): Promise<CoverageDevicePage> {
    const [deviceTypeIds, tree] = await Promise.all([
      this.deviceTypeIds(tenantId),
      this.tree(tenantId),
    ]);
    const where: Prisma.EntityWhereInput = {
      tenantId,
      entityTypeId: { in: deviceTypeIds },
      ...(query.rootId && { id: { in: descendantsOf(query.rootId, tree) } }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { slug: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
      ...(query.nodeTypeId && {
        nodes: { some: { nodeTypeId: query.nodeTypeId, isActive: true } },
      }),
      AND: await this.gapWhere(tenantId, query),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.entity.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
        select: {
          id: true,
          name: true,
          slug: true,
          services: offeredTemplateSelect,
          nodes: {
            where: { tenantId },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              name: true,
              isActive: true,
              nodeType: { select: { label: true } },
            },
          },
        },
      }),
      this.prisma.entity.count({ where }),
    ]);
    return toPage(
      rows.map(({ services, nodes, ...device }) => {
        const rootId = rootOf(device.id, tree);
        return {
          ...device,
          rootName: rootId ? (tree.get(rootId)?.name ?? null) : null,
          serviceTemplateIds: [
            ...new Set(services.map((service) => service.serviceTemplateId)),
          ],
          pages: nodes.map(({ nodeType, ...page }) => ({
            ...page,
            nodeType: nodeType?.label ?? null,
          })),
        };
      }),
      total,
      query,
    );
  }

  // No-repairs: offers none. Missing-type: offers some, but not the given type (or not
  // every active type). A type alone: offers that type.
  private async gapWhere(
    tenantId: string,
    query: CoverageDeviceQuery,
  ): Promise<Prisma.EntityWhereInput[]> {
    const offeredOf = (serviceTemplateId: string) => ({
      ...offeredServiceWhere,
      serviceTemplateId,
    });
    if (query.gap === 'no-repairs') {
      return [{ services: { none: offeredServiceWhere } }];
    }
    if (query.gap === 'missing-type') {
      const templateIds = query.serviceTemplateId
        ? [query.serviceTemplateId]
        : (
            await this.prisma.serviceTemplate.findMany({
              where: { tenantId, isActive: true },
              select: { id: true },
            })
          ).map((template) => template.id);
      return [
        { services: { some: offeredServiceWhere } },
        {
          OR: templateIds.map((id) => ({
            services: { none: offeredOf(id) },
          })),
        },
      ];
    }
    return query.serviceTemplateId
      ? [{ services: { some: offeredOf(query.serviceTemplateId) } }]
      : [];
  }

  // The entity types repairs are made for
  private async deviceTypeIds(tenantId: string): Promise<string[]> {
    const types = await this.prisma.entityType.findMany({
      where: { tenantId, entities: { some: { services: { some: {} } } } },
      select: { id: true },
    });
    return types.map((type) => type.id);
  }

  // Every record's name and parent, to find a device's top-level record (its brand)
  private async tree(tenantId: string): Promise<Map<string, TreeEntry>> {
    const entities = await this.prisma.entity.findMany({
      where: { tenantId },
      select: { id: true, name: true, parentId: true },
    });
    return new Map(
      entities.map((entity) => [
        entity.id,
        { name: entity.name, parentId: entity.parentId },
      ]),
    );
  }
}

/** The top-level ancestor of a record; null for a record without a parent. Cycle-safe. */
export function rootOf(
  id: string,
  tree: Map<string, TreeEntry>,
): string | null {
  const seen = new Set<string>([id]);
  let current: string | null = tree.get(id)?.parentId ?? null;
  let root: string | null = null;
  while (current && !seen.has(current)) {
    root = current;
    seen.add(current);
    current = tree.get(current)?.parentId ?? null;
  }
  return root;
}

/** Every record below `rootId` in the tree. */
export function descendantsOf(
  rootId: string,
  tree: Map<string, TreeEntry>,
): string[] {
  return [...tree.keys()].filter((id) => {
    if (id === rootId) return false;
    const seen = new Set<string>();
    let current = tree.get(id)?.parentId ?? null;
    while (current && !seen.has(current)) {
      if (current === rootId) return true;
      seen.add(current);
      current = tree.get(current)?.parentId ?? null;
    }
    return false;
  });
}
