# Entity Service — CLAUDE.md

## Overview

Manages the product/item catalogue. Entities are hierarchical (parent → children) typed items (devices, brands, series, categories). Each entity can have typed attributes, attribute values, and variants.

## Port

```
4003 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | The catalogue: `EntityType`, `Entity`, `EntityAttribute`, `AttributeValue`, `EntityAttributeValue`, `EntityVariant` and its links, entity change sets and drafts; and trade-in: `TradeInSettings`, questions, answers, deductions, base prices, page texts, requests with their devices, trade-in change sets and drafts |
| **Takes in** | TCP from the gateway; `ENTITY_UPDATE_IMAGE` from image-service (a copied image's address) |
| **Reads, never writes** | `Node` and `Service` rows its deletes take with them (the database's cascade), to describe them (`deleteImpact`) and announce them after the delete; `RetentionSettings` (tenant-service's: the trade-in periods) |
| **Answers (TCP)** | `ENTITY_*`, `ENTITY_TYPE_*`, `ENTITY_ATTRIBUTE_*`, `ATTRIBUTE_VALUE_*`, `ENTITY_VARIANT_*`, `ENTITY_CHANGE_SET_*`, `TRADE_IN_*` |
| **Calls** | image-service over TCP (copy or upload an image before saving). After the write commits: `publishEntityEvent` (`sync-entity`, and `chat-index`), `publishLookupChange`, `announceCascade`, `resyncTradeIns`; the trade-in emails through `EmailOutbox` |
| **Never** | Writes nodes or services; calls integration-service (domain changes go out as events); builds sync data (integration-service's `SourceDataService`) |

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
  entity-attribute-import.service.ts      # EntityAttributeImportService: the attribute CSV (ENTITY_ATTRIBUTE_IMPORT, POST /entity-attributes/import): adds the attributes and values the tenant lacks in one transaction, all or nothing, dryRun = the plan only; never changes or removes, links no entity, publishes nothing
  attribute-import.ts                     # planAttributeImport: rows grouped by key; a new attribute's key fits {attribute.<key>} (ATTRIBUTE_KEY_PATTERN), needs a name, its own columns agree across rows; values matched by value or label (case ignored), made with attributeValueKey; errors by row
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
    drafts/                               # Trade-in price lists and page texts the content agent drafts (docs/design/content-agent.md 2d, 2e); saved only when an admin approves
      trade-in-draft.controller.ts        # TCP handlers TRADE_IN_DRAFTS_CREATE, TRADE_IN_CHANGE_SET_FIND_ALL/FIND_ONE/APPROVE/REJECT
      trade-in-draft.service.ts           # create (prices checked with TradeInPriceService.problems; what the draft changes kept as before: prices, the device's own texts or the templates; same action and target replaces), findPage, findOne, approve (stale when what it changes changed since, else TradeInPriceService.save / TradeInPageService.savePage (other texts kept) / saveTemplates), reject
      trade-in-price-diff.ts              # samePrices, priceRows (old → new per size, the attribute's order), priceWarnings
      trade-in-page-diff.ts               # textRows (drafted texts now → as stored), pageTextWarnings, templateWarnings (every page changes, unknown placeholders, FAQ questions removed), sameOwnTexts / sameTemplates (stale checks on the drafted fields)
    requests/                             # The store's sale baskets (step 4): TradeInRequestService (create recalculates with priceDevice,
                                          # payout sealed with FieldCipher, numbered from 1001, then the customer's confirmation and the shop's alert queued with EmailOutbox; list, one, update (with "Notify the customer" a status email 3–6 queued after the save, once per status; customerNote, returnMethod), delete; eraseExpired),
                                          # TradeInRequestRetention (every 6 hours: erases personal data and the note after the operator's periods, RetentionSettings read only: closed requests tradeInClosedMonths after closing, open ones tradeInOpenMonths after their last change; waits a day after a change of the periods)
  unused-images.service.ts                # UnusedImagesService: images in the tenant's Cloudinary folder no record uses (report; deletes only the chosen ones)
  attribute-value-key.ts                  # attributeValueKey: a value's key from its label (import and drafted entities)
  entity-attribute-links.ts               # replaceAttributeLinks: an entity gets exactly the given values of the given attributes, others kept (CSV import, entity drafts); touchEntity: attribute value writes mark the entity edited
  entity-drafts/                          # New entities, and images and attribute values of existing ones, the content agent drafts (docs/design/content-agent.md 2c); applied only when an admin approves
    entity-draft.controller.ts            # TCP handlers ENTITY_DRAFTS_CREATE, ENTITY_CHANGE_SET_FIND_ALL/FIND_ONE/APPROVE/REJECT
    entity-draft.service.ts               # create (checks, then stores; same slug or entity replaces), findPage, findOne, approve (in order: new values, EntityService.create, setEntityAttributes, the new id kept on the draft; updates: the drafted attributes' values through replaceEntityAttributes, then image and alt text through EntityService.update, stale when the entity changed since), reject
    entity-draft-checks.ts                # checkEntityDrafts: parent, type, attributes in the tenant, slug free and once per request; an updated entity in the tenant, once per request; warnings (no image, new values, a type new under its parent, an unchanged image, alt text or attribute, values replaced or removed)
    entity-draft-lookup.ts                # entityDraftLookup: a draft's name, slug, parent path, type and values (existing by id, new labels), an update's entity as it is now (with the drafted attributes' values now), read once per request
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

How the shop names attributes, keys, values and labels, and what reaches the store: [docs/design/attributes.md](../../../docs/design/attributes.md). `dataType`, `unit` and `isFilterable` are stored and shown only; nothing reads them.

`singleValue` ("One value per entity"): every link write — set, add, `replaceAttributeLinks` (entity CSV import, drafts) — calls `refuseSeveralValues` inside its transaction after writing (400, rolled back); entity drafts are refused when made (`entityDraftLookup`); switching it on is a 409 while any entity has several values (`refuseEntitiesWithSeveral`). Keys must match `ATTRIBUTE_KEY_PATTERN` (create, update, attribute import).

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

## Entity drafts

An API client with an `entities:draft` token (the content agent, `docs/design/content-agent.md` design 2c) drafts **new** entities in an `EntityChangeSet`: `createEntity` with the screens' create fields (name, slug, parent, type, image, alt text) and attribute values by attribute key and label. Of an existing entity a draft changes the image, its alt text (since 2026-12-14) and attribute values (since 2026-12-16): `updateEntity`, `targetId` is the entity's id, its `updatedAt` kept as `baseUpdatedAt`; approval skips an entity edited since as `stale`, then replaces the values of the attributes the draft names (`EntityAttributeValueService.replaceEntityAttributes`; others kept, `[]` removes, a priced storage size refused) and changes the image through `EntityService.update`. Every attribute value write (set, add, remove, replace, CSV import) marks the entity edited (`touchEntity`), so a draft made before such a change is stale. Attributes are never created (an unknown key is a 400); a label the attribute lacks is created on it at approval (`attributeValueKey`). A draft's `targetId` is its slug: drafting the same slug again in a pending set replaces that draft. Checks (400): parent, type and attributes in the tenant, the slug free and once per request; warnings: no image, new values, a type its parent has no other child of. **Approve** (admins, at the gateway; `seenUpdatedAt` as for the other sets) creates in order through `EntityService.create` and `EntityAttributeValueService.setEntityAttributes`, so the sync events are a hand-made entity's; the created entity's id is stored on the draft (`entityId`), and the agent drafts its pages and services from it in a second round. The first failure (a slug taken since, an image that cannot be copied) stops the set. Pending sets older than 30 days are rejected when the list is read.
