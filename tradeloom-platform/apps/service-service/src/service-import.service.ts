import { Injectable, Logger } from '@nestjs/common';
import { ServiceOption, ServiceTemplate } from '@prisma/client';
import {
  getErrorMessage,
  getErrorStack,
  PrismaService,
  serviceOptionsArgs,
  toServiceSnapshot,
  toSlug,
} from '@app/shared';
import type { BulkImportServicesDto, ServiceSnapshot } from '@app/shared';
import { ServiceEvents } from './service-events';
import { CustomFieldService } from './custom-field.service';
import { campaignColumns } from './campaign-columns';
import { ServiceIntegrity } from './service-integrity';

/**
 * CSV bulk import of services: templates, entities, variants and options by name;
 * creates or updates each row (generation: ServiceGenerationService).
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
}
