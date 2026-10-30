import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import type {
  Provider,
  CreateCollectionRuleSetTemplateBody,
  UpdateCollectionRuleSetTemplateBody,
} from '@app/shared';

@Injectable()
export class CollectionRuleSetTemplateService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenantId: string, provider?: Provider, resourceType?: string) {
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
    provider: Provider,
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

  async create(tenantId: string, dto: CreateCollectionRuleSetTemplateBody) {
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
    dto: UpdateCollectionRuleSetTemplateBody,
  ) {
    await this.findOne(tenantId, id);
    return this.prisma.collectionRuleSetTemplate.update({
      where: { id },
      data: dto,
    });
  }

  async remove(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);
    await this.prisma.collectionRuleSetTemplate.delete({ where: { id } });
    return { success: true };
  }

  async upsert(tenantId: string, dto: CreateCollectionRuleSetTemplateBody) {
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
