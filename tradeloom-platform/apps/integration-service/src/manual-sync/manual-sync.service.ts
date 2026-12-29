import type { SyncableResourceType } from '@app/shared';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventBusService, PrismaService, apiError } from '@app/shared';
import { TwoStageSyncOrchestratorService } from '../sync-engine/orchestrator/two-stage-sync-orchestrator.service';
import { RelationshipRetryService } from '../sync-engine/relationship-retry.service';
import { SourceDataService } from '../source-data/source-data.service';
import type {
  Provider,
  BulkSyncResult,
  ManualSyncResult,
  RelationshipRebuildResult,
  RelationshipRetryResult,
} from '@app/shared';

/**
 * ManualSyncService
 *
 * Service for manually triggering sync events for resources.
 * Used for initial data migration, re-syncing after issues, or testing integrations.
 */
@Injectable()
export class ManualSyncService {
  private readonly logger = new Logger(ManualSyncService.name);

  constructor(
    private readonly sourceData: SourceDataService,
    private readonly eventBusService: EventBusService,
    private readonly twoStageSyncOrchestrator: TwoStageSyncOrchestratorService,
    private readonly relationshipRetry: RelationshipRetryService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Trigger sync for a single entity
   */
  async syncEntity(
    tenantId: string,
    entityId: string,
  ): Promise<ManualSyncResult> {
    const data = await this.sourceData.entity(tenantId, entityId);
    await this.eventBusService.publishEntityEvent({
      tenantId,
      resourceType: 'entity',
      resourceId: data.id,
      action: 'updated',
      timestamp: new Date(),
      data,
    });

    this.logger.log(`Manual sync triggered for entity ${entityId}`);
    return {
      success: true,
      message: `Sync event published for entity ${data.name}`,
    };
  }

  /**
   * Trigger sync for a single node
   */
  async syncNode(tenantId: string, nodeId: string): Promise<ManualSyncResult> {
    const data = await this.sourceData.node(tenantId, nodeId);
    await this.eventBusService.publishNodeEvent({
      tenantId,
      resourceType: 'node',
      resourceId: data.id,
      action: 'updated',
      timestamp: new Date(),
      data,
    });

    this.logger.log(`Manual sync triggered for node ${nodeId}`);
    return {
      success: true,
      message: `Sync event published for node ${data.name}`,
    };
  }

  /**
   * Trigger sync for a single location
   */
  async syncLocation(
    tenantId: string,
    locationId: string,
  ): Promise<ManualSyncResult> {
    const data = await this.sourceData.location(tenantId, locationId);
    await this.eventBusService.publishLocationEvent({
      tenantId,
      resourceType: 'location',
      resourceId: data.id,
      action: 'updated',
      timestamp: new Date(),
      data,
    });

    this.logger.log(`Manual sync triggered for location ${locationId}`);
    return {
      success: true,
      message: `Sync event published for location ${data.name}`,
    };
  }

  /**
   * Sync one device's trade-in entry. Queued without data: the job loads it when it
   * runs, and removes the entry of a device left without base prices.
   */
  async syncTradeIn(
    tenantId: string,
    entityId: string,
  ): Promise<ManualSyncResult> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
      select: { id: true, name: true },
    });
    if (!entity) throw new NotFoundException(apiError('entityNotFound'));
    await this.eventBusService.publishTradeInEvent({
      tenantId,
      resourceType: 'trade_in',
      resourceId: entity.id,
      action: 'updated',
      timestamp: new Date(),
      data: null,
    });

    this.logger.log(`Manual sync triggered for trade-in ${entityId}`);
    return {
      success: true,
      message: `Sync event published for the trade-in entry of ${entity.name}`,
    };
  }

  /**
   * Trigger sync for a single service
   */
  async syncService(
    tenantId: string,
    serviceId: string,
  ): Promise<ManualSyncResult> {
    const data = await this.sourceData.service(tenantId, serviceId);
    await this.eventBusService.publishServiceEvent({
      tenantId,
      resourceType: 'service',
      resourceId: data.id,
      action: 'updated',
      timestamp: new Date(),
      data,
    });

    this.logger.log(`Manual sync triggered for service ${serviceId}`);
    return {
      success: true,
      message: `Sync event published for service ${data.name}`,
    };
  }

  /**
   * Trigger sync for all resources of a specific type
   * Now uses two-stage sync approach for better handling of relationships
   */
  async syncAllByType(
    tenantId: string,
    resourceType: SyncableResourceType,
    options?: {
      entityTypeKey?: string;
      nodeTypeKey?: string;
      serviceTemplateKey?: string;
    },
  ): Promise<BulkSyncResult> {
    // Use two-stage sync orchestrator for bulk operations
    // This handles relationships properly by creating all resources first,
    // then updating with relationships (handles bidirectional references)
    const operation = await this.twoStageSyncOrchestrator.startBulkSync(
      tenantId,
      'shopify', // Currently only Shopify is supported
      resourceType,
      options,
    );

    return {
      success: true,
      message: `Two-stage bulk sync started for ${operation.totalResources} ${resourceType}(s)`,
      count: operation.totalResources,
      operationId: operation.id,
    };
  }

  /**
   * Retry building relationships for all resources that have pending relationships
   *
   * Use this after syncing multiple resource types to resolve cross-resource references.
   * For example: after syncing entities, then nodes, then services - call this to
   * resolve entity→node, node→service, and other cross-resource relationships.
   *
   * @param tenantId - Tenant ID
   * @param provider - Provider (e.g., 'shopify')
   * @returns Summary of retry results
   */
  async retryPendingRelationships(
    tenantId: string,
    provider: Provider = 'shopify',
  ): Promise<RelationshipRetryResult> {
    this.logger.log(
      `Manually retrying pending relationships for tenant ${tenantId}, provider ${provider}`,
    );

    const result = await this.relationshipRetry.retryAllPendingRelationships(
      tenantId,
      provider,
    );

    return {
      success: result.failed === 0,
      message:
        result.total === 0
          ? 'No pending relationships to retry'
          : `Retried ${result.total} resources: ${result.succeeded} succeeded, ${result.stillPending} still pending, ${result.failed} failed`,
      ...result,
    };
  }

  /**
   * Force rebuild relationships for ALL synced resources (regardless of syncStage)
   *
   * Unlike retryPendingRelationships which only processes resources with
   * syncStage='relationships_pending', this method processes ALL resources
   * that have been synced (have an externalId).
   *
   * Use this when:
   * - Relationships are missing but resources show as 'complete'
   * - Debugging relationship issues
   * - After manually correcting field mappings
   *
   * @param tenantId - Tenant ID
   * @param provider - Provider (e.g., 'shopify')
   * @param resourceType - Optional: filter by resource type ('entity', 'node', 'service')
   * @param clearFirst - If true, clear reference fields before setting them (useful for reordering)
   * @returns Summary of rebuild results
   */
  async forceRebuildRelationships(
    tenantId: string,
    provider: Provider = 'shopify',
    resourceType?: string,
    clearFirst?: boolean,
  ): Promise<RelationshipRebuildResult> {
    this.logger.log(
      `Force rebuilding ALL relationships for tenant ${tenantId}, provider ${provider}${resourceType ? `, type ${resourceType}` : ''}${clearFirst ? ' (clearing first)' : ''}`,
    );

    const result = await this.relationshipRetry.forceRebuildAllRelationships(
      tenantId,
      provider,
      resourceType,
      clearFirst,
    );

    return {
      success: result.failed === 0,
      message:
        result.total === 0
          ? 'No synced resources found to rebuild relationships'
          : `Force rebuilt ${result.total} resources: ${result.succeeded} succeeded, ${result.stillPending} still pending, ${result.failed} failed, ${result.skipped} skipped`,
      ...result,
    };
  }
}
