import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  EventBusService,
  PrismaService,
  toSlug,
  capped,
  MAX_LIST_RESULTS,
  pageArgs,
  toPage,
  toServiceSnapshot,
  percentOff,
  entityAttributesArgs,
  serviceOptionsArgs,
} from '@app/shared';
import type {
  BulkUpdateServicesDto,
  BulkUpdateServicesResult,
  CreateServiceDto,
  ServiceQuery,
  UpdateServiceDto,
} from '@app/shared';
import { Prisma } from '@prisma/client';
import { ServiceEvents } from './service-events';
import { CustomFieldService } from './custom-field.service';
import { campaignColumns } from './campaign-columns';
import { ServiceIntegrity } from './service-integrity';

// Relations returned with a service by create and update (and generation)
export const serviceResponseInclude = {
  serviceTemplate: { include: { options: serviceOptionsArgs } },
  serviceOption: true,
  entity: {
    include: {
      entityType: true,
      parent: { select: { id: true, name: true, slug: true, image: true } },
      attributeValues: entityAttributesArgs,
    },
  },
  entityVariant: true,
} satisfies Prisma.ServiceInclude;

// Relations returned with a service by the read endpoints
const serviceListInclude = {
  serviceTemplate: true,
  serviceOption: true,
  entity: true,
  entityVariant: true,
} satisfies Prisma.ServiceInclude;

// A bulk campaign's dates (the contract checks it ends after it starts)
const campaignWindow = (campaign: {
  startsAt?: string | null;
  endsAt?: string | null;
}) => ({
  campaignStartsAt: campaign.startsAt ? new Date(campaign.startsAt) : null,
  campaignEndsAt: campaign.endsAt ? new Date(campaign.endsAt) : null,
});

@Injectable()
export class ServiceService {
  private readonly logger = new Logger(ServiceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBusService: EventBusService,
    private readonly events: ServiceEvents,
    private readonly customFields: CustomFieldService,
    private readonly integrity: ServiceIntegrity,
  ) {}

  // The ids come from the client: connect() alone would link another tenant's
  // template, entity or variant and return its data in the response and sync event.
  private async verifyRelationsBelongToTenant(
    tenantId: string,
    ids: {
      serviceTemplateId?: string;
      entityId?: string;
      entityVariantId?: string | null;
    },
  ): Promise<void> {
    const [template, entity, entityVariant] = await Promise.all([
      ids.serviceTemplateId
        ? this.prisma.serviceTemplate.findFirst({
            where: { id: ids.serviceTemplateId, tenantId },
            select: { id: true },
          })
        : null,
      ids.entityId
        ? this.prisma.entity.findFirst({
            where: { id: ids.entityId, tenantId },
            select: { id: true },
          })
        : null,
      ids.entityVariantId
        ? this.prisma.entityVariant.findFirst({
            where: { id: ids.entityVariantId, tenantId },
            select: { id: true },
          })
        : null,
    ]);
    if (ids.serviceTemplateId && !template) {
      throw new NotFoundException('Service template not found');
    }
    if (ids.entityId && !entity) {
      throw new NotFoundException('Entity not found');
    }
    if (ids.entityVariantId && !entityVariant) {
      throw new NotFoundException('Entity variant not found');
    }
  }

  async create(tenantId: string, dto: CreateServiceDto) {
    const slug = dto.slug || toSlug(dto.name);
    await this.verifyRelationsBelongToTenant(tenantId, dto);
    const option = await this.integrity.resolveOption(
      tenantId,
      dto.serviceTemplateId,
      dto.serviceOptionId,
    );
    const entityVariantId = dto.entityVariantId ?? null;
    await this.integrity.assertVariantOfEntity(
      tenantId,
      dto.entityId,
      entityVariantId,
    );
    await this.integrity.assertCombinationFree(tenantId, {
      entityId: dto.entityId,
      serviceTemplateId: dto.serviceTemplateId,
      serviceOptionId: option.id,
      entityVariantId,
    });

    const customFields = await this.customFields.applyChanges(
      tenantId,
      {},
      dto.customFields,
      'service',
    );

    const service = await this.prisma.service.create({
      data: {
        name: dto.name,
        slug,
        sku: dto.sku,
        price: dto.price,
        currency: dto.currency ?? 'SEK',
        seoTitle: dto.seoTitle,
        seoDescription: dto.seoDescription,
        image: dto.image,
        icon: dto.icon,
        isActive: dto.isActive ?? true,
        availability: dto.availability,
        leadTimeDays: dto.leadTimeDays,
        durationMinutes: dto.durationMinutes,
        ...campaignColumns(dto),
        ...(customFields && { customFields }),
        tenant: { connect: { id: tenantId } },
        serviceTemplate: { connect: { id: dto.serviceTemplateId } },
        serviceOption: { connect: { id: option.id } },
        entity: { connect: { id: dto.entityId } },
        ...(entityVariantId && {
          entityVariant: { connect: { id: entityVariantId } },
        }),
      },
      include: serviceResponseInclude,
    });

    // Emit sync event
    await this.events.publish(tenantId, service, 'created');

    return service;
  }

  async findPage(tenantId: string, query: ServiceQuery) {
    const where: Prisma.ServiceWhereInput = {
      tenantId,
      ...(query.serviceTemplateId && {
        serviceTemplateId: query.serviceTemplateId,
      }),
      ...(query.entityId && { entityId: query.entityId }),
      ...(query.isActive !== undefined && { isActive: query.isActive }),
      ...(query.availability && { availability: query.availability }),
      ...(query.search && {
        OR: (['name', 'slug', 'sku'] as const).map((field) => ({
          [field]: { contains: query.search, mode: 'insensitive' as const },
        })),
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        include: serviceListInclude,
        // id breaks createdAt ties so rows cannot move between pages
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.service.count({ where }),
    ]);
    return toPage(rows, total, query);
  }

  async findOne(tenantId: string, id: string) {
    const service = await this.prisma.service.findFirst({
      where: { id, tenantId },
      include: serviceListInclude,
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return service;
  }

  async findBySlug(tenantId: string, slug: string) {
    const service = await this.prisma.service.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
      include: serviceListInclude,
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return service;
  }

  async findByEntity(tenantId: string, entityId: string) {
    return capped(
      await this.prisma.service.findMany({
        where: { tenantId, entityId },
        include: serviceListInclude,
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'service.findByEntity',
    );
  }

  async findByTemplate(tenantId: string, serviceTemplateId: string) {
    return capped(
      await this.prisma.service.findMany({
        where: { tenantId, serviceTemplateId },
        include: serviceListInclude,
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'service.findByTemplate',
    );
  }

  async update(tenantId: string, id: string, dto: UpdateServiceDto) {
    const existing = await this.prisma.service.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Service not found');
    }

    await this.verifyRelationsBelongToTenant(tenantId, dto);
    // The service as it will be: a new type needs one of its options (G4), a variant
    // must be its entity's (G5), and the combination must stay free. A change that
    // touches none of them (a price, a text) skips the checks.
    const serviceTemplateId =
      dto.serviceTemplateId ?? existing.serviceTemplateId;
    const templateChanged = serviceTemplateId !== existing.serviceTemplateId;
    let serviceOptionId = existing.serviceOptionId;
    const combinationChanged =
      templateChanged ||
      dto.serviceOptionId !== undefined ||
      dto.entityId !== undefined ||
      dto.entityVariantId !== undefined;
    if (combinationChanged) {
      if (dto.serviceOptionId || templateChanged) {
        serviceOptionId = (
          await this.integrity.resolveOption(
            tenantId,
            serviceTemplateId,
            dto.serviceOptionId,
          )
        ).id;
      }
      const entityId = dto.entityId ?? existing.entityId;
      const entityVariantId =
        dto.entityVariantId !== undefined
          ? dto.entityVariantId
          : existing.entityVariantId;
      await this.integrity.assertVariantOfEntity(
        tenantId,
        entityId,
        entityVariantId,
      );
      await this.integrity.assertCombinationFree(
        tenantId,
        { entityId, serviceTemplateId, serviceOptionId, entityVariantId },
        id,
      );
    }

    const customFields = await this.customFields.applyChanges(
      tenantId,
      existing.customFields,
      dto.customFields,
      'service',
    );

    const service = await this.prisma.service.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.slug && { slug: dto.slug }),
        ...(dto.sku !== undefined && { sku: dto.sku }),
        ...(dto.price !== undefined && { price: dto.price }),
        ...(dto.currency !== undefined && { currency: dto.currency }),
        ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
        ...(dto.seoDescription !== undefined && {
          seoDescription: dto.seoDescription,
        }),
        ...(dto.image !== undefined && { image: dto.image }),
        ...(dto.icon !== undefined && { icon: dto.icon }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.availability !== undefined && {
          availability: dto.availability,
        }),
        ...(dto.leadTimeDays !== undefined && {
          leadTimeDays: dto.leadTimeDays,
        }),
        ...(dto.durationMinutes !== undefined && {
          durationMinutes: dto.durationMinutes,
        }),
        ...campaignColumns(dto, existing),
        ...(customFields && { customFields }),
        ...(dto.serviceTemplateId && {
          serviceTemplate: { connect: { id: dto.serviceTemplateId } },
        }),
        ...(serviceOptionId !== existing.serviceOptionId && {
          serviceOption: { connect: { id: serviceOptionId } },
        }),
        ...(dto.entityId && { entity: { connect: { id: dto.entityId } } }),
        ...(dto.entityVariantId !== undefined && {
          entityVariant: dto.entityVariantId
            ? { connect: { id: dto.entityVariantId } }
            : { disconnect: true },
        }),
      },
      include: serviceResponseInclude,
    });

    // Emit sync event
    await this.events.publish(
      tenantId,
      service,
      'updated',
      toServiceSnapshot(existing),
    );

    return service;
  }

  /**
   * The same change to many services, e.g. their part availability. Every id must
   * belong to the tenant, or nothing changes. Each service gets an update event with
   * its row before the change.
   */
  async bulkUpdate(
    tenantId: string,
    dto: BulkUpdateServicesDto,
  ): Promise<BulkUpdateServicesResult> {
    const ids = [...new Set(dto.ids)];
    const before = await this.prisma.service.findMany({
      where: { tenantId, id: { in: ids } },
    });
    if (before.length !== ids.length) {
      throw new NotFoundException('Service not found');
    }

    const { campaign, ...columns } = dto.data;
    let count: number;
    if (campaign?.mode === 'percentOff') {
      // Off each repair's own price; one without a price gets no campaign
      const updates = await this.prisma.$transaction(
        before.map((row) =>
          this.prisma.service.updateMany({
            where: { tenantId, id: row.id },
            data: {
              ...columns,
              campaignPrice:
                row.price != null
                  ? percentOff(Number(row.price), campaign.percent)
                  : null,
              ...campaignWindow(campaign),
            },
          }),
        ),
      );
      count = updates.reduce((sum, update) => sum + update.count, 0);
    } else {
      ({ count } = await this.prisma.service.updateMany({
        where: { tenantId, id: { in: ids } },
        data: {
          ...columns,
          ...(campaign?.mode === 'price' && {
            campaignPrice: campaign.price,
            ...campaignWindow(campaign),
          }),
          ...(campaign?.mode === 'clear' && {
            campaignPrice: null,
            campaignStartsAt: null,
            campaignEndsAt: null,
          }),
        },
      }));
    }

    await this.events.publishBulk(
      tenantId,
      [],
      new Map(before.map((row) => [row.id, toServiceSnapshot(row)])),
    );
    return { updated: count };
  }

  async delete(tenantId: string, id: string) {
    const existing = await this.prisma.service.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Service not found');
    }

    await this.prisma.service.delete({
      where: { id },
    });

    // Emit delete event
    await this.eventBusService.publishServiceEvent({
      tenantId,
      resourceType: 'service',
      resourceId: id,
      action: 'deleted',
      timestamp: new Date(),
      data: null,
      previous: toServiceSnapshot(existing),
    });

    return { success: true };
  }
}
