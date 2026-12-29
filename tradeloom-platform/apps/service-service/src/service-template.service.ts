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
  serviceOptionsArgs,
  serviceSnapshotSelect,
  templateOptionColumns,
  toServiceSnapshot,
  apiError,
} from '@app/shared';
import type {
  BulkImportServiceTemplatesDto,
  BulkImportServicesResult,
  CreateServiceTemplateDto,
  ReorderServiceTemplatesDto,
  UpdateServiceTemplateDto,
  DeleteImpact,
} from '@app/shared';
import { Prisma } from '@prisma/client';
import { CustomFieldService } from './custom-field.service';
import { ServiceOptionWriter } from './service-options';

// A template is always read with its options (display order)
const templateInclude = {
  options: serviceOptionsArgs,
} satisfies Prisma.ServiceTemplateInclude;

type TemplateWithOptions = Prisma.ServiceTemplateGetPayload<{
  include: typeof templateInclude;
}>;

// A template's synced columns, its options as sync data sends them
const syncedColumns = (template: TemplateWithOptions) => ({
  ...template,
  ...templateOptionColumns(template),
});

// A CSV cell of option names: "Original|Premium"
const optionNames = (cell?: string | null): string[] =>
  (cell ?? '')
    .split('|')
    .map((name) => name.trim())
    .filter(Boolean);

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
    private readonly options: ServiceOptionWriter,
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

    const created = await this.prisma.$transaction(async (tx) => {
      const template = await tx.serviceTemplate.create({
        data: {
          tenantId,
          key: dto.key,
          slug,
          name: dto.name,
          isActive: dto.isActive ?? true,
          position,
          description: dto.description ?? {},
          optionsLabel: dto.optionsLabel,
          namePattern: dto.namePattern || null,
          iconUrl: dto.iconUrl || null,
          warrantyMonths: dto.warrantyMonths,
          durationMinutes: dto.durationMinutes,
          durationMaxMinutes: dto.durationMaxMinutes,
          seoTitleTemplate: dto.seoTitleTemplate,
          seoDescriptionTemplate: dto.seoDescriptionTemplate,
          ...(dto.faq && { faq: dto.faq }),
          ...(customFields && { customFields }),
        },
      });
      await this.options.create(tx, tenantId, template.id, dto.options);
      return tx.serviceTemplate.findUniqueOrThrow({
        where: { id: template.id },
        include: templateInclude,
      });
    });
    // The chat answers from a type's FAQ; edits reach it through publishLookupChange
    if (dto.faq?.length) {
      await this.eventBus.noteForChat(tenantId, 'service_template', created.id);
    }
    return created;
  }

  async findAll(tenantId: string) {
    return capped(
      await this.prisma.serviceTemplate.findMany({
        where: { tenantId },
        include: templateInclude,
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'service-template.findAll',
    );
  }

  async findOne(tenantId: string, id: string) {
    const template = await this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
      include: templateInclude,
    });
    if (!template) {
      throw new NotFoundException(apiError('serviceTemplateNotFound'));
    }
    return template;
  }

  async update(tenantId: string, id: string, dto: UpdateServiceTemplateDto) {
    const existing = await this.findOne(tenantId, id);
    const customFields = await this.customFields.applyChanges(
      tenantId,
      existing.customFields,
      dto.customFields,
      'serviceTemplate',
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.serviceTemplate.update({
        where: { id },
        data: {
          ...(dto.key && { key: dto.key }),
          ...(dto.slug && { slug: dto.slug }),
          ...(dto.name && { name: dto.name }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
          ...(dto.description !== undefined && {
            description: dto.description as Prisma.InputJsonValue,
          }),
          ...(dto.optionsLabel !== undefined && {
            optionsLabel: dto.optionsLabel || null,
          }),
          // A changed pattern applies to new services; the rename action applies it
          // to existing ones
          ...(dto.namePattern !== undefined && {
            namePattern: dto.namePattern || null,
          }),
          ...(dto.iconUrl !== undefined && { iconUrl: dto.iconUrl || null }),
          ...(dto.warrantyMonths !== undefined && {
            warrantyMonths: dto.warrantyMonths,
          }),
          ...(dto.durationMinutes !== undefined && {
            durationMinutes: dto.durationMinutes,
          }),
          ...(dto.durationMaxMinutes !== undefined && {
            durationMaxMinutes: dto.durationMaxMinutes,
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
      if (dto.options) {
        await this.options.replace(tx, tenantId, id, dto.options);
      }
      return tx.serviceTemplate.findUniqueOrThrow({
        where: { id },
        include: templateInclude,
      });
    });
    // Its repairs copy its name, description, icon and option labels
    await this.eventBus.publishLookupChange(
      tenantId,
      'serviceTemplate',
      syncedColumns(existing),
      syncedColumns(updated),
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
      throw new NotFoundException(apiError('serviceTemplateNotFound'));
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
      throw new NotFoundException(apiError('serviceTemplateNotFound'));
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
    // Its FAQ leaves the chat's knowledge (its services go with announceCascade)
    await this.eventBus.noteForChat(tenantId, 'service_template', id);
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
    const results: BulkImportServicesResult = {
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

    for (const [index, template] of dto.templates.entries()) {
      try {
        const slug = template.slug || toSlug(template.name);
        const existing = await this.prisma.serviceTemplate.findUnique({
          where: { tenantId_slug: { tenantId, slug } },
          include: templateInclude,
        });

        // Columns the file has change; the others keep their values
        const customFields = await this.customFields.applyChanges(
          tenantId,
          existing?.customFields,
          template.customFields,
          'serviceTemplate',
        );
        const description = parseJsonCell(template.description);
        const data = {
          key: template.key,
          slug,
          name: template.name,
          ...(template.isActive !== undefined && {
            isActive: template.isActive,
          }),
          ...(description !== undefined && { description }),
          ...(template.iconUrl !== undefined && {
            iconUrl: template.iconUrl || null,
          }),
          ...(template.optionsLabel !== undefined && {
            optionsLabel: template.optionsLabel || null,
          }),
          ...(template.namePattern !== undefined && {
            namePattern: template.namePattern || null,
          }),
          ...(template.warrantyMonths !== undefined && {
            warrantyMonths: template.warrantyMonths,
          }),
          ...(template.durationMinutes !== undefined && {
            durationMinutes: template.durationMinutes,
          }),
          ...(template.durationMaxMinutes !== undefined && {
            durationMaxMinutes: template.durationMaxMinutes,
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
        const names = optionNames(template.options);

        if (existing) {
          const updated = await this.prisma.$transaction(async (tx) => {
            await tx.serviceTemplate.update({
              where: { id: existing.id },
              data,
            });
            await this.options.addNames(tx, tenantId, existing.id, names);
            return tx.serviceTemplate.findUniqueOrThrow({
              where: { id: existing.id },
              include: templateInclude,
            });
          });
          // Like an edit: re-sync what shows the columns the file changed
          await this.eventBus.publishLookupChange(
            tenantId,
            'serviceTemplate',
            syncedColumns(existing),
            syncedColumns(updated),
          );
          results.updated++;
        } else {
          const created = await this.prisma.$transaction(async (tx) => {
            const row = await tx.serviceTemplate.create({
              data: {
                ...data,
                description: description ?? {},
                tenantId,
                position: nextPosition++,
              },
            });
            await this.options.create(
              tx,
              tenantId,
              row.id,
              names.length > 0 ? names.map((label) => ({ label })) : undefined,
            );
            return row;
          });
          if (Array.isArray(created.faq) && created.faq.length > 0) {
            await this.eventBus.noteForChat(
              tenantId,
              'service_template',
              created.id,
            );
          }
          results.created++;
        }
      } catch (err) {
        results.errors.push({
          row: index + 1,
          error: `Service type "${template.name}": ${getErrorMessage(err)}`,
        });
      }
    }
    return results;
  }
}
