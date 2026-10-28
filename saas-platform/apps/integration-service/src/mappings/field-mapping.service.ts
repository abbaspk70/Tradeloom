import { Injectable } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import { FieldMapping, Prisma } from '@prisma/client';

@Injectable()
export class FieldMappingService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.FieldMappingCreateInput): Promise<FieldMapping> {
    // Get the next position if not provided
    if (data.position === undefined) {
      const mappingSetId =
        typeof data.mappingSet === 'object' && 'connect' in data.mappingSet
          ? data.mappingSet.connect?.id
          : undefined;

      if (mappingSetId) {
        const maxPosition = await this.prisma.fieldMapping.aggregate({
          where: { mappingSetId },
          _max: { position: true },
        });
        data.position = (maxPosition._max.position ?? -1) + 1;
      }
    }

    return this.prisma.fieldMapping.create({
      data,
      include: { mappingSet: true },
    });
  }

  async findAllByMappingSet(mappingSetId: string): Promise<FieldMapping[]> {
    return capped(
      await this.prisma.fieldMapping.findMany({
        where: { mappingSetId },
        orderBy: { position: 'asc' },
        take: MAX_LIST_RESULTS,
      }),
      'field-mapping.findAllByMappingSet',
    );
  }

  async findOne(id: string): Promise<FieldMapping | null> {
    return this.prisma.fieldMapping.findUnique({
      where: { id },
      include: { mappingSet: true },
    });
  }

  async update(
    id: string,
    data: Prisma.FieldMappingUpdateInput,
  ): Promise<FieldMapping | null> {
    const existing = await this.prisma.fieldMapping.findUnique({
      where: { id },
    });

    if (!existing) {
      return null;
    }

    return this.prisma.fieldMapping.update({
      where: { id },
      data,
      include: { mappingSet: true },
    });
  }

  async delete(id: string): Promise<boolean> {
    const existing = await this.prisma.fieldMapping.findUnique({
      where: { id },
    });

    if (!existing) {
      return false;
    }

    await this.prisma.fieldMapping.delete({ where: { id } });
    return true;
  }

  async reorder(
    mappingSetId: string,
    fieldMappingIds: string[],
  ): Promise<FieldMapping[]> {
    // Update positions based on the order in the array
    const updates = fieldMappingIds.map((id, index) =>
      this.prisma.fieldMapping.updateMany({
        where: { id, mappingSetId },
        data: { position: index },
      }),
    );

    await this.prisma.$transaction(updates);

    return this.findAllByMappingSet(mappingSetId);
  }

  // Verify that field mapping belongs to a mapping set owned by the tenant
  async verifyOwnership(
    fieldMappingId: string,
    tenantId: string,
  ): Promise<boolean> {
    const fieldMapping = await this.prisma.fieldMapping.findUnique({
      where: { id: fieldMappingId },
      include: { mappingSet: true },
    });

    return fieldMapping?.mappingSet?.tenantId === tenantId;
  }

  async verifyMappingSetOwnership(
    mappingSetId: string,
    tenantId: string,
  ): Promise<boolean> {
    const mappingSet = await this.prisma.mappingSet.findFirst({
      where: { id: mappingSetId, tenantId },
    });

    return !!mappingSet;
  }
}
