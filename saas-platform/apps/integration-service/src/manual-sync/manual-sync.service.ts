import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { getErrorMessage, PrismaService, EventBusService } from '@app/shared';
import { TwoStageSyncOrchestratorService } from '../sync-orchestrator/two-stage-sync-orchestrator.service';
import { RelationshipBuilderService } from '../sync-engine/relationship-builder.service';
import { BulkSyncOperation, Prisma } from '@prisma/client';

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
    private readonly prisma: PrismaService,
    private readonly eventBusService: EventBusService,
    private readonly twoStageSyncOrchestrator: TwoStageSyncOrchestratorService,
    private readonly relationshipBuilder: RelationshipBuilderService,
  ) {}

  /**
   * Trigger sync for a single entity
   */
  async syncEntity(
    tenantId: string,
    entityId: string,
  ): Promise<{ success: boolean; message: string }> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
      include: {
        entityType: true,
        parent: { select: { id: true, name: true, slug: true, image: true } },
      },
    });

    if (!entity) {
      throw new NotFoundException(`Entity ${entityId} not found`);
    }

    // Fetch children (ordered by position descending for correct Shopify array order)
    const children = await this.prisma.entity.findMany({
      where: { tenantId, parentId: entity.id },
      select: { id: true, name: true, slug: true, image: true, position: true },
      orderBy: { position: 'desc' },
    });

    // Fetch nodes linked to this entity (ordered by nodeGroup.position descending for correct Shopify array order)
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
        nodeType: { select: { key: true, label: true } },
        nodeGroup: { select: { name: true, iconUrl: true, position: true } },
      },
      orderBy: { nodeGroup: { position: 'desc' } },
    });

    await this.eventBusService.publishEntityEvent({
      tenantId,
      resourceType: 'entity',
      resourceId: entity.id,
      action: 'updated',
      timestamp: new Date(),
      data: {
        id: entity.id,
        name: entity.name,
        slug: entity.slug,
        image: entity.image,
        metadata: entity.metadata as Record<string, unknown> | null,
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
        children: children.length > 0 ? children : [],
        nodes: nodes.length > 0 ? nodes : [],
      },
    });

    this.logger.log(`Manual sync triggered for entity ${entityId}`);
    return {
      success: true,
      message: `Sync event published for entity ${entity.name}`,
    };
  }

  /**
   * Trigger sync for a single node
   */
  async syncNode(
    tenantId: string,
    nodeId: string,
  ): Promise<{ success: boolean; message: string }> {
    const node = await this.prisma.node.findFirst({
      where: { id: nodeId, tenantId },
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
        parent: { select: { id: true, name: true, slug: true } },
      },
    });

    if (!node) {
      throw new NotFoundException(`Node ${nodeId} not found`);
    }

    // Fetch nodeType
    let nodeType: {
      id: string;
      key: string;
      label: string;
      description: string | null;
    } | null = null;
    if (node.nodeTypeId) {
      nodeType = await this.prisma.nodeType.findFirst({
        where: { id: node.nodeTypeId, tenantId },
        select: { id: true, key: true, label: true, description: true },
      });
    }

    // Fetch children (ordered by position descending for correct Shopify array order)
    const children = await this.prisma.node.findMany({
      where: { tenantId, parentId: node.id },
      select: { id: true, name: true, slug: true, position: true },
      orderBy: { position: 'desc' },
    });

    // Fetch related nodes (nodes with same entityId and nodeGroupId, excluding current node)
    // Ordered by position descending for correct Shopify array order
    let relatedNodes: {
      id: string;
      name: string;
      slug: string;
      title: string | null;
      shortDescription: string | null;
      descriptionHtml: string | null;
      image: string | null;
      isActive: boolean;
      isPrimary: boolean;
      position: number;
      nodeType: { key: string; label: string } | null;
    }[] = [];
    if (node.entityId && node.nodeGroupId) {
      relatedNodes = await this.prisma.node.findMany({
        where: {
          tenantId,
          entityId: node.entityId,
          nodeGroupId: node.nodeGroupId,
          id: { not: node.id }, // Exclude current node
        },
        select: {
          id: true,
          name: true,
          slug: true,
          title: true,
          shortDescription: true,
          descriptionHtml: true,
          image: true,
          isActive: true,
          isPrimary: true,
          position: true,
          nodeType: { select: { key: true, label: true } },
        },
        orderBy: { position: 'desc' },
      });
    }

    // Compute full slug path from root ancestor down to this node
    const pathSlugs = await this.getNodePathSlugs(tenantId, node.id);

    await this.eventBusService.publishNodeEvent({
      tenantId,
      resourceType: 'node',
      resourceId: node.id,
      action: 'updated',
      timestamp: new Date(),
      data: {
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
              services: (node.entity.services || []).map((s) => ({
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
        nodeType: nodeType || null,
        parent: node.parent || null,
        children: children.length > 0 ? children : [],
        relatedNodes: relatedNodes.length > 0 ? relatedNodes : [],
      },
    });

    this.logger.log(`Manual sync triggered for node ${nodeId}`);
    return {
      success: true,
      message: `Sync event published for node ${node.name}`,
    };
  }

  /**
   * Trigger sync for a single service
   */
  async syncService(
    tenantId: string,
    serviceId: string,
  ): Promise<{ success: boolean; message: string }> {
    const service = await this.prisma.service.findFirst({
      where: { id: serviceId, tenantId },
      include: {
        serviceTemplate: true,
        entity: {
          include: {
            entityType: true,
            parent: {
              select: { id: true, name: true, slug: true, image: true },
            },
          },
        },
        entityVariant: true,
      },
    });

    if (!service) {
      throw new NotFoundException(`Service ${serviceId} not found`);
    }

    if (!service.serviceTemplate) {
      throw new NotFoundException(
        `Service ${serviceId} has no service template`,
      );
    }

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

    await this.eventBusService.publishServiceEvent({
      tenantId,
      resourceType: 'service',
      resourceId: service.id,
      action: 'updated',
      timestamp: new Date(),
      data: {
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
          description: service.serviceTemplate.description as
            Record<string, unknown> | undefined,
          variantSchema: service.serviceTemplate.variantSchema as
            Record<string, unknown> | null | undefined,
          ui: service.serviceTemplate.ui as Record<string, unknown> | undefined,
          metadata: service.serviceTemplate.metadata as
            Record<string, unknown> | undefined,
        },
        relatedServices,
      },
    });

    this.logger.log(`Manual sync triggered for service ${serviceId}`);
    return {
      success: true,
      message: `Sync event published for service ${service.name}`,
    };
  }

  /**
   * Trigger sync for all resources of a specific type
   * Now uses two-stage sync approach for better handling of relationships
   */
  async syncAllByType(
    tenantId: string,
    resourceType: 'entity' | 'node' | 'service',
    options?: {
      entityTypeKey?: string;
      nodeTypeKey?: string;
      serviceTemplateKey?: string;
    },
  ): Promise<{
    success: boolean;
    message: string;
    count: number;
    operationId: string;
  }> {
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
   * Get progress for a bulk sync operation
   */
  async getBulkSyncProgress(operationId: string) {
    return this.twoStageSyncOrchestrator.getProgress(operationId);
  }

  /**
   * Get all bulk sync operations for a tenant
   */
  async getBulkSyncOperations(
    tenantId: string,
    provider?: string,
  ): Promise<BulkSyncOperation[]> {
    const where: Prisma.BulkSyncOperationWhereInput = { tenantId };
    if (provider) {
      where.provider = provider;
    }

    return this.prisma.bulkSyncOperation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50, // Limit to recent 50 operations
    });
  }

  private async syncAllEntities(
    tenantId: string,
    entityTypeKey?: string,
  ): Promise<number> {
    const whereClause: Prisma.EntityWhereInput = { tenantId };
    if (entityTypeKey) {
      const entityType = await this.prisma.entityType.findFirst({
        where: { tenantId, key: entityTypeKey },
      });
      if (entityType) whereClause.entityTypeId = entityType.id;
    }

    const entities = await this.prisma.entity.findMany({
      where: whereClause,
      select: { id: true },
    });
    for (const entity of entities) {
      await this.syncEntity(tenantId, entity.id).catch((err) => {
        this.logger.warn(
          `Failed to sync entity ${entity.id}: ${getErrorMessage(err)}`,
        );
      });
    }
    return entities.length;
  }

  private async syncAllNodes(
    tenantId: string,
    nodeTypeKey?: string,
  ): Promise<number> {
    const whereClause: Prisma.NodeWhereInput = { tenantId };
    if (nodeTypeKey) {
      const nodeType = await this.prisma.nodeType.findFirst({
        where: { tenantId, key: nodeTypeKey },
      });
      if (nodeType) whereClause.nodeTypeId = nodeType.id;
    }

    const nodes = await this.prisma.node.findMany({
      where: whereClause,
      select: { id: true },
    });
    for (const node of nodes) {
      await this.syncNode(tenantId, node.id).catch((err) => {
        this.logger.warn(
          `Failed to sync node ${node.id}: ${getErrorMessage(err)}`,
        );
      });
    }
    return nodes.length;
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
   * Walk up the node ancestor chain and return slugs from root to current node.
   * Example: ["services", "wellness", "massage"]
   */
  private async getNodePathSlugs(
    tenantId: string,
    nodeId: string,
  ): Promise<string[]> {
    const slugs: string[] = [];
    let currentId: string | null = nodeId;

    this.logger.debug(
      `[getNodePathSlugs] Starting for nodeId=${nodeId}, tenantId=${tenantId}`,
    );

    while (currentId) {
      const node = await this.prisma.node.findFirst({
        where: { id: currentId, tenantId },
        select: { slug: true, parentId: true },
      });
      if (!node) {
        this.logger.warn(
          `[getNodePathSlugs] Node not found: id=${currentId}, tenantId=${tenantId}`,
        );
        break;
      }
      this.logger.debug(
        `[getNodePathSlugs] Found node: slug=${node.slug}, parentId=${node.parentId}`,
      );
      slugs.unshift(node.slug);
      currentId = node.parentId;
    }

    this.logger.debug(`[getNodePathSlugs] Result: ${JSON.stringify(slugs)}`);
    return slugs;
  }

  private async syncAllServices(
    tenantId: string,
    serviceTemplateKey?: string,
  ): Promise<number> {
    const whereClause: Prisma.ServiceWhereInput = { tenantId };
    if (serviceTemplateKey) {
      const template = await this.prisma.serviceTemplate.findFirst({
        where: { tenantId, key: serviceTemplateKey },
      });
      if (template) whereClause.serviceTemplateId = template.id;
    }

    const services = await this.prisma.service.findMany({
      where: whereClause,
      select: { id: true },
    });
    for (const service of services) {
      await this.syncService(tenantId, service.id).catch((err) => {
        this.logger.warn(
          `Failed to sync service ${service.id}: ${getErrorMessage(err)}`,
        );
      });
    }
    return services.length;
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
    provider: string = 'shopify',
  ): Promise<{
    success: boolean;
    message: string;
    total: number;
    succeeded: number;
    stillPending: number;
    failed: number;
  }> {
    this.logger.log(
      `Manually retrying pending relationships for tenant ${tenantId}, provider ${provider}`,
    );

    const result = await this.relationshipBuilder.retryAllPendingRelationships(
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
    provider: string = 'shopify',
    resourceType?: string,
    clearFirst?: boolean,
  ): Promise<{
    success: boolean;
    message: string;
    total: number;
    succeeded: number;
    stillPending: number;
    failed: number;
    skipped: number;
  }> {
    this.logger.log(
      `Force rebuilding ALL relationships for tenant ${tenantId}, provider ${provider}${resourceType ? `, type ${resourceType}` : ''}${clearFirst ? ' (clearing first)' : ''}`,
    );

    const result = await this.relationshipBuilder.forceRebuildAllRelationships(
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

  /**
   * Extract variant option position from variantSchema.options using variantKey.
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

    if (Array.isArray(schema.options)) {
      const option = schema.options.find((opt) => opt.key === variantKey);
      return option?.position ?? 0;
    }

    if (typeof schema.options === 'object') {
      const option = schema.options[variantKey];
      return option?.position ?? 0;
    }

    return 0;
  }
}
