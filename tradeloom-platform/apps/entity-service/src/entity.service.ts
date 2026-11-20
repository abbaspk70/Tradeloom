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
  pageArgs,
  toPage,
  toEntitySnapshot,
  toServiceSnapshot,
  entitySnapshotSelect,
  serviceSnapshotSelect,
  confirmDelete,
  descendantIds,
  NO_DELETE_IMPACT,
  queueImageUpload,
  releaseImages,
  imageToSave,
  isTenantImage,
  wouldCreateParentCycle,
} from '@app/shared';
import type {
  CreateEntityDto,
  DeleteImpact,
  EntityQuery,
  ReorderEntitiesDto,
  TreeNode,
  UpdateEntityDto,
} from '@app/shared';
import { Entity, EntityVariant, Prisma } from '@prisma/client';
import { EntityEvents } from './entity-events';

// Tree response: entity with its flattened variants and nested children

type EntityTreeNode = TreeNode<Entity & { variants: EntityVariant[] }>;

import { refuseUnlinkInUse } from './entity-variant-links';

// Cloudinary folder under the tenant's
const ENTITY_IMAGE_FOLDER = 'entities';
@Injectable()
export class EntityService {
  private readonly logger = new Logger(EntityService.name);

  // Our Cloudinary account: images there in the tenant's folder are stored as is
  private readonly cloudName: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.IMAGE) private readonly imageClient: ClientProxy,
    private readonly eventBusService: EventBusService,
    private readonly events: EntityEvents,
    config: ConfigService,
  ) {
    this.cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME') || undefined;
  }

  /**
   * Queues a copy of an imported image to Cloudinary (non-blocking); image-service
   * writes it back while the entity still has `expectedImage`.
   */
  queueImageUpload(
    tenantId: string,
    record: { id: string; slug: string; name: string },
    sourceUrl: string,
    expectedImage: string | null,
  ): void {
    queueImageUpload(this.imageClient, this.logger, {
      tenantId,
      resourceType: 'entity',
      resourceId: record.id,
      recordName: record.name,
      sourceUrl,
      expectedImage,
      folder: ENTITY_IMAGE_FOLDER,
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
      { tenantId, folder: ENTITY_IMAGE_FOLDER, publicId: slug },
      this.ownImage(tenantId),
    );
  }

  // Deletes the tenant's own Cloudinary images a committed write let go of, once no
  // entity or page uses them (best effort, see releaseImages)
  private releaseImages(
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

    const image = await this.imageToSave(tenantId, dto.image, null, slug);

    // Create entity with relations for event
    const entity = await this.prisma.entity.create({
      data: {
        name: dto.name,
        slug,
        image: image ?? null,
        imageAltText: dto.imageAltText?.trim() || null,
        parentId: dto.parentId || null,
        entityTypeId: dto.entityTypeId || null,
        position,
        tenantId,
      },
    });

    // Emit sync event
    await this.events.publish(tenantId, entity, 'created');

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

  // The entity's columns its sync snapshot needs (attribute values included)
  private async findForEvent(tenantId: string, id: string) {
    const entity = await this.prisma.entity.findFirst({
      where: { id, tenantId },
      select: { id: true, ...entitySnapshotSelect },
    });
    if (!entity) throw new NotFoundException('Entity not found');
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
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      include: {
        entityVariants: {
          include: {
            entityVariant: true,
          },
        },
      },
    });

    // Flatten the entity <-> variant links into variants
    return buildTree(
      entities.map(({ entityVariants, ...entity }) => ({
        ...entity,
        variants: entityVariants.map((link) => link.entityVariant),
      })),
      rootId,
    );
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateEntityDto,
  ): Promise<Entity> {
    const existingEntity = await this.findForEvent(tenantId, id);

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
        const parent = await this.prisma.entity.findFirst({
          where: { id: dto.parentId, tenantId },
        });
        if (!parent) {
          throw new NotFoundException('Parent entity not found');
        }
        // A loop would drop the entity and its subtree out of the tree
        if (
          await wouldCreateParentCycle(id, dto.parentId, (entityId) =>
            this.parentOf(tenantId, entityId),
          )
        ) {
          throw new ConflictException(
            'An entity cannot be moved under itself or one of its descendants',
          );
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

    const image = await this.imageToSave(
      tenantId,
      dto.image,
      existingEntity.image,
      dto.slug || existingEntity.slug,
    );

    const entity = await this.prisma.entity.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.slug && { slug: dto.slug }),
        ...(image !== undefined && { image }),
        ...(dto.imageAltText !== undefined && {
          imageAltText: dto.imageAltText?.trim() || null,
        }),
        ...(dto.parentId !== undefined && { parentId: dto.parentId }),
        ...(dto.entityTypeId !== undefined && {
          entityTypeId: dto.entityTypeId,
        }),
        ...(dto.position !== undefined && { position: dto.position }),
      },
    });

    // Emit sync event
    await this.events.publish(
      tenantId,
      entity,
      'updated',
      toEntitySnapshot(existingEntity),
    );
    if (image !== undefined) {
      await this.releaseImages(tenantId, [existingEntity.image], [image]);
    }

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
        select: { id: true, ...entitySnapshotSelect },
      });
      if (parent) {
        await this.events.publish(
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

  private async parentOf(tenantId: string, id: string): Promise<string | null> {
    const entity = await this.prisma.entity.findFirst({
      where: { id, tenantId },
      select: { parentId: true },
    });
    return entity?.parentId ?? null;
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
    // The entity as it was, for the delete event's snapshot
    const entity = await this.prisma.entity.findFirst({
      where: { id, tenantId },
      select: { id: true, ...entitySnapshotSelect },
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
    await this.releaseImages(tenantId, [
      entity.image,
      ...removedEntities.map((row) => row.image),
    ]);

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
      await refuseUnlinkInUse(tx, tenantId, entityId, {
        not: null,
        notIn: variantIds,
      });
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

  /**
   * Writes back an image image-service copied to Cloudinary after an import, only
   * while the entity still has the image it had when the copy was queued (an edit
   * meanwhile wins), and publishes the change.
   */
  async updateImage(
    tenantId: string,
    id: string,
    image: string,
    expectedImage: string | null,
  ): Promise<{ success: boolean }> {
    try {
      const existing = await this.findForEvent(tenantId, id);
      const { count } = await this.prisma.entity.updateMany({
        where: { id, tenantId, image: expectedImage },
        data: { image },
      });
      if (count === 0) {
        this.logger.log({
          event: 'image_copy_skipped',
          reason: 'image changed while copying',
          tenantId,
          resourceType: 'entity',
          resourceId: id,
        });
        return { success: false };
      }
      this.logger.log(`Updated image for entity ${id}`);

      await this.events
        .publish(tenantId, { id }, 'updated', toEntitySnapshot(existing))
        .catch((err) => {
          this.logger.warn(
            `Failed to emit image update event for entity ${id}: ${getErrorMessage(err)}`,
          );
        });
      await this.releaseImages(tenantId, [expectedImage], [image]);

      return { success: true };
    } catch (error) {
      this.logger.error(
        `Failed to update image for entity ${id}: ${getErrorMessage(error)}`,
      );
      return { success: false };
    }
  }
}
