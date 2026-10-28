import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { ManualSyncService } from './manual-sync.service';

/**
 * Manual Sync Controller
 *
 * Message pattern handlers for manually triggering sync events.
 */
@Controller()
export class ManualSyncController {
  constructor(private readonly manualSyncService: ManualSyncService) {}

  /**
   * Trigger sync for a single entity
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_ENTITY)
  async syncEntity(@Payload() data: { tenantId: string; entityId: string }) {
    return this.manualSyncService.syncEntity(data.tenantId, data.entityId);
  }

  /**
   * Trigger sync for a single node
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_NODE)
  async syncNode(@Payload() data: { tenantId: string; nodeId: string }) {
    return this.manualSyncService.syncNode(data.tenantId, data.nodeId);
  }

  /**
   * Trigger sync for a single service
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_SERVICE)
  async syncService(@Payload() data: { tenantId: string; serviceId: string }) {
    return this.manualSyncService.syncService(data.tenantId, data.serviceId);
  }

  /**
   * Trigger sync for all resources of a specific type
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_BULK)
  async syncBulk(
    @Payload()
    data: {
      tenantId: string;
      resourceType: 'entity' | 'node' | 'service';
      options?: {
        entityTypeKey?: string;
        nodeTypeKey?: string;
        serviceTemplateKey?: string;
      };
    },
  ) {
    return this.manualSyncService.syncAllByType(
      data.tenantId,
      data.resourceType,
      data.options,
    );
  }

  /**
   * Trigger sync for all entities
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_ALL_ENTITIES)
  async syncAllEntities(
    @Payload() data: { tenantId: string; entityTypeKey?: string },
  ) {
    return this.manualSyncService.syncAllByType(data.tenantId, 'entity', {
      entityTypeKey: data.entityTypeKey,
    });
  }

  /**
   * Trigger sync for all nodes
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_ALL_NODES)
  async syncAllNodes(
    @Payload() data: { tenantId: string; nodeTypeKey?: string },
  ) {
    return this.manualSyncService.syncAllByType(data.tenantId, 'node', {
      nodeTypeKey: data.nodeTypeKey,
    });
  }

  /**
   * Trigger sync for all services
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_ALL_SERVICES)
  async syncAllServices(
    @Payload() data: { tenantId: string; serviceTemplateKey?: string },
  ) {
    return this.manualSyncService.syncAllByType(data.tenantId, 'service', {
      serviceTemplateKey: data.serviceTemplateKey,
    });
  }

  /**
   * Get bulk sync operation progress
   */
  @MessagePattern('GET_BULK_SYNC_PROGRESS')
  async getBulkSyncProgress(@Payload() data: { operationId: string }) {
    return this.manualSyncService.getBulkSyncProgress(data.operationId);
  }

  /**
   * Get all bulk sync operations for a tenant
   */
  @MessagePattern('GET_BULK_SYNC_OPERATIONS')
  async getBulkSyncOperations(
    @Payload() data: { tenantId: string; provider?: string },
  ) {
    return this.manualSyncService.getBulkSyncOperations(
      data.tenantId,
      data.provider,
    );
  }

  /**
   * Retry building relationships for resources with pending relationships
   *
   * Use this after syncing multiple resource types to resolve cross-resource references.
   * For example: after syncing entities, then nodes, then services - call this to
   * resolve entity→node, node→service, and other cross-resource relationships.
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_RETRY_RELATIONSHIPS)
  async retryPendingRelationships(
    @Payload() data: { tenantId: string; provider?: string },
  ) {
    return this.manualSyncService.retryPendingRelationships(
      data.tenantId,
      data.provider || 'shopify',
    );
  }

  /**
   * Force rebuild relationships for ALL synced resources (regardless of syncStage)
   *
   * Unlike retryPendingRelationships which only processes resources with
   * syncStage='relationships_pending', this method processes ALL resources
   * that have been synced (have an externalId).
   *
   * Use when relationships are missing but resources show as 'complete'.
   *
   * Options:
   * - clearFirst: If true, clear reference fields before setting (useful for reordering)
   */
  @MessagePattern(MESSAGE_PATTERNS.MANUAL_SYNC_FORCE_REBUILD_RELATIONSHIPS)
  async forceRebuildRelationships(
    @Payload()
    data: {
      tenantId: string;
      provider?: string;
      resourceType?: string;
      clearFirst?: boolean;
    },
  ) {
    return this.manualSyncService.forceRebuildRelationships(
      data.tenantId,
      data.provider || 'shopify',
      data.resourceType,
      data.clearFirst,
    );
  }
}
