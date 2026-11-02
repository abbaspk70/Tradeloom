import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  campaignMoments,
  compareServicesForSync,
  currentPrice,
  entityAttributesArgs,
  EventBusService,
  PrismaService,
  repairDetails,
  repairJsonLd,
  repairPlaceholderValues,
  repairTexts,
  toCustomFieldValues,
  toEntityAttributes,
  variantOptionLabel,
  withCurrentPrice,
} from '@app/shared';
import type { ServiceSnapshot } from '@app/shared';

// Relations loaded for services before emitting sync events
export const serviceEventInclude = {
  serviceTemplate: true,
  entity: {
    include: {
      entityType: true,
      parent: { select: { id: true, name: true, slug: true, image: true } },
      attributeValues: entityAttributesArgs,
    },
  },
  entityVariant: true,
} satisfies Prisma.ServiceInclude;

export type ServiceWithEventRelations = Prisma.ServiceGetPayload<{
  include: typeof serviceEventInclude;
}>;

/**
 * Builds and publishes service sync events: the data integration-service syncs a
 * service with (keep it in step with its SourceDataService). The service service
 * calls it after a write commits.
 */
@Injectable()
export class ServiceEvents {
  private readonly logger = new Logger(ServiceEvents.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  /**
   * Emit events for bulk imported services (async, non-blocking)
   */
  async publishBulk(
    tenantId: string,
    createdServiceIds: string[],
    updatedServices: Map<string, ServiceSnapshot>,
  ): Promise<void> {
    const allServiceIds = [...createdServiceIds, ...updatedServices.keys()];

    if (allServiceIds.length === 0) return;

    const servicesWithRelations = await this.prisma.service.findMany({
      where: { tenantId, id: { in: allServiceIds } },
      include: serviceEventInclude,
    });

    const createdServiceIdSet = new Set(createdServiceIds);

    for (const service of servicesWithRelations) {
      const action = createdServiceIdSet.has(service.id)
        ? 'created'
        : 'updated';
      await this.publish(
        tenantId,
        service,
        action,
        updatedServices.get(service.id),
      ).catch((err) => {
        this.logger.warn(
          `Failed to emit bulk ${action} event for service ${service.id}`,
          err,
        );
      });
    }
  }

  /**
   * Helper method to emit service sync events
   */
  async publish(
    tenantId: string,
    service: ServiceWithEventRelations,
    action: 'created' | 'updated',
    // The service before an update, so integration-service can tell what changed
    previous?: ServiceSnapshot,
  ): Promise<void> {
    try {
      // Compute variantLabel from variantSchema.options[variantKey]
      const variantLabel = variantOptionLabel(
        service.variantKey,
        service.serviceTemplate?.variantSchema,
      );

      // Fetch related services (same entity + same entityVariant, excluding current)
      const relatedServices = await this.getRelatedServices(
        tenantId,
        service.id,
        service.entityId,
        service.entityVariantId,
      );

      // The campaign price while one runs, with the normal price as regularPrice
      const pricing = currentPrice(service);
      const { price } = pricing;
      const details = repairDetails(service);
      // Texts are sent filled in, so a store never resolves placeholders
      const texts = repairTexts(
        service,
        repairPlaceholderValues({
          ...service,
          ...details,
          price,
          variantLabel,
        }),
      );

      await this.eventBus.publishServiceEvent({
        tenantId,
        resourceType: 'service',
        resourceId: service.id,
        action,
        timestamp: new Date(),
        data: {
          id: service.id,
          name: service.name,
          slug: service.slug,
          sku: service.sku,
          variantKey: service.variantKey,
          variantLabel,
          ...pricing,
          currency: service.currency,
          image: service.image,
          icon: service.icon,
          isActive: service.isActive,
          ...details,
          ...texts,
          jsonLd: repairJsonLd({
            ...details,
            ...texts,
            name: service.name,
            ...pricing,
            currency: service.currency,
            serviceTemplate: service.serviceTemplate,
          }),
          createdAt: service.createdAt.toISOString(),
          updatedAt: service.updatedAt.toISOString(),
          entity: {
            id: service.entity.id,
            name: service.entity.name,
            slug: service.entity.slug,
            image: service.entity.image,
            position: service.entity.position,
            attributes: toEntityAttributes(service.entity.attributeValues),
            entityType: service.entity.entityType
              ? {
                  id: service.entity.entityType.id,
                  key: service.entity.entityType.key,
                  label: service.entity.entityType.label,
                }
              : null,
            parent: service.entity.parent
              ? {
                  id: service.entity.parent.id,
                  name: service.entity.parent.name,
                  slug: service.entity.parent.slug,
                  image: service.entity.parent.image,
                }
              : null,
          },
          entityVariant: service.entityVariant
            ? {
                id: service.entityVariant.id,
                name: service.entityVariant.name,
                slug: service.entityVariant.slug,
              }
            : null,
          serviceTemplate: {
            id: service.serviceTemplate.id,
            key: service.serviceTemplate.key,
            name: service.serviceTemplate.name,
            slug: service.serviceTemplate.slug,
            isPrimary: service.serviceTemplate.isPrimary,
            hasVariants: service.serviceTemplate.hasVariants,
            description: service.serviceTemplate.description as Record<
              string,
              unknown
            >,
            variantSchema: service.serviceTemplate.variantSchema as Record<
              string,
              unknown
            > | null,
            ui: service.serviceTemplate.ui as Record<string, unknown>,
            customFields: toCustomFieldValues(
              service.serviceTemplate.customFields,
            ),
          },
          relatedServices,
        },
        previous,
      });
      // Its price switches when the campaign starts and ends
      for (const at of campaignMoments(service)) {
        await this.eventBus.scheduleCampaignSync(tenantId, service.id, at);
      }
    } catch (error) {
      this.logger.error(
        `Failed to emit service ${action} event for ${service.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }

  /**
   * Fetch related services — same entity + same entityVariant, excluding the given service.
   * Sorted by serviceTemplate.position desc, then variant option position desc.
   */
  private async getRelatedServices(
    tenantId: string,
    serviceId: string,
    entityId: string,
    entityVariantId: string | null,
  ) {
    const related = await this.prisma.service.findMany({
      where: {
        tenantId,
        entityId,
        entityVariantId: entityVariantId ?? null,
        id: { not: serviceId },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        variantKey: true,
        price: true,
        campaignPrice: true,
        campaignStartsAt: true,
        campaignEndsAt: true,
        currency: true,
        image: true,
        isActive: true,
        serviceTemplate: {
          select: {
            id: true,
            key: true,
            name: true,
            position: true,
            variantSchema: true,
          },
        },
      },
    });

    // Sort by serviceTemplate.position desc, then variant option position desc
    related.sort(compareServicesForSync);

    return related.map((s) => withCurrentPrice(s));
  }
}
