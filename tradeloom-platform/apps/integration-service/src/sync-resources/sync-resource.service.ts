import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import type { CreateSyncResourceDto, UpdateSyncResourceDto } from '@app/shared';
import { SyncResource } from '@prisma/client';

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

  async findAll(
    tenantId: string,
    provider?: string,
    syncStatus?: string,
  ): Promise<SyncResource[]> {
    return capped(
      await this.prisma.syncResource.findMany({
        where: {
          tenantId,
          ...(provider && { provider }),
          ...(syncStatus && { syncStatus }),
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'sync-resource.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<SyncResource> {
    const resource = await this.prisma.syncResource.findFirst({
      where: { id, tenantId },
    });

    if (!resource) {
      throw new NotFoundException(`Sync resource with ID '${id}' not found`);
    }

    return resource;
  }

  async findByResource(
    tenantId: string,
    provider: string,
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
