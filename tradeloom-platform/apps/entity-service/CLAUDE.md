# Entity Service — CLAUDE.md

## Overview

Manages the product/item catalogue. Entities are hierarchical (parent → children) typed items (devices, brands, series, categories). Each entity can have typed attributes, attribute values, and variants.

## Port

```
4003 (TCP — internal only)
```

## Responsibilities

- CRUD for `Entity`, `EntityType`, `EntityAttribute`, `AttributeValue`, `EntityAttributeValue`, `EntityVariant`
- Hierarchical entity trees (parent/child via `parentId`)
- Attribute schema management (defining filterable attributes like Color, Storage)
- Variant management (many-to-many Entity ↔ EntityVariant)
- Emits domain events via `EventBusService` on create/update/delete

## Source Structure

```
src/
  entity.module.ts                        # Imports PrismaModule, EventBusModule, TradeInModule, ClientsModule (IMAGE)
  entity.controller.ts                    # TCP handlers for Entity CRUD
  entity.service.ts
  entity-events.ts                        # EntityEvents: publishes the sync events (no data: integration-service loads it)
  entity-import.service.ts                # EntityImportService: CSV bulk import (parent and variants by id, slug or name; type by id, key or label; RecordIndex)
  entity-type.controller.ts               # TCP handlers for EntityType CRUD
  entity-type.service.ts
  entity-attribute.controller.ts          # TCP handlers for EntityAttribute CRUD
  entity-attribute.service.ts
  entity-attribute-value.controller.ts    # TCP handlers for EntityAttributeValue CRUD
  entity-attribute-value.service.ts
  entity-variant.controller.ts            # TCP handlers for EntityVariant CRUD
  entity-variant.service.ts
  trade-in/                               # TradeInModule (own folder: reads entities and attributes, never writes them)
    trade-in.controller.ts                # TCP handlers (settings, questions, prices, one device)
    trade-in.service.ts                   # TradeInService: questions with their answers, limits and percentages; rounding; a device resolved
    trade-in-price.service.ts             # TradeInPriceService: base prices per device and storage size, CSV import
    trade-in-page.service.ts              # TradeInPageService: page templates + shared FAQ, a device's own texts (TradeInPageText), the page preview (loadTradeInPageTexts)
    priced-sizes.ts                       # refuseUnassignPricedSizes: a priced size stays assigned (attribute screen, entity import)
    requests/                             # The store's sale baskets (step 4): TradeInRequestService (create recalculates with priceDevice,
                                          # payout sealed with FieldCipher, numbered from 1001, then the customer's confirmation and the shop's alert queued with EmailOutbox; list, one, update (with "Notify the customer" a status email 3–6 queued after the save, once per status; customerNote, returnMethod), delete; eraseExpired),
                                          # TradeInRequestRetention (erases personal data 3 months after closing, every 6 hours)
  unused-images.service.ts                # UnusedImagesService: images in the tenant's Cloudinary folder no record uses (report; deletes only the chosen ones)
  main.ts
```

## Key Models (Prisma)

### EntityType
Classifies entities: `device`, `brand`, `series`, `category`, etc.

| Field   | Notes                    |
|---------|--------------------------|
| `key`   | Unique per tenant        |
| `label` | Human-readable display   |

### Entity
The core item record.

| Field          | Notes                                   |
|----------------|-----------------------------------------|
| `slug`         | Unique per tenant                       |
| `entityTypeId` | Optional FK → EntityType                |
| `parentId`     | Self-referential hierarchy              |
| `image`, `imageAltText` | The main image (pages without their own show it) and its description; blank alt text is stored as null and synced as the name |

### EntityAttribute + AttributeValue
Defines attribute schemas and their predefined values.

- `EntityAttribute` — schema definition (`key`, `name`, `dataType`, `isFilterable`, `isTradeinKey`: the trade-in price attribute, "Trade-in prices" on screen, e.g. storage; one per tenant, `tradeInAsked`: asked first in trade-in)
- `AttributeValue` — predefined values for an attribute (e.g., "Black", "128 GB")
- `EntityAttributeValue` — junction: which `AttributeValue` is assigned to which `Entity`

### EntityVariant + EntityEntityVariant
Variants are tenant-scoped items that can be linked to multiple entities. `EntityEntityVariant` is the M:N junction. A service's entity variant must be one of its entity's, so removing a link its services use is refused (409) by unlink, set-variants and the entity CSV import alike (`refuseUnlinkInUse`, `entity-variant-links.ts`).

### Trade-in (docs/design/trade-in.md)
What the shop pays for a device: its base price for a storage size, minus the percentage of each answer the customer picks, rounded down to `TradeInSettings.roundingStep` (`tradeInOffer`, `@tradeloom/contracts`).

| Model | Notes |
|---|---|
| `TradeInBasePrice` | Per entity and value of the trade-in attribute; `attributeValueId` null = the one price of a device without sizes, never mixed with sizes (partial unique index). Only sizes assigned to the device (its `EntityAttributeValue` links) can be priced, and a device with sizes has no one price (`sizeProblem`). Saved per entity as a whole list, or by CSV rows (`import`, file order, empty price removes) |
| `TradeInQuestion` / `TradeInAnswer` | Written as one question with its whole answer list (saved answers keep id and key, new ones get a key from the label, `answerKey`; left out = deleted). `multiple`: several answers, each deducted |
| `TradeInQuestionEntity` / `TradeInAnswerEntity` | Where a question is asked or an answer offered when `appliesToAll` is false: those entities and everything under them |
| `TradeInDeduction` | An answer's percentage for one entity; the nearest in the entity's parent chain wins, else the answer's own (`resolveTradeInQuestions`, `@app/shared`) |

The trade-in attribute is the one `EntityAttribute` with `isTradeinKey` (one per tenant: marking another moves the mark). Unmarking it, moving the mark away, or deleting the attribute or a value while their values carry prices is refused (409). Unassigning a size from a device that has a price for it is refused too (409, `refuseUnassignPricedSizes` in `trade-in/priced-sizes.ts`), by set, remove and the entity CSV import. Attributes with `tradeInAsked` (e.g. colour) are asked first, from the device's own linked values, and do not change the price. `TRADE_IN_DEVICE` returns a device as its picker sees it, in its order (`TradeInDeviceSchema`: asked attributes, storage label and prices, questions), built by `loadTradeInDevice` (`@app/shared`), the same code that builds the store's `trade_in` entries. After a write that changes what entries show, the service calls `EventBusService.resyncTradeIns` with the devices concerned: price saves and imports (those devices), questions (the priced devices they are asked for, before and after), the rounding step and question order (all priced devices). `EntityAttributeService` does the same for the storage and asked attributes (name, key, order, marks, values' keys, labels, order, deletes).

## Events Emitted

Entity create/update/delete events go through `EventBusService` for downstream consumers (e.g. integration-service sync triggers).

An entity's sync data and snapshot carry its attribute value labels (`attributes: { <key>: [labels] }`). A change that alters them without touching the entity row — linking or unlinking a value, an attribute's key, a value's label or order, deleting an attribute or value — reads the affected entities' snapshots first (`EntityEvents.snapshots`) and publishes an update after the write for each entity whose data changed (`EntityEvents.publishChanged`).

## Image Integration

Every stored image is on Cloudinary (`docs/design/images.md`). Create and update store an image through `imageToSave` (`@app/shared`): `null` or empty clears it, a Cloudinary address is stored, any other address is copied by image-service first (a 400 naming it when the copy fails). The CSV import cannot wait for copies: it saves and syncs the row, queues the copy (`queueImageUpload` with `expectedImage`), and image-service writes the copy back through `updateImage` only while the record still has that image. A row whose only change is such an image is not synced itself (`rowAwaitsCopy`): the write-back is its one sync, so its pages are re-synced once, not twice. After an update, a write-back or a delete, `releaseImages` deletes the tenant's own Cloudinary images let go of that no entity or page uses (by public id).

## Multi-Tenancy

All queries filter by `tenantId`. Unique constraints are scoped per tenant:
- `@@unique([tenantId, slug])` on Entity
- `@@unique([tenantId, key])` on EntityType and EntityAttribute

## Development

```bash
# From tradeloom-platform/
npm run start:entity:dev
```
