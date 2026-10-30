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
  NodeSyncEvent,
  PrismaService,
  SERVICES,
  getErrorMessage,
  getErrorStack,
  toSlug,
  capped,
  MAX_LIST_RESULTS,
  message$,
} from '@app/shared';
import type {
  BulkImportNodesDto,
  CreateNodeDto,
  ImageUploadJob,
  ReorderNodesDto,
  UpdateNodeDto,
} from '@app/shared';
import { Node, NodeGroup, Prisma } from '@prisma/client';

// Relations loaded for nodes before emitting sync events
const nodeEventInclude = {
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
} satisfies Prisma.NodeInclude;

// Event emission only reads id/name/iconUrl from nodeGroup, so callers may select just those
type NodeWithEventRelations = Omit<
  Prisma.NodeGetPayload<{ include: typeof nodeEventInclude }>,
  'nodeGroup'
> & {
  nodeGroup: Pick<NodeGroup, 'id' | 'name' | 'iconUrl'> | null;
};

type NodeTreeNode = Node & { children: NodeTreeNode[] };

@Injectable()
export class NodeService {
  private readonly logger = new Logger(NodeService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
    private readonly eventBusService: EventBusService,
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
        `Could not upload image from URL: ${imageUrl}, using original URL`,
      );
      return imageUrl; // Fall back to original URL if upload fails
    }
  }

  /**
   * Queue image upload for async processing (non-blocking)
   * The image will be uploaded in the background and the node will be updated when complete
   */
  private queueImageUpload(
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
  private async getNextPosition(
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
    await this.emitNodeEvent(tenantId, node, 'created');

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
    await this.emitNodeEvent(tenantId, node, 'updated');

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

    return this.findChildren(tenantId, parentId);
  }

  async delete(tenantId: string, id: string): Promise<{ success: boolean }> {
    const node = await this.findOne(tenantId, id);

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
    });

    return { success: true };
  }

  async bulkImport(
    tenantId: string,
    dto: BulkImportNodesDto,
  ): Promise<{
    created: number;
    updated: number;
    errors: Array<{ row: number; error: string }>;
  }> {
    const errors: Array<{ row: number; error: string }> = [];
    const createdNodes: Node[] = [];
    const updatedNodes: Node[] = [];
    // Track nodes with pending image uploads - we'll skip emitting sync events for these
    // The sync event will be emitted after the image is uploaded
    const nodesWithPendingImageUpload = new Set<string>();

    // Get existing nodes for name and slug lookups
    const existingNodes = await this.prisma.node.findMany({
      where: { tenantId },
      select: { id: true, name: true, slug: true },
    });
    const nodeSlugToIdMap = new Map(existingNodes.map((n) => [n.slug, n.id]));
    const nodeNameToIdMap = new Map(
      existingNodes.map((n) => [n.name.toLowerCase(), n.id]),
    );

    // Get existing entities for name lookups
    const existingEntities = await this.prisma.entity.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    const entityNameToIdMap = new Map(
      existingEntities.map((e) => [e.name.toLowerCase(), e.id]),
    );

    // Get existing node groups for name lookups
    const existingNodeGroups = await this.prisma.nodeGroup.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    const nodeGroupNameToIdMap = new Map(
      existingNodeGroups.map((ng) => [ng.name.toLowerCase(), ng.id]),
    );

    // Get existing node types for name lookups
    const existingNodeTypes = await this.prisma.nodeType.findMany({
      where: { tenantId },
      select: { id: true, label: true, key: true },
    });
    const nodeTypeNameToIdMap = new Map(
      existingNodeTypes.flatMap((nt) => [
        [nt.label.toLowerCase(), nt.id],
        [nt.key.toLowerCase(), nt.id],
      ]),
    );

    // Track newly created nodes for parent references within the same import
    const newNameToIdMap = new Map<string, string>();
    const newSlugToIdMap = new Map<string, string>();

    for (let i = 0; i < dto.nodes.length; i++) {
      const nodeData = dto.nodes[i];
      const rowNumber = i + 1;

      try {
        // Generate or use provided slug
        const slug = nodeData.slug?.trim() || toSlug(nodeData.name);

        // Resolve parentId from parentName
        let parentId: string | null = null;
        if (nodeData.parentName?.trim()) {
          const parentNameLower = nodeData.parentName.trim().toLowerCase();
          parentId =
            nodeNameToIdMap.get(parentNameLower) ||
            newNameToIdMap.get(parentNameLower) ||
            null;
          if (!parentId) {
            throw new Error(
              `Parent node with name '${nodeData.parentName}' not found`,
            );
          }
        }

        // Resolve entityId from entityName
        let entityId: string | null = null;
        if (nodeData.entityName?.trim()) {
          const entityNameLower = nodeData.entityName.trim().toLowerCase();
          entityId = entityNameToIdMap.get(entityNameLower) || null;
          if (!entityId) {
            throw new Error(
              `Entity with name '${nodeData.entityName}' not found`,
            );
          }
        }

        // Resolve nodeGroupId from nodeGroupName
        let nodeGroupId: string | null = null;
        if (nodeData.nodeGroupName?.trim()) {
          const nodeGroupName = nodeData.nodeGroupName.trim().toLowerCase();
          nodeGroupId = nodeGroupNameToIdMap.get(nodeGroupName) || null;
          if (!nodeGroupId) {
            throw new Error(`Node group '${nodeData.nodeGroupName}' not found`);
          }
        }

        // Resolve nodeTypeId from nodeTypeName
        let nodeTypeId: string | null = null;
        if (nodeData.nodeTypeName?.trim()) {
          const nodeTypeName = nodeData.nodeTypeName.trim().toLowerCase();
          nodeTypeId = nodeTypeNameToIdMap.get(nodeTypeName) || null;
          if (!nodeTypeId) {
            throw new Error(`Node type '${nodeData.nodeTypeName}' not found`);
          }
        }

        // Store original image URL - we'll queue async upload after node is created
        const originalImageUrl = nodeData.image?.trim() || null;
        let nodeId: string;
        let shouldQueueImageUpload = false;

        // Check if node with this slug already exists - if so, update it
        const existingId = nodeSlugToIdMap.get(slug);
        if (existingId) {
          const updated = await this.prisma.node.update({
            where: { id: existingId },
            data: {
              name: nodeData.name.trim(),
              ...(nodeData.isActive !== undefined && {
                isActive: nodeData.isActive,
              }),
              ...(nodeData.isMenuItem !== undefined && {
                isMenuItem: nodeData.isMenuItem,
              }),
              ...(nodeData.isPrimary !== undefined && {
                isPrimary: nodeData.isPrimary,
              }),
              ...(nodeData.entityName !== undefined && { entityId }),
              ...(nodeData.nodeGroupName !== undefined && { nodeGroupId }),
              ...(nodeData.nodeTypeName !== undefined && { nodeTypeId }),
              ...(nodeData.parentName !== undefined && { parentId }),
              ...(nodeData.title !== undefined && {
                title: nodeData.title || null,
              }),
              ...(nodeData.shortDescription !== undefined && {
                shortDescription: nodeData.shortDescription || null,
              }),
              ...(nodeData.descriptionHtml !== undefined && {
                descriptionHtml: nodeData.descriptionHtml || null,
              }),
              ...(nodeData.seoTitle !== undefined && {
                seoTitle: nodeData.seoTitle || null,
              }),
              ...(nodeData.seoDescription !== undefined && {
                seoDescription: nodeData.seoDescription || null,
              }),
              ...(nodeData.imageAltText !== undefined && {
                imageAltText: nodeData.imageAltText || null,
              }),
              ...(nodeData.image !== undefined && { image: originalImageUrl }),
            },
          });
          updatedNodes.push(updated);
          nodeId = updated.id;
          // Queue image upload if image was provided and is not already a Cloudinary URL
          shouldQueueImageUpload =
            !!originalImageUrl && !originalImageUrl.includes('cloudinary.com');
        } else {
          // Create new node
          const position = await this.getNextPosition(tenantId, parentId);

          const created = await this.prisma.node.create({
            data: {
              name: nodeData.name.trim(),
              slug,
              position,
              isActive: nodeData.isActive ?? true,
              isMenuItem: nodeData.isMenuItem ?? false,
              isPrimary: nodeData.isPrimary ?? false,
              entityId,
              nodeGroupId,
              nodeTypeId,
              parentId,
              title: nodeData.title || null,
              shortDescription: nodeData.shortDescription || null,
              descriptionHtml: nodeData.descriptionHtml || null,
              seoTitle: nodeData.seoTitle || null,
              seoDescription: nodeData.seoDescription || null,
              imageAltText: nodeData.imageAltText || null,
              image: originalImageUrl,
              tenantId,
            },
          });

          createdNodes.push(created);
          newNameToIdMap.set(nodeData.name.trim().toLowerCase(), created.id);
          newSlugToIdMap.set(slug, created.id);
          nodeNameToIdMap.set(nodeData.name.trim().toLowerCase(), created.id);
          nodeSlugToIdMap.set(slug, created.id);
          nodeId = created.id;
          // Queue image upload if image was provided and is not already a Cloudinary URL
          shouldQueueImageUpload =
            !!originalImageUrl && !originalImageUrl.includes('cloudinary.com');
        }

        // Queue async image upload (non-blocking)
        // Skip sync event for this node - it will be emitted after image upload
        if (shouldQueueImageUpload) {
          nodesWithPendingImageUpload.add(nodeId);
          this.queueImageUpload(originalImageUrl, tenantId, nodeId, slug);
        }
      } catch (error) {
        errors.push({ row: rowNumber, error: getErrorMessage(error) });
      }
    }

    // Emit events for created/updated nodes asynchronously
    // Skip nodes with pending image uploads - they will emit events after image upload
    void this.emitBulkNodeEvents(
      tenantId,
      createdNodes,
      updatedNodes,
      nodesWithPendingImageUpload,
    ).catch((error) =>
      this.logger.error(
        `Failed to emit sync events after bulk import of nodes: ${getErrorMessage(error)}`,
        getErrorStack(error),
      ),
    );

    return {
      created: createdNodes.length,
      updated: updatedNodes.length,
      errors,
    };
  }

  /**
   * Emit events for bulk imported nodes (async, non-blocking)
   * Skips nodes with pending image uploads - they will emit events after image upload
   */
  private async emitBulkNodeEvents(
    tenantId: string,
    createdNodes: Node[],
    updatedNodes: Node[],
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
      where: { id: { in: allNodeIds } },
      include: nodeEventInclude,
    });

    const createdNodeIds = new Set(createdNodes.map((n) => n.id));

    for (const node of nodesWithRelations) {
      const action = createdNodeIds.has(node.id) ? 'created' : 'updated';
      await this.emitNodeEvent(tenantId, node, action).catch((err) => {
        this.logger.warn(
          `Failed to emit bulk ${action} event for node ${node.id}`,
          err,
        );
      });
    }
  }

  /**
   * Helper method to emit node sync events
   */
  private async emitNodeEvent(
    tenantId: string,
    node: NodeWithEventRelations,
    action: 'created' | 'updated',
  ): Promise<void> {
    try {
      // Emit event for the main node
      const relatedNodeIds = await this.emitSingleNodeEvent(
        tenantId,
        node,
        action,
      );

      // Also emit update events for all related nodes so their relatedNodes field gets updated
      if (relatedNodeIds.length > 0) {
        await this.emitRelatedNodesEvents(tenantId, relatedNodeIds, node.id);
      }
    } catch (error) {
      this.logger.error(
        `Failed to emit node ${action} event for ${node.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }

  /**
   * Emit sync event for a single node and return IDs of related nodes
   */
  private async emitSingleNodeEvent(
    tenantId: string,
    node: NodeWithEventRelations,
    action: 'created' | 'updated',
  ): Promise<string[]> {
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
      select: { id: true, name: true, slug: true },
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
          nodeType: { select: { key: true, label: true } },
        },
        orderBy: { position: 'desc' },
      });
    }

    // Compute full slug path from root ancestor to current node
    const pathSlugs = await this.getNodePathSlugs(tenantId, node.id);

    await this.eventBusService.publishNodeEvent({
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
                      position: s.serviceTemplate.position,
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

    return relatedNodes.map((rn) => rn.id);
  }

  /**
   * Emit update events for related nodes so their relatedNodes field gets updated
   */
  private async emitRelatedNodesEvents(
    tenantId: string,
    relatedNodeIds: string[],
    excludeNodeId: string,
  ): Promise<void> {
    // Fetch full node data for each related node
    const relatedNodesWithData = await this.prisma.node.findMany({
      where: {
        tenantId,
        id: { in: relatedNodeIds },
      },
      include: {
        entity: {
          include: {
            entityType: { select: { id: true, key: true, label: true } },
            services: {
              include: {
                serviceTemplate: true,
                entityVariant: true,
              },
            },
          },
        },
        nodeGroup: { select: { id: true, name: true, iconUrl: true } },
        nodeType: {
          select: { id: true, key: true, label: true, description: true },
        },
        parent: { select: { id: true, name: true, slug: true } },
      },
    });

    // Emit update event for each related node (without triggering their related nodes again)
    for (const relatedNode of relatedNodesWithData) {
      try {
        // Fetch children for this related node
        const children = await this.prisma.node.findMany({
          where: { tenantId, parentId: relatedNode.id },
          select: { id: true, name: true, slug: true },
          orderBy: { position: 'desc' },
        });

        // Fetch related nodes for this related node
        let relatedNodesForThis: {
          id: string;
          name: string;
          slug: string;
          title: string | null;
          shortDescription: string | null;
          descriptionHtml: string | null;
          image: string | null;
          isActive: boolean;
          isPrimary: boolean;
          nodeType: { key: string; label: string } | null;
        }[] = [];
        if (relatedNode.entityId && relatedNode.nodeGroupId) {
          relatedNodesForThis = await this.prisma.node.findMany({
            where: {
              tenantId,
              entityId: relatedNode.entityId,
              nodeGroupId: relatedNode.nodeGroupId,
              id: { not: relatedNode.id },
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
              nodeType: { select: { key: true, label: true } },
            },
            orderBy: { position: 'desc' },
          });
        }

        // Compute full slug path from root ancestor to current node
        const pathSlugs = await this.getNodePathSlugs(tenantId, relatedNode.id);

        await this.eventBusService.publishNodeEvent({
          tenantId,
          resourceType: 'node',
          resourceId: relatedNode.id,
          action: 'updated',
          timestamp: new Date(),
          data: {
            id: relatedNode.id,
            name: relatedNode.name,
            slug: relatedNode.slug,
            position: relatedNode.position,
            isActive: relatedNode.isActive,
            isMenuItem: relatedNode.isMenuItem,
            isPrimary: relatedNode.isPrimary,
            title: relatedNode.title,
            shortDescription: relatedNode.shortDescription,
            descriptionHtml: relatedNode.descriptionHtml,
            seoTitle: relatedNode.seoTitle,
            seoDescription: relatedNode.seoDescription,
            imageAltText: relatedNode.imageAltText,
            image: relatedNode.image,
            parentId: relatedNode.parentId,
            nodeTypeId: relatedNode.nodeTypeId,
            pathSlugs,
            entity: relatedNode.entity
              ? {
                  id: relatedNode.entity.id,
                  name: relatedNode.entity.name,
                  slug: relatedNode.entity.slug,
                  image: relatedNode.entity.image,
                  entityType: relatedNode.entity.entityType
                    ? {
                        id: relatedNode.entity.entityType.id,
                        key: relatedNode.entity.entityType.key,
                        label: relatedNode.entity.entityType.label,
                      }
                    : null,
                  services: (relatedNode.entity.services || []).map((s) => ({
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
                          position: s.serviceTemplate.position,
                        }
                      : null,
                    entityVariant: s.entityVariant
                      ? { id: s.entityVariant.id, name: s.entityVariant.name }
                      : null,
                  })),
                }
              : null,
            nodeGroup: relatedNode.nodeGroup
              ? {
                  id: relatedNode.nodeGroup.id,
                  name: relatedNode.nodeGroup.name,
                  iconUrl: relatedNode.nodeGroup.iconUrl,
                }
              : null,
            nodeType: relatedNode.nodeType || null,
            parent: relatedNode.parent || null,
            children: children.length > 0 ? children : [],
            relatedNodes:
              relatedNodesForThis.length > 0 ? relatedNodesForThis : [],
          },
        });
      } catch (error) {
        this.logger.warn(
          `Failed to emit related node update event for ${relatedNode.id}`,
          error,
        );
      }
    }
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
      await this.emitNodeEvent(tenantId, node, 'updated').catch((err) => {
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

    while (currentId) {
      const node = await this.prisma.node.findFirst({
        where: { id: currentId, tenantId },
        select: { slug: true, parentId: true },
      });
      if (!node) break;
      slugs.unshift(node.slug);
      currentId = node.parentId;
    }

    return slugs;
  }
}
