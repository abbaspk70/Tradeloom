import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxy } from '@nestjs/microservices';
import {
  EventBusService,
  PrismaService,
  SERVICES,
  getErrorMessage,
  toSlug,
  buildTree,
  capped,
  MAX_LIST_RESULTS,
  NODE_TREE_COLUMNS,
  pageArgs,
  toPage,
  toNodeSnapshot,
  nodeSnapshotSelect,
  confirmDelete,
  descendantIds,
  NO_DELETE_IMPACT,
  queueImageUpload,
  releaseImages,
  imageToSave,
  isTenantImage,
  wouldCreateParentCycle,
  apiError,
} from '@app/shared';
import type {
  CreateNodeDto,
  DeleteImpact,
  NodeQuery,
  Paginated,
  TreeNode,
  ReorderNodesDto,
  UpdateNodeDto,
} from '@app/shared';
import { Node, Prisma } from '@prisma/client';
import { NodeEvents } from './node-events';

type NodeTreeItem = Prisma.NodeGetPayload<{ select: typeof NODE_TREE_COLUMNS }>;

// Cloudinary folder under the tenant's
const NODE_IMAGE_FOLDER = 'nodes';
@Injectable()
export class NodeService {
  private readonly logger = new Logger(NodeService.name);

  // Our Cloudinary account: images there in the tenant's folder are stored as is
  private readonly cloudName: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
    private readonly eventBusService: EventBusService,
    private readonly events: NodeEvents,
    config: ConfigService,
  ) {
    this.cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME') || undefined;
  }

  /**
   * Queues a copy of an imported image to Cloudinary (non-blocking); image-service
   * writes it back while the node still has `expectedImage`.
   */
  queueImageUpload(
    tenantId: string,
    record: { id: string; slug: string; name: string },
    sourceUrl: string,
    expectedImage: string | null,
  ): void {
    queueImageUpload(this.imageClient, this.logger, {
      tenantId,
      resourceType: 'node',
      resourceId: record.id,
      recordName: record.name,
      sourceUrl,
      expectedImage,
      folder: NODE_IMAGE_FOLDER,
      publicId: record.slug,
    });
  }

  // The image a create or update stores: any address not on Cloudinary is copied there first
  private imageToSave(
    tenantId: string,
    value: string | null | undefined,
    current: string | null,
    slug: string,
  ): Promise<string | null | undefined> {
    return imageToSave(
      this.imageClient,
      value,
      current,
      { tenantId, folder: NODE_IMAGE_FOLDER, publicId: slug },
      this.ownImage(tenantId),
    );
  }

  // Deletes the tenant's own Cloudinary images a committed write let go of, once no
  // entity or page uses them (best effort, see releaseImages)
  releaseImages(
    tenantId: string,
    released: (string | null | undefined)[],
    kept: (string | null | undefined)[] = [],
  ): Promise<void> {
    return releaseImages(
      {
        imageClient: this.imageClient,
        prisma: this.prisma,
        logger: this.logger,
        cloudName: this.cloudName,
      },
      tenantId,
      released,
      kept,
    );
  }

  /** Whether an address is this tenant's own image on our Cloudinary account (stored as is) */
  ownImage(tenantId: string): (url: string) => boolean {
    return (url) => isTenantImage(url, this.cloudName, tenantId);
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
      throw new ConflictException(apiError('nodeSlugTaken', { slug }));
    }

    // Validate parentId if provided
    if (dto.parentId) {
      const parent = await this.prisma.node.findFirst({
        where: { id: dto.parentId, tenantId },
      });
      if (!parent) {
        throw new NotFoundException(apiError('parentNodeNotFound'));
      }
    }

    // Validate entityId if provided
    if (dto.entityId) {
      const entity = await this.prisma.entity.findFirst({
        where: { id: dto.entityId, tenantId },
      });
      if (!entity) {
        throw new NotFoundException(apiError('entityNotFound'));
      }
    }

    // Validate nodeGroupId if provided
    if (dto.nodeGroupId) {
      const group = await this.prisma.nodeGroup.findFirst({
        where: { id: dto.nodeGroupId, tenantId },
      });
      if (!group) {
        throw new NotFoundException(apiError('nodeGroupNotFound'));
      }
    }

    // Validate nodeTypeId if provided
    if (dto.nodeTypeId) {
      const nodeType = await this.prisma.nodeType.findFirst({
        where: { id: dto.nodeTypeId, tenantId },
      });
      if (!nodeType) {
        throw new NotFoundException(apiError('nodeTypeNotFound'));
      }
    }

    const position =
      dto.position ??
      (await this.getNextPosition(tenantId, dto.parentId || null));

    const image = await this.imageToSave(tenantId, dto.image, null, slug);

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
        image: image ?? null,
        tenantId,
      },
    });

    // Emit sync event
    await this.events.publish(tenantId, node, 'created');

    return node;
  }

  async findPage(tenantId: string, query: NodeQuery): Promise<Paginated<Node>> {
    const where: Prisma.NodeWhereInput = {
      tenantId,
      ...(query.parentId && {
        parentId: query.parentId === 'root' ? null : query.parentId,
      }),
      ...(query.nodeGroupId && { nodeGroupId: query.nodeGroupId }),
      ...(query.nodeTypeId && { nodeTypeId: query.nodeTypeId }),
      ...(query.entityId && { entityId: query.entityId }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { slug: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
    };
    const [nodes, total] = await this.prisma.$transaction([
      this.prisma.node.findMany({
        where,
        // id makes the order total, so rows cannot move between pages
        orderBy:
          query.sort === 'position'
            ? [{ position: 'desc' }, { id: 'asc' }]
            : [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.node.count({ where }),
    ]);
    return toPage(nodes, total, query);
  }

  async findOne(tenantId: string, id: string): Promise<Node> {
    const node = await this.prisma.node.findFirst({
      where: { id, tenantId },
    });

    if (!node) {
      throw new NotFoundException(apiError('nodeNotFound'));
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

  // The whole tenant, but only the columns the tree shows (NODE_TREE_COLUMNS)
  async findTree(
    tenantId: string,
    rootId?: string,
  ): Promise<TreeNode<NodeTreeItem>[]> {
    const nodes = await this.prisma.node.findMany({
      where: { tenantId },
      select: NODE_TREE_COLUMNS,
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
    });
    return buildTree(nodes, rootId);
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
          apiError('nodeSlugTaken', { slug: dto.slug }),
        );
      }
    }

    // Validate new parentId if provided
    if (dto.parentId !== undefined && dto.parentId !== existingNode.parentId) {
      if (dto.parentId) {
        const parent = await this.prisma.node.findFirst({
          where: { id: dto.parentId, tenantId },
        });
        if (!parent) {
          throw new NotFoundException(apiError('parentNodeNotFound'));
        }
        // A loop would drop the node and its subtree out of the tree
        if (
          await wouldCreateParentCycle(id, dto.parentId, (nodeId) =>
            this.parentOf(tenantId, nodeId),
          )
        ) {
          throw new ConflictException(apiError('nodeIntoItself'));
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
        throw new NotFoundException(apiError('entityNotFound'));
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
        throw new NotFoundException(apiError('nodeGroupNotFound'));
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
        throw new NotFoundException(apiError('nodeTypeNotFound'));
      }
    }

    const image = await this.imageToSave(
      tenantId,
      dto.image,
      existingNode.image,
      dto.slug || existingNode.slug,
    );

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
          imageAltText: dto.imageAltText || null,
        }),
        ...(image !== undefined && { image }),
        ...(dto.position !== undefined && { position: dto.position }),
      },
    });

    // Emit sync event
    await this.events.publish(
      tenantId,
      node,
      'updated',
      toNodeSnapshot(existingNode),
    );
    if (image !== undefined) {
      await this.releaseImages(tenantId, [existingNode.image], [image]);
    }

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

  private async parentOf(tenantId: string, id: string): Promise<string | null> {
    const node = await this.prisma.node.findFirst({
      where: { id, tenantId },
      select: { parentId: true },
    });
    return node?.parentId ?? null;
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

    await this.releaseImages(tenantId, [
      node.image,
      ...removedNodes.map((row) => row.image),
    ]);

    return { success: true };
  }

  /**
   * Writes back an image image-service copied to Cloudinary after an import, only
   * while the node still has the image it had when the copy was queued (an edit
   * meanwhile wins), and publishes the change.
   */
  async updateImage(
    tenantId: string,
    id: string,
    image: string,
    expectedImage: string | null,
  ): Promise<{ success: boolean }> {
    try {
      const existing = await this.findOne(tenantId, id);
      const { count } = await this.prisma.node.updateMany({
        where: { id, tenantId, image: expectedImage },
        data: { image },
      });
      if (count === 0) {
        this.logger.log({
          event: 'image_copy_skipped',
          reason: 'image changed while copying',
          tenantId,
          resourceType: 'node',
          resourceId: id,
        });
        return { success: false };
      }
      this.logger.log(`Updated image for node ${id}`);

      await this.events
        .publish(tenantId, { id }, 'updated', toNodeSnapshot(existing))
        .catch((err) => {
          this.logger.warn(
            `Failed to emit image update event for node ${id}: ${getErrorMessage(err)}`,
          );
        });
      await this.releaseImages(tenantId, [expectedImage], [image]);

      return { success: true };
    } catch (error) {
      this.logger.error(
        `Failed to update image for node ${id}: ${getErrorMessage(error)}`,
      );
      return { success: false };
    }
  }
}
