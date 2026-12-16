import { Injectable, NotFoundException } from '@nestjs/common';
import {
  bookingUrlFor,
  compareServicesForSync,
  currentPrice,
  DEFAULT_CURRENCY,
  deviceRepairsJsonLd,
  entityPageOrder,
  entityPageSelect,
  entityAttributesArgs,
  isOffered,
  loadTradeInDevice,
  loadTradeInPageTexts,
  locationJsonLd,
  locationPlace,
  openingHoursLabel,
  toOpeningHours,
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
  toEntityPages,
  toCustomFieldValues,
  toEntityAttributes,
  toRelatedServices,
} from '@app/shared';
import type {
  EntitySyncEvent,
  NodeSyncEvent,
  ServiceSyncEvent,
  LocationSyncEvent,
  TradeInSyncData,
} from '@app/shared';
import { Prisma } from '@prisma/client';

export type EntitySyncData = NonNullable<EntitySyncEvent['data']>;
export type NodeSyncData = NonNullable<NodeSyncEvent['data']>;
export type ServiceSyncData = NonNullable<ServiceSyncEvent['data']>;
export type LocationSyncData = NonNullable<LocationSyncEvent['data']>;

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
const activeLocationSelect = {
  name: true,
  slug: true,
  street: true,
  postalCode: true,
  city: true,
  country: true,
  latitude: true,
  longitude: true,
  phone: true,
  email: true,
  openingHours: true,
} satisfies Prisma.ShopLocationSelect;

// A page shows its own image, else its entity's; a service always its entity's
// (services have no image of their own since 2026-11-20, docs/design/images.md)
const pageImage = (
  own: string | null,
  entityImage: string | null | undefined,
): string | null => own || entityImage || null;

// An entity's image described: its alt text, else its name
const entityAltText = (entity: { imageAltText: string | null; name: string }) =>
  entity.imageAltText || entity.name;

// A page's image described: its alt text, else that of the image it shows (its own:
// its name; its entity's: the entity's alt text or name)
const pageAltText = (page: {
  imageAltText: string | null;
  image: string | null;
  name: string;
  entity: { imageAltText: string | null; name: string } | null;
}): string =>
  page.imageAltText ||
  (page.image || !page.entity ? page.name : entityAltText(page.entity));

// Every price the shop sends is in its profile's currency (a repair's own column is unused)
const shopCurrency = (profile: { currency: string } | null) =>
  profile?.currency ?? DEFAULT_CURRENCY;

// The active locations as the places an offer is available at (availableAtOrFrom)
const toPlaces = (
  locations: Prisma.ShopLocationGetPayload<{
    select: typeof activeLocationSelect;
  }>[],
) =>
  locations.map((location) =>
    locationPlace({
      ...location,
      openingHours: toOpeningHours(location.openingHours),
    }),
  );

@Injectable()
export class SourceDataService {
  constructor(private readonly prisma: PrismaService) {}

  // resourceType is a string because SyncResource stores it as one
  load(
    tenantId: string,
    resourceType: string,
    resourceId: string,
  ): Promise<
    | EntitySyncData
    | NodeSyncData
    | ServiceSyncData
    | LocationSyncData
    | TradeInSyncData
  > {
    switch (resourceType) {
      case 'entity':
        return this.entity(tenantId, resourceId);
      case 'node':
        return this.node(tenantId, resourceId);
      case 'service':
        return this.service(tenantId, resourceId);
      case 'location':
        return this.location(tenantId, resourceId);
      case 'trade_in':
        return this.tradeIn(tenantId, resourceId);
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
      imageAltText: entityAltText(entity),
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
      nodes: entity.nodes.map((node) => ({
        ...node,
        image: pageImage(node.image, entity.image),
      })),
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

    const [profile, pageRows, locations] = await Promise.all([
      this.businessProfile(tenantId),
      this.pagesOf(tenantId, node.entityId),
      // Only a device page with repairs names where they are offered
      node.entity?.services.length ? this.activeLocations(tenantId) : [],
    ]);
    const business = toBusinessSyncData(profile);
    const currency = shopCurrency(profile);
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
        priceIsFrom: s.priceIsFrom,
        currency,
        variantKey: s.serviceOption.key,
        image: node.entity?.image ?? null,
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
      imageAltText: pageAltText(node),
      image: pageImage(node.image, node.entity?.image),
      ownImage: node.image || null,
      ownImageAltText: node.image ? node.imageAltText || node.name : null,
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
            imageAltText: entityAltText(node.entity),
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
        toPlaces(locations),
      ),
      business,
      entityPages: toEntityPages(pageRows, node.id),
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
      relatedNodes: relatedNodes.map((related) => ({
        ...related,
        image: pageImage(related.image, node.entity?.image),
      })),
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
    const relatedServices = toRelatedServices(related).map((other) => ({
      ...other,
      image: service.entity.image,
    }));
    const [profile, locations, pageRows] = await Promise.all([
      this.businessProfile(tenantId),
      this.activeLocations(tenantId),
      this.pagesOf(tenantId, service.entityId),
    ]);
    const business = toBusinessSyncData(profile);
    const currency = shopCurrency(profile);
    const bookingUrl = bookingUrlFor(profile?.bookingUrl, {
      serviceSlug: service.slug,
      serviceName: service.name,
      entitySlug: service.entity.slug,
      entityName: service.entity.name,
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
    const entityAttributes = toEntityAttributes(service.entity.attributeValues);
    // Texts are sent filled in, so a store never resolves placeholders
    const texts = repairTexts(
      service,
      repairPlaceholderValues({
        ...service,
        entity: { name: service.entity.name, attributes: entityAttributes },
        currency,
        ...details,
        price,
        priceIsFrom: service.priceIsFrom,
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
      priceIsFrom: service.priceIsFrom,
      priceFrom,
      priceTo,
      business,
      bookingUrl,
      entityPages: toEntityPages(pageRows),
      currency,
      image: service.entity.image,
      isActive: service.isActive,
      isOffered: isOffered(service),
      ...details,
      ...texts,
      jsonLd: repairJsonLd({
        ...details,
        ...texts,
        name: service.name,
        ...pricing,
        priceIsFrom: service.priceIsFrom,
        currency,
        serviceTemplate: template,
        provider: organizationJsonLd(business),
        availableAtOrFrom: toPlaces(locations),
      }),
      createdAt: service.createdAt.toISOString(),
      updatedAt: service.updatedAt.toISOString(),
      entity: {
        id: service.entity.id,
        name: service.entity.name,
        slug: service.entity.slug,
        image: service.entity.image,
        imageAltText: entityAltText(service.entity),
        position: service.entity.position,
        attributes: entityAttributes,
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
        description: template.description as JsonObject | undefined,
        ...templateOptionColumns(template),
        iconUrl: template.iconUrl,
        customFields: toCustomFieldValues(template.customFields),
      },
      // In the shop's currency, like every price it sends
      relatedServices: relatedServices.map((other) => ({ ...other, currency })),
    };
  }

  /**
   * A device's trade-in entry (resourceId: the device's entity id). Not found when
   * the device is gone or has no base price: it has no entry then.
   */
  async tradeIn(tenantId: string, entityId: string): Promise<TradeInSyncData> {
    const [entity, tradeIn] = await Promise.all([
      this.prisma.entity.findFirst({
        where: { id: entityId, tenantId },
        select: { id: true, name: true, slug: true },
      }),
      loadTradeInDevice(this.prisma, tenantId, entityId),
    ]);
    if (!entity || !tradeIn || tradeIn.prices.length === 0) {
      throw new NotFoundException(
        `Entity ${entityId} not found or without a trade-in price`,
      );
    }
    const maxPrice = Math.max(...tradeIn.prices.map((row) => row.price));
    const texts = await loadTradeInPageTexts(
      this.prisma,
      tenantId,
      entity.id,
      maxPrice,
    );
    if (!texts) {
      throw new NotFoundException(`Entity ${entityId} not found`);
    }
    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      entity,
      maxPrice,
      tradeIn,
      ...texts,
    };
  }

  async location(
    tenantId: string,
    locationId: string,
  ): Promise<LocationSyncData> {
    const [location, profile] = await Promise.all([
      this.prisma.shopLocation.findFirst({
        where: { id: locationId, tenantId },
      }),
      this.businessProfile(tenantId),
    ]);
    if (!location) {
      throw new NotFoundException(`Location ${locationId} not found`);
    }
    const business = toBusinessSyncData(profile);
    const openingHours = toOpeningHours(location.openingHours);
    // A location without its own phone or e-mail shows the business's
    const contacts = {
      phone: location.phone ?? business.phone,
      email: location.email ?? business.email,
    };
    return {
      id: location.id,
      name: location.name,
      slug: location.slug,
      street: location.street,
      district: location.district,
      postalCode: location.postalCode,
      city: location.city,
      country: location.country,
      latitude: location.latitude,
      longitude: location.longitude,
      ...contacts,
      openingHours,
      openingHoursLabel: openingHoursLabel(openingHours, business.locale),
      isActive: location.isActive,
      position: location.position,
      createdAt: location.createdAt.toISOString(),
      updatedAt: location.updatedAt.toISOString(),
      business,
      jsonLd: locationJsonLd(
        { ...location, ...contacts, openingHours },
        business,
      ),
    };
  }

  // An entity's active pages of every group and type (entityPages)
  private pagesOf(tenantId: string, entityId: string | null) {
    if (!entityId) return Promise.resolve([]);
    return this.prisma.node.findMany({
      where: { tenantId, entityId, isActive: true },
      select: entityPageSelect,
      orderBy: entityPageOrder,
    });
  }

  // Where every repair is offered, in display order (a handful per shop)
  private activeLocations(tenantId: string) {
    return this.prisma.shopLocation.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      select: activeLocationSelect,
    });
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
        currency: true,
      },
    });
  }
}
