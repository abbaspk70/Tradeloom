import { Injectable, Logger } from '@nestjs/common';
import {
  nodePathSlugs,
  getErrorMessage,
  getErrorStack,
  PrismaService,
  EventBusService,
  BulkSyncStage,
  EntitySyncEvent,
  NodeSyncEvent,
  ServiceSyncEvent,
} from '@app/shared';
import { BulkSyncOperation, Prisma } from '@prisma/client';
import { RelationshipBuilderService } from '../sync-engine/relationship-builder.service';
import { FieldMappingFilterService } from '../sync-engine/field-mapping-filter.service';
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
    private readonly relationshipBuilder: RelationshipBuilderService,
    private readonly fieldMappingFilter: FieldMappingFilterService,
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

    // Stage 2 runs in the background; a failure is recorded on the operation
    void this.relationshipBuilder
      .buildBulkRelationships(operationId)
      .catch((error) => this.markStage2Failed(operationId, error));
  }

  // The update must be awaited: Prisma queries do not run until they are
  private async markStage2Failed(
    operationId: string,
    error: unknown,
  ): Promise<void> {
    this.logger.error(
      `Stage 2 failed for operation ${operationId}: ${getErrorMessage(error)}`,
      getErrorStack(error),
    );
    try {
      await this.prisma.bulkSyncOperation.update({
        where: { id: operationId },
        data: { stage2Status: 'failed', completedAt: new Date() },
      });
    } catch (updateError) {
      this.logger.error(
        `Could not mark operation ${operationId} as failed: ${getErrorMessage(updateError)}`,
        getErrorStack(updateError),
      );
    }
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
    // Fetch full resource data with relationships
    let data: Record<string, unknown>;

    if (resourceType === 'entity') {
      const entity = await this.prisma.entity.findFirst({
        where: { id: resourceId, tenantId },
        include: {
          entityType: true,
          parent: {
            select: {
              id: true,
              name: true,
              slug: true,
              image: true,
              position: true,
            },
          },
          children: {
            select: {
              id: true,
              name: true,
              slug: true,
              image: true,
              position: true,
            },
            orderBy: { position: 'desc' },
          },
          nodes: {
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
              nodeType: { select: { key: true, label: true } },
              nodeGroup: { select: { name: true, position: true } },
            },
            orderBy: { nodeGroup: { position: 'desc' } },
          },
        },
      });

      if (!entity) throw new Error(`Entity ${resourceId} not found`);

      data = {
        id: entity.id,
        name: entity.name,
        slug: entity.slug,
        image: entity.image,
        metadata: entity.metadata,
        position: entity.position,
        entityTypeId: entity.entityTypeId,
        parentId: entity.parentId,
        entityType: entity.entityType
          ? {
              id: entity.entityType.id,
              key: entity.entityType.key,
              label: entity.entityType.label,
            }
          : null,
        parent: entity.parent || null,
        children: entity.children || [],
        nodes: entity.nodes || [],
      };
    } else if (resourceType === 'node') {
      const node = await this.prisma.node.findFirst({
        where: { id: resourceId, tenantId },
        include: {
          entity: {
            include: {
              entityType: true,
              services: {
                include: {
                  serviceTemplate: true,
                  entityVariant: true,
                },
              },
            },
          },
          nodeGroup: true,
          nodeType: true,
          parent: {
            select: { id: true, name: true, slug: true, position: true },
          },
          children: {
            select: { id: true, name: true, slug: true, position: true },
            orderBy: { position: 'desc' },
          },
        },
      });

      if (!node) throw new Error(`Node ${resourceId} not found`);

      // Sort services by:
      // 1. serviceTemplate.position descending (primary)
      // 2. variant option position from variantSchema.options[variantKey].position descending (secondary)
      const sortedServices = (node.entity?.services || []).sort((a, b) => {
        // Primary sort: serviceTemplate.position
        const templatePosA = a.serviceTemplate?.position ?? 0;
        const templatePosB = b.serviceTemplate?.position ?? 0;
        if (templatePosB !== templatePosA) {
          return templatePosB - templatePosA; // Descending order
        }

        // Secondary sort: variant option position
        const variantPosA = this.getVariantOptionPosition(
          a.variantKey,
          a.serviceTemplate?.variantSchema,
        );
        const variantPosB = this.getVariantOptionPosition(
          b.variantKey,
          b.serviceTemplate?.variantSchema,
        );
        return variantPosB - variantPosA; // Descending order
      });

      // Compute full slug path from root ancestor down to this node
      const pathSlugs = await this.getNodePathSlugs(tenantId, node.id);

      data = {
        id: node.id,
        name: node.name,
        slug: node.slug,
        position: node.position,
        isActive: node.isActive,
        isMenuItem: node.isMenuItem,
        isPrimary: node.isPrimary,
        title: node.title,
        shortDescription: node.shortDescription,
        descriptionHtml: node.descriptionHtml,
        seoTitle: node.seoTitle,
        seoDescription: node.seoDescription,
        imageAltText: node.imageAltText,
        image: node.image,
        parentId: node.parentId,
        nodeTypeId: node.nodeTypeId,
        pathSlugs,
        entity: node.entity
          ? {
              id: node.entity.id,
              name: node.entity.name,
              slug: node.entity.slug,
              image: node.entity.image,
              entityType: node.entity.entityType
                ? {
                    id: node.entity.entityType.id,
                    key: node.entity.entityType.key,
                    label: node.entity.entityType.label,
                  }
                : null,
              services: sortedServices.map((s) => ({
                id: s.id,
                name: s.name,
                slug: s.slug,
                sku: s.sku,
                price: s.price ? Number(s.price) : null,
                currency: s.currency,
                variantKey: s.variantKey,
                image: s.image,
                isActive: s.isActive,
                serviceTemplate: s.serviceTemplate
                  ? {
                      id: s.serviceTemplate.id,
                      key: s.serviceTemplate.key,
                      name: s.serviceTemplate.name,
                    }
                  : null,
                entityVariant: s.entityVariant
                  ? { id: s.entityVariant.id, name: s.entityVariant.name }
                  : null,
              })),
            }
          : null,
        nodeGroup: node.nodeGroup
          ? {
              id: node.nodeGroup.id,
              name: node.nodeGroup.name,
              iconUrl: node.nodeGroup.iconUrl,
            }
          : null,
        nodeType: node.nodeType || null,
        parent: node.parent || null,
        children: node.children || [],
      };
    } else {
      // service
      const service = await this.prisma.service.findFirst({
        where: { id: resourceId, tenantId },
        include: {
          serviceTemplate: true,
          entity: { include: { entityType: true, parent: true } },
          entityVariant: true,
        },
      });

      if (!service) throw new Error(`Service ${resourceId} not found`);

      // Compute variantLabel from variantSchema.options[variantKey]
      const variantLabel = this.getVariantLabel(
        service.variantKey,
        service.serviceTemplate.variantSchema,
      );

      // Fetch related services (same entity + same entityVariant, excluding current)
      const relatedServices = await this.getRelatedServices(
        tenantId,
        service.id,
        service.entityId,
        service.entityVariantId,
      );

      data = {
        id: service.id,
        name: service.name,
        slug: service.slug,
        sku: service.sku,
        variantKey: service.variantKey,
        variantLabel,
        price: service.price ? Number(service.price) : null,
        currency: service.currency,
        seoTitle: service.seoTitle,
        seoDescription: service.seoDescription,
        image: service.image,
        icon: service.icon,
        isActive: service.isActive,
        entity: {
          id: service.entity.id,
          name: service.entity.name,
          slug: service.entity.slug,
          image: service.entity.image,
          entityType: service.entity.entityType
            ? {
                id: service.entity.entityType.id,
                key: service.entity.entityType.key,
                label: service.entity.entityType.label,
              }
            : null,
          parent: service.entity.parent || null,
        },
        entityVariant: service.entityVariant
          ? {
              id: service.entityVariant.id,
              name: service.entityVariant.name,
              slug: service.entityVariant.slug,
            }
          : null,
        serviceTemplate: {
          id: service.serviceTemplate.id,
          key: service.serviceTemplate.key,
          name: service.serviceTemplate.name,
          slug: service.serviceTemplate.slug,
          isPrimary: service.serviceTemplate.isPrimary,
          hasVariants: service.serviceTemplate.hasVariants,
          description: service.serviceTemplate.description,
          variantSchema: service.serviceTemplate.variantSchema,
          ui: service.serviceTemplate.ui,
          metadata: service.serviceTemplate.metadata,
        },
        relatedServices,
      };
    }

    // Publish event with stage metadata
    // data is assembled from Prisma includes above; it matches each event's data shape.
    if (resourceType === 'entity') {
      await this.eventBusService.publishEntityEvent({
        tenantId,
        resourceType: 'entity' as const,
        resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: data as EntitySyncEvent['data'],
        metadata: {
          bulkOperationId,
          syncStage,
          provider,
        },
      });
    } else if (resourceType === 'node') {
      await this.eventBusService.publishNodeEvent({
        tenantId,
        resourceType: 'node' as const,
        resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: data as NodeSyncEvent['data'],
        metadata: {
          bulkOperationId,
          syncStage,
          provider,
        },
      });
    } else if (resourceType === 'service') {
      await this.eventBusService.publishServiceEvent({
        tenantId,
        resourceType: 'service' as const,
        resourceId,
        action: 'updated' as const,
        timestamp: new Date(),
        data: data as ServiceSyncEvent['data'],
        metadata: {
          bulkOperationId,
          syncStage,
          provider,
        },
      });
    }
  }

  // Slugs from the root down to the node, e.g. ["services", "wellness", "massage"]
  private getNodePathSlugs(
    tenantId: string,
    nodeId: string,
  ): Promise<string[]> {
    return nodePathSlugs(nodeId, (id) =>
      this.prisma.node.findFirst({
        where: { id, tenantId },
        select: { slug: true, parentId: true },
      }),
    );
  }

  /**
   * Extract variant label from variantSchema.options using variantKey.
   * Supports both array format: [{ key: "k1", label: "L1" }]
   * and object format: { k1: { label: "L1" } } or { k1: { Label: "L1" } }
   */
  private getVariantLabel(
    variantKey: string | null | undefined,
    variantSchema: unknown,
  ): string {
    if (!variantKey) return '';

    const schema = variantSchema as
      | {
          options?:
            | Array<{ key: string; label?: string }>
            | Record<string, { label?: string; Label?: string }>;
        }
      | null
      | undefined;

    if (!schema?.options) return variantKey;

    // Handle array format: [{ key: "k1", label: "L1" }]
    if (Array.isArray(schema.options)) {
      const option = schema.options.find((opt) => opt.key === variantKey);
      return option?.label || variantKey;
    }

    // Handle object format: { k1: { label: "L1" } } or { k1: { Label: "L1" } }
    if (typeof schema.options === 'object') {
      const option = schema.options[variantKey];
      return option?.label || option?.Label || variantKey;
    }

    return variantKey;
  }

  /**
   * Extract variant option position from variantSchema.options using variantKey.
   * Supports both array format: [{ key: "k1", position: 1 }]
   * and object format: { k1: { position: 1 } }
   */
  private getVariantOptionPosition(
    variantKey: string | null | undefined,
    variantSchema: unknown,
  ): number {
    if (!variantKey) return 0;

    const schema = variantSchema as
      | {
          options?:
            | Array<{ key: string; position?: number }>
            | Record<string, { position?: number }>;
        }
      | null
      | undefined;

    if (!schema?.options) return 0;

    // Handle array format: [{ key: "k1", position: 1 }]
    if (Array.isArray(schema.options)) {
      const option = schema.options.find((opt) => opt.key === variantKey);
      return option?.position ?? 0;
    }

    // Handle object format: { k1: { position: 1 } }
    if (typeof schema.options === 'object') {
      const option = schema.options[variantKey];
      return option?.position ?? 0;
    }

    return 0;
  }

  /**
   * Fetch related services — same entity + same entityVariant, excluding the given service.
   * Sorted by serviceTemplate.position desc, then variant option position desc.
   */
  private async getRelatedServices(
    tenantId: string,
    serviceId: string,
    entityId: string,
    entityVariantId: string | null,
  ) {
    const related = await this.prisma.service.findMany({
      where: {
        tenantId,
        entityId,
        entityVariantId: entityVariantId ?? null,
        id: { not: serviceId },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        variantKey: true,
        price: true,
        currency: true,
        image: true,
        isActive: true,
        serviceTemplate: {
          select: {
            id: true,
            key: true,
            name: true,
            position: true,
            variantSchema: true,
          },
        },
      },
    });

    // Sort by serviceTemplate.position desc, then variant option position desc
    related.sort((a, b) => {
      const templatePosA = a.serviceTemplate?.position ?? 0;
      const templatePosB = b.serviceTemplate?.position ?? 0;
      if (templatePosB !== templatePosA) {
        return templatePosB - templatePosA;
      }
      const variantPosA = this.getVariantOptionPosition(
        a.variantKey,
        a.serviceTemplate?.variantSchema,
      );
      const variantPosB = this.getVariantOptionPosition(
        b.variantKey,
        b.serviceTemplate?.variantSchema,
      );
      return variantPosB - variantPosA;
    });

    return related.map((s) => ({
      ...s,
      price: s.price ? Number(s.price) : null,
    }));
  }
}
