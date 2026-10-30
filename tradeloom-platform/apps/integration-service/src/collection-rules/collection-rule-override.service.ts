import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import { SyncResource } from '@prisma/client';
import { SyncResourceService } from '../sync-resources/sync-resource.service';
import type {
  Provider,
  CreateCollectionRuleOverrideBody,
  UpdateCollectionRuleOverrideBody,
} from '@app/shared';

@Injectable()
export class CollectionRuleOverrideService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly syncResourceService: SyncResourceService,
  ) {}

  // Adds the name of the entity/node/service behind each override's collection
  private async withResourceNames<
    T extends {
      syncResource: Pick<SyncResource, 'resourceType' | 'resourceId'>;
    },
  >(
    tenantId: string,
    overrides: T[],
  ): Promise<(T & { resourceName: string | null })[]> {
    const names = await this.syncResourceService.findResourceNames(
      tenantId,
      overrides.map((o) => o.syncResource),
    );
    return overrides.map((o) => ({
      ...o,
      resourceName:
        names.get(
          `${o.syncResource.resourceType}:${o.syncResource.resourceId}`,
        ) ?? null,
    }));
  }

  async findAll(
    tenantId: string,
    provider?: Provider,
    syncResourceId?: string,
  ) {
    const overrides = capped(
      await this.prisma.collectionRuleOverride.findMany({
        where: {
          tenantId,
          ...(provider && { provider }),
          ...(syncResourceId && { syncResourceId }),
        },
        include: {
          syncResource: true,
        },
        orderBy: [{ createdAt: 'desc' }],
        take: MAX_LIST_RESULTS,
      }),
      'collection-rule-override.findAll',
    );
    return this.withResourceNames(tenantId, overrides);
  }

  async findOne(tenantId: string, id: string) {
    const [named] = await this.withResourceNames(tenantId, [
      await this.findOwned(tenantId, id),
    ]);
    return named;
  }

  private async findOwned(tenantId: string, id: string) {
    const override = await this.prisma.collectionRuleOverride.findFirst({
      where: { id, tenantId },
      include: {
        syncResource: true,
      },
    });
    if (!override) {
      throw new NotFoundException(`CollectionRuleOverride ${id} not found`);
    }
    return override;
  }

  async findBySyncResource(
    tenantId: string,
    provider: Provider,
    syncResourceId: string,
  ) {
    return this.prisma.collectionRuleOverride.findFirst({
      where: {
        tenantId,
        provider,
        syncResourceId,
      },
      include: {
        syncResource: true,
      },
    });
  }

  // The id comes from the client: an override on another tenant's sync resource
  // would return that resource through the include.
  private async verifySyncResourceBelongsToTenant(
    tenantId: string,
    syncResourceId: string,
  ): Promise<void> {
    const syncResource = await this.prisma.syncResource.findFirst({
      where: { id: syncResourceId, tenantId },
      select: { id: true },
    });
    if (!syncResource) {
      throw new NotFoundException(`SyncResource ${syncResourceId} not found`);
    }
  }

  async create(tenantId: string, dto: CreateCollectionRuleOverrideBody) {
    await this.verifySyncResourceBelongsToTenant(tenantId, dto.syncResourceId);
    return this.prisma.collectionRuleOverride.create({
      data: {
        tenantId,
        provider: dto.provider,
        syncResourceId: dto.syncResourceId,
        matchPolicy: dto.matchPolicy,
        rules: dto.rules,
        isActive: dto.isActive ?? true,
      },
      include: {
        syncResource: true,
      },
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateCollectionRuleOverrideBody,
  ) {
    await this.findOwned(tenantId, id);
    return this.prisma.collectionRuleOverride.update({
      where: { id },
      data: dto,
      include: {
        syncResource: true,
      },
    });
  }

  async remove(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOwned(tenantId, id);
    await this.prisma.collectionRuleOverride.delete({ where: { id } });
    return { success: true };
  }

  async upsert(tenantId: string, dto: CreateCollectionRuleOverrideBody) {
    await this.verifySyncResourceBelongsToTenant(tenantId, dto.syncResourceId);
    return this.prisma.collectionRuleOverride.upsert({
      where: {
        tenantId_provider_syncResourceId: {
          tenantId,
          provider: dto.provider,
          syncResourceId: dto.syncResourceId,
        },
      },
      create: {
        tenantId,
        provider: dto.provider,
        syncResourceId: dto.syncResourceId,
        matchPolicy: dto.matchPolicy,
        rules: dto.rules,
        isActive: dto.isActive ?? true,
      },
      update: {
        matchPolicy: dto.matchPolicy,
        rules: dto.rules,
        isActive: dto.isActive,
      },
      include: {
        syncResource: true,
      },
    });
  }
}
