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
  imageChange,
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
    const isOwnImage = this.nodes.ownImage(tenantId);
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

    // Images replaced by the rows, released once every row is written
    const releasedImages: (string | null)[] = [];
    const keptImages: (string | null)[] = [];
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

        const imageCell = nodeData.image?.trim() || null;
        if (imageCell && !isImageUrl(imageCell)) {
          throw new Error(IMAGE_URL_MESSAGE);
        }
        let nodeId: string;

        // Check if node with this slug already exists - if so, update it
        const existingId = nodeSlugToIdMap.get(slug);
        // The image as the row leaves it; an address not on Cloudinary is copied
        // there in the background and written back (rows cannot wait for it)
        const currentImage = existingId
          ? (previousById.get(existingId)?.image ?? null)
          : null;
        const image = imageChange(nodeData.image, currentImage, isOwnImage);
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
              ...(image.kind === 'write' && { image: image.image }),
            },
          });
          updatedNodes.push(updated);
          parentById.set(updated.id, updated.parentId);
          nodeId = updated.id;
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
              image: image.kind === 'write' ? image.image : null,
              tenantId,
            },
          });

          createdNodes.push(created);
          parentById.set(created.id, created.parentId);
          nodeIndex.add({ id: created.id, name: created.name, handle: slug });
          nodeSlugToIdMap.set(slug, created.id);
          nodeId = created.id;
        }

        // An update that wrote a new image (or cleared it) lets go of the old one
        if (existingId && image.kind === 'write') {
          releasedImages.push(currentImage);
          keptImages.push(image.image);
        }

        if (image.kind === 'copy') {
          this.nodes.queueImageUpload(
            tenantId,
            { id: nodeId, slug, name: nodeData.name.trim() },
            image.sourceUrl,
            currentImage,
          );
        }
      } catch (error) {
        errors.push({ row: rowNumber, error: getErrorMessage(error) });
      }
    }

    await this.nodes.releaseImages(tenantId, releasedImages, keptImages);

    // Every written node syncs now; a copied image follows as its own update
    void this.events
      .publishBulk(tenantId, createdNodes, updatedNodes, previousById)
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
