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
  getErrorStack,
  toSlug,
  capped,
  MAX_LIST_RESULTS,
  pageArgs,
  toPage,
  message$,
  toEntitySnapshot,
  toServiceSnapshot,
  entitySnapshotSelect,
  serviceSnapshotSelect,
  confirmDelete,
  descendantIds,
  NO_DELETE_IMPACT,
} from '@app/shared';
import type {
  BulkImportEntitiesDto,
  CreateEntityDto,
  DeleteImpact,
  EntitySnapshot,
  EntityQuery,
  ImageUploadJob,
  ReorderEntitiesDto,
  UpdateEntityDto,
} from '@app/shared';
import { Entity, EntityVariant, Prisma } from '@prisma/client';

// Tree response: entity with its flattened variants and nested children
// Relations loaded for entities before emitting sync events
const entityEventInclude = {
  entityType: true,
  parent: {
    select: {
      id: true,
      name: true,
      slug: true,
      image: true,
      entityType: { select: { key: true, label: true } },
    },
  },
} satisfies Prisma.EntityInclude;

type EntityWithEventRelations = Prisma.EntityGetPayload<{
  include: typeof entityEventInclude;
}>;

type EntityTreeNode = Entity & {
  variants: EntityVariant[];
  children: EntityTreeNode[];
};

@Injectable()
export class EntityService {
  private readonly logger = new Logger(EntityService.name);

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
          folder: 'entities',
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
   * The image will be uploaded in the background and the entity will be updated when complete
   */
  private queueImageUpload(
    imageUrl: string | null | undefined,
    tenantId: string,
    entityId: string,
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
      resourceType: 'entity',
      resourceId: entityId,
      sourceUrl: imageUrl,
      folder: 'entities',
      publicId: slug,
    };

    // Queue the image upload (fire and forget; errors are logged)
    void firstValueFrom(
      message$(this.imageClient, MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD, job).pipe(
        timeout(5000),
        catchError((err) => {
          this.logger.warn(
            `Failed to queue image upload for entity ${entityId}: ${getErrorMessage(err)}`,
          );
          return of(null);
        }),
      ),
    ).catch((err) => {
      this.logger.warn(
        `Failed to queue image upload for entity ${entityId}: ${getErrorMessage(err)}`,
      );
    });
  }

  // Generate slug from name using Swedish transliteration

  // Get next position for siblings
  private async getNextPosition(
    tenantId: string,
    parentId: string | null,
  ): Promise<number> {
    const maxEntity = await this.prisma.entity.findFirst({
      where: { tenantId, parentId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (maxEntity?.position ?? -1) + 1;
  }

  async create(tenantId: string, dto: CreateEntityDto): Promise<Entity> {
    const slug = dto.slug || toSlug(dto.name);

    // Check if slug already exists for this tenant
    const existingEntity = await this.prisma.entity.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });

    if (existingEntity) {
      throw new ConflictException(`Entity with slug '${slug}' already exists`);
    }

    // Validate parentId if provided
    if (dto.parentId) {
      const parent = await this.prisma.entity.findFirst({
        where: { id: dto.parentId, tenantId },
      });
      if (!parent) {
        throw new NotFoundException('Parent entity not found');
      }
    }

    const position =
      dto.position ??
      (await this.getNextPosition(tenantId, dto.parentId || null));

    // Validate entityTypeId if provided
    if (dto.entityTypeId) {
      const entityType = await this.prisma.entityType.findFirst({
        where: { id: dto.entityTypeId, tenantId },
      });
      if (!entityType) {
        throw new NotFoundException('Entity type not found');
      }
    }

    // Create entity with relations for event
    const entity = await this.prisma.entity.create({
      data: {
        name: dto.name,
        slug,
        image: dto.image,
        parentId: dto.parentId || null,
        entityTypeId: dto.entityTypeId || null,
        metadata: (dto.metadata as Prisma.InputJsonValue) || {},
        position,
        tenantId,
      },
      include: entityEventInclude,
    });

    // Emit sync event
    await this.emitEntityEvent(tenantId, entity, 'created');

    return entity;
  }

  async findPage(tenantId: string, query: EntityQuery) {
    const where: Prisma.EntityWhereInput = {
      tenantId,
      ...(query.entityTypeId && { entityTypeId: query.entityTypeId }),
      ...(query.roots !== undefined && {
        parentId: query.roots ? null : { not: null },
      }),
      ...(query.ids && { id: { in: query.ids } }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { slug: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
    };
    const [entities, total] = await this.prisma.$transaction([
      this.prisma.entity.findMany({
        where,
        include: { entityVariants: { include: { entityVariant: true } } },
        // id makes the order total, so rows cannot move between pages
        orderBy:
          query.sort === 'recent'
            ? [{ createdAt: 'desc' }, { id: 'asc' }]
            : [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.entity.count({ where }),
    ]);
    // Flatten the entity <-> variant links into variants
    const rows = entities.map(({ entityVariants, ...entity }) => ({
      ...entity,
      variants: entityVariants.map((link) => link.entityVariant),
    }));
    return toPage(rows, total, query);
  }

  async findOne(tenantId: string, id: string): Promise<Entity> {
    const entity = await this.prisma.entity.findFirst({
      where: { id, tenantId },
    });

    if (!entity) {
      throw new NotFoundException('Entity not found');
    }

    return entity;
  }

  async findBySlug(tenantId: string, slug: string): Promise<Entity> {
    const entity = await this.prisma.entity.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });

    if (!entity) {
      throw new NotFoundException('Entity not found');
    }

    return entity;
  }

  async findChildren(
    tenantId: string,
    parentId: string | null,
  ): Promise<Entity[]> {
    return capped(
      await this.prisma.entity.findMany({
        where: { tenantId, parentId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'entity.findChildren',
    );
  }

  async findTree(tenantId: string, rootId?: string): Promise<EntityTreeNode[]> {
    // Get all entities for the tenant with variants
    const entities = await this.prisma.entity.findMany({
      where: { tenantId },
      orderBy: { position: 'desc' },
      include: {
        entityVariants: {
          include: {
            entityVariant: true,
          },
        },
      },
    });

    // Build tree structure
    const entityMap = new Map<string, EntityTreeNode>();
    const roots: EntityTreeNode[] = [];

    // Initialize all nodes with flattened variants
    for (const { entityVariants, ...entity } of entities) {
      entityMap.set(entity.id, {
        ...entity,
        variants: entityVariants.map((ev) => ev.entityVariant),
        children: [],
      });
    }

    // Build hierarchy
    for (const entity of entities) {
      const node = entityMap.get(entity.id)!;
      if (entity.parentId && entityMap.has(entity.parentId)) {
        entityMap.get(entity.parentId)!.children.push(node);
      } else if (!entity.parentId) {
        roots.push(node);
      }
    }

    // If rootId specified, return only that subtree
    if (rootId) {
      const rootNode = entityMap.get(rootId);
      return rootNode ? [rootNode] : [];
    }

    return roots;
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateEntityDto,
  ): Promise<Entity> {
    const existingEntity = await this.findOne(tenantId, id);

    // Check slug uniqueness if changing
    if (dto.slug && dto.slug !== existingEntity.slug) {
      const existing = await this.prisma.entity.findUnique({
        where: { tenantId_slug: { tenantId, slug: dto.slug } },
      });
      if (existing) {
        throw new ConflictException(
          `Entity with slug '${dto.slug}' already exists`,
        );
      }
    }

    // Validate new parentId if provided
    if (
      dto.parentId !== undefined &&
      dto.parentId !== existingEntity.parentId
    ) {
      if (dto.parentId) {
        // Prevent circular reference
        if (dto.parentId === id) {
          throw new ConflictException('Entity cannot be its own parent');
        }
        const parent = await this.prisma.entity.findFirst({
          where: { id: dto.parentId, tenantId },
        });
        if (!parent) {
          throw new NotFoundException('Parent entity not found');
        }
      }
    }

    // Validate entityTypeId if provided and not null
    if (dto.entityTypeId !== undefined && dto.entityTypeId !== null) {
      const entityType = await this.prisma.entityType.findFirst({
        where: { id: dto.entityTypeId, tenantId },
      });
      if (!entityType) {
        throw new NotFoundException('Entity type not found');
      }
    }

    const entity = await this.prisma.entity.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.slug && { slug: dto.slug }),
        ...(dto.image !== undefined && { image: dto.image }),
        ...(dto.parentId !== undefined && { parentId: dto.parentId }),
        ...(dto.entityTypeId !== undefined && {
          entityTypeId: dto.entityTypeId,
        }),
        ...(dto.metadata && {
          metadata: dto.metadata as Prisma.InputJsonValue,
        }),
        ...(dto.position !== undefined && { position: dto.position }),
      },
      include: entityEventInclude,
    });

    // Emit sync event
    await this.emitEntityEvent(
      tenantId,
      entity,
      'updated',
      toEntitySnapshot(existingEntity),
    );

    return entity;
  }

  async reorder(
    tenantId: string,
    parentId: string | null,
    dto: ReorderEntitiesDto,
  ): Promise<Entity[]> {
    // Update positions based on order in the array (reverse order: first item gets highest position)
    const totalItems = dto.entityIds.length;
    const updates = dto.entityIds.map((entityId, index) =>
      this.prisma.entity.updateMany({
        where: { id: entityId, tenantId, parentId },
        data: { position: totalItems - 1 - index },
      }),
    );

    await this.prisma.$transaction(updates);

    // The parent lists its children in position order. Its own columns are
    // unchanged, so integration-service re-syncs nothing else.
    if (parentId) {
      const parent = await this.prisma.entity.findFirst({
        where: { id: parentId, tenantId },
        include: entityEventInclude,
      });
      if (parent) {
        await this.emitEntityEvent(
          tenantId,
          parent,
          'updated',
          toEntitySnapshot(parent),
        );
      }
    }

    // Return updated entities
    return this.findChildren(tenantId, parentId);
  }

  // The entity's descendants, which its database cascade deletes with it
  private descendantsOf(tenantId: string, id: string): Promise<string[]> {
    return descendantIds(id, async (parentIds) =>
      (
        await this.prisma.entity.findMany({
          where: { tenantId, parentId: { in: parentIds } },
          select: { id: true },
        })
      ).map((child) => child.id),
    );
  }

  /**
   * What deleting an entity takes with it: the database cascades remove its
   * descendants and every service of the subtree, and unlink the subtree's nodes.
   * (Reads services and nodes only to describe this entity's own cascade.)
   */
  async deleteImpact(tenantId: string, id: string): Promise<DeleteImpact> {
    await this.findOne(tenantId, id);
    const descendants = await this.descendantsOf(tenantId, id);
    const subtree = [id, ...descendants];
    const [services, unlinkedNodes] = await Promise.all([
      this.prisma.service.count({
        where: { tenantId, entityId: { in: subtree } },
      }),
      this.prisma.node.count({
        where: { tenantId, entityId: { in: subtree } },
      }),
    ]);
    return {
      ...NO_DELETE_IMPACT,
      entities: descendants.length,
      services,
      unlinkedNodes,
    };
  }

  async delete(
    tenantId: string,
    id: string,
    cascade: boolean,
  ): Promise<{ success: boolean }> {
    // Fetch entity with relations before deleting for the event
    const entity = await this.prisma.entity.findFirst({
      where: { id, tenantId },
      include: entityEventInclude,
    });

    if (!entity) {
      throw new NotFoundException('Entity not found');
    }

    // What the database rules will remove or unlink, read while it still exists
    const descendants = await this.descendantsOf(tenantId, id);
    const subtree = [id, ...descendants];
    const [removedEntities, removedServices, unlinkedNodes] = await Promise.all(
      [
        this.prisma.entity.findMany({
          where: { tenantId, id: { in: descendants } },
          select: { id: true, ...entitySnapshotSelect },
        }),
        this.prisma.service.findMany({
          where: { tenantId, entityId: { in: subtree } },
          select: { id: true, ...serviceSnapshotSelect },
        }),
        this.prisma.node.findMany({
          where: { tenantId, entityId: { in: subtree } },
          select: { id: true },
        }),
      ],
    );
    confirmDelete(
      {
        ...NO_DELETE_IMPACT,
        entities: removedEntities.length,
        services: removedServices.length,
        unlinkedNodes: unlinkedNodes.length,
      },
      cascade,
    );

    // Cascades to the descendants and the subtree's services; unlinks its nodes
    await this.prisma.entity.delete({
      where: { id: entity.id },
    });

    // Emit delete event (data is null for deletes)
    await this.eventBusService.publishEntityEvent({
      tenantId,
      resourceType: 'entity',
      resourceId: id,
      action: 'deleted',
      timestamp: new Date(),
      data: null,
      previous: toEntitySnapshot(entity),
    });
    // So their Shopify objects go too, and the unlinked nodes stop naming it
    await this.eventBusService.announceCascade(tenantId, `entity:${id}`, {
      entities: removedEntities.map((row) => ({
        id: row.id,
        previous: toEntitySnapshot(row),
      })),
      services: removedServices.map((row) => ({
        id: row.id,
        previous: toServiceSnapshot(row),
      })),
      changedNodeIds: unlinkedNodes.map((node) => node.id),
    });

    return { success: true };
  }

  async setVariants(tenantId: string, entityId: string, variantIds: string[]) {
    // Verify entity exists
    await this.findOne(tenantId, entityId);

    // Verify all variants exist
    for (const variantId of variantIds) {
      const variant = await this.prisma.entityVariant.findFirst({
        where: { id: variantId, tenantId },
      });
      if (!variant) {
        throw new NotFoundException(`Entity variant '${variantId}' not found`);
      }
    }

    // Delete existing links and create new ones in a transaction
    await this.prisma.$transaction(async (tx) => {
      await tx.entityEntityVariant.deleteMany({
        where: { entityId, tenantId },
      });

      for (const variantId of variantIds) {
        await tx.entityEntityVariant.create({
          data: { tenantId, entityId, entityVariantId: variantId },
        });
      }
    });

    // Return entity with updated variants
    const entity = await this.prisma.entity.findUnique({
      where: { id: entityId },
      include: {
        entityVariants: {
          include: { entityVariant: true },
        },
      },
    });

    return {
      ...entity,
      variants: entity?.entityVariants.map((ev) => ev.entityVariant) || [],
      entityVariants: undefined,
    };
  }

  async bulkImport(
    tenantId: string,
    dto: BulkImportEntitiesDto,
  ): Promise<{
    created: number;
    updated: number;
    errors: Array<{ row: number; error: string }>;
  }> {
    const errors: Array<{ row: number; error: string }> = [];
    const createdEntities: Entity[] = [];
    const updatedEntities: Entity[] = [];
    // Track entities with pending image uploads - we'll skip emitting sync events for these
    // The sync event will be emitted after the image is uploaded
    const entitiesWithPendingImageUpload = new Set<string>();

    // Get existing entities for name and slug lookups
    const existingEntities = await this.prisma.entity.findMany({
      where: { tenantId },
      select: { id: true, ...entitySnapshotSelect },
    });
    // As they were, so the update events say what the import changed
    const previousById = new Map(
      existingEntities.map((e) => [e.id, toEntitySnapshot(e)]),
    );
    const slugToIdMap = new Map(existingEntities.map((e) => [e.slug, e.id]));
    const nameToIdMap = new Map(
      existingEntities.map((e) => [e.name.toLowerCase(), e.id]),
    );

    // Track newly created entities for parent references within the same import
    const newNameToIdMap = new Map<string, string>();
    const newSlugToIdMap = new Map<string, string>();

    // Fetch all entity types for entityType key lookup
    const entityTypes = await this.prisma.entityType.findMany({
      where: { tenantId },
      select: { id: true, key: true },
    });
    const entityTypeKeyToId = new Map(
      entityTypes.map((et) => [et.key.toLowerCase(), et.id]),
    );

    // Fetch all entity variants for variant name lookup
    const entityVariants = await this.prisma.entityVariant.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    const variantNameToId = new Map(
      entityVariants.map((ev) => [ev.name.toLowerCase(), ev.id]),
    );

    // Fetch all entity attributes with their values for attribute assignment
    const entityAttributes = await this.prisma.entityAttribute.findMany({
      where: { tenantId },
      include: { values: true },
    });

    // Build lookup maps:
    // - attrKeyToId: attributeKey -> attributeId (for creating new values)
    // - attrKeyToValueMap: attributeKey -> { valueLabel -> attributeValueId }
    const attrKeyToId = new Map<string, string>();
    const attrKeyToValueMap = new Map<string, Map<string, string>>();
    for (const attr of entityAttributes) {
      attrKeyToId.set(attr.key.toLowerCase(), attr.id);
      const valueLabelMap = new Map<string, string>();
      for (const val of attr.values) {
        valueLabelMap.set(val.label.toLowerCase(), val.id);
      }
      attrKeyToValueMap.set(attr.key.toLowerCase(), valueLabelMap);
    }

    // Track entity IDs and their attributes for batch assignment
    const entityAttributeAssignments: Array<{
      entityId: string;
      attributeValueIds: string[];
      rowNumber: number;
    }> = [];
    // Track entity IDs and their variants for batch assignment
    const entityVariantAssignments: Array<{
      entityId: string;
      variantIds: string[];
      rowNumber: number;
    }> = [];

    for (let i = 0; i < dto.entities.length; i++) {
      const entity = dto.entities[i];
      const rowNumber = i + 1;

      try {
        if (!entity.name || entity.name.trim() === '') {
          errors.push({ row: rowNumber, error: 'Name is required' });
          continue;
        }

        const slug = entity.slug || toSlug(entity.name);

        // Resolve parentId from parentName if provided
        let parentId: string | null = null;
        if (entity.parentName) {
          const parentNameLower = entity.parentName.trim().toLowerCase();
          parentId =
            nameToIdMap.get(parentNameLower) ||
            newNameToIdMap.get(parentNameLower) ||
            null;
          if (!parentId) {
            errors.push({
              row: rowNumber,
              error: `Parent with name '${entity.parentName}' not found`,
            });
            continue;
          }
        }

        // Resolve entityTypeId from entityType key if provided
        let entityTypeId: string | null = null;
        if (entity.entityType) {
          const entityTypeKeyLower = entity.entityType.trim().toLowerCase();
          entityTypeId = entityTypeKeyToId.get(entityTypeKeyLower) || null;
          if (!entityTypeId) {
            errors.push({
              row: rowNumber,
              error: `Entity type '${entity.entityType}' not found`,
            });
            continue;
          }
        }

        // Store original image URL - we'll queue async upload after entity is created
        const originalImageUrl = entity.image?.trim() || null;

        let entityId: string;
        let shouldQueueImageUpload = false;

        // Check if entity with this slug already exists - if so, update it
        const existingId = slugToIdMap.get(slug);
        if (existingId) {
          const updated = await this.prisma.entity.update({
            where: { id: existingId },
            data: {
              name: entity.name.trim(),
              ...(entity.image !== undefined && { image: originalImageUrl }),
              ...(entity.parentName !== undefined && { parentId }),
              ...(entity.entityType !== undefined && { entityTypeId }),
              ...(entity.metadata !== undefined && {
                metadata: (entity.metadata as Prisma.InputJsonValue) || {},
              }),
            },
          });
          updatedEntities.push(updated);
          entityId = updated.id;
          // Queue image upload if image was provided and is not already a Cloudinary URL
          shouldQueueImageUpload =
            !!originalImageUrl && !originalImageUrl.includes('cloudinary.com');
        } else {
          // Create new entity
          const position = await this.getNextPosition(tenantId, parentId);

          const created = await this.prisma.entity.create({
            data: {
              name: entity.name.trim(),
              slug,
              image: originalImageUrl,
              parentId,
              entityTypeId,
              metadata: (entity.metadata as Prisma.InputJsonValue) || {},
              position,
              tenantId,
            },
          });

          createdEntities.push(created);
          newNameToIdMap.set(entity.name.trim().toLowerCase(), created.id);
          newSlugToIdMap.set(slug, created.id);
          nameToIdMap.set(entity.name.trim().toLowerCase(), created.id);
          slugToIdMap.set(slug, created.id);
          entityId = created.id;
          // Queue image upload if image was provided and is not already a Cloudinary URL
          shouldQueueImageUpload =
            !!originalImageUrl && !originalImageUrl.includes('cloudinary.com');
        }

        // Queue async image upload (non-blocking)
        // Skip sync event for this entity - it will be emitted after image upload
        if (shouldQueueImageUpload) {
          entitiesWithPendingImageUpload.add(entityId);
          this.queueImageUpload(originalImageUrl, tenantId, entityId, slug);
        }

        // Process attributes if provided (supports comma-separated multiple values)
        if (entity.attributes && Object.keys(entity.attributes).length > 0) {
          const attributeValueIds: string[] = [];
          for (const [attrKey, valueLabelStr] of Object.entries(
            entity.attributes,
          )) {
            const attrKeyLower = attrKey.toLowerCase();
            const attributeId = attrKeyToId.get(attrKeyLower);
            if (!attributeId) {
              errors.push({
                row: rowNumber,
                error: `Attribute '${attrKey}' not found`,
              });
              continue;
            }

            let valueLabelMap = attrKeyToValueMap.get(attrKeyLower);
            if (!valueLabelMap) {
              valueLabelMap = new Map<string, string>();
              attrKeyToValueMap.set(attrKeyLower, valueLabelMap);
            }

            // Split by comma to support multiple values per attribute
            const valueLabels = valueLabelStr
              .split(',')
              .map((v) => v.trim())
              .filter((v) => v);

            for (const valueLabel of valueLabels) {
              const valueLabelLower = valueLabel.toLowerCase();
              let attributeValueId = valueLabelMap.get(valueLabelLower);

              // Auto-create missing attribute value
              if (!attributeValueId) {
                try {
                  // Get next position for the new value
                  const existingValues =
                    await this.prisma.attributeValue.findMany({
                      where: { attributeId },
                      select: { position: true },
                      orderBy: { position: 'desc' },
                      take: 1,
                    });
                  const nextPosition =
                    existingValues.length > 0
                      ? existingValues[0].position + 1
                      : 0;

                  // Create the value with label as both value and label
                  const newValue = await this.prisma.attributeValue.create({
                    data: {
                      value: valueLabel.toLowerCase().replace(/\s+/g, '-'),
                      label: valueLabel,
                      position: nextPosition,
                      attributeId,
                      tenantId,
                    },
                  });
                  attributeValueId = newValue.id;
                  valueLabelMap.set(valueLabelLower, attributeValueId);
                } catch (createError) {
                  errors.push({
                    row: rowNumber,
                    error: `Failed to create value '${valueLabel}' for attribute '${attrKey}': ${getErrorMessage(createError)}`,
                  });
                  continue;
                }
              }

              attributeValueIds.push(attributeValueId);
            }
          }
          if (attributeValueIds.length > 0) {
            entityAttributeAssignments.push({
              entityId,
              attributeValueIds,
              rowNumber,
            });
          }
        }

        // Process variants if provided (comma-separated names)
        if (entity.variants && entity.variants.trim()) {
          const variantNames = entity.variants
            .split(',')
            .map((v) => v.trim())
            .filter((v) => v);
          const variantIds: string[] = [];
          for (const variantName of variantNames) {
            const variantId = variantNameToId.get(variantName.toLowerCase());
            if (!variantId) {
              errors.push({
                row: rowNumber,
                error: `Variant '${variantName}' not found`,
              });
              continue;
            }
            variantIds.push(variantId);
          }
          if (variantIds.length > 0) {
            entityVariantAssignments.push({ entityId, variantIds, rowNumber });
          }
        }
      } catch (error) {
        errors.push({ row: rowNumber, error: getErrorMessage(error) });
      }
    }

    // Assign attributes to entities (replace existing)
    for (const assignment of entityAttributeAssignments) {
      try {
        // Delete existing attribute values for this entity
        await this.prisma.entityAttributeValue.deleteMany({
          where: { entityId: assignment.entityId },
        });

        // Create new attribute value assignments
        await this.prisma.entityAttributeValue.createMany({
          data: assignment.attributeValueIds.map((attributeValueId) => ({
            entityId: assignment.entityId,
            attributeValueId,
            tenantId,
          })),
        });
      } catch (error) {
        errors.push({
          row: assignment.rowNumber,
          error: `Failed to assign attributes: ${getErrorMessage(error)}`,
        });
      }
    }

    // Assign variants to entities (replace existing)
    for (const assignment of entityVariantAssignments) {
      try {
        // Delete existing variant links for this entity
        await this.prisma.entityEntityVariant.deleteMany({
          where: { entityId: assignment.entityId },
        });

        // Create new variant links
        await this.prisma.entityEntityVariant.createMany({
          data: assignment.variantIds.map((entityVariantId) => ({
            entityId: assignment.entityId,
            entityVariantId,
            tenantId,
          })),
        });
      } catch (error) {
        errors.push({
          row: assignment.rowNumber,
          error: `Failed to assign variants: ${getErrorMessage(error)}`,
        });
      }
    }

    // Emit events for created/updated entities asynchronously
    // Skip entities with pending image uploads - they will emit events after image upload
    void this.emitBulkEntityEvents(
      tenantId,
      createdEntities,
      updatedEntities,
      previousById,
      entitiesWithPendingImageUpload,
    ).catch((error) =>
      this.logger.error(
        `Failed to emit sync events after bulk import of entities: ${getErrorMessage(error)}`,
        getErrorStack(error),
      ),
    );

    return {
      created: createdEntities.length,
      updated: updatedEntities.length,
      errors,
    };
  }

  /**
   * Emit events for bulk imported entities (async, non-blocking)
   * Skips entities with pending image uploads - they will emit events after image upload
   */
  private async emitBulkEntityEvents(
    tenantId: string,
    createdEntities: Entity[],
    updatedEntities: Entity[],
    previousById: Map<string, EntitySnapshot>,
    skipEntityIds: Set<string> = new Set(),
  ): Promise<void> {
    // Fetch full entity data with relations for all created/updated entities
    // Exclude entities with pending image uploads
    const allEntityIds = [
      ...createdEntities.map((e) => e.id),
      ...updatedEntities.map((e) => e.id),
    ].filter((id) => !skipEntityIds.has(id));

    if (allEntityIds.length === 0) return;

    const entitiesWithRelations = await this.prisma.entity.findMany({
      where: { tenantId, id: { in: allEntityIds } },
      include: entityEventInclude,
    });

    const createdEntityIds = new Set(createdEntities.map((e) => e.id));

    for (const entity of entitiesWithRelations) {
      const action = createdEntityIds.has(entity.id) ? 'created' : 'updated';
      await this.emitEntityEvent(
        tenantId,
        entity,
        action,
        previousById.get(entity.id),
      ).catch((err) => {
        this.logger.warn(
          `Failed to emit bulk ${action} event for entity ${entity.id}`,
          err,
        );
      });
    }
  }

  /**
   * Helper method to emit entity sync events
   */
  private async emitEntityEvent(
    tenantId: string,
    entity: EntityWithEventRelations,
    action: 'created' | 'updated',
    // The entity before an update, so integration-service can tell what changed
    previous?: EntitySnapshot,
  ): Promise<void> {
    try {
      // Fetch children for this entity
      const children = await this.prisma.entity.findMany({
        where: { tenantId, parentId: entity.id },
        select: {
          id: true,
          name: true,
          slug: true,
          image: true,
          position: true,
        },
        orderBy: { position: 'desc' },
      });

      // Fetch nodes linked to this entity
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
          nodeType: {
            select: { key: true, label: true },
          },
          nodeGroup: {
            select: { name: true, iconUrl: true, position: true },
          },
        },
        // Same order as integration-service's SourceDataService
        orderBy: { nodeGroup: { position: 'desc' } },
      });

      await this.eventBusService.publishEntityEvent({
        tenantId,
        resourceType: 'entity',
        resourceId: entity.id,
        action,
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
          createdAt: entity.createdAt.toISOString(),
          updatedAt: entity.updatedAt.toISOString(),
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
        previous,
      });
    } catch (error) {
      this.logger.error(
        `Failed to emit entity ${action} event for ${entity.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }

  /**
   * Update entity image (used by async image upload queue)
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
      const entity = await this.prisma.entity.update({
        where: { id, tenantId },
        data: { image },
        include: entityEventInclude,
      });
      this.logger.log(`Updated image for entity ${id}`);

      // Emit sync event so integration service can sync the updated image
      await this.emitEntityEvent(
        tenantId,
        entity,
        'updated',
        toEntitySnapshot(existing),
      ).catch((err) => {
        this.logger.warn(
          `Failed to emit image update event for entity ${id}`,
          err,
        );
      });

      return { success: true };
    } catch (error) {
      this.logger.error(
        `Failed to update image for entity ${id}: ${getErrorMessage(error)}`,
      );
      return { success: false };
    }
  }
}
