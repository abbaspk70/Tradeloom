import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import { EntityAttributeValue, Prisma } from '@prisma/client';
import { EntityEvents } from './entity-events';
import { refuseUnassignPricedSizes } from './trade-in/priced-sizes';
import {
  refuseSeveralValues,
  replaceAttributeLinks,
  touchEntity,
} from './entity-attribute-links';

type EntityAttributeValueWithDetails = EntityAttributeValue & {
  attributeValue: {
    id: string;
    value: string;
    label: string;
    attribute: { id: string; key: string; name: string; unit: string | null };
  };
};

// A link with its value and the value's attribute, as every read returns it
const entityAttributeValueInclude = {
  attributeValue: {
    include: {
      attribute: {
        select: { id: true, key: true, name: true, unit: true },
      },
    },
  },
} satisfies Prisma.EntityAttributeValueInclude;

@Injectable()
export class EntityAttributeValueService {
  private readonly logger = new Logger(EntityAttributeValueService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EntityEvents,
  ) {}

  private async verifyEntityBelongsToTenant(
    tenantId: string,
    entityId: string,
  ): Promise<void> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
    });
    if (!entity) {
      throw new NotFoundException(`Entity with ID '${entityId}' not found`);
    }
  }

  // The ids come from the client: linking another tenant's value would expose its
  // label and attribute through the include on every read of this entity.
  private async verifyAttributeValuesBelongToTenant(
    tenantId: string,
    attributeValueIds: string[],
  ): Promise<void> {
    const uniqueIds = [...new Set(attributeValueIds)];
    const owned = await this.prisma.attributeValue.findMany({
      where: { id: { in: uniqueIds }, tenantId },
      select: { id: true },
    });
    if (owned.length !== uniqueIds.length) {
      throw new NotFoundException('Attribute value not found');
    }
  }

  /**
   * Get all attribute values for an entity
   */
  async getEntityAttributes(
    tenantId: string,
    entityId: string,
  ): Promise<EntityAttributeValueWithDetails[]> {
    await this.verifyEntityBelongsToTenant(tenantId, entityId);

    return capped(
      await this.prisma.entityAttributeValue.findMany({
        where: { entityId, tenantId },
        include: entityAttributeValueInclude,
        take: MAX_LIST_RESULTS,
      }),
      'entity-attribute-value.getEntityAttributes',
    );
  }

  /**
   * The attribute values of several entities (at most 100, checked at the gateway),
   * for the CSV export. Ids of other tenants' entities match nothing. Not capped:
   * the id limit bounds it, and a capped export would silently lose values.
   */
  async findForEntities(
    tenantId: string,
    entityIds: string[],
  ): Promise<EntityAttributeValueWithDetails[]> {
    return this.prisma.entityAttributeValue.findMany({
      where: { tenantId, entityId: { in: entityIds } },
      include: entityAttributeValueInclude,
      orderBy: [{ entityId: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Set attribute values for an entity (replaces all existing values)
   */
  async setEntityAttributes(
    tenantId: string,
    entityId: string,
    attributeValueIds: string[],
  ): Promise<EntityAttributeValueWithDetails[]> {
    await this.verifyEntityBelongsToTenant(tenantId, entityId);
    await this.verifyAttributeValuesBelongToTenant(tenantId, attributeValueIds);
    const previous = await this.events.snapshots(tenantId, { id: entityId });

    // Delete existing attribute values and create new ones in a transaction
    await this.prisma.$transaction(async (tx) => {
      await refuseUnassignPricedSizes(tx, tenantId, entityId, {
        attributeValueId: { notIn: attributeValueIds },
      });
      // Delete all existing attribute values for this entity
      await tx.entityAttributeValue.deleteMany({
        where: { entityId, tenantId },
      });

      // Create new attribute values
      for (const attributeValueId of attributeValueIds) {
        await tx.entityAttributeValue.create({
          data: {
            tenantId,
            entityId,
            attributeValueId,
          },
        });
      }
      await refuseSeveralValues(tx, tenantId, entityId);
      await touchEntity(tx, tenantId, entityId);
    });
    await this.events.publishChanged(tenantId, previous);

    return this.getEntityAttributes(tenantId, entityId);
  }

  /**
   * Gives an entity exactly these values of these attributes, keeping its values of
   * every other attribute (entity drafts)
   */
  async replaceEntityAttributes(
    tenantId: string,
    entityId: string,
    attributeIds: string[],
    attributeValueIds: string[],
  ): Promise<void> {
    await this.verifyEntityBelongsToTenant(tenantId, entityId);
    await this.verifyAttributeValuesBelongToTenant(tenantId, attributeValueIds);
    const previous = await this.events.snapshots(tenantId, { id: entityId });
    await this.prisma.$transaction((tx) =>
      replaceAttributeLinks(
        tx,
        tenantId,
        entityId,
        attributeIds,
        attributeValueIds,
      ),
    );
    await this.events.publishChanged(tenantId, previous);
  }

  /**
   * Add a single attribute value to an entity
   */
  async addEntityAttribute(
    tenantId: string,
    entityId: string,
    attributeValueId: string,
  ): Promise<EntityAttributeValueWithDetails> {
    await this.verifyEntityBelongsToTenant(tenantId, entityId);
    await this.verifyAttributeValuesBelongToTenant(tenantId, [
      attributeValueId,
    ]);

    // Check if already exists
    const existing = await this.prisma.entityAttributeValue.findUnique({
      where: { entityId_attributeValueId: { entityId, attributeValueId } },
    });

    if (existing) {
      throw new ConflictException(
        'This attribute value is already assigned to this entity',
      );
    }

    const previous = await this.events.snapshots(tenantId, { id: entityId });
    const link = await this.prisma.$transaction(async (tx) => {
      const created = await tx.entityAttributeValue.create({
        data: {
          tenantId,
          entityId,
          attributeValueId,
        },
        include: entityAttributeValueInclude,
      });
      await refuseSeveralValues(tx, tenantId, entityId);
      await touchEntity(tx, tenantId, entityId);
      return created;
    });
    await this.events.publishChanged(tenantId, previous);
    return link;
  }

  /**
   * Remove a single attribute value from an entity
   */
  async removeEntityAttribute(
    tenantId: string,
    entityId: string,
    attributeValueId: string,
  ): Promise<{ success: boolean }> {
    await this.verifyEntityBelongsToTenant(tenantId, entityId);

    const existing = await this.prisma.entityAttributeValue.findUnique({
      where: { entityId_attributeValueId: { entityId, attributeValueId } },
    });

    if (!existing) {
      throw new NotFoundException(
        'This attribute value is not assigned to this entity',
      );
    }

    const previous = await this.events.snapshots(tenantId, { id: entityId });
    await refuseUnassignPricedSizes(this.prisma, tenantId, entityId, {
      attributeValueId,
    });
    await this.prisma.$transaction([
      this.prisma.entityAttributeValue.delete({ where: { id: existing.id } }),
      this.prisma.entity.updateMany({
        where: { id: entityId, tenantId },
        data: { updatedAt: new Date() },
      }),
    ]);
    await this.events.publishChanged(tenantId, previous);

    return { success: true };
  }
}
