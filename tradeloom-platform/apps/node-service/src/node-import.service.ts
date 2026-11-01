import { Injectable, Logger } from '@nestjs/common';
import { Node } from '@prisma/client';
import {
  getErrorMessage,
  getErrorStack,
  nodeSnapshotSelect,
  PrismaService,
  toNodeSnapshot,
  toSlug,
} from '@app/shared';
import type { BulkImportNodesDto } from '@app/shared';
import { NodeEvents } from './node-events';
import { NodeService } from './node.service';

/**
 * CSV bulk import of nodes: resolves parents, entities, groups and types by name, creates or updates each row, and reports per-row errors.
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
