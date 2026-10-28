import { Injectable } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import { MappingSet, Prisma } from '@prisma/client';

@Injectable()
export class MappingSetService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    tenantId: string,
    data: Prisma.MappingSetCreateWithoutTenantInput,
  ): Promise<MappingSet> {
    return this.prisma.mappingSet.create({
      data: {
        ...data,
        tenant: { connect: { id: tenantId } },
      },
      include: {
        fieldMappings: {
          orderBy: { position: 'asc' },
        },
      },
    });
  }

  async findAll(tenantId: string, provider?: string): Promise<MappingSet[]> {
    const where: Prisma.MappingSetWhereInput = {
      tenantId,
      ...(provider && { provider }),
    };

    return capped(
      await this.prisma.mappingSet.findMany({
        where,
        include: {
          fieldMappings: {
            orderBy: { position: 'asc' },
          },
        },
        orderBy: [
          { provider: 'asc' },
          { resourceType: 'asc' },
          { targetType: 'asc' },
        ],
        take: MAX_LIST_RESULTS,
      }),
      'mapping-set.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<MappingSet | null> {
    return this.prisma.mappingSet.findFirst({
      where: { id, tenantId },
      include: {
        fieldMappings: {
          orderBy: { position: 'asc' },
        },
      },
    });
  }

  async findByProviderAndTypes(
    tenantId: string,
    provider: string,
    resourceType: string,
    targetType: string,
    targetSubtype?: string | null,
  ): Promise<MappingSet | null> {
    return this.prisma.mappingSet.findFirst({
      where: {
        tenantId,
        provider,
        resourceType,
        targetType,
        targetSubtype: targetSubtype ?? null,
      },
      include: {
        fieldMappings: {
          where: { enabled: true },
          orderBy: { position: 'asc' },
        },
      },
    });
  }

  async update(
    tenantId: string,
    id: string,
    data: Prisma.MappingSetUpdateInput,
  ): Promise<MappingSet | null> {
    const existing = await this.prisma.mappingSet.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return null;
    }

    return this.prisma.mappingSet.update({
      where: { id },
      data,
      include: {
        fieldMappings: {
          orderBy: { position: 'asc' },
        },
      },
    });
  }

  async delete(tenantId: string, id: string): Promise<boolean> {
    const existing = await this.prisma.mappingSet.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return false;
    }

    await this.prisma.mappingSet.delete({ where: { id } });
    return true;
  }
}
