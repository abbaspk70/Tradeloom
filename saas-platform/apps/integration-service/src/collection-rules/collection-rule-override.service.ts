import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import { Prisma } from '@prisma/client';

export interface CreateCollectionRuleOverrideDto {
  provider: string;
  syncResourceId: string;
  matchPolicy?: string | null;
  rules: Prisma.InputJsonValue;
  isActive?: boolean;
}

export interface UpdateCollectionRuleOverrideDto {
  matchPolicy?: string | null;
  rules?: Prisma.InputJsonValue;
  isActive?: boolean;
}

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

  async create(tenantId: string, dto: CreateCollectionRuleOverrideDto) {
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
    dto: UpdateCollectionRuleOverrideDto,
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

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    return this.prisma.collectionRuleOverride.delete({
      where: { id },
    });
  }

  async upsert(tenantId: string, dto: CreateCollectionRuleOverrideDto) {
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
