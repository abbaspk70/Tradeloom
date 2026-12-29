import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS, apiError } from '@app/shared';
import type { CreateFieldMappingDto, UpdateFieldMappingDto } from '@app/shared';
import { FieldMapping, Prisma } from '@prisma/client';

const fieldMappingInclude = {
  mappingSet: true,
} satisfies Prisma.FieldMappingInclude;

// null clears the column; Prisma needs JsonNull for that on a JSON field
const toJsonInput = (config: Record<string, unknown> | null | undefined) =>
  config === null ? Prisma.JsonNull : (config as Prisma.InputJsonValue);

// FieldMapping has no tenantId column: ownership is the mapping set's tenant.
@Injectable()
export class FieldMappingService {
  constructor(private readonly prisma: PrismaService) {}

  private async verifyMappingSetBelongsToTenant(
    tenantId: string,
    mappingSetId: string,
  ): Promise<void> {
    const mappingSet = await this.prisma.mappingSet.findFirst({
      where: { id: mappingSetId, tenantId },
      select: { id: true },
    });
    if (!mappingSet) {
      throw new NotFoundException(apiError('mappingSetNotFound'));
    }
  }

  async create(tenantId: string, dto: CreateFieldMappingDto) {
    const { mappingSetId, config, position, ...fields } = dto;
    await this.verifyMappingSetBelongsToTenant(tenantId, mappingSetId);

    const nextPosition =
      position ??
      ((
        await this.prisma.fieldMapping.aggregate({
          where: { mappingSetId },
          _max: { position: true },
        })
      )._max.position ?? -1) + 1;

    return this.prisma.fieldMapping.create({
      data: {
        ...fields,
        config: toJsonInput(config),
        position: nextPosition,
        mappingSet: { connect: { id: mappingSetId } },
      },
      include: fieldMappingInclude,
    });
  }

  async findAllByMappingSet(
    tenantId: string,
    mappingSetId: string,
  ): Promise<FieldMapping[]> {
    await this.verifyMappingSetBelongsToTenant(tenantId, mappingSetId);
    return capped(
      await this.prisma.fieldMapping.findMany({
        where: { mappingSetId },
        orderBy: { position: 'asc' },
        take: MAX_LIST_RESULTS,
      }),
      'field-mapping.findAllByMappingSet',
    );
  }

  async findOne(tenantId: string, id: string) {
    const fieldMapping = await this.prisma.fieldMapping.findFirst({
      where: { id, mappingSet: { tenantId } },
      include: fieldMappingInclude,
    });
    if (!fieldMapping) {
      throw new NotFoundException(apiError('fieldMappingNotFound'));
    }
    return fieldMapping;
  }

  async update(tenantId: string, id: string, dto: UpdateFieldMappingDto) {
    await this.findOne(tenantId, id);
    const { config, ...fields } = dto;
    return this.prisma.fieldMapping.update({
      where: { id },
      data: {
        ...fields,
        ...(config !== undefined && { config: toJsonInput(config) }),
      },
      include: fieldMappingInclude,
    });
  }

  async delete(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);
    await this.prisma.fieldMapping.delete({ where: { id } });
    return { success: true };
  }

  async reorder(
    tenantId: string,
    mappingSetId: string,
    fieldMappingIds: string[],
  ): Promise<FieldMapping[]> {
    await this.verifyMappingSetBelongsToTenant(tenantId, mappingSetId);
    // mappingSetId in every where scopes the client-supplied ids to this set
    const updates = fieldMappingIds.map((id, index) =>
      this.prisma.fieldMapping.updateMany({
        where: { id, mappingSetId },
        data: { position: index },
      }),
    );

    await this.prisma.$transaction(updates);

    return this.findAllByMappingSet(tenantId, mappingSetId);
  }
}
