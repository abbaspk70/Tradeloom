import { Injectable, NotFoundException } from '@nestjs/common';
import {
  EventBusService,
  PrismaService,
  toLocationSnapshot,
  toSlug,
  apiError,
} from '@app/shared';
import type {
  CreateShopLocationDto,
  EventAction,
  LocationSnapshot,
  UpdateShopLocationDto,
} from '@app/shared';
import type { ShopLocation } from '@prisma/client';

/**
 * The shop's locations: addresses, contacts and opening hours, in display order.
 * Every write publishes a location sync event after it (data loaded when the job runs).
 */
@Injectable()
export class ShopLocationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  // A handful per shop: never paginated
  findAll(tenantId: string): Promise<ShopLocation[]> {
    return this.prisma.shopLocation.findMany({
      where: { tenantId },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
    });
  }

  async findOne(tenantId: string, id: string): Promise<ShopLocation> {
    const location = await this.prisma.shopLocation.findFirst({
      where: { id, tenantId },
    });
    if (!location) throw new NotFoundException(apiError('locationNotFound'));
    return location;
  }

  // A new location comes first; a slug taken in the tenant is a 409 (P2002)
  async create(
    tenantId: string,
    dto: CreateShopLocationDto,
  ): Promise<ShopLocation> {
    const last = await this.prisma.shopLocation.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    const location = await this.prisma.shopLocation.create({
      data: {
        ...dto,
        slug: dto.slug ?? toSlug(dto.name),
        openingHours: dto.openingHours ?? {},
        position: (last._max.position ?? -1) + 1,
        tenantId,
      },
    });
    await this.publish(tenantId, location.id, 'created');
    return location;
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateShopLocationDto,
  ): Promise<ShopLocation> {
    const before = await this.findOne(tenantId, id);
    const { openingHours, ...rest } = dto;
    const location = await this.prisma.shopLocation.update({
      where: { id },
      data: {
        ...rest,
        ...(openingHours && { openingHours }),
      },
    });
    await this.publish(tenantId, id, 'updated', toLocationSnapshot(before));
    return location;
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    const before = await this.findOne(tenantId, id);
    await this.prisma.shopLocation.delete({ where: { id } });
    await this.publish(tenantId, id, 'deleted', toLocationSnapshot(before));
    return { success: true };
  }

  // Locations whose position changed are re-synced (repairs list them in order)
  async reorder(tenantId: string, ids: string[]): Promise<ShopLocation[]> {
    const before = await this.findAll(tenantId);
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.shopLocation.updateMany({
          where: { id, tenantId },
          data: { position: ids.length - 1 - index },
        }),
      ),
    );
    const after = await this.findAll(tenantId);
    await Promise.all(
      after
        .map((location) => ({
          location,
          previous: before.find((row) => row.id === location.id),
        }))
        .filter(
          ({ location, previous }) => previous?.position !== location.position,
        )
        .map(({ location, previous }) =>
          this.publish(
            tenantId,
            location.id,
            'updated',
            previous && toLocationSnapshot(previous),
          ),
        ),
    );
    return after;
  }

  private publish(
    tenantId: string,
    resourceId: string,
    action: EventAction,
    previous?: LocationSnapshot,
  ): Promise<void> {
    return this.eventBus.publishLocationEvent({
      tenantId,
      resourceType: 'location',
      resourceId,
      action,
      timestamp: new Date(),
      data: null,
      ...(previous && { previous }),
    });
  }
}
