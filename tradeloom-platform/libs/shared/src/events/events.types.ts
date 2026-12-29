/**
 * Event Types and Payloads
 *
 * Defines the structure of events published to the message broker
 */

import type {
  CustomFieldValues,
  FaqItem,
  OpeningHours,
  Provider,
  SetCollectionRuleDraft,
  TradeInDevice,
} from '@tradeloom/contracts';
import type { RepairDetails } from '../utils/repair-details';
import type { RepairTexts } from '../utils/repair-texts';
import type { CurrentPrice } from '../utils/campaign';
import type { JsonLd, RepairPriceSummary } from '../utils/structured-data';
import type { BusinessSyncData } from '../utils/business';
import type { EntityPages } from '../utils/entity-pages';
import type { EntityAttributes } from './entity-attributes';
import {
  EVENT_ACTIONS,
  LOOKUP_SYNCED_COLUMNS,
  RESOURCE_TYPES,
} from './events.constants';
import type {
  EntitySnapshot,
  NodeSnapshot,
  ServiceSnapshot,
  LocationSnapshot,
} from './sync-snapshots';

// Type helpers
export type EventAction = (typeof EVENT_ACTIONS)[keyof typeof EVENT_ACTIONS];
export type ResourceType = (typeof RESOURCE_TYPES)[keyof typeof RESOURCE_TYPES];

/**
 * Base event payload interface
 * All sync events must include these fields
 */
export interface BaseSyncEvent {
  tenantId: string;
  resourceType: ResourceType;
  resourceId: string;
  action: EventAction;
  timestamp: Date;
  // Set only for events published by a two-stage bulk sync
  metadata?: SyncEventMetadata;
  // Correlation id of the request that caused the event (set by EventBusService)
  correlationId?: string;
}

export type BulkSyncStage = 'stage1_creation' | 'stage2_relationships';

export interface SyncEventMetadata {
  bulkOperationId?: string;
  syncStage?: BulkSyncStage;
  /** The bulk operation's provider: a bulk job syncs to this provider only */
  provider?: Provider;
  /**
   * Set on a debounced re-sync of a resource whose data copies another one
   * (`<resourceType>:<resourceId>` of the change). Its data is loaded when the job
   * runs, and it schedules no dependents of its own, so re-syncs cannot cascade.
   */
  dependentOf?: string;
  /**
   * Set on a retry after a transient provider error: re-sync the resource's targets
   * that are `failed` when the job runs (data loaded then), only for `provider`.
   * Throws on another transient error so the job's backoff applies.
   */
  retryFailed?: boolean;
  /**
   * Set on a service job queued for the moment its campaign starts or ends (ISO
   * 8601): its data is loaded when the job runs and `previous` is the service just
   * before that moment, so lists showing its price are re-synced too.
   */
  campaignAt?: string;
}

/**
 * Entity sync event payload
 */
export interface EntitySyncEvent extends BaseSyncEvent {
  resourceType: 'entity';
  data: {
    id: string;
    name: string;
    slug: string;
    image?: string | null;
    // Its alt text, else its name
    imageAltText: string;
    // Attribute value labels per attribute key
    attributes: EntityAttributes;
    position: number;
    entityTypeId?: string | null;
    parentId?: string | null;
    // ISO 8601
    createdAt?: string;
    updatedAt?: string;
    // Include related data for mapping
    entityType?: {
      id: string;
      key: string;
      label: string;
    } | null;
    parent?: {
      id: string;
      name: string;
      slug: string;
      image?: string | null;
      entityType?: {
        key: string;
        label: string;
      } | null;
    } | null;
    // Children entities (position desc)
    children?: Array<{
      id: string;
      name: string;
      slug: string;
      image?: string | null;
      position?: number;
    }>;
    // Nodes linked to this entity (nodeGroup position desc)
    nodes?: Array<{
      id: string;
      name: string;
      slug: string;
      title?: string | null;
      shortDescription?: string | null;
      descriptionHtml?: string | null;
      image?: string | null;
      seoTitle?: string | null;
      seoDescription?: string | null;
      isActive: boolean;
      isPrimary: boolean;
      isMenuItem: boolean;
      position?: number;
      nodeType?: {
        key: string;
        label: string;
      } | null;
      nodeGroup?: {
        name: string;
        iconUrl?: string | null;
        position?: number;
      } | null;
    }>;
  } | null; // null for delete events
  // The resource before an update or delete (see sync-snapshots.ts)
  previous?: EntitySnapshot;
}

/**
 * Service sync event payload
 */
export interface ServiceSyncEvent extends BaseSyncEvent {
  resourceType: 'service';
  // RepairDetails: warranty, repair time and availability as the repair page shows them;
  // RepairTexts: description, part type, SEO and custom fields with placeholders filled;
  // CurrentPrice: price is the campaign price while one runs (regularPrice the normal one)
  data:
    | (RepairDetails &
        RepairTexts &
        CurrentPrice & {
          id: string;
          name: string;
          slug: string;
          sku?: string | null;
          variantKey?: string | null;
          variantLabel?: string | null;
          price?: number | null;
          // The price is a starting price ("från 1 990 kr")
          priceIsFrom: boolean;
          // The lowest and highest current price of its type for its entity and
          // variant (the options), itself included; null when none has a price
          priceFrom: number | null;
          priceTo: number | null;
          currency: string;
          // The shop (BusinessProfile): no name and the default locale without one
          business: BusinessSyncData;
          // The profile's booking link with this repair and its entity filled in
          bookingUrl: string | null;
          // Its entity's active pages, per node type key
          entityPages: EntityPages;
          image?: string | null;
          isActive: boolean;
          // Active and of an active type: listed by the store, its own page shown
          isOffered: boolean;
          // Structured data for the repair page (the store prints it)
          jsonLd: JsonLd;
          // ISO 8601
          createdAt?: string;
          updatedAt?: string;
          // Related data
          entity: {
            id: string;
            name: string;
            slug: string;
            image?: string | null;
            imageAltText: string;
            position?: number;
            attributes: EntityAttributes;
            entityType?: {
              id: string;
              key: string;
              label: string;
            } | null;
            parent?: {
              id: string;
              name: string;
              slug: string;
              image?: string | null;
            } | null;
          };
          entityVariant?: {
            id: string;
            name: string;
            slug: string;
          } | null;
          serviceTemplate: {
            id: string;
            key: string;
            name: string;
            slug: string;
            hasVariants: boolean;
            description?: Record<string, unknown>;
            variantSchema?: Record<string, unknown> | null;
            iconUrl: string | null;
            customFields: CustomFieldValues;
          };
          // Related services (same entity + same entityVariant, excluding current)
          relatedServices?:
            | {
                id: string;
                name: string;
                slug: string;
                sku?: string | null;
                variantKey?: string | null;
                price?: number | null;
                priceIsFrom: boolean;
                currency: string;
                image?: string | null;
                isActive: boolean;
                serviceTemplate?: {
                  id: string;
                  key: string;
                  name: string;
                  position: number;
                } | null;
              }[]
            | null;
        })
    | null; // null for delete events
  // The resource before an update or delete (see sync-snapshots.ts)
  previous?: ServiceSnapshot;
}

/**
 * Node sync event payload
 */
export interface NodeSyncEvent extends BaseSyncEvent {
  resourceType: 'node';
  // RepairPriceSummary: a device page's "från" price and repair count
  data:
    | (RepairPriceSummary & {
        // Structured data for a device's repair-price page; null without priced repairs
        jsonLd: JsonLd | null;
        // The shop (BusinessProfile): no name and the default locale without one
        business: BusinessSyncData;
        // Its entity's other active pages, per node type key ({} without an entity)
        entityPages: EntityPages;
        id: string;
        name: string;
        slug: string;
        position: number;
        isActive: boolean;
        isMenuItem: boolean;
        isPrimary: boolean;
        title?: string | null;
        shortDescription?: string | null;
        descriptionHtml?: string | null;
        seoTitle?: string | null;
        seoDescription?: string | null;
        // Its alt text, else its name (own image) or its entity's alt text or name
        imageAltText: string;
        // Its own image, else its entity's
        image?: string | null;
        // Its own image only, and that image's alt text (else its name): null without
        // one, for a store that shows the linked entity's image itself
        ownImage: string | null;
        ownImageAltText: string | null;
        parentId?: string | null;
        nodeTypeId?: string | null;
        // ISO 8601
        createdAt?: string;
        updatedAt?: string;
        // Related data
        entity?: {
          id: string;
          name: string;
          slug: string;
          image?: string | null;
          imageAltText: string;
          attributes: EntityAttributes;
          entityType?: {
            id: string;
            key: string;
            label: string;
          } | null;
          // Services linked to this entity (compareServicesForSync order)
          services?: Array<{
            id: string;
            name: string;
            slug: string;
            sku?: string | null;
            price?: number | null;
            priceIsFrom: boolean;
            currency: string;
            variantKey?: string | null;
            image?: string | null;
            isActive: boolean;
            serviceTemplate?: {
              id: string;
              key: string;
              name: string;
              position?: number;
            } | null;
            entityVariant?: {
              id: string;
              name: string;
            } | null;
          }>;
        } | null;
        nodeGroup?: {
          id: string;
          name: string;
          iconUrl?: string | null;
        } | null;
        nodeType?: {
          id: string;
          key: string;
          label: string;
          description?: string | null;
        } | null;
        parent?: {
          id: string;
          name: string;
          slug: string;
        } | null;
        // Full slug path from root to current node (e.g. ["services", "wellness", "massage"])
        pathSlugs?: string[] | null;
        // Children nodes (position desc)
        children?: Array<{
          id: string;
          name: string;
          slug: string;
          position?: number;
        }>;
        // Related nodes (nodes with same entityId and nodeGroupId, position desc)
        relatedNodes?: Array<{
          id: string;
          name: string;
          slug: string;
          title?: string | null;
          shortDescription?: string | null;
          descriptionHtml?: string | null;
          image?: string | null;
          isActive: boolean;
          isPrimary: boolean;
          position?: number;
          nodeType?: {
            key: string;
            label: string;
          } | null;
        }>;
      })
    | null; // null for delete events
  // The resource before an update or delete (see sync-snapshots.ts)
  previous?: NodeSnapshot;
}

export type LookupType = keyof typeof LOOKUP_SYNCED_COLUMNS;

/** A lookup edit that changed columns synced records copy (LOOKUP_QUEUE) */
/**
 * An approved content draft's collection rule (node-service → integration-service):
 * set as the page's collection rule override once the page's collection exists, then
 * the page is re-synced.
 */
export interface CollectionRuleRequest {
  tenantId: string;
  nodeId: string;
  provider: Provider;
  matchPolicy: SetCollectionRuleDraft['matchPolicy'];
  rules: SetCollectionRuleDraft['rules'];
  draftId: string;
  timestamp: Date;
  // Correlation id of the request that caused the event (set by EventBusService)
  correlationId?: string;
}

export interface LookupChangedEvent {
  tenantId: string;
  lookupType: LookupType;
  lookupId: string;
  changedColumns: string[];
  timestamp: Date;
  // Correlation id of the request that caused the event (set by EventBusService)
  correlationId?: string;
}

/**
 * Location sync event payload: one of the shop's locations (a store's location page)
 */
export interface LocationSyncEvent extends BaseSyncEvent {
  resourceType: 'location';
  data: LocationSyncData | null; // null for delete events
  // The location before an update or delete (see sync-snapshots.ts)
  previous?: LocationSnapshot;
}

/** A type, not an interface: sync data must stay a Record. */
export type LocationSyncData = {
  id: string;
  name: string;
  slug: string;
  street: string;
  district: string | null;
  postalCode: string;
  city: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  // Its own, else the business profile's
  phone: string | null;
  email: string | null;
  openingHours: OpeningHours;
  // One line per run of days with the same hours, in the profile's language
  // ("Måndag – Fredag: 10:00 – 18:00")
  openingHoursLabel: string;
  isActive: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
  business: BusinessSyncData;
  // A LocalBusiness of the business Organization (the store prints it)
  jsonLd: JsonLd;
};

/**
 * Trade-in sync event: the store's trade-in entry of one device (resourceId is the
 * device's entity id). Queued without data; a device without base prices has no
 * entry, so its job removes one synced before (docs/design/trade-in.md).
 */
export interface TradeInSyncEvent extends BaseSyncEvent {
  resourceType: 'trade_in';
  data: TradeInSyncData | null;
  // Nothing copies a trade-in entry, so no snapshot is needed
  previous?: undefined;
}

/** A type, not an interface: sync data must stay a Record. */
export type TradeInSyncData = {
  // The device's entity id, name and slug (the entry's handle)
  id: string;
  name: string;
  slug: string;
  // The device itself, for the reference to its own entry
  entity: { id: string; name: string; slug: string };
  // The highest base price ("we pay up to ...")
  maxPrice: number;
  // What the picker asks and the percentages, resolved for the device (loadTradeInDevice)
  tradeIn: TradeInDevice;
  // The page's texts, its own else the templates, placeholders filled (loadTradeInPageTexts)
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  faq: FaqItem[];
};

// Union type for all sync events
export type SyncEvent =
  | EntitySyncEvent
  | ServiceSyncEvent
  | NodeSyncEvent
  | LocationSyncEvent
  | TradeInSyncEvent;

// Job name type
export type SyncJobName = `${ResourceType}.${EventAction}`;

/**
 * Image upload job payload for async image processing
 */
export interface ImageUploadJob {
  tenantId: string;
  resourceType: 'entity' | 'node';
  resourceId: string;
  // The record's name when the copy was queued, shown if the copy fails
  recordName?: string;
  sourceUrl: string;
  // The record's image when the copy was queued: the copy is written back only while
  // the record still has it, so a newer image is never overwritten
  expectedImage: string | null;
  folder: string;
  publicId?: string;
  // Correlation id of the request that queued the upload (set by ImageQueueService)
  correlationId?: string;
}

/**
 * Image upload result
 */
export interface ImageUploadResult {
  success: boolean;
  resourceId: string;
  url?: string;
  error?: string;
}

/**
 * A note to chat-service (CHAT_INDEX_QUEUE): read this record again and update the
 * shop's knowledge copy. `all` rebuilds the shop's whole copy. No data: chat-service
 * reads the record when the job runs, as the sync jobs do.
 */
export type ChatIndexTarget =
  | 'entity'
  | 'service'
  | 'location'
  | 'trade_in'
  | 'service_template'
  // The trade-in pages' shared FAQ (no resourceId)
  | 'trade_in_faq'
  | 'business'
  | 'all';

export interface ChatIndexJob {
  tenantId: string;
  target: ChatIndexTarget;
  // The record's id; absent for `business` and `all`
  resourceId?: string;
  // Correlation id of the request that caused the note (set by EventBusService)
  correlationId?: string;
}
