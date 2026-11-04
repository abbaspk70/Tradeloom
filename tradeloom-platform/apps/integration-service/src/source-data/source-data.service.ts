import { Injectable, NotFoundException } from '@nestjs/common';
import {
  bookingUrlFor,
  compareServicesForSync,
  currentPrice,
  deviceRepairsJsonLd,
  entityAttributesArgs,
  isOffered,
  priceRange,
  nodePathSlugs,
  organizationJsonLd,
  PrismaService,
  offeredServiceWhere,
  relatedServiceSelect,
  repairDetails,
  repairJsonLd,
  repairPlaceholderValues,
  repairPriceSummary,
  repairTexts,
  serviceOptionsArgs,
  templateOptionColumns,
  toBusinessSyncData,
  toCustomFieldValues,
  toEntityAttributes,
  toRelatedServices,
} from '@app/shared';
import type {
  EntitySyncEvent,
  NodeSyncEvent,
  ServiceSyncEvent,
} from '@app/shared';
import { Prisma } from '@prisma/client';

export type EntitySyncData = NonNullable<EntitySyncEvent['data']>;
export type NodeSyncData = NonNullable<NodeSyncEvent['data']>;
export type ServiceSyncData = NonNullable<ServiceSyncEvent['data']>;

const entityInclude = {
  entityType: true,
  parent: {
    select: {
      id: true,
      name: true,
      slug: true,
      image: true,
      entityType: { select: { key: true, label: true } },
    },
  },
  attributeValues: entityAttributesArgs,
  // Arrays are sent to providers in this order (e.g. Shopify list fields)
  children: {
    select: { id: true, name: true, slug: true, image: true, position: true },
    orderBy: { position: 'desc' },
  },
  nodes: {
    select: {
      id: true,
      name: true,
      slug: true,
      title: true,
      shortDescription: true,
      descriptionHtml: true,
      image: true,
      seoTitle: true,
      seoDescription: true,
      isActive: true,
      isPrimary: true,
      isMenuItem: true,
      position: true,
      nodeType: { select: { key: true, label: true } },
      nodeGroup: { select: { name: true, iconUrl: true, position: true } },
    },
    orderBy: { nodeGroup: { position: 'desc' } },
  },
} satisfies Prisma.EntityInclude;

const nodeInclude = {
  entity: {
    include: {
      entityType: true,
      attributeValues: entityAttributesArgs,
      services: {
        where: offeredServiceWhere,
        include: {
          serviceTemplate: true,
          serviceOption: true,
          entityVariant: true,
        },
      },
    },
  },
  nodeGroup: true,
  nodeType: { select: { id: true, key: true, label: true, description: true } },
  parent: { select: { id: true, name: true, slug: true } },
  children: {
    select: { id: true, name: true, slug: true, position: true },
    orderBy: { position: 'desc' },
  },
} satisfies Prisma.NodeInclude;

const relatedNodeSelect = {
  id: true,
  name: true,
  slug: true,
  title: true,
  shortDescription: true,
  descriptionHtml: true,
  image: true,
  isActive: true,
  isPrimary: true,
  position: true,
  nodeType: { select: { key: true, label: true } },
} satisfies Prisma.NodeSelect;

const serviceInclude = {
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

type JsonObject = Record<string, unknown>;

/**
 * The data an entity, node or service syncs with: the one loader for bulk
 * Stage 1, bulk Stage 2 / relationship retries, and manual sync, so every path
 * sends the same fields in the same order. Event jobs use it too: entity, node and
 * service events carry `data: null` and are loaded when the job runs.
 */
@Injectable()
export class SourceDataService {
  constructor(private readonly prisma: PrismaService) {}

  // resourceType is a string because SyncResource stores it as one
  load(
    tenantId: string,
    resourceType: string,
    resourceId: string,
  ): Promise<EntitySyncData | NodeSyncData | ServiceSyncData> {
    switch (resourceType) {
      case 'entity':
        return this.entity(tenantId, resourceId);
      case 'node':
        return this.node(tenantId, resourceId);
      case 'service':
        return this.service(tenantId, resourceId);
      default:
        return Promise.reject(
          new Error(`Unknown resource type: ${resourceType}`),
        );
    }
  }

  async entity(tenantId: string, entityId: string): Promise<EntitySyncData> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
      include: entityInclude,
    });
    if (!entity) throw new NotFoundException(`Entity ${entityId} not found`);

    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      image: entity.image,
      attributes: toEntityAttributes(entity.attributeValues),
      position: entity.position,
      entityTypeId: entity.entityTypeId,
      parentId: entity.parentId,
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
      entityType: entity.entityType
        ? {
            id: entity.entityType.id,
            key: entity.entityType.key,
            label: entity.entityType.label,
          }
        : null,
      parent: entity.parent,
      children: entity.children,
      nodes: entity.nodes,
    };
  }

  async node(tenantId: string, nodeId: string): Promise<NodeSyncData> {
    const node = await this.prisma.node.findFirst({
      where: { id: nodeId, tenantId },
      include: nodeInclude,
    });
    if (!node) throw new NotFoundException(`Node ${nodeId} not found`);

    // Nodes of the same entity in the same group, e.g. the other repairs of a device
    const relatedNodes =
      node.entityId && node.nodeGroupId
        ? await this.prisma.node.findMany({
            where: {
              tenantId,
              entityId: node.entityId,
              nodeGroupId: node.nodeGroupId,
              id: { not: node.id },
            },
            select: relatedNodeSelect,
            orderBy: { position: 'desc' },
          })
        : [];

    const business = toBusinessSyncData(await this.businessProfile(tenantId));
    const pathSlugs = await nodePathSlugs(node.id, (id) =>
      this.prisma.node.findFirst({
        where: { id, tenantId },
        select: { slug: true, parentId: true },
      }),
    );

    const services = [...(node.entity?.services ?? [])]
      .sort(compareServicesForSync)
      .map((s) => ({
        id: s.id,
        name: s.name,
        slug: s.slug,
        sku: s.sku,
        price: currentPrice(s).price,
        currency: s.currency,
        variantKey: s.serviceOption.key,
        image: s.image,
        isActive: s.isActive,
        serviceTemplate: {
          id: s.serviceTemplate.id,
          key: s.serviceTemplate.key,
          name: s.serviceTemplate.name,
          position: s.serviceTemplate.position,
        },
        entityVariant: s.entityVariant
          ? { id: s.entityVariant.id, name: s.entityVariant.name }
          : null,
      }));

    return {
      id: node.id,
      name: node.name,
      slug: node.slug,
      position: node.position,
      isActive: node.isActive,
      isMenuItem: node.isMenuItem,
      isPrimary: node.isPrimary,
      title: node.title,
      shortDescription: node.shortDescription,
      descriptionHtml: node.descriptionHtml,
      seoTitle: node.seoTitle,
      seoDescription: node.seoDescription,
      imageAltText: node.imageAltText,
      image: node.image,
      parentId: node.parentId,
      nodeTypeId: node.nodeTypeId,
      createdAt: node.createdAt.toISOString(),
      updatedAt: node.updatedAt.toISOString(),
      pathSlugs,
      entity: node.entity
        ? {
            id: node.entity.id,
            name: node.entity.name,
            slug: node.entity.slug,
            image: node.entity.image,
            attributes: toEntityAttributes(node.entity.attributeValues),
            entityType: node.entity.entityType
              ? {
                  id: node.entity.entityType.id,
                  key: node.entity.entityType.key,
                  label: node.entity.entityType.label,
                }
              : null,
            services,
          }
        : null,
      // A device's repair-price page: "från" price, count and structured data
      ...repairPriceSummary(services),
      jsonLd: deviceRepairsJsonLd(
        node.title || node.name,
        services,
        organizationJsonLd(business),
      ),
      business,
      nodeGroup: node.nodeGroup
        ? {
            id: node.nodeGroup.id,
            name: node.nodeGroup.name,
            iconUrl: node.nodeGroup.iconUrl,
          }
        : null,
      nodeType: node.nodeType,
      parent: node.parent,
      children: node.children,
      relatedNodes,
    };
  }

  async service(tenantId: string, serviceId: string): Promise<ServiceSyncData> {
    const service = await this.prisma.service.findFirst({
      where: { id: serviceId, tenantId },
      include: serviceInclude,
    });
    if (!service) throw new NotFoundException(`Service ${serviceId} not found`);

    // Services of the same entity and variant, e.g. the other repairs of a device model
    const related = await this.prisma.service.findMany({
      where: {
        tenantId,
        entityId: service.entityId,
        entityVariantId: service.entityVariantId ?? null,
        id: { not: service.id },
        ...offeredServiceWhere,
      },
      select: relatedServiceSelect,
    });
    const relatedServices = toRelatedServices(related);
    const profile = await this.businessProfile(tenantId);
    const business = toBusinessSyncData(profile);
    const bookingUrl = bookingUrlFor(profile?.bookingUrl, {
      serviceSlug: service.slug,
      entitySlug: service.entity.slug,
    });

    const template = service.serviceTemplate;
    // The option's label ('' for the unnamed option of a type without options)
    const variantLabel = service.serviceOption.label ?? '';
    // The campaign price while one runs, with the normal price as regularPrice
    const pricing = currentPrice(service);
    const { price } = pricing;
    // Its price among its type's other options for the device ("från 1 290 kr")
    const { priceFrom, priceTo } = priceRange([
      price,
      ...relatedServices
        .filter((other) => other.serviceTemplate.id === template.id)
        .map((other) => other.price),
    ]);
    const details = repairDetails(service, business.locale);
    // Texts are sent filled in, so a store never resolves placeholders
    const texts = repairTexts(
      service,
      repairPlaceholderValues({
        ...service,
        ...details,
        price,
        priceFrom,
        priceTo,
        bookingUrl,
        business,
        variantLabel,
      }),
    );
    return {
      id: service.id,
      name: service.name,
      slug: service.slug,
      sku: service.sku,
      variantKey: service.serviceOption.key,
      variantLabel,
      ...pricing,
      priceFrom,
      priceTo,
      business,
      bookingUrl,
      currency: service.currency,
      image: service.image,
      isActive: service.isActive,
      isOffered: isOffered(service),
      ...details,
      ...texts,
      jsonLd: repairJsonLd({
        ...details,
        ...texts,
        name: service.name,
        ...pricing,
        currency: service.currency,
        serviceTemplate: template,
        provider: organizationJsonLd(business),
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
        parent: service.entity.parent,
      },
      entityVariant: service.entityVariant
        ? {
            id: service.entityVariant.id,
            name: service.entityVariant.name,
            slug: service.entityVariant.slug,
          }
        : null,
      serviceTemplate: {
        id: template.id,
        key: template.key,
        name: template.name,
        slug: template.slug,
        isPrimary: template.isPrimary,
        description: template.description as JsonObject | undefined,
        ...templateOptionColumns(template),
        ui: template.ui as JsonObject | undefined,
        customFields: toCustomFieldValues(template.customFields),
      },
      relatedServices,
    };
  }

  // The shop's profile: its business and the language of the labels (none: Swedish)
  private businessProfile(tenantId: string) {
    return this.prisma.businessProfile.findUnique({
      where: { tenantId },
      select: {
        name: true,
        website: true,
        email: true,
        phone: true,
        bookingUrl: true,
        locale: true,
      },
    });
  }
}
