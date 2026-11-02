import { Injectable, NotFoundException } from '@nestjs/common';
import {
  getErrorMessage,
  PrismaService,
  toSlug,
  capped,
  MAX_LIST_RESULTS,
  confirmDelete,
  EventBusService,
  NO_DELETE_IMPACT,
  serviceSnapshotSelect,
  toServiceSnapshot,
} from '@app/shared';
import type {
  BulkImportServiceTemplatesDto,
  CreateServiceTemplateDto,
  ReorderServiceTemplatesDto,
  UpdateServiceTemplateDto,
  DeleteImpact,
} from '@app/shared';
import { Prisma } from '@prisma/client';
import { CustomFieldService } from './custom-field.service';

// CSV cells hold JSON text; an empty or invalid cell falls back to the column default
const parseJsonCell = (
  text?: string | null,
): Prisma.InputJsonValue | undefined => {
  if (!text) return undefined;
  try {
    return JSON.parse(text) as Prisma.InputJsonValue;
  } catch {
    return undefined;
  }
};

@Injectable()
export class ServiceTemplateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
    private readonly customFields: CustomFieldService,
  ) {}

  async create(tenantId: string, dto: CreateServiceTemplateDto) {
    const slug = dto.slug || toSlug(dto.name);

    // Get max position
    const maxPosition = await this.prisma.serviceTemplate.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    const position = (maxPosition._max.position ?? -1) + 1;
    const customFields = await this.customFields.applyChanges(
      tenantId,
      {},
      dto.customFields,
      'serviceTemplate',
    );

    return this.prisma.serviceTemplate.create({
      data: {
        tenantId,
        key: dto.key,
        slug,
        name: dto.name,
        isActive: dto.isActive ?? true,
        isPrimary: dto.isPrimary ?? false,
        hasVariants: dto.hasVariants ?? false,
        position,
        description: dto.description ?? {},
        variantSchema: dto.hasVariants
          ? ((dto.variantSchema ?? Prisma.JsonNull) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        ui: dto.ui ?? {},
        warrantyMonths: dto.warrantyMonths,
        durationMinutes: dto.durationMinutes,
        seoTitleTemplate: dto.seoTitleTemplate,
        seoDescriptionTemplate: dto.seoDescriptionTemplate,
        ...(dto.faq && { faq: dto.faq }),
        ...(customFields && { customFields }),
      },
    });
  }

  async findAll(tenantId: string) {
    return capped(
      await this.prisma.serviceTemplate.findMany({
        where: { tenantId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'service-template.findAll',
    );
  }

  async findOne(tenantId: string, id: string) {
    const template = await this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
    });
    if (!template) {
      throw new NotFoundException('Service template not found');
    }
    return template;
  }

  async findBySlug(tenantId: string, slug: string) {
    const template = await this.prisma.serviceTemplate.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });
    if (!template) {
      throw new NotFoundException('Service template not found');
    }
    return template;
  }

  async update(tenantId: string, id: string, dto: UpdateServiceTemplateDto) {
    const existing = await this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Service template not found');
    }
    const customFields = await this.customFields.applyChanges(
      tenantId,
      existing.customFields,
      dto.customFields,
      'serviceTemplate',
    );

    const updated = await this.prisma.serviceTemplate.update({
      where: { id },
      data: {
        ...(dto.key && { key: dto.key }),
        ...(dto.slug && { slug: dto.slug }),
        ...(dto.name && { name: dto.name }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.isPrimary !== undefined && { isPrimary: dto.isPrimary }),
        ...(dto.hasVariants !== undefined && { hasVariants: dto.hasVariants }),
        ...(dto.description !== undefined && {
          description: dto.description as Prisma.InputJsonValue,
        }),
        ...(dto.variantSchema !== undefined && {
          variantSchema:
            dto.variantSchema === null
              ? Prisma.JsonNull
              : (dto.variantSchema as Prisma.InputJsonValue),
        }),
        ...(dto.ui !== undefined && { ui: dto.ui as Prisma.InputJsonValue }),
        ...(dto.warrantyMonths !== undefined && {
          warrantyMonths: dto.warrantyMonths,
        }),
        ...(dto.durationMinutes !== undefined && {
          durationMinutes: dto.durationMinutes,
        }),
        ...(dto.seoTitleTemplate !== undefined && {
          seoTitleTemplate: dto.seoTitleTemplate,
        }),
        ...(dto.seoDescriptionTemplate !== undefined && {
          seoDescriptionTemplate: dto.seoDescriptionTemplate,
        }),
        ...(dto.faq !== undefined && { faq: dto.faq }),
        ...(customFields && { customFields }),
      },
    });
    // Its repairs copy its name, description, icon and variant labels
    await this.eventBus.publishLookupChange(
      tenantId,
      'serviceTemplate',
      existing,
      updated,
    );
    return updated;
  }

  async reorder(tenantId: string, dto: ReorderServiceTemplatesDto) {
    const totalItems = dto.templateIds.length;
    const before = await this.prisma.serviceTemplate.findMany({
      where: { tenantId, id: { in: dto.templateIds } },
      select: { id: true, position: true },
    });
    await Promise.all(
      dto.templateIds.map((id, index) =>
        this.prisma.serviceTemplate.updateMany({
          where: { id, tenantId },
          data: { position: totalItems - 1 - index },
        }),
      ),
    );
    // Repairs are listed in template order on device pages
    for (const template of before) {
      const index = dto.templateIds.indexOf(template.id);
      await this.eventBus.publishLookupChange(
        tenantId,
        'serviceTemplate',
        template,
        { position: totalItems - 1 - index },
      );
    }
    return { success: true };
  }

  // What deleting a template takes with it: the database cascade removes its services
  async deleteImpact(tenantId: string, id: string): Promise<DeleteImpact> {
    const existing = await this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Service template not found');
    }
    const services = await this.prisma.service.count({
      where: { tenantId, serviceTemplateId: id },
    });
    return { ...NO_DELETE_IMPACT, services };
  }

  async delete(tenantId: string, id: string, cascade: boolean) {
    const existing = await this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Service template not found');
    }
    // Its services as they are, before the cascade removes them
    const removedServices = await this.prisma.service.findMany({
      where: { tenantId, serviceTemplateId: id },
      select: { id: true, ...serviceSnapshotSelect },
    });
    confirmDelete(
      { ...NO_DELETE_IMPACT, services: removedServices.length },
      cascade,
    );

    await this.prisma.serviceTemplate.delete({
      where: { id },
    });
    // So their repair pages go too, and the pages listing them are refreshed
    await this.eventBus.announceCascade(tenantId, `serviceTemplate:${id}`, {
      services: removedServices.map((row) => ({
        id: row.id,
        previous: toServiceSnapshot(row),
      })),
    });
    return { success: true };
  }

  async bulkImport(tenantId: string, dto: BulkImportServiceTemplatesDto) {
    const results: { created: number; updated: number; errors: string[] } = {
      created: 0,
      updated: 0,
      errors: [],
    };

    // Get max position
    const maxPosition = await this.prisma.serviceTemplate.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    let nextPosition = (maxPosition._max.position ?? -1) + 1;

    for (const template of dto.templates) {
      try {
        const slug = template.slug || toSlug(template.name);
        const existing = await this.prisma.serviceTemplate.findUnique({
          where: { tenantId_slug: { tenantId, slug } },
        });

        const hasVariants = template.hasVariants ?? false;
        // Columns the file has change; the others keep their values
        const customFields = await this.customFields.applyChanges(
          tenantId,
          existing?.customFields,
          template.customFields,
          'serviceTemplate',
        );
        const data = {
          key: template.key,
          slug,
          name: template.name,
          isActive: template.isActive ?? true,
          isPrimary: template.isPrimary ?? false,
          hasVariants,
          description: parseJsonCell(template.description) ?? {},
          variantSchema: hasVariants
            ? (parseJsonCell(template.variantSchema) ?? Prisma.JsonNull)
            : Prisma.JsonNull,
          ui: parseJsonCell(template.ui) ?? {},
          // A file without these columns keeps the stored values
          ...(template.warrantyMonths !== undefined && {
            warrantyMonths: template.warrantyMonths,
          }),
          ...(template.durationMinutes !== undefined && {
            durationMinutes: template.durationMinutes,
          }),
          ...(template.seoTitleTemplate !== undefined && {
            seoTitleTemplate: template.seoTitleTemplate,
          }),
          ...(template.seoDescriptionTemplate !== undefined && {
            seoDescriptionTemplate: template.seoDescriptionTemplate,
          }),
          ...(template.faq !== undefined && { faq: template.faq }),
          ...(customFields && { customFields }),
        };

        if (existing) {
          const updated = await this.prisma.serviceTemplate.update({
            where: { id: existing.id },
            data,
          });
          // Like an edit: re-sync what shows the columns the file changed
          await this.eventBus.publishLookupChange(
            tenantId,
            'serviceTemplate',
            existing,
            updated,
          );
          results.updated++;
        } else {
          await this.prisma.serviceTemplate.create({
            data: { ...data, tenantId, position: nextPosition++ },
          });
          results.created++;
        }
      } catch (err) {
        results.errors.push(
          `Template "${template.name}": ${getErrorMessage(err)}`,
        );
      }
    }
    return results;
  }
}
