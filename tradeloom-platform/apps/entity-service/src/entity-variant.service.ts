import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@app/shared/prisma/prisma.service';
import { EntityVariant, Entity, EntityEntityVariant } from '@prisma/client';
import type {
  CreateEntityVariantDto,
  ReorderEntityVariantsDto,
  UpdateEntityVariantDto,
} from '@app/shared';
import {
  toSlug,
  capped,
  MAX_LIST_RESULTS,
  refuseDeleteInUse,
  EventBusService,
  apiError,
} from '@app/shared';
import { refuseUnlinkInUse } from './entity-variant-links';

@Injectable()
export class EntityVariantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  private async getNextPosition(tenantId: string): Promise<number> {
    const maxPosition = await this.prisma.entityVariant.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    return (maxPosition._max.position ?? -1) + 1;
  }

  async create(
    tenantId: string,
    dto: CreateEntityVariantDto,
  ): Promise<EntityVariant> {
    const slug = dto.slug || toSlug(dto.name);

    const existing = await this.prisma.entityVariant.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });

    if (existing) {
      throw new ConflictException(apiError('entityVariantSlugTaken', { slug }));
    }

    const position = dto.position ?? (await this.getNextPosition(tenantId));

    return this.prisma.entityVariant.create({
      data: {
        name: dto.name,
        slug,
        position,
        tenantId,
      },
    });
  }

  async findAll(tenantId: string): Promise<EntityVariant[]> {
    return capped(
      await this.prisma.entityVariant.findMany({
        where: { tenantId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'entity-variant.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<EntityVariant> {
    const variant = await this.prisma.entityVariant.findFirst({
      where: { id, tenantId },
    });

    if (!variant) {
      throw new NotFoundException(apiError('entityVariantNotFound'));
    }

    return variant;
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateEntityVariantDto,
  ): Promise<EntityVariant> {
    const variant = await this.findOne(tenantId, id);

    if (dto.slug && dto.slug !== variant.slug) {
      const existing = await this.prisma.entityVariant.findUnique({
        where: { tenantId_slug: { tenantId, slug: dto.slug } },
      });
      if (existing) {
        throw new ConflictException(
          apiError('entityVariantSlugTaken', { slug: dto.slug }),
        );
      }
    }

    const updated = await this.prisma.entityVariant.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.slug && { slug: dto.slug }),
        ...(dto.position !== undefined && { position: dto.position }),
      },
    });
    // Repairs of this variant show its name
    await this.eventBus.publishLookupChange(
      tenantId,
      'entityVariant',
      variant,
      updated,
    );
    return updated;
  }

  async reorder(
    tenantId: string,
    dto: ReorderEntityVariantsDto,
  ): Promise<EntityVariant[]> {
    const totalItems = dto.variantIds.length;
    const updates = dto.variantIds.map((variantId, index) =>
      this.prisma.entityVariant.updateMany({
        where: { id: variantId, tenantId },
        data: { position: totalItems - 1 - index },
      }),
    );

    await this.prisma.$transaction(updates);

    return this.findAll(tenantId);
  }

  async delete(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);
    refuseDeleteInUse(
      await this.prisma.service.count({
        where: { tenantId, entityVariantId: id },
      }),
      'entityVariant',
      'service',
    );
    await this.prisma.entityVariant.delete({ where: { id } });
    return { success: true };
  }

  async linkEntity(
    tenantId: string,
    entityId: string,
    entityVariantId: string,
  ): Promise<EntityEntityVariant> {
    // Verify entity exists
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
    });
    if (!entity) {
      throw new NotFoundException(apiError('entityNotFound'));
    }

    // Verify variant exists
    const variant = await this.prisma.entityVariant.findFirst({
      where: { id: entityVariantId, tenantId },
    });
    if (!variant) {
      throw new NotFoundException(apiError('entityVariantNotFound'));
    }

    // Check if link already exists
    const existing = await this.prisma.entityEntityVariant.findUnique({
      where: { entityId_entityVariantId: { entityId, entityVariantId } },
    });
    if (existing) {
      return existing;
    }

    return this.prisma.entityEntityVariant.create({
      data: { tenantId, entityId, entityVariantId },
    });
  }

  async unlinkEntity(
    tenantId: string,
    entityId: string,
    entityVariantId: string,
  ): Promise<{ success: boolean }> {
    const link = await this.prisma.entityEntityVariant.findFirst({
      where: { entityId, entityVariantId, tenantId },
    });
    if (!link) {
      throw new NotFoundException(apiError('variantLinkNotFound'));
    }
    await refuseUnlinkInUse(this.prisma, tenantId, entityId, {
      equals: entityVariantId,
    });

    await this.prisma.entityEntityVariant.delete({ where: { id: link.id } });
    return { success: true };
  }

  async getEntitiesForVariant(
    tenantId: string,
    entityVariantId: string,
  ): Promise<Entity[]> {
    await this.findOne(tenantId, entityVariantId);

    const links = await this.prisma.entityEntityVariant.findMany({
      where: { entityVariantId, tenantId },
      include: { entity: true },
    });

    return links.map((link) => link.entity);
  }

  async getVariantsForEntity(
    tenantId: string,
    entityId: string,
  ): Promise<EntityVariant[]> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
    });
    if (!entity) {
      throw new NotFoundException(apiError('entityNotFound'));
    }

    const links = await this.prisma.entityEntityVariant.findMany({
      where: { entityId, tenantId },
      include: { entityVariant: true },
    });

    return links.map((link) => link.entityVariant);
  }
}
