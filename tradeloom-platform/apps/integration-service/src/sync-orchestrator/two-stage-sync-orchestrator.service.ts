import { Injectable, Logger } from '@nestjs/common';
import {
  getErrorMessage,
  PrismaService,
  EventBusService,
  BulkSyncStage,
} from '@app/shared';
import { BulkSyncOperation, Prisma } from '@prisma/client';
import { Stage2QueueService } from './stage2-queue.service';
import { FieldMappingFilterService } from '../sync-engine/field-mapping-filter.service';
import { SourceDataService } from '../source-data/source-data.service';
import type { Provider } from '@app/shared';

export interface BulkSyncProgress {
  operationId: string;
  currentStage: string;
  totalResources: number;
  stage1: {
    status: string;
    completed: number;
    percentage: number;
  };
  stage2: {
    status: string | null;
    completed: number;
    percentage: number;
  };
}

/**
 * Two-Stage Sync Orchestrator Service
 *
 * Coordinates bulk sync operations across two stages:
 * - Stage 1: Create all resources without relationships
 * - Stage 2: Update all resources with relationships
 *
 * This approach handles bidirectional references and eliminates race conditions.
 */
@Injectable()
export class TwoStageSyncOrchestratorService {
  private readonly logger = new Logger(TwoStageSyncOrchestratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBusService: EventBusService,
    private readonly stage2Queue: Stage2QueueService,
    private readonly fieldMappingFilter: FieldMappingFilterService,
    private readonly sourceData: SourceDataService,
  ) {}

  /**
   * Start a two-stage bulk sync operation
   *
   * @param tenantId - Tenant ID
   * @param provider - Provider (e.g., 'shopify')
   * @param resourceType - Resource type ('entity', 'node', 'service')
   * @param options - Optional filters (entityTypeKey, nodeTypeKey, serviceTemplateKey)
   * @returns BulkSyncOperation record
   */
  async startBulkSync(
    tenantId: string,
    provider: Provider,
    resourceType: 'entity' | 'node' | 'service',
    options?: {
      entityTypeKey?: string;
      nodeTypeKey?: string;
      serviceTemplateKey?: string;
    },
  ): Promise<BulkSyncOperation> {
    this.logger.log(
      `Starting two-stage bulk sync for ${resourceType} (tenant: ${tenantId}, provider: ${provider})`,
    );

    // 1. Create operation record
    const operation = await this.prisma.bulkSyncOperation.create({
      data: {
        tenantId,
        provider,
        resourceType,
        currentStage: 'stage1_creation',
        stage1Status: 'in_progress',
        startedAt: new Date(),
      },
    });

    // 2. Fetch all resources based on type
    const resources = await this.fetchResourcesByType(
      tenantId,
      resourceType,
      options,
    );

    // 3. Update operation with total count
    await this.prisma.bulkSyncOperation.update({
      where: { id: operation.id },
      data: { totalResources: resources.length },
    });

    this.logger.log(
      `Found ${resources.length} ${resourceType}(s) to sync in operation ${operation.id}`,
    );

    // Nothing to sync: no job would ever report back, so finish now
    if (resources.length === 0) {
      await this.completeOperation(operation.id);
      return this.prisma.bulkSyncOperation.findUniqueOrThrow({
        where: { id: operation.id },
      });
    }

    // 4. Queue Stage 1 sync events (parallel, any order)
    // Each event will have metadata to track the bulk operation
    let failedToQueue = 0;
    for (const resource of resources) {
      try {
        await this.publishSyncEvent(
          tenantId,
          provider,
          resourceType,
          resource.id,
          operation.id,
          'stage1_creation',
        );
      } catch (error) {
        failedToQueue++;
        this.logger.error(
          `Failed to queue ${resourceType} ${resource.id}: ${getErrorMessage(error)}`,
        );
      }
    }

    this.logger.log(
      `Queued ${resources.length - failedToQueue} of ${resources.length} resources for Stage 1`,
    );
    if (failedToQueue > 0) {
      await this.removeUnqueuedResources(operation.id, failedToQueue);
    }

    return this.prisma.bulkSyncOperation.findUniqueOrThrow({
      where: { id: operation.id },
    });
  }

  // Resources that never reached the queue will never report back: drop them from
  // the total, and start Stage 2 if every queued resource has already finished
  private async removeUnqueuedResources(
    operationId: string,
    count: number,
  ): Promise<void> {
    const operation = await this.prisma.bulkSyncOperation.update({
      where: { id: operationId },
      data: { totalResources: { decrement: count } },
    });
    if (
      operation.currentStage === 'stage1_creation' &&
      operation.stage1Completed >= operation.totalResources
    ) {
      await this.startStage2(operationId);
    }
  }

  /**
   * Called when a resource completes Stage 1
   * Checks if all Stage 1 complete, then triggers Stage 2
   *
   * @param operationId - Bulk sync operation ID
   */
  async onStage1ResourceComplete(operationId: string): Promise<void> {
    const operation = await this.prisma.bulkSyncOperation.findUnique({
      where: { id: operationId },
    });

    if (!operation) {
      this.logger.warn(`Bulk sync operation ${operationId} not found`);
      return;
    }

    // Skip if already past Stage 1
    if (operation.currentStage !== 'stage1_creation') {
      this.logger.debug(
        `Operation ${operationId} already in stage ${operation.currentStage}, skipping Stage 1 completion check`,
      );
      return;
    }

    // Count how many resources completed Stage 1 FOR THIS OPERATION ONLY
    // We track this by filtering on bulkOperationId stored in syncResource metadata
    // Since we don't have bulkOperationId in syncResource, use atomic increment instead
    const newCount = await this.prisma.bulkSyncOperation.update({
      where: { id: operationId },
      data: { stage1Completed: { increment: 1 } },
    });

    this.logger.debug(
      `Stage 1 progress for operation ${operationId}: ${newCount.stage1Completed}/${newCount.totalResources}`,
    );

    // Check if Stage 1 is fully complete
    if (newCount.stage1Completed >= newCount.totalResources) {
      await this.startStage2(operationId);
    }
  }

  /**
   * Start Stage 2 (relationship building) for a bulk operation
   *
   * @param operationId - Bulk sync operation ID
   */
  private async startStage2(operationId: string): Promise<void> {
    // Use atomic update with condition to prevent race conditions
    // Only one concurrent caller will successfully update (the one that finds currentStage='stage1_creation')
    const updateResult = await this.prisma.bulkSyncOperation.updateMany({
      where: {
        id: operationId,
        currentStage: 'stage1_creation', // Only update if still in Stage 1
      },
      data: {
        currentStage: 'stage2_relationships',
        stage1Status: 'completed',
        stage2Status: 'in_progress',
        stage1CompletedAt: new Date(),
      },
    });

    // If no rows were updated, another concurrent call already started Stage 2
    if (updateResult.count === 0) {
      this.logger.debug(
        `Operation ${operationId} already transitioned past Stage 1 (race condition handled)`,
      );
      return;
    }

    this.logger.log(
      `Stage 1 complete for operation ${operationId}. Starting Stage 2...`,
    );

    // Fetch operation for subsequent operations
    const operation = await this.prisma.bulkSyncOperation.findUnique({
      where: { id: operationId },
    });

    if (!operation) {
      this.logger.warn(
        `Bulk sync operation ${operationId} not found after update`,
      );
      return;
    }

    // Check if ANY mapping set (across all targetTypes) has reference fields
    const mappingSets = await this.prisma.mappingSet.findMany({
      where: {
        tenantId: operation.tenantId,
        provider: operation.provider,
        resourceType: operation.resourceType,
        isActive: true,
      },
      include: {
        fieldMappings: true,
      },
    });

    if (mappingSets.length === 0) {
      this.logger.warn(
        `No mapping sets found for ${operation.resourceType}, completing operation`,
      );
      await this.completeOperation(operationId);
      return;
    }

    const hasAnyReferences = mappingSets.some((ms) =>
      this.fieldMappingFilter.hasReferenceFields(ms.fieldMappings),
    );

    if (!hasAnyReferences) {
      this.logger.log(
        `No reference fields in any mapping set for ${operation.resourceType}, completing operation`,
      );
      await this.completeOperation(operationId);
      return;
    }

    // Stage 2 runs as a queued job so a restart cannot lose it
    await this.stage2Queue.enqueue(operation.tenantId, operationId);
  }

  /**
   * Complete a bulk sync operation
   *
   * @param operationId - Bulk sync operation ID
   */
  private async completeOperation(operationId: string): Promise<void> {
    await this.prisma.bulkSyncOperation.update({
      where: { id: operationId },
      data: {
        currentStage: 'complete',
        stage1Status: 'completed',
        stage2Status: 'completed',
        stage1CompletedAt: new Date(),
        stage2CompletedAt: new Date(),
        completedAt: new Date(),
      },
    });

    this.logger.log(`Bulk sync operation ${operationId} completed`);
  }

  /**
   * Get progress for a bulk sync operation
   *
   * @param operationId - Bulk sync operation ID
   * @returns Progress information
   */
  async getProgress(operationId: string): Promise<BulkSyncProgress> {
    const operation = await this.prisma.bulkSyncOperation.findUnique({
      where: { id: operationId },
    });

    if (!operation) {
      throw new Error(`Bulk sync operation ${operationId} not found`);
    }

    return {
      operationId,
      currentStage: operation.currentStage,
      totalResources: operation.totalResources,
      stage1: {
        status: operation.stage1Status,
        completed: operation.stage1Completed,
        percentage:
          operation.totalResources > 0
            ? (operation.stage1Completed / operation.totalResources) * 100
            : 0,
      },
      stage2: {
        status: operation.stage2Status,
        completed: operation.stage2Completed,
        percentage:
          operation.totalResources > 0
            ? (operation.stage2Completed / operation.totalResources) * 100
            : 0,
      },
    };
  }

  /**
   * Fetch resources by type with optional filters
   */
  private async fetchResourcesByType(
    tenantId: string,
    resourceType: 'entity' | 'node' | 'service',
    options?: {
      entityTypeKey?: string;
      nodeTypeKey?: string;
      serviceTemplateKey?: string;
    },
  ): Promise<Array<{ id: string }>> {
    if (resourceType === 'entity') {
      const whereClause: Prisma.EntityWhereInput = { tenantId };
      if (options?.entityTypeKey) {
        const entityType = await this.prisma.entityType.findFirst({
          where: { tenantId, key: options.entityTypeKey },
        });
        if (entityType) {
          whereClause.entityTypeId = entityType.id;
        }
      }
      return this.prisma.entity.findMany({
        where: whereClause,
        select: { id: true },
      });
    } else if (resourceType === 'node') {
      const whereClause: Prisma.NodeWhereInput = { tenantId };
      if (options?.nodeTypeKey) {
        const nodeType = await this.prisma.nodeType.findFirst({
          where: { tenantId, key: options.nodeTypeKey },
        });
        if (nodeType) {
          whereClause.nodeTypeId = nodeType.id;
        }
      }
      return this.prisma.node.findMany({
        where: whereClause,
        select: { id: true },
      });
    } else if (resourceType === 'service') {
      const whereClause: Prisma.ServiceWhereInput = { tenantId };
      if (options?.serviceTemplateKey) {
        const template = await this.prisma.serviceTemplate.findFirst({
          where: { tenantId, key: options.serviceTemplateKey },
        });
        if (template) {
          whereClause.serviceTemplateId = template.id;
        }
      }
      return this.prisma.service.findMany({
        where: whereClause,
        select: { id: true },
      });
    }

    return [];
  }

  /**
   * Publish a sync event with stage metadata
   */
  private async publishSyncEvent(
    tenantId: string,
    provider: Provider,
    resourceType: 'entity' | 'node' | 'service',
    resourceId: string,
    bulkOperationId: string,
    syncStage: BulkSyncStage,
  ): Promise<void> {
    const metadata = { bulkOperationId, syncStage, provider };
    if (resourceType === 'entity') {
      await this.eventBusService.publishEntityEvent({
        tenantId,
        resourceType: 'entity' as const,
        resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: await this.sourceData.entity(tenantId, resourceId),
        metadata,
      });
    } else if (resourceType === 'node') {
      await this.eventBusService.publishNodeEvent({
        tenantId,
        resourceType: 'node' as const,
        resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: await this.sourceData.node(tenantId, resourceId),
        metadata,
      });
    } else {
      await this.eventBusService.publishServiceEvent({
        tenantId,
        resourceType: 'service' as const,
        resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: await this.sourceData.service(tenantId, resourceId),
        metadata,
      });
    }
  }
}
