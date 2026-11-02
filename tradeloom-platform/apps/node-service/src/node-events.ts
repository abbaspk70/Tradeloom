import { Injectable, Logger } from '@nestjs/common';
import { Node, NodeGroup, Prisma } from '@prisma/client';
import {
  compareServicesForSync,
  currentPrice,
  deviceRepairsJsonLd,
  entityAttributesArgs,
  EventBusService,
  nodePathSlugs,
  PrismaService,
  repairPriceSummary,
  toEntityAttributes,
} from '@app/shared';
import type { NodeSnapshot } from '@app/shared';

// Relations loaded for nodes before emitting sync events
export const nodeEventInclude = {
  entity: {
    include: {
      entityType: true,
      attributeValues: entityAttributesArgs,
      services: {
        include: {
          serviceTemplate: true,
          serviceOption: true,
          entityVariant: true,
        },
      },
    },
  },
  nodeGroup: true,
  parent: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.NodeInclude;

// Event emission only reads id/name/iconUrl from nodeGroup, so callers may select just those
export type NodeWithEventRelations = Omit<
  Prisma.NodeGetPayload<{ include: typeof nodeEventInclude }>,
  'nodeGroup'
> & {
  nodeGroup: Pick<NodeGroup, 'id' | 'name' | 'iconUrl'> | null;
};

/**
 * Builds and publishes node sync events: the data integration-service syncs a node
 * with (keep it in step with its SourceDataService). The node service calls it after
 * a write commits.
 */
@Injectable()
export class NodeEvents {
  private readonly logger = new Logger(NodeEvents.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  /**
   * Emit events for bulk imported nodes (async, non-blocking)
   * Skips nodes with pending image uploads - they will emit events after image upload
   */
  async publishBulk(
    tenantId: string,
    createdNodes: Node[],
    updatedNodes: Node[],
    previousById: Map<string, NodeSnapshot>,
    skipNodeIds: Set<string> = new Set(),
  ): Promise<void> {
    // Fetch full node data with relations for all created/updated nodes
    // Exclude nodes with pending image uploads
    const allNodeIds = [
      ...createdNodes.map((n) => n.id),
      ...updatedNodes.map((n) => n.id),
    ].filter((id) => !skipNodeIds.has(id));

    if (allNodeIds.length === 0) return;

    const nodesWithRelations = await this.prisma.node.findMany({
      where: { tenantId, id: { in: allNodeIds } },
      include: nodeEventInclude,
    });

    const createdNodeIds = new Set(createdNodes.map((n) => n.id));

    for (const node of nodesWithRelations) {
      const action = createdNodeIds.has(node.id) ? 'created' : 'updated';
      await this.publish(
        tenantId,
        node,
        action,
        previousById.get(node.id),
      ).catch((err) => {
        this.logger.warn(
          `Failed to emit bulk ${action} event for node ${node.id}`,
          err,
        );
      });
    }
  }

  /**
   * Helper method to emit node sync events. Related nodes, parents and the entity
   * that list this node are re-synced by integration-service (dependent sync).
   */
  async publish(
    tenantId: string,
    node: NodeWithEventRelations,
    action: 'created' | 'updated',
    // The node before an update, so integration-service can tell what changed
    previous?: NodeSnapshot,
  ): Promise<void> {
    try {
      await this.publishOne(tenantId, node, action, previous);
    } catch (error) {
      this.logger.error(
        `Failed to emit node ${action} event for ${node.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }

  private async publishOne(
    tenantId: string,
    node: NodeWithEventRelations,
    action: 'created' | 'updated',
    previous: NodeSnapshot | undefined,
  ): Promise<void> {
    // Fetch nodeType if nodeTypeId exists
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

    // Fetch children for this node
    const children = await this.prisma.node.findMany({
      where: { tenantId, parentId: node.id },
      select: { id: true, name: true, slug: true, position: true },
      orderBy: { position: 'desc' },
    });

    // Fetch related nodes (nodes with same entityId and nodeGroupId, excluding current node)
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

    // Compute full slug path from root ancestor to current node
    const pathSlugs = await this.getNodePathSlugs(tenantId, node.id);

    // Same order as integration-service's SourceDataService
    const services = [...(node.entity?.services ?? [])]
      .sort(compareServicesForSync)
      .map((s) => ({
        id: s.id,
        name: s.name,
        slug: s.slug,
        sku: s.sku,
        price: currentPrice(s).price,
        currency: s.currency,
        variantKey: s.serviceOption.key,
        image: s.image,
        isActive: s.isActive,
        serviceTemplate: s.serviceTemplate
          ? {
              id: s.serviceTemplate.id,
              key: s.serviceTemplate.key,
              name: s.serviceTemplate.name,
              position: s.serviceTemplate.position,
            }
          : null,
        entityVariant: s.entityVariant
          ? { id: s.entityVariant.id, name: s.entityVariant.name }
          : null,
      }));

    await this.eventBus.publishNodeEvent({
      tenantId,
      resourceType: 'node',
      resourceId: node.id,
      action,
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
        createdAt: node.createdAt.toISOString(),
        updatedAt: node.updatedAt.toISOString(),
        pathSlugs,
        entity: node.entity
          ? {
              id: node.entity.id,
              name: node.entity.name,
              slug: node.entity.slug,
              image: node.entity.image,
              attributes: toEntityAttributes(node.entity.attributeValues),
              entityType: node.entity.entityType
                ? {
                    id: node.entity.entityType.id,
                    key: node.entity.entityType.key,
                    label: node.entity.entityType.label,
                  }
                : null,
              services,
            }
          : null,
        // A device's repair-price page: "från" price, count and structured data
        ...repairPriceSummary(services),
        jsonLd: deviceRepairsJsonLd(node.title || node.name, services),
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
      previous,
    });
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
}
