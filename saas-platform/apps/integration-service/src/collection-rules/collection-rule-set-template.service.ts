import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import { Prisma } from '@prisma/client';

export interface CreateCollectionRuleSetTemplateDto {
  provider: string;
  resourceType: string;
  resourceTypeKey: string;
  matchPolicy: string;
  rules: Prisma.InputJsonValue;
  isActive?: boolean;
}

export interface UpdateCollectionRuleSetTemplateDto {
  matchPolicy?: string;
  rules?: Prisma.InputJsonValue;
  isActive?: boolean;
}

@Injectable()
export class CollectionRuleSetTemplateService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string, provider?: string, resourceType?: string) {
    return capped(
      await this.prisma.collectionRuleSetTemplate.findMany({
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
      'collection-rule-set-template.findAll',
    );
  }

  async findOne(tenantId: string, id: string) {
    const template = await this.prisma.collectionRuleSetTemplate.findFirst({
      where: { id, tenantId },
    });
    if (!template) {
      throw new NotFoundException(`CollectionRuleSetTemplate ${id} not found`);
    }
    return template;
  }

  async findByResourceTypeKey(
    tenantId: string,
    provider: string,
    resourceType: string,
    resourceTypeKey: string,
  ) {
    return this.prisma.collectionRuleSetTemplate.findFirst({
      where: {
        tenantId,
        provider,
        resourceType,
        resourceTypeKey,
      },
    });
  }

  async create(tenantId: string, dto: CreateCollectionRuleSetTemplateDto) {
    return this.prisma.collectionRuleSetTemplate.create({
      data: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceTypeKey: dto.resourceTypeKey,
        matchPolicy: dto.matchPolicy,
        rules: dto.rules,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateCollectionRuleSetTemplateDto,
  ) {
    await this.findOne(tenantId, id);
    return this.prisma.collectionRuleSetTemplate.update({
      where: { id },
      data: dto,
    });
  }

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    return this.prisma.collectionRuleSetTemplate.delete({
      where: { id },
    });
  }

  async upsert(tenantId: string, dto: CreateCollectionRuleSetTemplateDto) {
    return this.prisma.collectionRuleSetTemplate.upsert({
      where: {
        tenantId_provider_resourceType_resourceTypeKey: {
          tenantId,
          provider: dto.provider,
          resourceType: dto.resourceType,
          resourceTypeKey: dto.resourceTypeKey,
        },
      },
      create: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceTypeKey: dto.resourceTypeKey,
        matchPolicy: dto.matchPolicy,
        rules: dto.rules,
        isActive: dto.isActive ?? true,
      },
      update: {
        matchPolicy: dto.matchPolicy,
        rules: dto.rules,
        isActive: dto.isActive,
      },
    });
  }
}
