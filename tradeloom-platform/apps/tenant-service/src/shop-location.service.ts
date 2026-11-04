import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, toSlug } from '@app/shared';
import type { CreateShopLocationDto, UpdateShopLocationDto } from '@app/shared';
import { Prisma } from '@prisma/client';
import type { ShopLocation } from '@prisma/client';

/** The shop's locations: addresses, contacts and opening hours, in display order. */
@Injectable()
export class ShopLocationService {
  constructor(private readonly prisma: PrismaService) {}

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
    if (!location) throw new NotFoundException(`Location ${id} not found`);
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
    return this.prisma.shopLocation.create({
      data: {
        ...dto,
        slug: dto.slug ?? toSlug(dto.name),
        openingHours: (dto.openingHours ?? {}) as Prisma.InputJsonObject,
        position: (last._max.position ?? -1) + 1,
        tenantId,
      },
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateShopLocationDto,
  ): Promise<ShopLocation> {
    await this.findOne(tenantId, id);
    const { openingHours, ...rest } = dto;
    return this.prisma.shopLocation.update({
      where: { id },
      data: {
        ...rest,
        ...(openingHours && {
          openingHours: openingHours as Prisma.InputJsonObject,
        }),
      },
    });
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    await this.findOne(tenantId, id);
    await this.prisma.shopLocation.delete({ where: { id } });
    return { success: true };
  }

  async reorder(tenantId: string, ids: string[]): Promise<ShopLocation[]> {
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.shopLocation.updateMany({
          where: { id, tenantId },
          data: { position: ids.length - 1 - index },
        }),
      ),
    );
    return this.findAll(tenantId);
  }
}
