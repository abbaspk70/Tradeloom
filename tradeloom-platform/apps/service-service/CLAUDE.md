# Service Service — CLAUDE.md

## Overview

Manages service types (`ServiceTemplate`; the screens say "Service Types"), their options and services. A type holds what all its services share and is read live by them (an edit re-syncs them); a `Service` is one entity's service of a type and one of its options, optionally for one entity variant. See `docs/design/service-model.md`.

## Port

```
4006 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | `ServiceTemplate` (service types), `ServiceOption`, `Service`, `CustomField`, service change sets and drafts |
| **Takes in** | TCP from the gateway only |
| **Reads, never writes** | Entities, entity types, attributes, entity variants and their links (`ServiceIntegrity` on every write, generation, renames); nodes and node types (the coverage report, `ServiceCoverageService`); `ContentGuidelines` (drafts) |
| **Answers (TCP)** | `SERVICE_*`, `SERVICE_TEMPLATE_*`, `CUSTOM_FIELD_*` |
| **Calls** | After the write commits: `publishServiceEvent` (`sync-service`, and `chat-index`), `publishLookupChange`, `announceCascade`. No TCP calls |
| **Never** | Writes entities, variants or nodes; calls integration-service |

## Responsibilities

- CRUD for `ServiceTemplate` (with its `ServiceOption`s) and `Service`
- Linking services to entities and entity variants
- Emits domain events via `EventBusService` on create/update/delete

## Source Structure

```
src/
  service.module.ts              # Imports PrismaModule, EventBusModule
  service-template.controller.ts # TCP handlers for ServiceTemplate CRUD
  service-template.service.ts
  service.controller.ts          # TCP handlers for Service CRUD
  service.service.ts
  service-events.ts              # ServiceEvents: publishes the sync events (no data: integration-service loads it) and the campaign re-syncs
  service-import.service.ts      # ServiceImportService: CSV bulk import (lookups read once per request, rows written in file order)
  service-import-lookups.ts      # A row's option, and the combinations taken during an import (cells to records: RecordIndex, @app/shared)
  service-generation.service.ts  # ServiceGenerationService: generation, and renaming services from their type's name pattern
  service-options.ts             # ServiceOptionWriter: saves a type's option list (create, replace, CSV names)
  service-integrity.ts           # ServiceIntegrity: option of the type, variant of the entity, combination free
  service-coverage.service.ts    # ServiceCoverageService: which entities offer services (GET /services/coverage, /coverage/entities)
  custom-field.controller.ts     # TCP handlers for CustomField CRUD, usage, delete
  custom-field.service.ts        # CustomFieldService: definitions; applyChanges checks and merges customFields on every write
  service-drafts/                # Change sets the content agent drafts: new services, changes to existing services, types and options; applied only when an admin approves
    service-draft.controller.ts  # TCP handlers SERVICE_DRAFTS_CREATE, SERVICE_CHANGE_SET_FIND_ALL/FIND_ONE/APPROVE/REJECT, SERVICE_DRAFT_EDIT
    service-draft.service.ts     # create (checks, then stores), findPage, findOne, editDraft (an admin's edit), approve (applies in order through ServiceService / ServiceTemplateService), reject
    service-draft-checks.ts      # checkServiceDrafts: records in the tenant, one draft per record, campaign rules, custom fields; warnings
    attribute-gap-warnings.ts    # addAttributeGapWarnings: a type or option draft using {attribute.<key>}: how many of its repairs' devices lack a value
    service-draft-views.ts       # serviceDraftViews: each draft's record by name and its current values
    new-service-drafts.ts        # newServiceLookup (a new service's name and slug from its type's pattern, or why it cannot be), takenCombinations
  main.ts
```

## Key Models (Prisma)

### ServiceTemplate
Defines the schema/configuration for a category of services.

| Field       | Notes                     |
|-------------|---------------------------|
| `key`       | Unique per tenant         |
| `name`      | Display name              |
| `optionsLabel` | What its options are called, e.g. "Skärmtyp" |
| `iconUrl` | Its icon (a web address); on the list of images in use, so the image cleanups keep it. Replaced `ui.icon` 2026-12-05; `isPrimary` became the custom field `is_primary`. The old `ui` and `isPrimary` columns were dropped 2026-12-08 |
| `namePattern` | How its services are named (null = `DEFAULT_SERVICE_NAME_PATTERN`); `serviceName` fills it. Names are stored: generation applies the pattern, and **rename** (`renamePreview` / `rename`, by type or entity; slugs only when asked) applies it to existing services |
| `options`   | Its `ServiceOption`s, at least one |

### ServiceOption
A type's option, e.g. a repair's part type (Original, Premium). Every type has at least one; while it has only one, that one may be unnamed (`key` and `label` null) and the screens offer no choice. A new type gets one unnamed option.

| Field | Notes |
|-------|-------|
| `key` | Set when the option gets a name (from the label, `optionKeyFromLabel`), fixed from then on; sent as the service's `variantKey` |
| `label` | Required on every option of a type with several; kept once given |
| `position` | Display and sync order (desc); the list sent is the order |
| `warrantyMonths`, `durationMinutes` / `durationMaxMinutes` (a range's upper end), `description` | Override the type's values for its services |

A template's create, update and CSV import write the options through `ServiceOptionWriter`: the update takes the whole list (`id` for a saved option); options left out are deleted, which a service still using one refuses (409). Adding options first names the unnamed one, so its services keep it. A template write publishes its `serviceTemplate` lookup change with `hasVariants` and `variantSchema` built from the options before and after (`templateOptionColumns`), so integration-service re-syncs what the options feed.

### Service
An instance of a service template.

| Field               | Notes                                    |
|---------------------|------------------------------------------|
| `serviceTemplateId` | FK → ServiceTemplate                    |
| `entityId`          | FK → Entity (required)                  |
| `serviceOptionId`   | FK → ServiceOption of its template (required) |
| `entityVariantId`   | FK → EntityVariant (optional; must be linked to the entity) |
| `availability`, `leadTimeDays`, `durationMinutes` / `durationMaxMinutes` | Repair page details |
| `seoTitle`, `seoDescription`, `descriptionHtml` | Its own texts (HTML for the description, placeholders allowed); empty (an empty string is stored as null) sends its template's (`repairTexts`, `@app/shared`) |
| `priceIsFrom` | The price is a starting price: `{price}` / `{price_from}` say "från", structured data gives `minPrice` (`repair-texts.ts`, `structured-data.ts`). In the snapshot and `SERVICE_LIST_COLUMNS`, so device pages and sibling repairs re-sync. A price field for drafts (`SERVICE_PRICE_FIELDS`) |
| `campaignPrice`, `campaignStartsAt`, `campaignEndsAt` | A campaign (no start = from now, no end = until removed); `campaignColumns` checks the order; `campaignNotBelowPrice` refuses a campaign price not below the price on create, update and import, and bulk edit skips (and returns as `skipped`) the services it would leave so. `ServiceEvents.publish` queues a re-sync at each future start and end |

### CustomField
A field the shop adds to repair types and repairs, for data the store only shows (symptoms, what is included).

| Field       | Notes |
|-------------|-------|
| `key`       | Unique per tenant; the key in `customFields` maps and in mappings (`customFields.<key>`). Fixed once created, like `type` and `appliesTo` |
| `appliesTo` | `serviceTemplate` (set on a template, overridable per service) or `service` (per service only) |
| `type`      | `text`, `number`, `boolean`, `textList` |

`ServiceTemplate.customFields` and `Service.customFields` hold the values (`{ key: value }`, empty values removed). Every write that takes `customFields` (create, update, CSV imports) goes through `CustomFieldService.applyChanges`: unknown keys, a per-service field on a template, or a value of the wrong type are a 400 naming each problem; a key not sent keeps its value, `null` clears it. A service's sync data sends `customFields` resolved (its own values over its template's, `resolveCustomFields`) and the template's own under `serviceTemplate.customFields`; a template edit re-syncs its services through the `serviceTemplate` lookup rules. Deleting a field in use needs `cascade` (409 otherwise, `GET /custom-fields/:id/usage` counts the records): its values are cleared in the same transaction and the affected templates and services are re-synced after commit.

## The rules every service write follows

Create, update and generation go through `ServiceIntegrity`; the CSV import checks the same rules against what it read once per request (`service-import-lookups.ts`, same messages):
- **Option:** the one named must belong to the service's type; without one, the type's only option (a type with several needs a choice, 400). A service moved to another type gets an option of that type.
- **Entity variant:** must be one of the entity's own (linked) variants; entity-service refuses unlinking a variant its services use.
- **One per combination:** entity, type, option and entity variant (no variant counts as a value) — 409 naming the existing service, backed by the unique indexes `Service_combination_key` and `Service_combination_no_variant_key`.

An update that changes none of these (a price, a text) skips the checks.

## CSV import

Each column that names a record takes its id, its handle or its name, tried in that order and case-insensitive: the type by id, key or name; the entity and entity variant by id, slug or name (the variant only among the entity's own); the option by id, name or key. A name several records share is the row's error, naming their handles. The service is the one with the row's `id` (the export writes it) or, without one, the one with the slug (a slug match never moves a service to another entity: that row is an error); matched by id and without a slug column, it keeps its slug. Everything the rows refer to is read in one query each (`loadLookups`); rows are then written one by one in file order, so a later row sees an earlier one. `BULK_IMPORT_SERVICES_MAX` (1000) rows per request; the frontend sends larger files in chunks. Errors carry the row's position in the request (`ImportRowErrorSchema`); the frontend counts across chunks and shows the spreadsheet row. An empty cell keeps the stored value; a `-` cell clears it (`CLEAR_CELL`, frontend `service-csv.ts`).

## Service drafts

An API client with a `services:draft` token (the content agent, `docs/design/content-agent.md` design 2b; price and campaign fields need `prices:draft` too: `refuseUnallowedPrices`, 403 naming the drafts, before anything is read) drafts new services and changes to existing records in a `ServiceChangeSet`: `createService` (design 2c: entity, type, option, entity variant and the values of an update plus `sku`; the draft's `targetId` is the combination, `serviceCombinationKey`, and `baseUpdatedAt` is null), `updateService` (SKU, price, campaign, availability, lead time, repair time, SEO texts, its own description, custom fields, active), `updateServiceType` (description, FAQ, SEO templates, warranty, repair time, custom fields), `updateServiceOption` (description, warranty, repair time). Nothing deletes or changes what an existing service is (entity, type, option, name, slug). Page drafts are node-service's own sets; a task touching both makes one set of each.

- **Create** checks without writing (`checkServiceDrafts`): every record in the tenant, one draft per record and action in a request; a draft for a record the set already drafts **replaces** that draft in its place, whole (the row keeps `@@unique([changeSetId, action, targetId])`), a campaign price below the price and a campaign ending after it starts with the values the record keeps (`campaignNotBelowPrice`), custom fields through `CustomFieldService.changeChecker`; a new service's option of its type, entity variant linked to its entity, combination not taken and slug (from its type's name pattern) free. Any error refuses the request (400). Warnings, stored with the draft: a SKU replaced or removed, a price change over `PRICE_CHANGE_WARNING_PERCENT` (30 %) either way, a removed price, a service switched off, a new service without a price or created switched off, SEO texts over the tenant's `ContentGuidelines` limits (read only), a type's or option's texts using `{attribute.<key>}` while some of its repairs' devices have no value of it (how many; or the shop has no such attribute: `addAttributeGapWarnings`, `attribute-gap-warnings.ts`, reads entity attributes and values only). Each draft stores the record's `updatedAt`.
- **Approve** (admins, at the gateway) claims the set (`pending` → `applying`, only at the `updatedAt` the approver saw: `seenUpdatedAt`, 409 when drafts were added or replaced since), marks left-out drafts `excluded`, then applies in order with `applyDraftsInOrder` (`@app/shared`, shared with node-service): `ServiceService.update` and `ServiceTemplateService.update` with the drafted fields only (parsed into the update's full shape), so events and lookup re-syncs run as for a hand edit; an option change goes through its type's update with the whole option list as it is; a new service through `ServiceService.create`, named from its type's pattern at approval, and `stale` when someone created its combination since drafting. A record edited since drafting is `stale` (skipped); the first failure stops the set. Approval is when prices change in the store.
- **Edit** (`editDraft`, admins only at the gateway, `PUT /service-drafts/:id/drafts/:draftId`, no token scope): an admin replaces a draft whole before approving (same action and record), prices included; checked like a drafted one (`checkServiceDrafts`), the record's `updatedAt` read again. Only at the set's version the admin saw (`seenUpdatedAt`, moved on by the edit; 409 otherwise).
- Pending sets older than 30 days are rejected when the list is read.

## Service coverage

`GET /services/coverage` and `GET /services/coverage/entities` show the tenant its gaps, in the generic model's terms (no business words: the screen takes its labels from the tenant's entity and node types). The entities counted are those of the entity types that have at least one service; an entity **offers** a type when it has an active service of that type and the type is active (`offeredServiceWhere`). The summary counts entities per top-level entity (the ancestor without a parent, with its entity type's label), entities per active service type, and active pages (nodes) linked to an entity that offers nothing, per page type. The entity list is paginated, every filter runs in the query: `gap=no-services`, `gap=missing-type` (offers some, but not `serviceTemplateId`, or not every active type), `serviceTemplateId` alone (offers it), `rootId`, `nodeTypeId` (has an active page of that type), `search`. It reads entities and nodes and never writes them. The tenant's whole entity tree is read once per request to find top-level entities; never cap it.

## Service ↔ Entity/Variant Relationship

- A service is always linked to an entity
- Optionally scoped to a specific entity variant (e.g., "Repair service for iPhone 15 Pro — 256GB")
- The `service.id` is used as `resourceId` in `SyncResource` when `resourceType = 'service'`

## Events Emitted

Service create/update/delete events are published via `EventBusService` for downstream sync triggers in integration-service.

## Multi-Tenancy

All queries filter by `tenantId`. `@@unique([tenantId, key])` on ServiceTemplate.

## Development

```bash
# From tradeloom-platform/
npm run start:service:dev
```
