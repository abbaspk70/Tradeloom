import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import type {
  CreateCollectionRuleOverrideBody,
  UpdateCollectionRuleOverrideBody,
} from '@app/shared';

@Injectable()
export class CollectionRuleOverrideService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string, provider?: string, syncResourceId?: string) {
    return capped(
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
  }

  async findOne(tenantId: string, id: string) {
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
    provider: string,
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
    await this.findOne(tenantId, id);
    return this.prisma.collectionRuleOverride.update({
      where: { id },
      data: dto,
      include: {
        syncResource: true,
      },
    });
  }

  async remove(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);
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
