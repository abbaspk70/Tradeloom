import { Injectable } from '@nestjs/common';
import {
  PrismaService,
  offeredServiceWhere,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  CoverageEntityPage,
  CoverageEntityQuery,
  CoverageSummary,
} from '@app/shared';
import { Prisma } from '@prisma/client';

interface TreeEntry {
  name: string;
  parentId: string | null;
  entityType: string | null;
}

const offeredTemplateSelect = {
  where: offeredServiceWhere,
  select: { serviceTemplateId: true },
} satisfies Prisma.Entity$servicesArgs;

/**
 * Which entities offer services, so the tenant sees the gaps: entities without
 * services, entities missing a service type, and pages whose entity offers nothing.
 * The entities counted are those of the entity types services are linked to. Reads
 * entities and nodes; never writes them.
 */
@Injectable()
export class ServiceCoverageService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(tenantId: string): Promise<CoverageSummary> {
    const entityTypes = await this.serviceEntityTypes(tenantId);
    const entityTypeIds = entityTypes.map((type) => type.id);
    const [tree, entities, templates, pageCounts] = await Promise.all([
      this.tree(tenantId),
      this.prisma.entity.findMany({
        where: { tenantId, entityTypeId: { in: entityTypeIds } },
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
            entityTypeId: { in: entityTypeIds },
            services: { none: offeredServiceWhere },
          },
        },
        _count: { _all: true },
      }),
    ]);

    const roots = new Map<string, CoverageSummary['roots'][number]>();
    const entitiesPerTemplate = new Map<string, number>();
    for (const entity of entities) {
      const offers = entity.services.length > 0;
      const rootId = rootOf(entity.id, tree);
      if (rootId) {
        const root = roots.get(rootId) ?? {
          id: rootId,
          name: tree.get(rootId)?.name ?? '',
          entityType: tree.get(rootId)?.entityType ?? null,
          entities: 0,
          withServices: 0,
        };
        root.entities += 1;
        if (offers) root.withServices += 1;
        roots.set(rootId, root);
      }
      for (const templateId of new Set(
        entity.services.map((service) => service.serviceTemplateId),
      )) {
        entitiesPerTemplate.set(
          templateId,
          (entitiesPerTemplate.get(templateId) ?? 0) + 1,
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
      entityTypes,
      entities: entities.length,
      withServices: entities.filter((entity) => entity.services.length > 0)
        .length,
      roots: [...roots.values()].sort((a, b) => a.name.localeCompare(b.name)),
      serviceTemplates: templates.map((template) => ({
        ...template,
        entities: entitiesPerTemplate.get(template.id) ?? 0,
      })),
      pagesWithoutServices: nodeTypes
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

  async entities(
    tenantId: string,
    query: CoverageEntityQuery,
  ): Promise<CoverageEntityPage> {
    const [entityTypes, tree] = await Promise.all([
      this.serviceEntityTypes(tenantId),
      this.tree(tenantId),
    ]);
    const where: Prisma.EntityWhereInput = {
      tenantId,
      entityTypeId: { in: entityTypes.map((type) => type.id) },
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
      rows.map(({ services, nodes, ...entity }) => {
        const rootId = rootOf(entity.id, tree);
        return {
          ...entity,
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

  // No-services: offers none. Missing-type: offers some, but not the given type (or not
  // every active type). A type alone: offers that type.
  private async gapWhere(
    tenantId: string,
    query: CoverageEntityQuery,
  ): Promise<Prisma.EntityWhereInput[]> {
    const offeredOf = (serviceTemplateId: string) => ({
      ...offeredServiceWhere,
      serviceTemplateId,
    });
    if (query.gap === 'no-services') {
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

  // The entity types services are linked to
  private serviceEntityTypes(
    tenantId: string,
  ): Promise<{ id: string; label: string }[]> {
    return this.prisma.entityType.findMany({
      where: { tenantId, entities: { some: { services: { some: {} } } } },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      select: { id: true, label: true },
    });
  }

  // Every entity's name, type and parent, to find an entity's top-level ancestor
  private async tree(tenantId: string): Promise<Map<string, TreeEntry>> {
    const entities = await this.prisma.entity.findMany({
      where: { tenantId },
      select: {
        id: true,
        name: true,
        parentId: true,
        entityType: { select: { label: true } },
      },
    });
    return new Map(
      entities.map((entity) => [
        entity.id,
        {
          name: entity.name,
          parentId: entity.parentId,
          entityType: entity.entityType?.label ?? null,
        },
      ]),
    );
  }
}

/** The top-level ancestor of an entity; null for one without a parent. Cycle-safe. */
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

/** Every entity below `rootId` in the tree. */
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
