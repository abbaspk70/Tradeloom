import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import {
  EventBusService,
  PrismaService,
  tradeInDeviceIds,
  capped,
  MAX_LIST_RESULTS,
  refuseDeleteInUse,
} from '@app/shared';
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
import { EntityEvents } from './entity-events';
import type { EntitySnapshot } from '@app/shared';

// Entities linked to any value of an attribute, or to one value
const withAttribute = (attributeId: string): Prisma.EntityWhereInput => ({
  attributeValues: { some: { attributeValue: { attributeId } } },
});
const withValue = (attributeValueId: string): Prisma.EntityWhereInput => ({
  attributeValues: { some: { attributeValueId } },
});

@Injectable()
export class EntityAttributeService {
  private readonly logger = new Logger(EntityAttributeService.name);

  // Sync data sends each device's value labels per attribute key, so a key or label
  // change, a value reorder or a delete re-publishes the devices it changes
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EntityEvents,
    private readonly eventBus: EventBusService,
  ) {}

  /**
   * Trade-in entries send the asked attributes (colour) and the storage attribute:
   * their names, keys, order and values' keys, labels and order, and the storage
   * sizes' labels on prices even where a device is not linked to the size. After a
   * change to one of them (`attributes`: as before and after), every priced
   * device's entry is re-synced.
   */
  private async resyncTradeIns(
    tenantId: string,
    attributes: { isTradeinKey: boolean; tradeInAsked: boolean }[],
    cause: string,
  ): Promise<void> {
    if (!attributes.some((a) => a.isTradeinKey || a.tradeInAsked)) return;
    await this.eventBus.resyncTradeIns(
      tenantId,
      await tradeInDeviceIds(this.prisma, tenantId),
      cause,
    );
  }

  // ==================== EntityAttribute Methods ====================

  /** Trade-in base prices set on the attribute's values (or one value's). */
  private tradeInPriceCount(
    tenantId: string,
    where: { attributeId: string } | { attributeValueId: string },
  ): Promise<number> {
    return this.prisma.tradeInBasePrice.count({
      where: {
        tenantId,
        ...('attributeId' in where
          ? { attributeValue: { attributeId: where.attributeId } }
          : { attributeValueId: where.attributeValueId }),
      },
    });
  }

  /**
   * One attribute per tenant is the trade-in attribute (storage), whose values carry
   * base prices. Marking another moves the mark, unless the current one's values
   * have prices; unmarking one whose values have prices is refused.
   */
  private async checkTradeInMark(
    tenantId: string,
    attributeId: string | null,
    marked: boolean | undefined,
  ): Promise<void> {
    if (marked === undefined) return;
    const current = await this.prisma.entityAttribute.findFirst({
      where: { tenantId, isTradeinKey: true },
      select: { id: true, name: true },
    });
    if (!current) return;
    const moving = marked && current.id !== attributeId;
    const unmarking = !marked && current.id === attributeId;
    if (!moving && !unmarking) return;
    const prices = await this.tradeInPriceCount(tenantId, {
      attributeId: current.id,
    });
    if (prices > 0) {
      throw new ConflictException(
        `"${current.name}" is the trade-in attribute and its values have ${prices} trade-in prices. Remove them first.`,
      );
    }
    if (moving) {
      await this.prisma.entityAttribute.updateMany({
        where: { tenantId, id: current.id },
        data: { isTradeinKey: false },
      });
    }
  }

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
    await this.checkTradeInMark(tenantId, null, dto.isTradeinKey);

    const created = await this.prisma.entityAttribute.create({
      data: {
        key: dto.key,
        name: dto.name,
        dataType:
          (dto.dataType as PrismaAttributeDataType) ??
          PrismaAttributeDataType.STRING,
        unit: dto.unit,
        isFilterable: dto.isFilterable ?? true,
        isTradeinKey: dto.isTradeinKey ?? false,
        tradeInAsked: dto.tradeInAsked ?? false,
        singleValue: dto.singleValue ?? false,
        position,
        tenantId,
      },
      include: { values: true },
    });
    // A new storage attribute takes the mark (and the storage label) from another
    if (created.isTradeinKey) {
      await this.resyncTradeIns(
        tenantId,
        [created],
        `entity_attribute:${created.id}`,
      );
    }
    return created;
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
    const attribute = await this.findOneAttribute(tenantId, id);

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

    await this.checkTradeInMark(tenantId, id, dto.isTradeinKey);
    if (dto.singleValue && !attribute.singleValue) {
      await this.refuseEntitiesWithSeveral(tenantId, id, attribute.name);
    }

    const keyChanged = dto.key !== undefined && dto.key !== attribute.key;
    const previous = keyChanged
      ? await this.events.snapshots(tenantId, withAttribute(id))
      : new Map<string, EntitySnapshot>();
    const updated = await this.prisma.entityAttribute.update({
      where: { id },
      data: {
        key: dto.key,
        name: dto.name,
        dataType: dto.dataType as PrismaAttributeDataType,
        unit: dto.unit,
        isFilterable: dto.isFilterable,
        isTradeinKey: dto.isTradeinKey,
        tradeInAsked: dto.tradeInAsked,
        singleValue: dto.singleValue,
        position: dto.position,
      },
      include: { values: { orderBy: { position: 'desc' } } },
    });
    await this.events.publishChanged(tenantId, previous);
    const tradeInChanged = (
      ['key', 'name', 'position', 'isTradeinKey', 'tradeInAsked'] as const
    ).some((column) => updated[column] !== attribute[column]);
    if (tradeInChanged) {
      await this.resyncTradeIns(
        tenantId,
        [attribute, updated],
        `entity_attribute:${id}`,
      );
    }
    return updated;
  }

  /**
   * An attribute becomes one-value only while no entity has several of its values:
   * otherwise a 409 naming some of them, to be fixed first.
   */
  private async refuseEntitiesWithSeveral(
    tenantId: string,
    attributeId: string,
    name: string,
  ): Promise<void> {
    const several = await this.prisma.entityAttributeValue.groupBy({
      by: ['entityId'],
      where: { tenantId, attributeValue: { attributeId } },
      having: { entityId: { _count: { gt: 1 } } },
    });
    if (several.length === 0) return;
    const examples = await this.prisma.entity.findMany({
      where: {
        tenantId,
        id: { in: several.slice(0, 5).map((row) => row.entityId) },
      },
      select: { name: true },
    });
    throw new ConflictException(
      `${several.length} entities have several values of "${name}" (e.g. ${examples
        .map((entity) => entity.name)
        .join(', ')}). Leave one value on each first.`,
    );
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

    const attributes = await this.findAllAttributes(tenantId);
    await this.resyncTradeIns(tenantId, attributes, 'entity_attribute_order');
    return attributes;
  }

  async deleteAttribute(
    tenantId: string,
    id: string,
  ): Promise<{ success: boolean }> {
    const attribute = await this.findOneAttribute(tenantId, id);
    refuseDeleteInUse(
      await this.tradeInPriceCount(tenantId, { attributeId: id }),
      'attribute',
      ['trade-in price', 'trade-in prices'],
    );
    const previous = await this.events.snapshots(tenantId, withAttribute(id));
    // Cascades to its values and their links to entities
    await this.prisma.entityAttribute.delete({ where: { id } });
    await this.events.publishChanged(tenantId, previous);
    await this.resyncTradeIns(tenantId, [attribute], `entity_attribute:${id}`);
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
    const value = await this.findOneValue(tenantId, attributeId, id);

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

    // Labels are sent; the position orders a device's labels
    const sentChanged =
      (dto.label !== undefined && dto.label !== value.label) ||
      (dto.position !== undefined && dto.position !== value.position);
    const previous = sentChanged
      ? await this.events.snapshots(tenantId, withValue(id))
      : new Map<string, EntitySnapshot>();
    const updated = await this.prisma.attributeValue.update({
      where: { id },
      data: {
        value: dto.value,
        label: dto.label,
        meta: dto.meta as Prisma.InputJsonValue,
        position: dto.position,
      },
    });
    await this.events.publishChanged(tenantId, previous);
    if (
      updated.value !== value.value ||
      updated.label !== value.label ||
      updated.position !== value.position
    ) {
      await this.resyncTradeIns(
        tenantId,
        [await this.findOneAttribute(tenantId, attributeId)],
        `attribute_value:${id}`,
      );
    }
    return updated;
  }

  async reorderValues(
    tenantId: string,
    attributeId: string,
    valueIds: string[],
  ): Promise<AttributeValue[]> {
    const attribute = await this.findOneAttribute(tenantId, attributeId);

    const previous = await this.events.snapshots(
      tenantId,
      withAttribute(attributeId),
    );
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
    await this.events.publishChanged(tenantId, previous);
    await this.resyncTradeIns(
      tenantId,
      [attribute],
      `entity_attribute_values:${attributeId}`,
    );

    return this.findAllValues(tenantId, attributeId);
  }

  async deleteValue(
    tenantId: string,
    attributeId: string,
    id: string,
  ): Promise<{ success: boolean }> {
    await this.findOneValue(tenantId, attributeId, id);
    const attribute = await this.findOneAttribute(tenantId, attributeId);
    refuseDeleteInUse(
      await this.tradeInPriceCount(tenantId, { attributeValueId: id }),
      'value',
      ['trade-in price', 'trade-in prices'],
    );
    const previous = await this.events.snapshots(tenantId, withValue(id));
    // Cascades to its links to entities
    await this.prisma.attributeValue.delete({ where: { id } });
    await this.events.publishChanged(tenantId, previous);
    await this.resyncTradeIns(tenantId, [attribute], `attribute_value:${id}`);
    return { success: true };
  }
}
