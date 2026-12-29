import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  EventBusService,
  PrismaService,
  toSlug,
  pageArgs,
  toPage,
  toServiceSnapshot,
  percentOff,
  apiError,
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
import {
  assertCampaignBelowPrice,
  campaignColumns,
  campaignNotBelowPrice,
} from './campaign-columns';
import { ServiceIntegrity } from './service-integrity';

// Relations returned with a service by the reads, create and update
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
      throw new NotFoundException(apiError('serviceTemplateNotFound'));
    }
    if (ids.entityId && !entity) {
      throw new NotFoundException(apiError('entityNotFound'));
    }
    if (ids.entityVariantId && !entityVariant) {
      throw new NotFoundException(apiError('entityVariantNotFound'));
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

    assertCampaignBelowPrice(dto.price, dto.campaignPrice);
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
        priceIsFrom: dto.priceIsFrom,
        seoTitle: dto.seoTitle,
        seoDescription: dto.seoDescription,
        descriptionHtml: dto.descriptionHtml || null,
        isActive: dto.isActive ?? true,
        availability: dto.availability,
        leadTimeDays: dto.leadTimeDays,
        durationMinutes: dto.durationMinutes,
        durationMaxMinutes: dto.durationMaxMinutes,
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
      include: serviceListInclude,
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
      throw new NotFoundException(apiError('serviceNotFound'));
    }
    return service;
  }

  async update(tenantId: string, id: string, dto: UpdateServiceDto) {
    const existing = await this.prisma.service.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException(apiError('serviceNotFound'));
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

    // The values the update leaves: sent ones over stored ones
    assertCampaignBelowPrice(
      dto.price !== undefined ? dto.price : existing.price,
      dto.campaignPrice !== undefined
        ? dto.campaignPrice
        : existing.campaignPrice,
    );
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
        ...(dto.priceIsFrom !== undefined && {
          priceIsFrom: dto.priceIsFrom,
        }),
        ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
        ...(dto.seoDescription !== undefined && {
          seoDescription: dto.seoDescription,
        }),
        ...(dto.descriptionHtml !== undefined && {
          descriptionHtml: dto.descriptionHtml || null,
        }),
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
        ...(dto.durationMaxMinutes !== undefined && {
          durationMaxMinutes: dto.durationMaxMinutes,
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
      include: serviceListInclude,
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
      throw new NotFoundException(apiError('serviceNotFound'));
    }

    const { campaign, ...columns } = dto.data;
    // A service the change would leave with a campaign not below its price keeps
    // all its values and is reported
    const campaignOf = (row: (typeof before)[number]) => {
      if (campaign?.mode === 'percentOff') {
        return row.price != null
          ? percentOff(Number(row.price), campaign.percent)
          : null;
      }
      if (campaign?.mode === 'price') return campaign.price;
      if (campaign?.mode === 'clear') return null;
      return row.campaignPrice;
    };
    // Bulk edit never changes prices, only campaigns
    const skipped = before.filter((row) =>
      campaignNotBelowPrice(row.price, campaignOf(row)),
    );
    const changed = before.filter((row) => !skipped.includes(row));

    let count = 0;
    if (changed.length === 0) {
      // Nothing to write
    } else if (campaign?.mode === 'percentOff') {
      // Off each repair's own price; one without a price gets no campaign
      const updates = await this.prisma.$transaction(
        changed.map((row) =>
          this.prisma.service.updateMany({
            where: { tenantId, id: row.id },
            data: {
              ...columns,
              campaignPrice: campaignOf(row),
              ...campaignWindow(campaign),
            },
          }),
        ),
      );
      count = updates.reduce((sum, update) => sum + update.count, 0);
    } else {
      ({ count } = await this.prisma.service.updateMany({
        where: { tenantId, id: { in: changed.map((row) => row.id) } },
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
      new Map(changed.map((row) => [row.id, toServiceSnapshot(row)])),
    );
    return {
      updated: count,
      skipped: skipped.map((row) => ({ id: row.id, name: row.name })),
    };
  }

  async delete(tenantId: string, id: string) {
    const existing = await this.prisma.service.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException(apiError('serviceNotFound'));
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
