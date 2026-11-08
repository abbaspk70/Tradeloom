import { Injectable, Logger } from '@nestjs/common';
import { Node } from '@prisma/client';
import {
  getErrorMessage,
  getErrorStack,
  idOfCell,
  RecordIndex,
  nodeSnapshotSelect,
  PrismaService,
  toNodeSnapshot,
  toSlug,
  wouldCreateParentCycle,
  isImageUrl,
  IMAGE_URL_MESSAGE,
} from '@app/shared';
import type { BulkImportNodesDto } from '@app/shared';
import { NodeEvents } from './node-events';
import { NodeService } from './node.service';

/**
 * CSV bulk import of nodes: parents and entities by id, slug or name, groups by id or name,
 * types by id, key or label (a name several records share is the row's error); creates
 * or updates each row (matched by slug) and reports per-row errors.
 */
@Injectable()
export class NodeImportService {
  private readonly logger = new Logger(NodeImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: NodeEvents,
    private readonly nodes: NodeService,
  ) {}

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
      select: { id: true, ...nodeSnapshotSelect },
    });
    // As they were, so the update events say what the import changed
    const previousById = new Map(
      existingNodes.map((n) => [n.id, toNodeSnapshot(n)]),
    );
    const nodeSlugToIdMap = new Map(existingNodes.map((n) => [n.slug, n.id]));
    // Parents as the import leaves them, so a row cannot close a loop
    const parentById = new Map(existingNodes.map((n) => [n.id, n.parentId]));
    // Parents: existing nodes and those created earlier in the file
    const nodeIndex = new RecordIndex(
      existingNodes.map((n) => ({ id: n.id, name: n.name, handle: n.slug })),
    );

    const [entities, nodeGroups, nodeTypes] = await Promise.all([
      this.prisma.entity.findMany({
        where: { tenantId },
        select: { id: true, name: true, slug: true },
      }),
      this.prisma.nodeGroup.findMany({
        where: { tenantId },
        select: { id: true, name: true },
      }),
      this.prisma.nodeType.findMany({
        where: { tenantId },
        select: { id: true, label: true, key: true },
      }),
    ]);
    const entityIndex = new RecordIndex(
      entities.map((e) => ({ id: e.id, name: e.name, handle: e.slug })),
    );
    // A group has no handle but its id
    const nodeGroupIndex = new RecordIndex(
      nodeGroups.map((g) => ({ id: g.id, name: g.name, handle: g.id })),
    );
    const nodeTypeIndex = new RecordIndex(
      nodeTypes.map((t) => ({ id: t.id, name: t.label, handle: t.key })),
    );

    for (let i = 0; i < dto.nodes.length; i++) {
      const nodeData = dto.nodes[i];
      const rowNumber = i + 1;

      try {
        // Generate or use provided slug
        const slug = nodeData.slug?.trim() || toSlug(nodeData.name);

        const parentId = idOfCell(
          nodeIndex,
          nodeData.parentName,
          'Parent node',
          'slug',
        );
        const entityId = idOfCell(
          entityIndex,
          nodeData.entityName,
          'Entity',
          'slug',
        );
        const nodeGroupId = idOfCell(
          nodeGroupIndex,
          nodeData.nodeGroupName,
          'Node group',
          'id',
        );
        const nodeTypeId = idOfCell(
          nodeTypeIndex,
          nodeData.nodeTypeName,
          'Node type',
          'key',
        );

        // Store original image URL - we'll queue async upload after node is created
        const originalImageUrl = nodeData.image?.trim() || null;
        if (originalImageUrl && !isImageUrl(originalImageUrl)) {
          throw new Error(IMAGE_URL_MESSAGE);
        }
        let nodeId: string;
        let shouldQueueImageUpload = false;

        // Check if node with this slug already exists - if so, update it
        const existingId = nodeSlugToIdMap.get(slug);
        if (existingId) {
          if (
            nodeData.parentName !== undefined &&
            (await wouldCreateParentCycle(
              existingId,
              parentId,
              (id) => parentById.get(id) ?? null,
            ))
          ) {
            throw new Error(
              `Parent node "${nodeData.parentName}" is this node or one of its descendants`,
            );
          }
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
          parentById.set(updated.id, updated.parentId);
          nodeId = updated.id;
          // Queue image upload if image was provided and is not already a Cloudinary URL
          shouldQueueImageUpload =
            !!originalImageUrl && !originalImageUrl.includes('cloudinary.com');
        } else {
          // Create new node
          const position = await this.nodes.getNextPosition(tenantId, parentId);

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
          parentById.set(created.id, created.parentId);
          nodeIndex.add({ id: created.id, name: created.name, handle: slug });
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
          this.nodes.queueImageUpload(originalImageUrl, tenantId, nodeId, slug);
        }
      } catch (error) {
        errors.push({ row: rowNumber, error: getErrorMessage(error) });
      }
    }

    // Emit events for created/updated nodes asynchronously
    // Skip nodes with pending image uploads - they will emit events after image upload
    void this.events
      .publishBulk(
        tenantId,
        createdNodes,
        updatedNodes,
        previousById,
        nodesWithPendingImageUpload,
      )
      .catch((error) =>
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
}
