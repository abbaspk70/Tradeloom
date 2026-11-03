import { Injectable, Logger } from '@nestjs/common';
import { Node } from '@prisma/client';
import { EventBusService } from '@app/shared';
import type { NodeSnapshot } from '@app/shared';

/**
 * Publishes node sync events after a write commits. Events carry no data:
 * integration-service loads it when the job runs (SourceDataService, the one
 * builder), so they only say what changed and carry the snapshot before it.
 */
@Injectable()
export class NodeEvents {
  private readonly logger = new Logger(NodeEvents.name);

  constructor(private readonly eventBus: EventBusService) {}

  /**
   * Events for imported nodes. Skips nodes with pending image uploads: they publish
   * after the upload.
   */
  async publishBulk(
    tenantId: string,
    createdNodes: Node[],
    updatedNodes: Node[],
    previousById: Map<string, NodeSnapshot>,
    skipNodeIds: Set<string> = new Set(),
  ): Promise<void> {
    const written = [
      ...createdNodes.map((node) => ({ node, action: 'created' as const })),
      ...updatedNodes.map((node) => ({ node, action: 'updated' as const })),
    ].filter(({ node }) => !skipNodeIds.has(node.id));

    for (const { node, action } of written) {
      await this.publish(tenantId, node, action, previousById.get(node.id));
    }
  }

  /**
   * A node's created or updated event. Related nodes, parents and the entity that
   * list this node are re-synced by integration-service (dependent sync).
   */
  async publish(
    tenantId: string,
    node: Pick<Node, 'id'>,
    action: 'created' | 'updated',
    // The node before an update, so integration-service can tell what changed
    previous?: NodeSnapshot,
  ): Promise<void> {
    try {
      await this.eventBus.publishNodeEvent({
        tenantId,
        resourceType: 'node',
        resourceId: node.id,
        action,
        timestamp: new Date(),
        data: null,
        previous,
      });
    } catch (error) {
      this.logger.error(
        `Failed to emit node ${action} event for ${node.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }
}
