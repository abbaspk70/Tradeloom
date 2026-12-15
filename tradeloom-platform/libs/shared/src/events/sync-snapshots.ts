import type { Prisma } from '@prisma/client';
import {
  entityAttributesArgs,
  toEntityAttributes,
  type EntityAttributes,
} from './entity-attributes';
import { currentPrice } from '../utils/campaign';

/**
 * The columns of a resource that other resources' sync data copies or is grouped
 * and ordered by (a device's repairs list, a parent's children, path slugs).
 * Publishers send the snapshot from before an update or delete as the event's
 * `previous`; integration-service compares it with the row after the change to
 * decide which dependents to re-sync.
 */
export const entitySnapshotSelect = {
  parentId: true,
  entityTypeId: true,
  name: true,
  slug: true,
  image: true,
  imageAltText: true,
  position: true,
  attributeValues: entityAttributesArgs,
} satisfies Prisma.EntitySelect;

export const nodeSnapshotSelect = {
  parentId: true,
  entityId: true,
  nodeGroupId: true,
  nodeTypeId: true,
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
} satisfies Prisma.NodeSelect;

export const serviceSnapshotSelect = {
  entityId: true,
  entityVariantId: true,
  serviceTemplateId: true,
  serviceOptionId: true,
  name: true,
  slug: true,
  sku: true,
  price: true,
  priceIsFrom: true,
  campaignPrice: true,
  campaignStartsAt: true,
  campaignEndsAt: true,
  isActive: true,
} satisfies Prisma.ServiceSelect;

// A location's own columns: repairs list the active ones (availableAtOrFrom)
export const locationSnapshotSelect = {
  name: true,
  slug: true,
  street: true,
  district: true,
  postalCode: true,
  city: true,
  country: true,
  latitude: true,
  longitude: true,
  phone: true,
  email: true,
  openingHours: true,
  isActive: true,
  position: true,
} satisfies Prisma.ShopLocationSelect;

type EntitySnapshotRow = Prisma.EntityGetPayload<{
  select: typeof entitySnapshotSelect;
}>;
type NodeSnapshotRow = Prisma.NodeGetPayload<{
  select: typeof nodeSnapshotSelect;
}>;
type ServiceSnapshotRow = Prisma.ServiceGetPayload<{
  select: typeof serviceSnapshotSelect;
}>;
export type LocationSnapshot = Prisma.ShopLocationGetPayload<{
  select: typeof locationSnapshotSelect;
}>;

// Event payloads travel as JSON: attributes as the map sync data sends, price as a number
export type EntitySnapshot = Omit<EntitySnapshotRow, 'attributeValues'> & {
  attributes: EntityAttributes;
};
export type NodeSnapshot = NodeSnapshotRow;
// A service's price is the one it has at the snapshot's moment (a campaign price
// while one runs), so a campaign starting or ending counts as a price change
export type ServiceSnapshot = Omit<
  ServiceSnapshotRow,
  'price' | 'campaignPrice' | 'campaignStartsAt' | 'campaignEndsAt'
> & {
  price: number | null;
};

// Rows may carry more columns and relations; only the snapshot's are kept
export const toEntitySnapshot = (row: EntitySnapshotRow): EntitySnapshot => ({
  parentId: row.parentId,
  entityTypeId: row.entityTypeId,
  name: row.name,
  slug: row.slug,
  image: row.image,
  imageAltText: row.imageAltText,
  position: row.position,
  attributes: toEntityAttributes(row.attributeValues),
});

export const toNodeSnapshot = (row: NodeSnapshotRow): NodeSnapshot => ({
  parentId: row.parentId,
  entityId: row.entityId,
  nodeGroupId: row.nodeGroupId,
  nodeTypeId: row.nodeTypeId,
  name: row.name,
  slug: row.slug,
  title: row.title,
  shortDescription: row.shortDescription,
  descriptionHtml: row.descriptionHtml,
  image: row.image,
  seoTitle: row.seoTitle,
  seoDescription: row.seoDescription,
  isActive: row.isActive,
  isPrimary: row.isPrimary,
  isMenuItem: row.isMenuItem,
  position: row.position,
});

export const toServiceSnapshot = (
  row: ServiceSnapshotRow,
  at: Date = new Date(),
): ServiceSnapshot => ({
  entityId: row.entityId,
  entityVariantId: row.entityVariantId,
  serviceTemplateId: row.serviceTemplateId,
  serviceOptionId: row.serviceOptionId,
  name: row.name,
  slug: row.slug,
  sku: row.sku,
  price: currentPrice(row, at).price,
  priceIsFrom: row.priceIsFrom,
  isActive: row.isActive,
});

export const toLocationSnapshot = (
  row: LocationSnapshot,
): LocationSnapshot => ({
  name: row.name,
  slug: row.slug,
  street: row.street,
  district: row.district,
  postalCode: row.postalCode,
  city: row.city,
  country: row.country,
  latitude: row.latitude,
  longitude: row.longitude,
  phone: row.phone,
  email: row.email,
  openingHours: row.openingHours,
  isActive: row.isActive,
  position: row.position,
});
