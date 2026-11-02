import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma, ServiceOption, ServiceTemplate } from '@prisma/client';
import {
  getErrorMessage,
  getErrorStack,
  PrismaService,
  serviceOptionsArgs,
  toServiceSnapshot,
  toSlug,
} from '@app/shared';
import type {
  BulkImportServicesDto,
  GenerateServiceRequestDto,
  ServiceSnapshot,
} from '@app/shared';
import { ServiceEvents, serviceEventInclude } from './service-events';
import { CustomFieldService } from './custom-field.service';
import { campaignColumns } from './campaign-columns';
import { ServiceIntegrity } from './service-integrity';

type EntityWithVariants = Prisma.EntityGetPayload<{
  include: { entityVariants: { include: { entityVariant: true } } };
}>;

/**
 * Bulk creation of services: CSV import (templates, entities and variants by name; create or update per row) and generation from templates for chosen entities and variants.
 */
@Injectable()
export class ServiceImportService {
  private readonly logger = new Logger(ServiceImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: ServiceEvents,
    private readonly customFields: CustomFieldService,
    private readonly integrity: ServiceIntegrity,
  ) {}

  async bulkImport(tenantId: string, dto: BulkImportServicesDto) {
    const results: { created: number; updated: number; errors: string[] } = {
      created: 0,
      updated: 0,
      errors: [],
    };

    const createdServiceIds: string[] = [];
    // Updated services as they were, so their events say what changed
    const updatedServices = new Map<string, ServiceSnapshot>();

    for (const service of dto.services) {
      try {
        const slug = service.slug || toSlug(service.name);

        // Find service template by name (primary) or key (fallback for backwards compatibility)
        let template = await this.prisma.serviceTemplate.findFirst({
          where: {
            tenantId,
            name: { equals: service.serviceTemplate, mode: 'insensitive' },
          },
        });
        if (!template) {
          // Fallback to key lookup
          template = await this.prisma.serviceTemplate.findFirst({
            where: {
              tenantId,
              key: { equals: service.serviceTemplate, mode: 'insensitive' },
            },
          });
        }
        if (!template) {
          results.errors.push(
            `Service "${service.name}": Template "${service.serviceTemplate}" not found`,
          );
          continue;
        }

        // Find entity by name
        const entity = await this.prisma.entity.findFirst({
          where: {
            tenantId,
            name: { equals: service.entity, mode: 'insensitive' },
          },
        });
        if (!entity) {
          results.errors.push(
            `Service "${service.name}": Entity "${service.entity}" not found`,
          );
          continue;
        }

        // Entity variant by name, among the entity's own (optional)
        let entityVariantId: string | null | undefined =
          service.entityVariant === undefined ? undefined : null;
        if (service.entityVariant) {
          const link = await this.prisma.entityEntityVariant.findFirst({
            where: {
              tenantId,
              entityId: entity.id,
              entityVariant: {
                name: { equals: service.entityVariant, mode: 'insensitive' },
              },
            },
            select: { entityVariantId: true },
          });
          if (!link) {
            results.errors.push(
              `Service "${service.name}": Entity variant "${service.entityVariant}" is not one of ${entity.name}'s variants`,
            );
            continue;
          }
          entityVariantId = link.entityVariantId;
        }

        // Check if service with this slug already exists
        const existing = await this.prisma.service.findUnique({
          where: { tenantId_slug: { tenantId, slug } },
        });

        // The option by name or key; without one, the row keeps its option (same type)
        // or gets the type's only option
        const option = await this.optionOf(
          tenantId,
          template,
          service.serviceVariant,
          existing?.serviceTemplateId === template.id
            ? existing.serviceOptionId
            : undefined,
        );
        if (typeof option === 'string') {
          results.errors.push(`Service "${service.name}": ${option}`);
          continue;
        }
        await this.integrity.assertCombinationFree(
          tenantId,
          {
            entityId: entity.id,
            serviceTemplateId: template.id,
            serviceOptionId: option.id,
            entityVariantId:
              entityVariantId === undefined
                ? (existing?.entityVariantId ?? null)
                : entityVariantId,
          },
          existing?.id,
        );

        // Columns the file has change; the others keep their values
        const customFields = await this.customFields.applyChanges(
          tenantId,
          existing?.customFields,
          service.customFields,
          'service',
        );

        if (existing) {
          // Update existing service
          await this.prisma.service.update({
            where: { id: existing.id },
            data: {
              name: service.name,
              slug,
              sku: service.sku,
              price: service.price,
              // A column the file does not have keeps its value (undefined is not written)
              currency: service.currency || undefined,
              seoTitle: service.seoTitle,
              seoDescription: service.seoDescription,
              image: service.image,
              icon: service.icon,
              isActive: service.isActive,
              availability: service.availability,
              leadTimeDays: service.leadTimeDays,
              durationMinutes: service.durationMinutes,
              ...campaignColumns(service, existing),
              ...(customFields && { customFields }),
              serviceTemplate: { connect: { id: template.id } },
              serviceOption: { connect: { id: option.id } },
              entity: { connect: { id: entity.id } },
              // Not in the file: kept; null or empty: cleared
              ...(entityVariantId
                ? { entityVariant: { connect: { id: entityVariantId } } }
                : entityVariantId === null && {
                    entityVariant: { disconnect: true },
                  }),
            },
          });
          updatedServices.set(existing.id, toServiceSnapshot(existing));
          results.updated++;
        } else {
          // Create new service
          const created = await this.prisma.service.create({
            data: {
              name: service.name,
              slug,
              sku: service.sku,
              price: service.price,
              currency: service.currency || 'SEK',
              seoTitle: service.seoTitle,
              seoDescription: service.seoDescription,
              image: service.image,
              icon: service.icon,
              isActive: service.isActive ?? true,
              availability: service.availability,
              leadTimeDays: service.leadTimeDays,
              durationMinutes: service.durationMinutes,
              ...campaignColumns(service),
              ...(customFields && { customFields }),
              tenant: { connect: { id: tenantId } },
              serviceTemplate: { connect: { id: template.id } },
              serviceOption: { connect: { id: option.id } },
              entity: { connect: { id: entity.id } },
              ...(entityVariantId && {
                entityVariant: { connect: { id: entityVariantId } },
              }),
            },
          });
          createdServiceIds.push(created.id);
          results.created++;
        }
      } catch (err) {
        results.errors.push(
          `Service "${service.name}": ${getErrorMessage(err)}`,
        );
      }
    }

    // Emit events for created/updated services asynchronously
    void this.events
      .publishBulk(tenantId, createdServiceIds, updatedServices)
      .catch((error) =>
        this.logger.error(
          `Failed to emit sync events after bulk import of services: ${getErrorMessage(error)}`,
          getErrorStack(error),
        ),
      );

    return results;
  }

  /**
   * A CSV row's option: by name or key among its type's active options; without one,
   * the row's current option (same type) or the type's only option. A string is the
   * row's error.
   */
  private async optionOf(
    tenantId: string,
    template: ServiceTemplate,
    name: string | null | undefined,
    current: string | undefined,
  ): Promise<ServiceOption | string> {
    const options = await this.prisma.serviceOption.findMany({
      where: { tenantId, serviceTemplateId: template.id },
      ...serviceOptionsArgs,
    });
    // Named options a row may choose
    const choosable = options.filter(
      (option) => option.label && option.isActive,
    );
    if (name) {
      const wanted = name.toLowerCase();
      const option = choosable.find(
        (o) => o.label?.toLowerCase() === wanted || o.key === wanted,
      );
      return (
        option ??
        `Invalid service variant "${name}". Valid options: ${choosable
          .map((o) => o.label)
          .join(', ')}`
      );
    }
    const kept = options.find((option) => option.id === current);
    if (kept) return kept;
    if (options.length === 1) return options[0];
    return `Template "${template.name}" has options; choose one of ${choosable
      .map((o) => o.label)
      .join(', ')}`;
  }

  async generate(tenantId: string, dto: GenerateServiceRequestDto) {
    const results = { created: 0, errors: [] as string[] };

    // Fetch all entities with their variants
    const entities = await this.prisma.entity.findMany({
      where: { id: { in: dto.entityIds }, tenantId },
      include: {
        entityVariants: {
          where: { tenantId },
          include: { entityVariant: true },
        },
      },
    });

    // Fetch all templates with their options
    const templates = await this.prisma.serviceTemplate.findMany({
      where: { id: { in: dto.templateIds }, tenantId },
      include: { options: serviceOptionsArgs },
    });

    // Validate all entities and templates exist
    if (entities.length !== dto.entityIds.length) {
      throw new BadRequestException('One or more entities not found');
    }
    if (templates.length !== dto.templateIds.length) {
      throw new BadRequestException('One or more templates not found');
    }

    // Generate services for each combination
    for (const entity of entities) {
      // The ids come from the client: only the entity's own variants may be linked
      const requestedEntityVariantIds =
        dto.entityVariantSelections?.[entity.id] || [];
      const linkedEntityVariantIds = new Set(
        entity.entityVariants.map((link) => link.entityVariant.id),
      );
      const selectedEntityVariantIds = requestedEntityVariantIds.filter((id) =>
        linkedEntityVariantIds.has(id),
      );
      const unlinkedCount =
        requestedEntityVariantIds.length - selectedEntityVariantIds.length;
      if (unlinkedCount > 0) {
        results.errors.push(
          `Entity "${entity.name}": ${unlinkedCount} selected entity variant(s) not linked to it`,
        );
        // Generating without a variant instead would create services nobody chose
        if (selectedEntityVariantIds.length === 0) continue;
      }

      for (const template of templates) {
        // A template with several options makes one service per selected option
        // (only its own, active ones); one with a single option needs no choice
        let options: ServiceOption[] = template.options;
        if (template.options.length > 1) {
          const selectedOptionIds = dto.optionSelections?.[template.id] || [];
          options = template.options.filter(
            (option) =>
              option.isActive && selectedOptionIds.includes(option.id),
          );
          if (options.length === 0) {
            results.errors.push(
              `Template "${template.name}" has variants but no variant options selected`,
            );
            continue;
          }
        }
        // ...times each selected entity variant, if any
        const entityVariantIds: (string | undefined)[] =
          selectedEntityVariantIds.length > 0
            ? selectedEntityVariantIds
            : [undefined];

        // Each combination on its own: one that already exists must not stop the rest
        for (const entityVariantId of entityVariantIds) {
          for (const option of options) {
            try {
              await this.createGeneratedService(
                tenantId,
                entity,
                template,
                option,
                entityVariantId,
                dto.price,
                dto.currency,
              );
              results.created++;
            } catch (err) {
              results.errors.push(
                `Entity "${entity.name}" + Template "${template.name}": ${getErrorMessage(
                  err,
                )}`,
              );
            }
          }
        }
      }
    }

    return results;
  }

  private async createGeneratedService(
    tenantId: string,
    entity: EntityWithVariants,
    template: ServiceTemplate,
    option: ServiceOption,
    entityVariantId?: string,
    price?: number | null,
    currency?: string,
  ) {
    // Build service name: entity.name entity_variant.name (if any) template.name option.label
    const nameParts = [entity.name];

    // Add entity variant name if provided
    if (entityVariantId) {
      const entityVariant = entity.entityVariants.find(
        (ev) => ev.entityVariant.id === entityVariantId,
      );
      if (entityVariant) {
        nameParts.push(entityVariant.entityVariant.name);
      }
    }

    // Add template name
    nameParts.push(template.name);

    // Add the option's name (an unnamed option adds none)
    if (option.label) {
      nameParts.push(option.label);
    }

    const name = nameParts.join(' ');
    const slug = toSlug(name);

    // The same combination under another name (a renamed entity or option) is a duplicate too
    await this.integrity.assertCombinationFree(tenantId, {
      entityId: entity.id,
      serviceTemplateId: template.id,
      serviceOptionId: option.id,
      entityVariantId: entityVariantId ?? null,
    });
    const existing = await this.prisma.service.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });

    if (existing) {
      throw new BadRequestException(
        `Service with slug "${slug}" already exists`,
      );
    }

    // Create the service
    const service = await this.prisma.service.create({
      data: {
        name,
        slug,
        // No price: not offered on the store until one is set
        price: price ?? null,
        currency: currency ?? 'SEK',
        isActive: true,
        tenant: { connect: { id: tenantId } },
        serviceTemplate: { connect: { id: template.id } },
        serviceOption: { connect: { id: option.id } },
        entity: { connect: { id: entity.id } },
        ...(entityVariantId && {
          entityVariant: { connect: { id: entityVariantId } },
        }),
      },
      include: serviceEventInclude,
    });

    // Emit sync event for generated service
    await this.events.publish(tenantId, service, 'created');

    return service;
  }
}
