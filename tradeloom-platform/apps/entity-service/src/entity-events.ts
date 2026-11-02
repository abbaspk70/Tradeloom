import { Injectable, Logger } from '@nestjs/common';
import { Entity, Prisma } from '@prisma/client';
import {
  EventBusService,
  PrismaService,
  entityAttributesArgs,
  entitySnapshotSelect,
  toEntityAttributes,
  toEntitySnapshot,
} from '@app/shared';
import type { EntitySnapshot } from '@app/shared';

// Relations loaded for entities before emitting sync events
export const entityEventInclude = {
  entityType: true,
  parent: {
    select: {
      id: true,
      name: true,
      slug: true,
      image: true,
      entityType: { select: { key: true, label: true } },
    },
  },
  attributeValues: entityAttributesArgs,
} satisfies Prisma.EntityInclude;

export type EntityWithEventRelations = Prisma.EntityGetPayload<{
  include: typeof entityEventInclude;
}>;

/**
 * Builds and publishes entity sync events: the data integration-service syncs an
 * entity with (keep it in step with its SourceDataService). The entity service calls
 * it after a write commits.
 */
@Injectable()
export class EntityEvents {
  private readonly logger = new Logger(EntityEvents.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  /**
   * Emit events for bulk imported entities (async, non-blocking)
   * Skips entities with pending image uploads - they will emit events after image upload
   */
  async publishBulk(
    tenantId: string,
    createdEntities: Entity[],
    updatedEntities: Entity[],
    previousById: Map<string, EntitySnapshot>,
    skipEntityIds: Set<string> = new Set(),
  ): Promise<void> {
    // Fetch full entity data with relations for all created/updated entities
    // Exclude entities with pending image uploads
    const allEntityIds = [
      ...createdEntities.map((e) => e.id),
      ...updatedEntities.map((e) => e.id),
    ].filter((id) => !skipEntityIds.has(id));

    if (allEntityIds.length === 0) return;

    const entitiesWithRelations = await this.prisma.entity.findMany({
      where: { tenantId, id: { in: allEntityIds } },
      include: entityEventInclude,
    });

    const createdEntityIds = new Set(createdEntities.map((e) => e.id));

    for (const entity of entitiesWithRelations) {
      const action = createdEntityIds.has(entity.id) ? 'created' : 'updated';
      await this.publish(
        tenantId,
        entity,
        action,
        previousById.get(entity.id),
      ).catch((err) => {
        this.logger.warn(
          `Failed to emit bulk ${action} event for entity ${entity.id}`,
          err,
        );
      });
    }
  }

  /**
   * Snapshots of the entities a change to a related record (an attribute or its
   * values) may alter, read before the change and passed to publishChanged after it.
   */
  async snapshots(
    tenantId: string,
    where: Prisma.EntityWhereInput,
  ): Promise<Map<string, EntitySnapshot>> {
    const rows = await this.prisma.entity.findMany({
      where: { tenantId, ...where },
      select: { id: true, ...entitySnapshotSelect },
    });
    return new Map(rows.map((row) => [row.id, toEntitySnapshot(row)]));
  }

  /**
   * Publishes an update for each entity whose data now differs from its snapshot;
   * the others keep their synced data, so nothing is re-synced for them.
   */
  async publishChanged(
    tenantId: string,
    previousById: Map<string, EntitySnapshot>,
  ): Promise<void> {
    if (previousById.size === 0) return;
    const entities = await this.prisma.entity.findMany({
      where: { tenantId, id: { in: [...previousById.keys()] } },
      include: entityEventInclude,
    });
    for (const entity of entities) {
      const previous = previousById.get(entity.id);
      if (
        JSON.stringify(toEntitySnapshot(entity)) === JSON.stringify(previous)
      ) {
        continue;
      }
      await this.publish(tenantId, entity, 'updated', previous);
    }
  }

  /**
   * Helper method to emit entity sync events
   */
  async publish(
    tenantId: string,
    entity: EntityWithEventRelations,
    action: 'created' | 'updated',
    // The entity before an update, so integration-service can tell what changed
    previous?: EntitySnapshot,
  ): Promise<void> {
    try {
      // Fetch children for this entity
      const children = await this.prisma.entity.findMany({
        where: { tenantId, parentId: entity.id },
        select: {
          id: true,
          name: true,
          slug: true,
          image: true,
          position: true,
        },
        orderBy: { position: 'desc' },
      });

      // Fetch nodes linked to this entity
      const nodes = await this.prisma.node.findMany({
        where: { tenantId, entityId: entity.id },
        select: {
          id: true,
          name: true,
          slug: true,
          title: true,
          shortDescription: true,
          descriptionHtml: true,
          image: true,
          seoTitle: true,
          seoDescription: true,
          isActive: true,
          isPrimary: true,
          isMenuItem: true,
          position: true,
          nodeType: {
            select: { key: true, label: true },
          },
          nodeGroup: {
            select: { name: true, iconUrl: true, position: true },
          },
        },
        // Same order as integration-service's SourceDataService
        orderBy: { nodeGroup: { position: 'desc' } },
      });

      await this.eventBus.publishEntityEvent({
        tenantId,
        resourceType: 'entity',
        resourceId: entity.id,
        action,
        timestamp: new Date(),
        data: {
          id: entity.id,
          name: entity.name,
          slug: entity.slug,
          image: entity.image,
          metadata: entity.metadata as Record<string, unknown> | null,
          attributes: toEntityAttributes(entity.attributeValues),
          position: entity.position,
          entityTypeId: entity.entityTypeId,
          parentId: entity.parentId,
          createdAt: entity.createdAt.toISOString(),
          updatedAt: entity.updatedAt.toISOString(),
          entityType: entity.entityType
            ? {
                id: entity.entityType.id,
                key: entity.entityType.key,
                label: entity.entityType.label,
              }
            : null,
          parent: entity.parent || null,
          children: children.length > 0 ? children : [],
          nodes: nodes.length > 0 ? nodes : [],
        },
        previous,
      });
    } catch (error) {
      this.logger.error(
        `Failed to emit entity ${action} event for ${entity.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }
}
