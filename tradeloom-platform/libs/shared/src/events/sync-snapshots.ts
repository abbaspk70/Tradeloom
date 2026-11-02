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
  campaignPrice: true,
  campaignStartsAt: true,
  campaignEndsAt: true,
  currency: true,
  image: true,
  isActive: true,
} satisfies Prisma.ServiceSelect;

type EntitySnapshotRow = Prisma.EntityGetPayload<{
  select: typeof entitySnapshotSelect;
}>;
type NodeSnapshotRow = Prisma.NodeGetPayload<{
  select: typeof nodeSnapshotSelect;
}>;
type ServiceSnapshotRow = Prisma.ServiceGetPayload<{
  select: typeof serviceSnapshotSelect;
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
  currency: row.currency,
  image: row.image,
  isActive: row.isActive,
});
