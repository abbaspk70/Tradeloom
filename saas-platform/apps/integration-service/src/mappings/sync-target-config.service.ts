import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';

export interface CreateSyncTargetConfigDto {
  provider: string;
  resourceType: string;
  resourceTypeKey: string;
  targetType: string;
  templateSuffix?: string | null;
}

export interface UpdateSyncTargetConfigDto {
  targetType?: string;
  templateSuffix?: string | null;
}

@Injectable()
export class SyncTargetConfigService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string, provider?: string, resourceType?: string) {
    return capped(
      await this.prisma.syncTargetConfig.findMany({
        where: {
          tenantId,
          ...(provider && { provider }),
          ...(resourceType && { resourceType }),
        },
        orderBy: [
          { provider: 'asc' },
          { resourceType: 'asc' },
          { resourceTypeKey: 'asc' },
        ],
        take: MAX_LIST_RESULTS,
      }),
      'sync-target-config.findAll',
    );
  }

  async findOne(tenantId: string, id: string) {
    const config = await this.prisma.syncTargetConfig.findFirst({
      where: { id, tenantId },
    });
    if (!config) {
      throw new NotFoundException(`SyncTargetConfig ${id} not found`);
    }
    return config;
  }

  async findByResourceTypeKey(
    tenantId: string,
    provider: string,
    resourceType: string,
    resourceTypeKey: string,
  ) {
    return this.prisma.syncTargetConfig.findFirst({
      where: {
        tenantId,
        provider,
        resourceType,
        resourceTypeKey,
      },
    });
  }

  async create(tenantId: string, dto: CreateSyncTargetConfigDto) {
    return this.prisma.syncTargetConfig.create({
      data: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceTypeKey: dto.resourceTypeKey,
        targetType: dto.targetType,
        templateSuffix: dto.templateSuffix,
      },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateSyncTargetConfigDto) {
    await this.findOne(tenantId, id);
    return this.prisma.syncTargetConfig.update({
      where: { id },
      data: dto,
    });
  }

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    return this.prisma.syncTargetConfig.delete({
      where: { id },
    });
  }

  async upsert(tenantId: string, dto: CreateSyncTargetConfigDto) {
    return this.prisma.syncTargetConfig.upsert({
      where: {
        tenantId_provider_resourceType_resourceTypeKey_targetType: {
          tenantId,
          provider: dto.provider,
          resourceType: dto.resourceType,
          resourceTypeKey: dto.resourceTypeKey,
          targetType: dto.targetType,
        },
      },
      create: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceTypeKey: dto.resourceTypeKey,
        targetType: dto.targetType,
        templateSuffix: dto.templateSuffix,
      },
      update: {
        templateSuffix: dto.templateSuffix,
      },
    });
  }
}
