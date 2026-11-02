import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import type {
  CreateAttributeValueDto,
  CreateEntityAttributeDto,
  UpdateAttributeValueDto,
  UpdateEntityAttributeDto,
} from '@app/shared';
import {
  EntityAttribute,
  AttributeValue,
  AttributeDataType as PrismaAttributeDataType,
  Prisma,
} from '@prisma/client';

@Injectable()
export class EntityAttributeService {
  private readonly logger = new Logger(EntityAttributeService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ==================== EntityAttribute Methods ====================

  private async getNextAttributePosition(tenantId: string): Promise<number> {
    const maxAttr = await this.prisma.entityAttribute.findFirst({
      where: { tenantId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (maxAttr?.position ?? -1) + 1;
  }

  async createAttribute(
    tenantId: string,
    dto: CreateEntityAttributeDto,
  ): Promise<EntityAttribute> {
    // Check if key already exists for this tenant
    const existing = await this.prisma.entityAttribute.findUnique({
      where: { tenantId_key: { tenantId, key: dto.key } },
    });

    if (existing) {
      throw new ConflictException(
        `Attribute with key '${dto.key}' already exists`,
      );
    }

    const position =
      dto.position ?? (await this.getNextAttributePosition(tenantId));

    return this.prisma.entityAttribute.create({
      data: {
        key: dto.key,
        name: dto.name,
        dataType:
          (dto.dataType as PrismaAttributeDataType) ??
          PrismaAttributeDataType.STRING,
        unit: dto.unit,
        isFilterable: dto.isFilterable ?? true,
        isTradeinKey: dto.isTradeinKey ?? false,
        position,
        tenantId,
      },
      include: { values: true },
    });
  }

  async findAllAttributes(tenantId: string): Promise<EntityAttribute[]> {
    return capped(
      await this.prisma.entityAttribute.findMany({
        where: { tenantId },
        orderBy: { position: 'desc' },
        include: { values: { orderBy: { position: 'desc' } } },
        take: MAX_LIST_RESULTS,
      }),
      'entity-attribute.findAllAttributes',
    );
  }

  async findOneAttribute(
    tenantId: string,
    id: string,
  ): Promise<EntityAttribute> {
    const attribute = await this.prisma.entityAttribute.findFirst({
      where: { id, tenantId },
      include: { values: { orderBy: { position: 'desc' } } },
    });

    if (!attribute) {
      throw new NotFoundException(`Attribute with ID '${id}' not found`);
    }

    return attribute;
  }

  async updateAttribute(
    tenantId: string,
    id: string,
    dto: UpdateEntityAttributeDto,
  ): Promise<EntityAttribute> {
    await this.findOneAttribute(tenantId, id);

    // Check for key uniqueness if updating key
    if (dto.key) {
      const existing = await this.prisma.entityAttribute.findFirst({
        where: { tenantId, key: dto.key, NOT: { id } },
      });
      if (existing) {
        throw new ConflictException(
          `Attribute with key '${dto.key}' already exists`,
        );
      }
    }

    return this.prisma.entityAttribute.update({
      where: { id },
      data: {
        key: dto.key,
        name: dto.name,
        dataType: dto.dataType as PrismaAttributeDataType,
        unit: dto.unit,
        isFilterable: dto.isFilterable,
        isTradeinKey: dto.isTradeinKey,
        position: dto.position,
      },
      include: { values: { orderBy: { position: 'desc' } } },
    });
  }

  async reorderAttributes(
    tenantId: string,
    attributeIds: string[],
  ): Promise<EntityAttribute[]> {
    const totalItems = attributeIds.length;
    await Promise.all(
      attributeIds.map((id, index) =>
        this.prisma.entityAttribute.updateMany({
          where: { id, tenantId },
          data: { position: totalItems - 1 - index },
        }),
      ),
    );

    return this.findAllAttributes(tenantId);
  }

  async deleteAttribute(
    tenantId: string,
    id: string,
  ): Promise<{ success: boolean }> {
    await this.findOneAttribute(tenantId, id);
    await this.prisma.entityAttribute.delete({ where: { id } });
    return { success: true };
  }

  // ==================== AttributeValue Methods ====================

  private async getNextValuePosition(attributeId: string): Promise<number> {
    const maxValue = await this.prisma.attributeValue.findFirst({
      where: { attributeId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (maxValue?.position ?? -1) + 1;
  }

  async createValue(
    tenantId: string,
    attributeId: string,
    dto: CreateAttributeValueDto,
  ): Promise<AttributeValue> {
    // Verify attribute belongs to tenant
    await this.findOneAttribute(tenantId, attributeId);

    // Check if value already exists
    const existing = await this.prisma.attributeValue.findUnique({
      where: { attributeId_value: { attributeId, value: dto.value } },
    });

    if (existing) {
      throw new ConflictException(
        `Value '${dto.value}' already exists for this attribute`,
      );
    }

    const position =
      dto.position ?? (await this.getNextValuePosition(attributeId));

    return this.prisma.attributeValue.create({
      data: {
        tenantId,
        value: dto.value,
        label: dto.label,
        meta: dto.meta as Prisma.InputJsonValue,
        position,
        attributeId,
      },
    });
  }

  async findAllValues(
    tenantId: string,
    attributeId: string,
  ): Promise<AttributeValue[]> {
    await this.findOneAttribute(tenantId, attributeId);
    return capped(
      await this.prisma.attributeValue.findMany({
        where: { attributeId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'entity-attribute.findAllValues',
    );
  }

  async findOneValue(
    tenantId: string,
    attributeId: string,
    id: string,
  ): Promise<AttributeValue> {
    await this.findOneAttribute(tenantId, attributeId);

    const value = await this.prisma.attributeValue.findFirst({
      where: { id, attributeId },
    });

    if (!value) {
      throw new NotFoundException(`Value with ID '${id}' not found`);
    }

    return value;
  }

  async updateValue(
    tenantId: string,
    attributeId: string,
    id: string,
    dto: UpdateAttributeValueDto,
  ): Promise<AttributeValue> {
    await this.findOneValue(tenantId, attributeId, id);

    // Check for value uniqueness if updating value
    if (dto.value) {
      const existing = await this.prisma.attributeValue.findFirst({
        where: { attributeId, value: dto.value, NOT: { id } },
      });
      if (existing) {
        throw new ConflictException(
          `Value '${dto.value}' already exists for this attribute`,
        );
      }
    }

    return this.prisma.attributeValue.update({
      where: { id },
      data: {
        value: dto.value,
        label: dto.label,
        meta: dto.meta as Prisma.InputJsonValue,
        position: dto.position,
      },
    });
  }

  async reorderValues(
    tenantId: string,
    attributeId: string,
    valueIds: string[],
  ): Promise<AttributeValue[]> {
    await this.findOneAttribute(tenantId, attributeId);

    // The ids come from the client: each is scoped to this tenant's attribute
    const totalItems = valueIds.length;
    await this.prisma.$transaction(
      valueIds.map((id, index) =>
        this.prisma.attributeValue.updateMany({
          where: { id, attributeId, tenantId },
          data: { position: totalItems - 1 - index },
        }),
      ),
    );

    return this.findAllValues(tenantId, attributeId);
  }

  async deleteValue(
    tenantId: string,
    attributeId: string,
    id: string,
  ): Promise<{ success: boolean }> {
    await this.findOneValue(tenantId, attributeId, id);
    await this.prisma.attributeValue.delete({ where: { id } });
    return { success: true };
  }
}
