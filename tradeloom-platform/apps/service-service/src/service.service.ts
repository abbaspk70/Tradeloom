import {
  Injectable,
  BadRequestException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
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
} from '@app/shared';
import type {
  BulkUpdateServicesDto,
  BulkUpdateServicesResult,
  CreateServiceDto,
  ServiceQuery,
  UpdateServiceDto,
} from '@app/shared';
import { Prisma, ServiceTemplate } from '@prisma/client';
import { ServiceEvents, serviceEventInclude } from './service-events';
import { CustomFieldService } from './custom-field.service';
import { campaignColumns } from './campaign-columns';
import type { VariantSchema } from './variant-schema';

// Relations returned with a service by the read endpoints
const serviceListInclude = {
  serviceTemplate: true,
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
  ) {}

  private getValidVariantKeys(variantSchema: unknown): string[] {
    if (!variantSchema || typeof variantSchema !== 'object') {
      return [];
    }
    const schema = variantSchema as VariantSchema;
    if (!schema.options || !Array.isArray(schema.options)) {
      return [];
    }
    return schema.options
      .filter((opt) => opt.active !== false)
      .map((opt) => opt.key);
  }

  // The ids come from the client: connect() alone would link another tenant's
  // template, entity or variant and return its data in the response and sync event.
  private async verifyRelationsBelongToTenant(
    tenantId: string,
    ids: {
      serviceTemplateId?: string;
      entityId?: string;
      entityVariantId?: string | null;
    },
  ): Promise<ServiceTemplate | null> {
    const [template, entity, entityVariant] = await Promise.all([
      ids.serviceTemplateId
        ? this.prisma.serviceTemplate.findFirst({
            where: { id: ids.serviceTemplateId, tenantId },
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
    return template;
  }

  async create(tenantId: string, dto: CreateServiceDto) {
    const slug = dto.slug || toSlug(dto.name);
    const template = await this.verifyRelationsBelongToTenant(tenantId, dto);

    // Validate variantKey against template's variant schema
    if (dto.variantKey) {
      if (template && template.hasVariants && template.variantSchema) {
        const validKeys = this.getValidVariantKeys(template.variantSchema);
        if (validKeys.length > 0 && !validKeys.includes(dto.variantKey)) {
          throw new BadRequestException(
            `Invalid variantKey "${dto.variantKey}". Valid options: ${validKeys.join(', ')}`,
          );
        }
      }
    }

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
        variantKey: dto.variantKey,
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
        entity: { connect: { id: dto.entityId } },
        ...(dto.entityVariantId && {
          entityVariant: { connect: { id: dto.entityVariantId } },
        }),
      },
      include: serviceEventInclude,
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
      include: { serviceTemplate: true },
    });
    if (!existing) {
      throw new NotFoundException('Service not found');
    }

    const newTemplate = await this.verifyRelationsBelongToTenant(tenantId, dto);

    // Validate variantKey against template's variant schema
    if (dto.variantKey !== undefined) {
      const template = newTemplate ?? existing.serviceTemplate;

      if (template && template.hasVariants && template.variantSchema) {
        const validKeys = this.getValidVariantKeys(template.variantSchema);
        if (
          dto.variantKey &&
          validKeys.length > 0 &&
          !validKeys.includes(dto.variantKey)
        ) {
          throw new BadRequestException(
            `Invalid variantKey "${dto.variantKey}". Valid options: ${validKeys.join(', ')}`,
          );
        }
      }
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
        ...(dto.variantKey !== undefined && { variantKey: dto.variantKey }),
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
        ...(dto.entityId && { entity: { connect: { id: dto.entityId } } }),
        ...(dto.entityVariantId !== undefined && {
          entityVariant: dto.entityVariantId
            ? { connect: { id: dto.entityVariantId } }
            : { disconnect: true },
        }),
      },
      include: serviceEventInclude,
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
