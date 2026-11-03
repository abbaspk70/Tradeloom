import { Injectable, Logger } from '@nestjs/common';
import { Entity, Prisma } from '@prisma/client';
import {
  EventBusService,
  PrismaService,
  entitySnapshotSelect,
  toEntitySnapshot,
} from '@app/shared';
import type { EntitySnapshot } from '@app/shared';

/**
 * Publishes entity sync events after a write commits. Events carry no data:
 * integration-service loads it when the job runs (SourceDataService, the one
 * builder), so they only say what changed and carry the snapshot before it.
 */
@Injectable()
export class EntityEvents {
  private readonly logger = new Logger(EntityEvents.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  /**
   * Events for imported entities. Skips entities with pending image uploads: they
   * publish after the upload.
   */
  async publishBulk(
    tenantId: string,
    createdEntities: Entity[],
    updatedEntities: Entity[],
    previousById: Map<string, EntitySnapshot>,
    skipEntityIds: Set<string> = new Set(),
  ): Promise<void> {
    const written = [
      ...createdEntities.map((entity) => ({
        entity,
        action: 'created' as const,
      })),
      ...updatedEntities.map((entity) => ({
        entity,
        action: 'updated' as const,
      })),
    ].filter(({ entity }) => !skipEntityIds.has(entity.id));

    for (const { entity, action } of written) {
      await this.publish(tenantId, entity, action, previousById.get(entity.id));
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
    const current = await this.snapshots(tenantId, {
      id: { in: [...previousById.keys()] },
    });
    for (const [id, snapshot] of current) {
      const previous = previousById.get(id);
      if (JSON.stringify(snapshot) === JSON.stringify(previous)) continue;
      await this.publish(tenantId, { id }, 'updated', previous);
    }
  }

  /** An entity's created or updated event. */
  async publish(
    tenantId: string,
    entity: Pick<Entity, 'id'>,
    action: 'created' | 'updated',
    // The entity before an update, so integration-service can tell what changed
    previous?: EntitySnapshot,
  ): Promise<void> {
    try {
      await this.eventBus.publishEntityEvent({
        tenantId,
        resourceType: 'entity',
        resourceId: entity.id,
        action,
        timestamp: new Date(),
        data: null,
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
