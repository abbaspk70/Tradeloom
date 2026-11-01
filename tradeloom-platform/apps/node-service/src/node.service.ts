import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout, catchError } from 'rxjs';
import { of } from 'rxjs';
import {
  EventBusService,
  MESSAGE_PATTERNS,
  PrismaService,
  SERVICES,
  getErrorMessage,
  toSlug,
  capped,
  MAX_LIST_RESULTS,
  message$,
  toNodeSnapshot,
  nodeSnapshotSelect,
  confirmDelete,
  descendantIds,
  NO_DELETE_IMPACT,
} from '@app/shared';
import type {
  CreateNodeDto,
  DeleteImpact,
  ImageUploadJob,
  ReorderNodesDto,
  UpdateNodeDto,
} from '@app/shared';
import { Node } from '@prisma/client';
import { NodeEvents, nodeEventInclude } from './node-events';

type NodeTreeNode = Node & { children: NodeTreeNode[] };

@Injectable()
export class NodeService {
  private readonly logger = new Logger(NodeService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
    private readonly eventBusService: EventBusService,
    private readonly events: NodeEvents,
  ) {}

  /**
   * Upload image from URL to Cloudinary if it's an external URL
   * @param imageUrl - The source URL of the image
   * @param tenantId - Tenant ID for multi-tenancy isolation
   * @param slug - Optional slug to use as the image name in Cloudinary
   */
  private async uploadImageIfNeeded(
    imageUrl: string | null | undefined,
    tenantId: string,
    slug?: string,
  ): Promise<string | null> {
    if (!imageUrl || imageUrl.trim() === '') {
      return null;
    }

    // If it's already a Cloudinary URL, don't re-upload
    if (
      imageUrl.includes('cloudinary.com') ||
      imageUrl.includes('res.cloudinary')
    ) {
      return imageUrl;
    }

    try {
      const result = await firstValueFrom(
        message$(this.imageClient, MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL, {
          sourceUrl: imageUrl,
          folder: 'nodes',
          publicId: slug, // Use slug as the image name if provided
          tenantId, // Include tenant ID for isolation
        }).pipe(
          timeout(30000), // 30 second timeout for image upload
          catchError((err) => {
            this.logger.warn(
              `Failed to upload image from URL: ${imageUrl}`,
              err,
            );
            throw err;
          }),
        ),
      );
      return result.url;
    } catch (error) {
      this.logger.warn(
        `Could not upload image from URL: ${imageUrl}, using original URL: ${getErrorMessage(error)}`,
      );
      return imageUrl; // Fall back to original URL if upload fails
    }
  }

  /**
   * Queue image upload for async processing (non-blocking)
   * The image will be uploaded in the background and the node will be updated when complete
   */
  queueImageUpload(
    imageUrl: string | null | undefined,
    tenantId: string,
    nodeId: string,
    slug: string,
  ): void {
    if (!imageUrl || imageUrl.trim() === '') {
      return;
    }

    // If it's already a Cloudinary URL, don't re-upload
    if (
      imageUrl.includes('cloudinary.com') ||
      imageUrl.includes('res.cloudinary')
    ) {
      return;
    }

    const job: ImageUploadJob = {
      tenantId,
      resourceType: 'node',
      resourceId: nodeId,
      sourceUrl: imageUrl,
      folder: 'nodes',
      publicId: slug,
    };

    // Queue the image upload (fire and forget; errors are logged)
    void firstValueFrom(
      message$(this.imageClient, MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD, job).pipe(
        timeout(5000),
        catchError((err) => {
          this.logger.warn(
            `Failed to queue image upload for node ${nodeId}: ${getErrorMessage(err)}`,
          );
          return of(null);
        }),
      ),
    ).catch((err) => {
      this.logger.warn(
        `Failed to queue image upload for node ${nodeId}: ${getErrorMessage(err)}`,
      );
    });
  }

  // Generate slug from name using Swedish transliteration

  // Get next position for siblings
  async getNextPosition(
    tenantId: string,
    parentId: string | null,
  ): Promise<number> {
    const maxNode = await this.prisma.node.findFirst({
      where: { tenantId, parentId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (maxNode?.position ?? -1) + 1;
  }

  async create(tenantId: string, dto: CreateNodeDto): Promise<Node> {
    const slug = dto.slug || toSlug(dto.name);

    // Check if slug already exists for this tenant
    const existingNode = await this.prisma.node.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });

    if (existingNode) {
      throw new ConflictException(`Node with slug '${slug}' already exists`);
    }

    // Validate parentId if provided
    if (dto.parentId) {
      const parent = await this.prisma.node.findFirst({
        where: { id: dto.parentId, tenantId },
      });
      if (!parent) {
        throw new NotFoundException('Parent node not found');
      }
    }

    // Validate entityId if provided
    if (dto.entityId) {
      const entity = await this.prisma.entity.findFirst({
        where: { id: dto.entityId, tenantId },
      });
      if (!entity) {
        throw new NotFoundException('Entity not found');
      }
    }

    // Validate nodeGroupId if provided
    if (dto.nodeGroupId) {
      const group = await this.prisma.nodeGroup.findFirst({
        where: { id: dto.nodeGroupId, tenantId },
      });
      if (!group) {
        throw new NotFoundException('NodeGroup not found');
      }
    }

    // Validate nodeTypeId if provided
    if (dto.nodeTypeId) {
      const nodeType = await this.prisma.nodeType.findFirst({
        where: { id: dto.nodeTypeId, tenantId },
      });
      if (!nodeType) {
        throw new NotFoundException('NodeType not found');
      }
    }

    const position =
      dto.position ??
      (await this.getNextPosition(tenantId, dto.parentId || null));

    const node = await this.prisma.node.create({
      data: {
        name: dto.name,
        slug,
        position,
        isActive: dto.isActive ?? true,
        isMenuItem: dto.isMenuItem ?? false,
        isPrimary: dto.isPrimary ?? false,
        entityId: dto.entityId || null,
        nodeGroupId: dto.nodeGroupId || null,
        nodeTypeId: dto.nodeTypeId || null,
        parentId: dto.parentId || null,
        title: dto.title || null,
        shortDescription: dto.shortDescription || null,
        descriptionHtml: dto.descriptionHtml || null,
        seoTitle: dto.seoTitle || null,
        seoDescription: dto.seoDescription || null,
        imageAltText: dto.imageAltText || null,
        image: dto.image || null,
        tenantId,
      },
      include: nodeEventInclude,
    });

    // Emit sync event
    await this.events.publish(tenantId, node, 'created');

    return node;
  }

  async findAll(tenantId: string): Promise<Node[]> {
    return capped(
      await this.prisma.node.findMany({
        where: { tenantId },
        orderBy: [{ parentId: 'asc' }, { position: 'desc' }],
        take: MAX_LIST_RESULTS,
      }),
      'node.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<Node> {
    const node = await this.prisma.node.findFirst({
      where: { id, tenantId },
    });

    if (!node) {
      throw new NotFoundException('Node not found');
    }

    return node;
  }

  async findBySlug(tenantId: string, slug: string): Promise<Node> {
    const node = await this.prisma.node.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });

    if (!node) {
      throw new NotFoundException('Node not found');
    }

    return node;
  }

  async findChildren(
    tenantId: string,
    parentId: string | null,
  ): Promise<Node[]> {
    return capped(
      await this.prisma.node.findMany({
        where: { tenantId, parentId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'node.findChildren',
    );
  }

  async findByEntity(tenantId: string, entityId: string): Promise<Node[]> {
    return capped(
      await this.prisma.node.findMany({
        where: { tenantId, entityId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'node.findByEntity',
    );
  }

  async findByNodeGroup(
    tenantId: string,
    nodeGroupId: string,
  ): Promise<Node[]> {
    return capped(
      await this.prisma.node.findMany({
        where: { tenantId, nodeGroupId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'node.findByNodeGroup',
    );
  }

  // Find related nodes (same nodeGroupId and entityId)
  async findRelated(tenantId: string, nodeId: string): Promise<Node[]> {
    const node = await this.findOne(tenantId, nodeId);

    if (!node.nodeGroupId || !node.entityId) {
      return [];
    }

    const related = await this.prisma.node.findMany({
      where: {
        tenantId,
        nodeGroupId: node.nodeGroupId,
        entityId: node.entityId,
        id: { not: nodeId }, // Exclude the node itself
      },
      orderBy: { position: 'desc' },
    });

    return related;
  }

  async findTree(tenantId: string, rootId?: string): Promise<NodeTreeNode[]> {
    // Get all nodes for the tenant
    const nodes = await this.prisma.node.findMany({
      where: { tenantId },
      orderBy: { position: 'desc' },
    });

    // Build tree structure
    const nodeMap = new Map<string, NodeTreeNode>();
    const roots: NodeTreeNode[] = [];

    // Initialize all nodes
    for (const node of nodes) {
      nodeMap.set(node.id, {
        ...node,
        children: [],
      });
    }

    // Build hierarchy
    for (const node of nodes) {
      const treeNode = nodeMap.get(node.id)!;
      if (node.parentId && nodeMap.has(node.parentId)) {
        nodeMap.get(node.parentId)!.children.push(treeNode);
      } else if (!node.parentId) {
        roots.push(treeNode);
      }
    }

    // If rootId specified, return only that subtree
    if (rootId) {
      const rootNode = nodeMap.get(rootId);
      return rootNode ? [rootNode] : [];
    }

    return roots;
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateNodeDto,
  ): Promise<Node> {
    const existingNode = await this.findOne(tenantId, id);

    // Check slug uniqueness if changing
    if (dto.slug && dto.slug !== existingNode.slug) {
      const existing = await this.prisma.node.findUnique({
        where: { tenantId_slug: { tenantId, slug: dto.slug } },
      });
      if (existing) {
        throw new ConflictException(
          `Node with slug '${dto.slug}' already exists`,
        );
      }
    }

    // Validate new parentId if provided
    if (dto.parentId !== undefined && dto.parentId !== existingNode.parentId) {
      if (dto.parentId) {
        if (dto.parentId === id) {
          throw new ConflictException('Node cannot be its own parent');
        }
        const parent = await this.prisma.node.findFirst({
          where: { id: dto.parentId, tenantId },
        });
        if (!parent) {
          throw new NotFoundException('Parent node not found');
        }
      }
    }

    // Validate entityId if provided
    if (
      dto.entityId !== undefined &&
      dto.entityId !== existingNode.entityId &&
      dto.entityId
    ) {
      const entity = await this.prisma.entity.findFirst({
        where: { id: dto.entityId, tenantId },
      });
      if (!entity) {
        throw new NotFoundException('Entity not found');
      }
    }

    // Validate nodeGroupId if provided
    if (
      dto.nodeGroupId !== undefined &&
      dto.nodeGroupId !== existingNode.nodeGroupId &&
      dto.nodeGroupId
    ) {
      const group = await this.prisma.nodeGroup.findFirst({
        where: { id: dto.nodeGroupId, tenantId },
      });
      if (!group) {
        throw new NotFoundException('NodeGroup not found');
      }
    }

    // Validate nodeTypeId if provided
    if (
      dto.nodeTypeId !== undefined &&
      dto.nodeTypeId !== existingNode.nodeTypeId &&
      dto.nodeTypeId
    ) {
      const nodeType = await this.prisma.nodeType.findFirst({
        where: { id: dto.nodeTypeId, tenantId },
      });
      if (!nodeType) {
        throw new NotFoundException('NodeType not found');
      }
    }

    const node = await this.prisma.node.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.parentId !== undefined && { parentId: dto.parentId }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.isMenuItem !== undefined && { isMenuItem: dto.isMenuItem }),
        ...(dto.isPrimary !== undefined && { isPrimary: dto.isPrimary }),
        ...(dto.entityId !== undefined && { entityId: dto.entityId }),
        ...(dto.nodeGroupId !== undefined && { nodeGroupId: dto.nodeGroupId }),
        ...(dto.nodeTypeId !== undefined && { nodeTypeId: dto.nodeTypeId }),
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.shortDescription !== undefined && {
          shortDescription: dto.shortDescription,
        }),
        ...(dto.descriptionHtml !== undefined && {
          descriptionHtml: dto.descriptionHtml,
        }),
        ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
        ...(dto.seoDescription !== undefined && {
          seoDescription: dto.seoDescription,
        }),
        ...(dto.imageAltText !== undefined && {
          imageAltText: dto.imageAltText,
        }),
        ...(dto.image !== undefined && { image: dto.image }),
        ...(dto.position !== undefined && { position: dto.position }),
      },
      include: nodeEventInclude,
    });

    // Emit sync event
    await this.events.publish(
      tenantId,
      node,
      'updated',
      toNodeSnapshot(existingNode),
    );

    return node;
  }

  async reorder(
    tenantId: string,
    parentId: string | null,
    dto: ReorderNodesDto,
  ): Promise<Node[]> {
    // Update positions based on order in the array (reverse order: first item gets highest position)
    const totalItems = dto.nodeIds.length;
    const updates = dto.nodeIds.map((nodeId, index) =>
      this.prisma.node.updateMany({
        where: { id: nodeId, tenantId, parentId },
        data: { position: totalItems - 1 - index },
      }),
    );

    await this.prisma.$transaction(updates);

    // The parent lists its children in position order. Its own columns are
    // unchanged, so integration-service re-syncs nothing else.
    if (parentId) {
      const parent = await this.prisma.node.findFirst({
        where: { id: parentId, tenantId },
        include: nodeEventInclude,
      });
      if (parent) {
        await this.events.publish(
          tenantId,
          parent,
          'updated',
          toNodeSnapshot(parent),
        );
      }
    }

    return this.findChildren(tenantId, parentId);
  }

  // The node's descendants, which its database cascade deletes with it
  private descendantsOf(tenantId: string, id: string): Promise<string[]> {
    return descendantIds(id, async (parentIds) =>
      (
        await this.prisma.node.findMany({
          where: { tenantId, parentId: { in: parentIds } },
          select: { id: true },
        })
      ).map((child) => child.id),
    );
  }

  // What deleting a node takes with it: the database cascade removes its descendants
  async deleteImpact(tenantId: string, id: string): Promise<DeleteImpact> {
    await this.findOne(tenantId, id);
    const descendants = await this.descendantsOf(tenantId, id);
    return { ...NO_DELETE_IMPACT, nodes: descendants.length };
  }

  async delete(
    tenantId: string,
    id: string,
    cascade: boolean,
  ): Promise<{ success: boolean }> {
    const node = await this.findOne(tenantId, id);
    // The descendants as they are, before the cascade removes them
    const removedNodes = await this.prisma.node.findMany({
      where: { tenantId, id: { in: await this.descendantsOf(tenantId, id) } },
      select: { id: true, ...nodeSnapshotSelect },
    });
    confirmDelete({ ...NO_DELETE_IMPACT, nodes: removedNodes.length }, cascade);

    // Delete will cascade to children due to onDelete: Cascade
    await this.prisma.node.delete({
      where: { id: node.id },
    });

    // Emit delete event
    await this.eventBusService.publishNodeEvent({
      tenantId,
      resourceType: 'node',
      resourceId: id,
      action: 'deleted',
      timestamp: new Date(),
      data: null,
      previous: toNodeSnapshot(node),
    });
    // So the descendants' pages and collections go too
    await this.eventBusService.announceCascade(tenantId, `node:${id}`, {
      nodes: removedNodes.map((row) => ({
        id: row.id,
        previous: toNodeSnapshot(row),
      })),
    });

    return { success: true };
  }

  /**
   * Update node image (used by async image upload queue)
   * This is a lightweight update that only changes the image field
   * and emits a sync event so the integration service can sync the updated image
   */
  async updateImage(
    tenantId: string,
    id: string,
    image: string,
  ): Promise<{ success: boolean }> {
    try {
      const existing = await this.findOne(tenantId, id);
      const node = await this.prisma.node.update({
        where: { id, tenantId },
        data: { image },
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
          nodeGroup: { select: { id: true, name: true, iconUrl: true } },
          parent: { select: { id: true, name: true, slug: true } },
        },
      });
      this.logger.log(`Updated image for node ${id}`);

      // Emit sync event so integration service can sync the updated image
      await this.events
        .publish(tenantId, node, 'updated', toNodeSnapshot(existing))
        .catch((err) => {
          this.logger.warn(
            `Failed to emit image update event for node ${id}`,
            err,
          );
        });

      return { success: true };
    } catch (error) {
      this.logger.error(
        `Failed to update image for node ${id}: ${getErrorMessage(error)}`,
      );
      return { success: false };
    }
  }
}
