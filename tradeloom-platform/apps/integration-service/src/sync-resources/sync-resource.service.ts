import { Injectable, NotFoundException } from '@nestjs/common';
import {
  PrismaService,
  capped,
  MAX_LIST_RESULTS,
  pageArgs,
  toPage,
  toSlug,
  apiError,
} from '@app/shared';
import type {
  Provider,
  CreateSyncResourceDto,
  Paginated,
  SyncResourceQuery,
  UpdateSyncResourceDto,
} from '@app/shared';
import { Prisma, SyncResource } from '@prisma/client';

@Injectable()
export class SyncResourceService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    tenantId: string,
    dto: CreateSyncResourceDto,
  ): Promise<SyncResource> {
    return this.prisma.syncResource.create({
      data: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceId: dto.resourceId,
        targetType: dto.targetType,
        externalId: dto.externalId,
        externalHandle: dto.externalHandle,
        syncStatus: dto.syncStatus,
        syncHash: dto.syncHash,
        errorMessage: dto.errorMessage,
      },
    });
  }

  async findPage(
    tenantId: string,
    query: SyncResourceQuery,
  ): Promise<Paginated<SyncResource & { resourceName: string | null }>> {
    const where: Prisma.SyncResourceWhereInput = {
      tenantId,
      ...(query.provider && { provider: query.provider }),
      ...(query.syncStatus && { syncStatus: query.syncStatus }),
      ...(query.resourceType && { resourceType: query.resourceType }),
      ...(query.targetType && { targetType: query.targetType }),
      ...(query.resourceId && { resourceId: query.resourceId }),
      ...(query.search && { OR: this.searchConditions(query.search) }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.syncResource.findMany({
        where,
        // id breaks createdAt ties so rows cannot move between pages
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.syncResource.count({ where }),
    ]);
    const names = await this.findResourceNames(tenantId, rows);
    return toPage(
      rows.map((row) => ({
        ...row,
        resourceName:
          names.get(`${row.resourceType}:${row.resourceId}`) ?? null,
      })),
      total,
      query,
    );
  }

  // Handles mirror slugs, so "iPhone 15" also matches the handle iphone-15
  private searchConditions(search: string): Prisma.SyncResourceWhereInput[] {
    const slug = toSlug(search);
    return [
      { externalHandle: { contains: search, mode: 'insensitive' } },
      ...(slug && slug !== search.toLowerCase()
        ? [{ externalHandle: { contains: slug } }]
        : []),
      { externalId: { contains: search, mode: 'insensitive' } },
    ];
  }

  /**
   * Display names of the entities/nodes/services behind sync resources, keyed
   * `${resourceType}:${resourceId}`: one tenant-scoped query per resource type.
   */
  async findResourceNames(
    tenantId: string,
    rows: Pick<SyncResource, 'resourceType' | 'resourceId'>[],
  ): Promise<Map<string, string>> {
    const idsOf = (type: string) =>
      rows.filter((r) => r.resourceType === type).map((r) => r.resourceId);
    const byIds = (ids: string[]) => ({
      where: { id: { in: ids }, tenantId },
      select: { id: true, name: true },
    });
    const [entities, nodes, services] = await Promise.all([
      this.prisma.entity.findMany(byIds(idsOf('entity'))),
      this.prisma.node.findMany(byIds(idsOf('node'))),
      this.prisma.service.findMany(byIds(idsOf('service'))),
    ]);
    return new Map([
      ...entities.map((e) => [`entity:${e.id}`, e.name] as const),
      ...nodes.map((n) => [`node:${n.id}`, n.name] as const),
      ...services.map((s) => [`service:${s.id}`, s.name] as const),
    ]);
  }

  async findOne(tenantId: string, id: string): Promise<SyncResource> {
    const resource = await this.prisma.syncResource.findFirst({
      where: { id, tenantId },
    });

    if (!resource) {
      throw new NotFoundException(apiError('syncResourceNotFound'));
    }

    return resource;
  }

  async findByResource(
    tenantId: string,
    provider: Provider,
    resourceType: string,
    resourceId: string,
    targetType: string,
  ): Promise<SyncResource | null> {
    return this.prisma.syncResource.findUnique({
      where: {
        tenantId_provider_resourceType_resourceId_targetType: {
          tenantId,
          provider,
          resourceType,
          resourceId,
          targetType,
        },
      },
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateSyncResourceDto,
  ): Promise<SyncResource> {
    await this.findOne(tenantId, id);

    return this.prisma.syncResource.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.syncStatus === 'synced' && { lastSyncedAt: new Date() }),
      },
    });
  }

  async remove(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);

    await this.prisma.syncResource.delete({
      where: { id },
    });

    return { success: true };
  }

  /**
   * Find all sync resources for a specific internal resource
   * Useful for finding all external systems a resource is synced to
   */
  async findAllByResource(
    tenantId: string,
    resourceType: string,
    resourceId: string,
  ): Promise<SyncResource[]> {
    return capped(
      await this.prisma.syncResource.findMany({
        where: {
          tenantId,
          resourceType,
          resourceId,
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'sync-resource.findAllByResource',
    );
  }

  /**
   * Mark a sync resource as deleted (after successful unsync from external system)
   */
  async markAsDeleted(tenantId: string, id: string): Promise<SyncResource> {
    await this.findOne(tenantId, id);

    return this.prisma.syncResource.update({
      where: { id },
      data: {
        syncStatus: 'deleted',
        externalId: null,
        externalHandle: null,
      },
    });
  }

  /**
   * Mark a sync resource as unsyncing (in progress)
   */
  async markAsUnsyncing(tenantId: string, id: string): Promise<SyncResource> {
    await this.findOne(tenantId, id);

    return this.prisma.syncResource.update({
      where: { id },
      data: {
        syncStatus: 'unsyncing',
      },
    });
  }

  /**
   * Create or update a sync resource atomically
   * Uses Prisma upsert to prevent race conditions with unique constraint
   */
  async upsert(
    tenantId: string,
    dto: CreateSyncResourceDto,
  ): Promise<SyncResource> {
    return this.prisma.syncResource.upsert({
      where: {
        tenantId_provider_resourceType_resourceId_targetType: {
          tenantId,
          provider: dto.provider,
          resourceType: dto.resourceType,
          resourceId: dto.resourceId,
          targetType: dto.targetType,
        },
      },
      update: {
        externalId: dto.externalId,
        externalHandle: dto.externalHandle,
        syncStatus: dto.syncStatus,
        syncHash: dto.syncHash,
        errorMessage: dto.errorMessage,
        ...(dto.syncStatus === 'synced' && { lastSyncedAt: new Date() }),
      },
      create: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceId: dto.resourceId,
        targetType: dto.targetType,
        externalId: dto.externalId,
        externalHandle: dto.externalHandle,
        syncStatus: dto.syncStatus,
        syncHash: dto.syncHash,
        errorMessage: dto.errorMessage,
        ...(dto.syncStatus === 'synced' && { lastSyncedAt: new Date() }),
      },
    });
  }
}
