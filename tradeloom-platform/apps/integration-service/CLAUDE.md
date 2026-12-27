# Integration Service — CLAUDE.md

## Purpose

The integration service (`apps/integration-service/`) is responsible for all external platform sync. It runs on **port 4007** and communicates with the API gateway via NestJS TCP transport. It handles:

- Syncing entities, nodes, and services to external providers (Shopify, WooCommerce)
- Field mapping and data transformation
- Two-stage bulk sync orchestration
- Navigation menu sync from nodes
- Collection rule management
- External connection credential management

---

## Boundary

| | |
|---|---|
| **Owns** | Everything about the store connections: `ExternalConnection` (credentials only through `ConnectionCredentialsService`), `MappingSet`, `FieldMapping`, `SyncTargetConfig`, `SyncResource`, `SyncJob`, `BulkSyncOperation`, `IntegrationLog`, `CollectionRuleSetTemplate`, `CollectionRuleOverride`; and what is written to Shopify and WooCommerce |
| **Takes in** | TCP from the gateway (also the Shopify app proxy's storefront requests and the queue monitor); jobs on `sync-entity`, `sync-service`, `sync-node`, `sync-location`, `sync-trade-in`, `sync-lookup`, `content-collection-rule`, and its own `sync-stage2` and `sync-dead-letter` |
| **Reads, never writes** | Every domain's source data (entities, types, attributes, nodes, node types, services, service types, custom fields, locations, the business profile, trade-in base prices), through `SourceDataService` and the dependent-sync rules, always by the job's `tenantId` |
| **Answers (TCP)** | The `/integrations/*` patterns: connections, mappings, sync resources and jobs, logs, manual and bulk sync, collection rules, menus, unused store files, the app proxy, the queue monitor |
| **Calls** | Shopify's Admin GraphQL API and WooCommerce's REST API, only for active connections (`ConnectionCredentialsService.forStore`). No TCP calls to other services |
| **Never** | Writes another domain's tables; is called by a domain service (changes arrive as events); reads or writes `ExternalConnection.credentials` directly; deletes in a store what the user did not ask for |

## Source Layout & Modules

One NestJS module per feature folder; `integration.module.ts` only imports them (plus global `PrismaModule`, `EventBusModule`, `ConfigModule`) and registers `HealthController`.

| Folder / module | Owns | Exports | Imports |
|---|---|---|---|
| `sync-resources/` `SyncResourcesModule` | SyncResource CRUD | `SyncResourceService` | — |
| `providers/` `ProvidersModule` | `ProviderRegistry`, adapters (shopify/, woocommerce/), `ShopifyApiService`, `ShopifySyncTarget` (Shopify side of a sync: metaobject/collection input, metafields, auto-publish, deletes), provider metadata endpoints, `ConnectionCredentialsService` (encrypted credential access) + startup re-encryption | `ProviderRegistry`, `ShopifyApiService`, `ShopifySyncTarget`, `ConnectionCredentialsService` | SyncResources, CollectionRules |
| `connections/` `ConnectionsModule` | ExternalConnection CRUD (secrets masked in responses) | — | Providers |
| `logs/` `LogsModule` | IntegrationLog | `IntegrationLogService` | — |
| `sync-jobs/` `SyncJobsModule` | SyncJob records | — | — |
| `mappings/` `MappingsModule` | MappingSet, FieldMapping, SyncTargetConfig CRUD; `MappingPreviewService` (the form's rows applied to one record, nothing written) | — | Providers, SourceData |
| `collection-rules/` `CollectionRulesModule` | Rule set templates, overrides, resolver; `CollectionRuleRequestWorker` (`content-collection-rule` queue): an approved content draft's collection rule becomes the page's override, then a dependent re-sync | `CollectionRuleResolverService` | — |
| `sync-engine/` `SyncEngineModule` | BullMQ processor, two-stage orchestrator and Stage 2 queue (`sync-engine/orchestrator/`), relationship builder, relationship retry/rebuild (`RelationshipRetryService`), field-mapping filter, queue monitor (sync, Stage 2, lookup and dead-letter queues) | `TwoStageSyncOrchestratorService`, `RelationshipRetryService` | Providers, SyncResources, Logs, CollectionRules, SourceData, DependentSync |
| `dependent-sync/` `DependentSyncModule` | `DependentSyncService` + rule tables (`dependent-sync.rules.ts`, `lookup.rules.ts`) and `LookupChangeWorker` (`sync-lookup` queue): after a change to a record or a lookup, re-sync the resources whose sync data lists or copies it (debounced) | `DependentSyncService` | — |
| `source-data/` `SourceDataModule` | `SourceDataService`: the data an entity/node/service syncs with, the one builder (event jobs, bulk Stage 1, Stage 2, relationship retries, manual sync) | `SourceDataService` | — |
| `manual-sync/` `ManualSyncModule` | Manual sync / unsync | — | SyncEngine, Providers, Logs, SourceData |
| `app-proxy/` `AppProxyModule` | Storefront requests through a Shopify app proxy (`SHOPIFY_APP_PROXY_VERIFY`, docs/design/trade-in.md step 4): `AppProxyService.verify` finds the active Shopify connections with the request's `shop` (across tenants: the request has no login) and returns the tenant whose `app_proxy_secret` (else `client_secret`) verifies Shopify's signature (`app-proxy-signature.ts`: every parameter but `signature`, sorted, HMAC-SHA256); a request older than 5 minutes, or signed by no connection, is a 401 | — | Providers |
| `shopify/` `ShopifyModule` | Shopify config, collection publishing, menu sync and its preview (`menu-diff.ts`), unused image files (`UnusedImageFilesService`: uploads no record uses; deleted only when the user picks them), store product counts (`StoreProductsService`, read-only `productsCount`), the template check (`TemplateCheckService`: store entries whose template is not their type's config, `template-check.ts`; read only), the published theme's templates (`ThemeTemplatesService`, `theme-templates.ts`: for the config form; read only); `ActiveShopifyConnection` gives the tenant's active connection's credentials to all of them (`forConnection`: one chosen connection for a screen action, refused when switched off) | — | Providers, SyncResources |

Rules:
- **Never fetch a user-supplied URL with `fetch`.** Image URLs and other values from entity/node/service data are typed by tenant users; download them with `downloadPublicUrl` (`providers/safe-download.ts`), which refuses non-public addresses on every hop (no reaching internal services or cloud metadata), caps the size and has a deadline. Every Shopify request has a timeout (`REQUEST_TIMEOUT_MS`), a Shopify connection needs an `access_token` or a `client_id` and `client_secret` (`client_secret` and the optional `app_proxy_secret` are sealed like the token), and Shopify shop domains must be `*.myshopify.com` (`normalizeShopDomain`, checked on connection create/update and before each request).
- **A switched-off connection never reaches its store.** Syncs and jobs look up connections with `isActive: true`; a screen action on a chosen connection takes its credentials with `ConnectionCredentialsService.forStore` (409 while switched off), never `read`, which is for stored settings only. The dev copy keeps the live store's connection switched off.
- A new provider or controller goes into exactly one module; inject from another module only through that module's `exports`.
- Keep the graph acyclic (no `forwardRef`). The orchestrator lives in `SyncEngineModule` (folder `sync-engine/orchestrator/`) because it and the processor depend on each other's neighbours; splitting them would create a module cycle. A folder is a module: a part of another module's graph goes into a subfolder of it.

## Architecture Overview

```
API Gateway (TCP) → Integration Controllers → Services
                                             ├─ Core Sync Pipeline
                                             │   ├─ EventBusService       (BullMQ publish)
                                             │   ├─ SyncProcessorService   (BullMQ workers)
                                             │   ├─ TwoStageSyncOrchestrator
                                             │   └─ RelationshipBuilderService
                                             ├─ Provider Layer
                                             │   ├─ ProviderRegistry
                                             │   ├─ ShopifyAdapter         (transformers)
                                             │   └─ ShopifyApiService      (GraphQL client)
                                             └─ Domain Services
                                                 ├─ ManualSyncService
                                                 ├─ MappingSetService
                                                 ├─ SyncResourceService
                                                 └─ MenuSyncService
```

---

## Two-Stage Sync — Core Design

This is the most important concept in the service. Bulk sync is split into two stages to solve the **circular reference problem**: when syncing 100 nodes, a node cannot link to a related node's Shopify GID until that other node has been synced first.

### Stage 1 — Creation (`stage1_creation`)

- Syncs **data fields only** (excludes `shopify_reference_gid` transformer)
- Creates/updates the Shopify resource (metaobject, collection, product)
- Sets `SyncResource.syncStage = 'created'`
- All resources are processed in parallel via BullMQ queues

### Stage 2 — Relationships (`stage2_relationships`)

- Runs after ALL Stage 1 resources are complete
- Syncs **reference fields only** (`shopify_reference_gid` transformer)
- Looks up Shopify GIDs from the `SyncResource` table for related internal IDs
- Updates the Shopify resource with relationship data (e.g., related nodes, related services)
- Sets `SyncResource.syncStage = 'complete'`
- Runs as one BullMQ job per operation on the `sync-stage2` queue (`STAGE2_QUEUE`, `sync-engine/orchestrator/stage2-queue.service.ts`, job id `stage2-<operationId>`), never in the process that finished Stage 1: a restart or deploy leaves a stalled job that BullMQ runs again. A rerun only sees resources still at `syncStage: 'created'`, so it resumes where it stopped; `stage2Completed` is incremented, never set. The last failed attempt, or a failure to queue, sets `stage2Status: 'failed'`.

### Event Metadata

Stage 1 jobs carry event metadata:
```typescript
metadata: { bulkOperationId: string; syncStage: 'stage1_creation'; provider: Provider }
```

Stage 2 sends no events: the Stage 2 job calls `RelationshipBuilderService.buildBulkRelationships`, which writes the references itself (`relationship-builder.service.spec.ts`: a metaobject's fields, including references that became empty so Shopify clears them; a collection's as typed metafields; a product target gets none, and no product mapping set has references). Non-bulk (individual) syncs have no stage — all fields are processed in a single pass.

### Critical: Stage 1 Completion Counter

`TwoStageSyncOrchestratorService.onStage1ResourceComplete()` must be called **exactly once per Stage 1 job**, whatever happened inside it, or the operation waits forever. `totalResources` counts resources, not SyncResources: a resource with several target types (e.g. `metaobject` + `collection`) is still one job.

- `SyncProcessorService.processSyncJob()` reports it (`reportStage1Done`): after the job succeeds — including when there was no connection, no mapping set, or a mapping set failed — and on the **final** failed attempt (earlier attempts are retried and would double count).
- Never call it from `syncToProvider()` / `executeMappingSync()`: those run once per connection and per mapping set.
- Bulk events carry `metadata.provider`; the processor syncs a bulk job to that provider's connection only.
- `startBulkSync()` completes an operation with no resources at once and subtracts events that failed to queue from `totalResources` (`removeUnqueuedResources`), starting Stage 2 if everything queued has already finished.

---

## Key Files

### Sync Pipeline

| File | Responsibility |
|------|---------------|
| `sync-engine/sync-processor.service.ts` | BullMQ workers and job lifecycle: bulk counting, retries exhausted, dead letters, and the order of a job's steps (connections → mapping sets → follow-ups). |
| `sync-engine/mapping-sync.service.ts` | `MappingSyncService`: one resource to one mapping set's target — prepare data, transform, record the SyncResource, call the provider (`ShopifySyncTarget`, `providers/shopify/shopify-sync-target.ts`), record the result or the failure. |
| `sync-engine/prepare-sync-data.ts` | `prepareSyncData`: a record's data as one mapping set syncs it (node data keeps the entity's services, sorted, only for the node types in `nodeTypeFilter`). Shared by the sync and the mapping preview. |
| `mappings/mapping-preview.service.ts` | `MappingPreviewService` (`POST /integrations/mapping-sets/preview`): a record picked by name (`search`, `skip`), its data from `SourceDataService` and `prepareSyncData`, each enabled row with a source transformed by `ProviderRegistry.previewRecord` — the adapter's own code with `credentials = null`, so references are looked up and nothing is written; an image not uploaded yet shows its URL with a `note`. A new transformer side effect must be skipped there too. |
| `sync-engine/sync-delete.service.ts` | `SyncDeleteService`: a deleted resource's provider objects and SyncResources (`delete_failed` kept for Manual Unsync). |
| `sync-engine/deleted-page-redirect.service.ts` | `DeletedPageRedirectService`: after a repair's metaobject page is deleted, redirects its URL (`/pages/<definition urlHandle>/<handle>`) to the device's page that lists repairs (`ShopifyApiService.saveUrlRedirect`, `getMetaobjectPagePrefix`); failures are Logs-tab warnings. |
| `providers/shopify/shopify-sync-target.ts` | `ShopifySyncTarget`: metaobject and collection saves. A collection whose enabled mappings include `image` and whose image is empty is saved with `image: null` (Shopify removes it); without an image mapping its image is left alone. A metaobject of a publishable type (Shopify statuses) gets `ACTIVE` or `DRAFT` on every save from `isPageShown` (`@app/shared`: a repair's `isOffered`, a node's `isActive`; entities always shown), so a repair no longer offered has no page. The type's capabilities are read once a minute (`getMetaobjectCapabilities`); a type without statuses gets none, since Shopify refuses a status there. |
| `sync-engine/sync-follow-up.service.ts` | `SyncFollowUpService`: current data for jobs queued without it (creates, updates, retries, dependents), provider-object counts, queuing retries, and `afterSync` (dependents, self re-sync). |
| `sync-engine/orchestrator/two-stage-sync-orchestrator.service.ts` | Bulk sync lifecycle. Creates BulkSyncOperation, tracks Stage 1 progress atomically, triggers Stage 2. |
| `sync-engine/relationship-builder.service.ts` | Stage 2 executor. Loops SyncResources, loads source data (`SourceDataService`), transforms reference fields, updates Shopify. |
| `source-data/source-data.service.ts` | The one loader for the data a resource syncs with: `entity()` / `node()` / `service()` return the event `data` shape; `load()` dispatches on a SyncResource's `resourceType`. |
| `sync-engine/field-mapping-filter.service.ts` | Splits field mappings into `dataFields` (Stage 1) and `referenceFields` (Stage 2). Reference = `shopify_reference_gid` transformer. |

### Provider Layer

| File | Responsibility |
|------|---------------|
| `providers/shopify/shopify-api.service.ts` | Facade injected everywhere; delegates to the files below (keep callers on the facade) |
| `providers/shopify/shopify-graphql.client.ts` | Transport: access token (`ShopifyAccessTokens`, `shopify-access-tokens.ts`: a custom app's fixed `access_token`, or a Dev Dashboard app's `client_id` / `client_secret` whose 24-hour token is fetched with the client-credentials grant, kept per shop and app, renewed 5 minutes before it expires, and fetched again once when Shopify answers 401), shop-domain check, rate limiter, 30 s timeout, retries, cursor paging (`allPages`), `nodeExists`. Retries never repeat a write: queries retry throttling, dropped connections and 5xx; mutations only throttling and connections that failed before sending. What could succeed later throws `ShopifyTransientError` (`shopify-errors.ts`; `mayHaveRun` says whether Shopify may have run it), a timeout `ShopifyTimeoutError`, never retried in the client |
| `providers/shopify/shopify-{definitions,metaobjects,collections,products,files,publications,menus}.api.ts` | One class per Shopify area; GraphQL for that area only. `saveMetaobject` / `saveCollection` update by stored id (renames); a renamed collection, or a metaobject synced with an online store template, gets `redirectNewHandle` so its old URL redirects |
| `providers/shopify/shopify.adapter.ts` | Field transformation logic (~22KB). All transformers: string, html, richtext, image, shopify_reference_gid, etc. |
| `providers/shopify/html-to-richtext.util.ts` | HTML (page descriptions, service type descriptions) → Shopify rich text JSON: only paragraphs, headings and lists at the root, only text and links inside; marks combine when nested, unknown inline tags keep their text, Quill bullet lists and `ql-ui` spans handled. Spec covers each rule |
| `providers/base.adapter.ts` | Abstract interface all providers implement. Defines `transformRecordAsync()`, `getTargetTypes()`, etc. |
| `providers/source-fields.constants.ts` | Defines ALL available internal source fields for entity/node/service resources. Referenced in field mapping UI. |
| `providers/target-fields.service.ts` | `TargetFieldsService`: the fields a mapping set can write in a connected store (the target type's fixed fields plus the store's metaobject fields or metafields), each with `providerType` (the store's exact type), `transformers` (those that fit, most fitting first) and `suggestion` (transformer and config a new row gets). Fitting transformers per Shopify type: `shopifyFieldAssist` (`shopify/shopify-field-assist.ts`); a collection reference is a node's collection, a metaobject reference resolves through the definition its validation names to the one resource type the tenant's active mapping sets sync there (none or several: no suggestion). See `docs/design/mapping-assist.md` |

### Domain Services

| File | Responsibility |
|------|---------------|
| `manual-sync/manual-sync.service.ts` | Trigger sync for a single resource. Fetches full resource data and publishes to queue. |
| `sync-resources/sync-resource.service.ts` | CRUD on SyncResource. Primary method: `findByResource(tenantId, provider, resourceType, resourceId, targetType)`. |
| `shopify/menu-sync.service.ts` | Syncs Shopify navigation menus from nodes marked `isMenuItem: true`. Builds hierarchy tree, looks up GIDs from SyncResource, upserts menu. |
| `connections/external-connection.service.ts` | CRUD for provider credentials. One connection per provider per tenant. |
| `mappings/mapping-set.service.ts` | CRUD for MappingSet. One mapping set per (provider, resourceType, targetType) combination. |
| `libs/shared/src/events/event-bus.service.ts` | BullMQ publisher. Publishes sync events to `ENTITY`, `NODE`, `SERVICE` queues. |

---

## Data Models (Prisma)

### SyncResource
Tracks the state of every synced object. Unique constraint: `(tenantId, provider, resourceType, resourceId, targetType)`.

```
resourceType   - 'entity' | 'node' | 'service' | 'location' | 'menu' | 'image' (an uploaded image, see shopify_image_gid)
resourceId     - internal UUID
targetType     - 'metaobject' | 'collection' | 'product' | 'menu' | 'file'
externalId     - Shopify GID (e.g., gid://shopify/Metaobject/123)
externalHandle - Shopify handle

syncStatus     - 'pending' | 'syncing' | 'synced' | 'failed' | 'unsyncing' | 'deleted'
                 | 'skipped'        (nothing created in the provider: rules resolved to none / target not implemented)
                 | 'delete_failed'  (provider rejected the delete; record kept so Manual Unsync can retry)
syncStage      - 'created' (Stage 1 done) | 'relationships_pending' | 'complete'
relationshipErrors - JSON array of error strings if Stage 2 had issues
```

One resource can have multiple SyncResource rows — one per targetType. Example: a node synced as both a metaobject AND a collection has two rows.

### MappingSet
One per (tenantId, provider, resourceType, targetType) combination. Contains ordered FieldMapping records.

```
resourceType   - 'entity' | 'node' | 'service' | 'location'
targetType     - 'metaobject' | 'collection' | 'product'
targetSubtype  - For metaobjects: the metaobject type key (e.g., 'treatment')
nodeTypeFilter - Optional string[] to restrict which node types use this mapping
```

### FieldMapping
Individual field mapping within a MappingSet.

```
internalField  - Source field path (e.g., 'relatedNodes[].id', 'entity.services[].price')
externalField  - Shopify field path (e.g., 'fields.related_nodes', 'metafields.custom.price')
transformer    - 'string' | 'html' | 'richtext' | 'shopify_reference_gid' | 'shopify_image_gid' | etc.
config         - JSON config for the transformer (resourceType, targetType for GID lookups)
```

### BulkSyncOperation
Tracks a two-stage bulk sync run.

```
resourceType     - The resource type being synced
currentStage     - 'stage1_creation' | 'stage2_relationships' | 'complete'
totalResources   - Count of resources (NOT SyncResources — one per internal entity/node/service)
stage1Completed  - Atomically incremented counter
```

### CollectionRuleSetTemplate + CollectionRuleOverride
Templates define smart collection rules with placeholders (e.g., `{slug}`, `{entity_type}`). Overrides provide fully-resolved rules for specific resources.

**A template also decides which types get collections.** Only nodes may target collections (`CreateMappingSetSchema` rejects other pairs, closing collection handle collisions between entities and nodes). The sync processor attempts a collection only for a node whose type has an active template with rules (`hasActiveTemplate`), or one already synced to a collection; other types (navigation, service nodes on phoneneed.se) are not attempted and get no SyncResource row.

**Rules from approved content drafts.** node-service cannot write overrides, so an approved `setCollectionRule` draft arrives as a `CollectionRuleRequest` on `COLLECTION_RULE_QUEUE` (`COLLECTION_RULE_JOB_OPTIONS`: 30 attempts, 60 s apart, job id per draft). `CollectionRuleRequestService` waits for the page's collection `SyncResource` (a new page gets one on its first sync; until then it throws `CollectionNotReadyError` and the job retries), creates or replaces the override, and queues a dependent re-sync (`dependentOf: collection_rule:<draftId>`). A page deleted meanwhile ends the job quietly.

### SyncTargetConfig
Maps a resourceTypeKey (e.g., `'treatment'`) to a targetType and templateSuffix. Used by the sync processor to determine which Shopify target to create for a given resource.

`findTemplateSuffix` matches the type key exactly (an entity's `entityType.key`, a node's `nodeType.key`, a service's `serviceTemplate.key`); there is no fallback. A record whose type has no row is saved without `onlineStore`, so Shopify keeps whatever suffix the entry already has (a new entry gets the default `metaobject/<type>` template). **Debt (found 2026-12-17):** removing a row or moving a record to a type without one never clears or changes the suffix of entries synced before; a new type key (e.g. the entity types `phone`, `laptop`, added 2026-12-17 and not used yet) needs its own row before records get it. Such entries are found by the **template check** (Shopify connection → Target Configs → Check the store, `GET /integrations/shopify/:connectionId/template-check`, admins): every synced entity, page and service entry's suffix read from Shopify (`templateSuffixes`, 100 GIDs per `nodes` query) against its type's row; it lists, never changes. The suffix is not a mapping field (the collection target no longer offers `templateSuffix`, which was ignored when mapped). The config form offers the published theme's templates (`GET /integrations/shopify/:connectionId/theme-templates`, admins: `templates/metaobject/<type>[.<suffix>]` of the metaobject types the resource type's mapping sets sync to, or `templates/collection[.<suffix>]`), and the list marks a suffix the theme lacks. Reading the theme needs the Shopify app's **`read_themes`** scope; without it the answer says so (`unavailableReason`) and the form takes a typed name as before.

---

## Source Fields

Defined in `providers/source-fields.constants.ts`; the picker offers exactly this list. Every field must be filled by `SourceDataService` — `source-data/source-fields-coverage.spec.ts` resolves each one against fully populated rows and fails on an empty one. Five resource types (highlights; see the file for all):

### Entity fields
Basic: `name`, `slug`, `image`, `imageAltText` (its alt text, else its name; also `entity.imageAltText` on nodes and services), `position`, `metadata`, `createdAt`, `updatedAt` (ISO strings)
Relations: `entityType.key`, `parent.id`, `parent.entityType.key`, `children[].id`, `nodes[].id`

### Node fields
Basic: `name`, `slug`, `title`, `shortDescription`, `descriptionHtml`, `imageAltText` (its own, else the entity's alt text or name when it shows the entity's image, else its name: `pageAltText`), `image` (its own, else its entity's: `pageImage`; the same in `relatedNodes[]` and an entity's `nodes[]`; `ENTITY_RULES` re-sync the pages without their own when the entity's image changes), `ownImage` / `ownImageAltText` (its own image only and that image's alt text, else its name; null without one: for a store whose theme shows the linked entity's image itself, so an entity's new image re-syncs only the entity and the collections; collections keep `image`, they cannot follow the entity reference), `isActive`, `createdAt`, `updatedAt`
SEO: `seoTitle`, `seoDescription`
Path: `pathSlugs` (computed — array of ancestor slugs from root to current node)
Relations: `nodeType.key`, `nodeGroup.name`, `parent.id`, `children[].id`
Entity: `entity.name`, `entity.slug`, `entity.services[].id`, `entity.services[].price`
Related nodes: `relatedNodes[].id`, `relatedNodes[].slug` (same entityId + nodeGroupId)
Entity pages (nodes and services): `entityPages.<nodeTypeKey>[].id`, one picker field per node type the tenant defined ("Pages: Product", `entityPageSourceFields`): the entity's active nodes of that type in every group, in group then page order, never the node itself. For reference lists such as a repair page's product collections; `NODE_RULES` re-sync them when a node joins, leaves, moves (entity, group, type, position) or is (de)activated, the node group and node type lookups when a group's position or a type's key changes

### Service fields
Basic: `name`, `slug`, `sku`, `price`, `priceIsFrom` (a starting price: `{price}` and `{price_from}` say "från", `jsonLd` gives `priceSpecification.minPrice`; also `entity.services[].priceIsFrom` and `relatedServices[].priceIsFrom`), `currency` (the shop's, business profile `currency`; every price sent is in it), `image` (its entity's: services have no image of their own, also in `relatedServices[]` and a page's `entity.services[]`), `isActive`, `variantKey`, `variantLabel`, `createdAt`, `updatedAt`
Repair details (resolved by `repairDetails` in `@app/shared`): `warrantyMonths` / `warrantyLabel` (part type → template), `durationMinutes` / `durationMaxMinutes` / `durationLabel` (a range such as "30–60 min" when the level that sets the time has an upper end above it; both ends from the same level; repair → part type → template), `availability` / `availabilityLabel`, `leadTimeDays` (only while `order`)
Relations: `serviceTemplate.key`, `entity.name`, `entity.position`, `entity.metadata`, `entityVariant.name`
Business (Settings → Business, tenant-service `BusinessProfile`, read once per load): `business.name` / `.website` / `.email` / `.phone` (null without a profile) and `bookingUrl` (the profile's link, `{service_slug}` / `{service_name}` / `{entity_slug}` / `{entity_name}` filled; `ENTITY_RULES` re-syncs it when the device's name or slug changes); nodes send `business` too. The profile's `locale` (`sv-SE` default, `en-GB`) sets the language of every label and filled price (`STORE_LABELS`, `formatMoney` in `@app/shared`); a save re-syncs through `LOOKUP_RULES.businessProfile`
Related services: `relatedServices[].id`, `relatedServices[].price` (same entityId + entityVariantId); `priceFrom` / `priceTo`: the lowest and highest current price among itself and the related services of its type (its part types; `{price_from}` is "från 799 kr" when they differ, else "799 kr"), kept current by the `SERVICE_RULES` rule on a sibling's `price`

### Trade-in fields
One entry per device with a trade-in base price (`resourceType: 'trade_in'`, `resourceId` = the device's entity id, queue `sync-trade-in`; docs/design/trade-in.md). Its own resource type because a `SyncResource` is keyed by resource and target type: a second device mapping set to another metaobject type would share the device's record. `SourceDataService.tradeIn()` sends `id`, `name`, `slug`, `entity` (`id`, `name`, `slug`: `entity.id` → `shopify_reference_gid` with `entity` / `metaobject` for the device reference), `maxPrice`, `tradeIn` (`loadTradeInDevice`, `@app/shared`: what the picker asks, with this device's percentages) and the page texts `description`, `seoTitle`, `seoDescription`, `faq` (`loadTradeInPageTexts`: the device's own, else the tenant's templates, placeholders filled with the device's and its chain's names and `{max_price}`; `TRADE_IN_TEXT_FIELDS`, `dependent-sync/trade-in-entries.ts`, re-synced by `ENTITY_RULES` on a rename or move above the device and by `LOOKUP_RULES.businessProfile` on language or currency). A device without prices (or deleted) is not found, and `SyncFollowUpService.withCurrentData` turns its job into a `deleted` sync, removing the entry synced before. entity-service queues the re-syncs (`EventBusService.resyncTradeIns`, debounced, `dependentOf`: prices, questions, rounding, trade-in attributes); `ENTITY_RULES` re-sync a device's entry on its rename, slug, linked values or delete, and everything under a moved entity (`tradeInEntries`: devices with a price or a synced entry). Nothing copies a trade-in entry, so it has no rules of its own and no snapshot.

### Location fields
The shop's locations (tenant-service `ShopLocation`, Settings → Locations), synced as their own records on the `sync-location` queue (published by tenant-service after each write, `data: null`; manual sync `POST /manual-sync/location/:id`, bulk `bulk/location`). `SourceDataService.location()` sends the address, `phone` / `email` (its own, else the business profile's), `openingHours` (per weekday) and `openingHoursLabel` (one line per run of days in the profile's language, `openingHoursLabel` in `@app/shared`), `business`, and `jsonLd` (a `LocalBusiness` with address, geo and `openingHoursSpecification`, `parentOrganization` the business). Repairs list the active locations as their offer's `availableAtOrFrom` (`locationPlace`), device pages with a priced repair as their `AggregateOffer`'s: `LOCATION_RULES` re-sync every repair and those device pages sending `jsonLd` when a location is added, removed, (de)activated, reordered or changes its name or address; hours, contacts and coordinates re-sync only the location. A profile change re-syncs the locations through `LOOKUP_RULES.businessProfile`. Locations have no attributes, custom fields or references.

---

## Field Transformers

The mapping form preselects a row's transformer and reference config from the chosen store field (`TargetFieldsService`, above) and lists only the transformers that fit it; a saved row keeps its transformer, marked when it does not fit. The transformers a field mapping can use, with the descriptions the mapping form shows, are `TRANSFORMERS` in `providers/shopify/shopify.constants.ts`; `ShopifyAdapter.transformRecordAsync` applies them. Those with settings (`configSchema`): `price` takes an optional `multiplier` (e.g. 100 for cents; the result has 2 decimals), `template` fills `{{path}}` placeholders from the source data (dot and `[]` paths; the mapping's internal field is not used), `shopify_reference_gid` needs `resourceType` and `targetType`. `money` (for Shopify `money` fields) sends one price with the record's `currency` as `{ amount: "649.00", currency_code }`; an empty price clears the field, a list or a record without `currency` (only services send it) is a field error, and a collection metafield gets type `money`.

### `shopify_reference_gid` (Stage 2 only)
Looks up Shopify GID for an internal resource ID via SyncResource table.

**Required config on FieldMapping:**
```json
{ "resourceType": "node", "targetType": "metaobject" }
```

**Supports arrays:** If the source field returns `["id1", "id2"]` (via `[]` accessor), returns `["gid://...", "gid://..."]`.

**Config must match the referenced record's SyncResource** (`resourceType` + `targetType`, e.g. `node` + `collection` for a category's collection); a mismatch never resolves and reads like a pending reference — the error says to check it. A single reference that cannot be resolved returns `''` with the error; a list returns the GIDs it found, in the source list's order (`SourceDataService` sorts lists by position), and names the missing ids.

**Never-created collections:** a reference to a node's collection where the node never gets one (no collection yet and its type has no active collection template: `CollectionRuleResolverService.nodeGetsCollection`, the same rule `mayCreateCollection` uses) is empty, not pending: a single reference returns `''` without an error and a list leaves the id out. On phoneneed.se this is the `category` set's `id` → `collection_gid` for service and navigation pages, which were otherwise retried after every Stage 2.

**Pending behavior:** If a referenced resource hasn't been synced yet, the transformer returns an error containing `has not been synced yet` (`isPendingReference`). In bulk Stage 2 the SyncResource is marked `syncStage: 'relationships_pending'` for retry later; an event sync leaves the field out without recording it as a field error, because the reference heals itself: when the referenced record gets its first Shopify object its dependents are re-synced, and when a job creates a new object next to another target of the same resource (a category page and its collection reference each other) the resource is re-synced once.

### `shopify_image_gid`
Uploads an image URL to Shopify's file storage and returns the resulting GID. Runs in Stage 1 (it's a data field, not a reference field). Each URL is uploaded once per tenant: the upload is recorded as a SyncResource (`resourceType: 'image'`, `resourceId` = SHA-256 of the URL, `targetType: 'file'`, `externalHandle` = the URL), and later syncs reuse its GID. A changed URL is a new upload; the old file stays in Shopify. Without credentials (the mapping preview) an image not uploaded yet is not uploaded: the result is its URL with a `note`.

### `getNestedValue` — Array accessor syntax
Source field paths support `[]` to iterate arrays:
```
entity.services[].id        → [id1, id2, id3]
relatedNodes[].slug         → [slug1, slug2]
children[].nodeGroup.name   → [name1, name2]
```

---

## Multiple targetTypes per resourceType

A single resourceType (e.g., `node`) can have multiple active MappingSets with different targetTypes (e.g., both `metaobject` and `collection`). This means:

- One node sync event → `executeMappingSync` called twice → two SyncResource rows created
- Stage 2 `buildBulkRelationships` queries ALL SyncResources for the operation's resourceType
- Reference fields are grouped in a `Map<targetType, referenceFields[]>` before the loop
- Each SyncResource is processed with its own targetType's reference fields
- `buildRelationships` writes a `metaobject`'s references with `updateMetaobject` and a `collection`'s as typed reference metafields with `updateCollection`

---

## Retries after a transient provider error

A failed provider call marks that SyncResource `failed`; the job still succeeds so the other mapping sets (and bulk counting) are unaffected. When the failure is a `ShopifyTransientError` (rate limit, 5xx, timeout, dropped connection; see `shopify-errors.ts`), `processSyncEvent` queues **one retry job** for the resource and provider (`EventBusService.publishRetrySync`, `metadata: { retryFailed: true, provider }`, `data: null`, `SYNC_RETRY_JOB_OPTIONS`: first after 30 s, then 1, 2, 4, 8 min). Permanent errors (userErrors such as a missing required field, other 4xx) are not retried. Every failure stores its message in `SyncResource.errorMessage` (shown in Manual Unsync); a sync that succeeded without some fields (transform errors, e.g. an image URL that would not download) stays `synced` with those errors in `errorMessage`. A transient error while uploading an image fails the whole target, so it is retried with the image.

A retry job loads current data (`SourceDataService`), re-syncs only the targets that are `failed` when it runs, and throws on another transient error so BullMQ's backoff applies; after the last attempt the target stays `failed` and `sync_retry_exhausted` is logged, also as an error in the integration log (Logs tab). Waiting retries are delayed jobs on the sync queues (Queue Monitor → Delayed); `sync_retry_scheduled` is logged when one is queued. Retries are deduplicated per resource and provider, so a failure while one is queued joins it. A retry schedules dependents only when it creates the resource's first provider object (the original job scheduled them for the change). The HTTP client never re-sends a mutation that may have run; repeating a save is safe because saves look the object up by stored id or handle first. Deletes are not retried: `delete_failed` + Manual Unsync covers them.

## Dependent Sync — `DependentSyncService`

A sync sends one resource's data, but that data lists or copies others: a service node's `entity.services` (the repair-price page), a parent's `children`, `relatedNodes` / `relatedServices`, an entity's `nodes`, a node's `entity.name`, descendants' `pathSlugs`. After a non-bulk, non-dependent job, `SyncProcessorService` calls `DependentSyncService.scheduleDependents(event)`, which:

1. Compares the event's `previous` snapshot with the row now (`changedColumns`); a create or delete changes everything.
2. For each rule of the changed type (`ENTITY_RULES`, `NODE_RULES`, `SERVICE_RULES` in `dependent-sync.rules.ts`), checks whether the change makes it stale **for the fields the tenant's active mapping sets actually send** (`staleDependents`):
   - a reference (`children[].id`, `entity.id`) only changes when the dependent gains or loses the resource or the list is reordered — the rule's `membership` columns (e.g. a repair's `entityId`);
   - any other field changes when one of the rule's `copied` columns does (e.g. a device's `name` for nodes mapping `entity.name`);
   - `entity.services` rules respect each mapping set's `nodeTypeFilter` (product nodes carry no services on phoneneed.se).
3. Finds the dependents for the resource before **and** after the change (old and new device of a moved repair; the device of a deleted one, from `previous`), and publishes one job each with `EventBusService.publishDependentSync`.

Dependent jobs carry `metadata.dependentOf` (logged on `sync_started` / `sync_completed`) and `data: null`. They are debounced (`DEPENDENT_SYNC_DELAY_MS` = 10 s, BullMQ deduplication with `extend` + `replace`), so a burst such as an import or a series of edits syncs each dependent once after it settles. The processor loads their data with `SourceDataService` when the job runs (skipped if the resource was deleted meanwhile), and they never schedule dependents of their own, so re-syncs cannot cascade. Bulk sync schedules none: it syncs everything anyway. A dependent node is re-synced to all its targets (metaobject and collection), not only the one whose field changed.

A job that creates a resource's first provider object schedules its dependents as a `created` change, whatever the event's action: lists synced while the resource had no Shopify object (a create Shopify rejected, e.g. a missing required SKU) left the reference out, and the later fix or retry is otherwise a plain update.

Reordering entities or nodes re-syncs the parent (its `children` order) from entity/node-service, with the parent's unchanged snapshot as `previous`, so nothing else follows.

Deletes that cascade announce what they removed (`EventBusService.announceCascade`): each removed record arrives as an ordinary `deleted` event with `previous`, each unlinked node as a `dependentOf` re-sync, so nothing here is specific to cascades.

Every active metaobject mapping set counts as sending `PAGE_SHOWN_FIELDS` (`isOffered`, `isActive`) besides its field mappings, because a publishable type's status follows them: deactivating a repair type re-syncs its repairs (`serviceTemplate` rule on `isOffered`).

Lookup edits (service templates, entity variants, node groups and types, entity types) arrive on the `sync-lookup` queue as `LookupChangedEvent { lookupType, lookupId, changedColumns }`. `LookupChangeWorker` (`dependent-sync/lookup-change.worker.ts`) calls `scheduleLookupDependents`, which applies `LOOKUP_RULES` (`dependent-sync/lookup.rules.ts`) the same way: each rule names the source field a lookup feeds (`serviceTemplate`, `entity.services[].serviceTemplate`, `nodeGroup`, `nodes[].nodeType`, …) and how to find the records; `copiedByPath` rules count a mapped field stale only when the column it names changed (`serviceTemplate.iconUrl` → `iconUrl`); lists ordered by a lookup (repairs by template position and variant schema, an entity's nodes by group position) have a separate order-only rule. When SourceDataService copies a new lookup column, add it to `LOOKUP_SYNCED_COLUMNS` (shared) and a rule here.

Bulk imports send `previous` for updated rows like single edits do, so an import re-syncs only what it changed.

## Source Data — `SourceDataService`

`source-data/source-data.service.ts` builds the data a resource syncs with, in the same shape as the sync event's `data` (`EntitySyncEvent['data']` etc.). It is the only builder: event jobs (creates and updates arrive with `data: null`), dependent re-syncs and retries load it when they run, bulk Stage 1 and manual sync publish it, Stage 2 and the relationship retries transform it — so every path sends the same fields in the same order:

**Entity:** entityType, parent, children (position desc), nodes (nodeGroup position desc, with nodeType and nodeGroup)
**Node:** nodeType, nodeGroup, parent, children (position desc), entity with its offered services (`offeredServiceWhere`: active, of an active type; sorted by `compareServicesForSync`: template position, then variant option position, both desc), **relatedNodes** (same entityId + nodeGroupId, position desc), **pathSlugs**
**Service:** serviceTemplate, entity (entityType, parent), entityVariant, **isOffered** (active, of an active type: the status of its own page), **variantLabel**, **repair details** (`repairDetails`: warranty, repair time, availability, with Swedish labels), **relatedServices** (same entityId + entityVariantId, offered only, sorted like services)

A service's option (part type) is a `ServiceOption` row since 2026-11-03; sync data sends it as before: `variantKey` (the option's key, null for a type's unnamed option), `variantLabel` (its label, ''), `serviceTemplate.hasVariants` and `serviceTemplate.variantSchema` (the options in the old array shape, null without named options), built by `templateOptionColumns` / `toRelatedServices` (`@app/shared` `service-options.ts`). Option edits arrive as `serviceTemplate` lookup changes of `hasVariants` / `variantSchema`, so the existing lookup rules cover them. A `[key]` path step on a list (`serviceTemplate.variantSchema.options[variantKey]`) finds the item whose `key` matches (`base.adapter.ts`).

Prices are numbers (only a missing price is `null`). entity/node/service-service build no sync data (one builder since 2026-11-03): their `EntityEvents` / `NodeEvents` / `ServiceEvents` publish `data: null` with the snapshot before the change.

## Retry & Rebuild Flows

### `retryAllPendingRelationships(tenantId, provider)`
Processes all SyncResources with `syncStage = 'relationships_pending'`. Called automatically after each Stage 2 completes (to resolve cross-resource dependency chains). Also exposed via API for manual trigger.

### `forceRebuildRelationships(tenantId, provider, resourceType?)`
Re-runs Stage 2 for ALL synced resources regardless of `syncStage`. Groups by resourceType for efficient mapping set lookup. Supports optional `clearFirst` flag to zero out reference fields before rebuilding (useful for reordering).

Both live in `sync-engine/relationship-retry.service.ts` (`RelationshipRetryService`), which loads data through `SourceDataService` and builds through the builder's `buildRelationships`. The retry after each Stage 2 is run by the Stage 2 job (`Stage2QueueService`) once `buildBulkRelationships` returns, so the builder does not depend on the retry service. (A single-resource `retryRelationships` had no callers and was removed.)

## Shopify Menu Sync

`MenuSyncService` creates/updates Shopify navigation menus from internal nodes.

**Trigger:** `POST /integrations/shopify/menu-sync` → `SHOPIFY_SYNC_MENU` → `MenuSyncService.syncMenu()`

**Preview:** `POST /integrations/shopify/menu-sync/preview` (same body) → `SHOPIFY_PREVIEW_MENU` → `previewMenu()`: the same items (`buildMenu`, shared with the sync) compared with the store's menu by `diffMenus` (`menu-diff.ts`: items matched by what they open, so renames and moves are told apart from adds and removes; links not made by Tradeloom show as removed, since the sync replaces the menu), plus the menu pages left out (no Shopify object yet, deeper than three levels). Writes nothing; the Menu Sync screen shows it before every sync.

**Process:**
1. Find nodes with `isMenuItem: true` and `isActive: true` (optionally filtered by nodeGroupId)
2. Look up each node's Shopify link in one query (`menuLinks`): its collection when it has one (product nodes: the metaobject page would only forward there), otherwise its metaobject. Records being deleted (`deleted`, `unsyncing`, `delete_failed`) are ignored
3. Build hierarchy tree using `parentId` links
4. Convert tree to Shopify `MenuItemInput[]` with `type: 'COLLECTION'` or `'METAOBJECT'` and that `resourceId` (Shopify menus mix both in one ordered list)
5. Shopify enforces max 3 levels of nesting
6. Find existing menu by listing all menus and matching by handle (Shopify API requires ID for direct fetch)
7. Create or update menu, store resulting GID in SyncResource (`resourceType: 'menu'`)

The menu's title, node group and title field are not stored: a re-sync must pass the same ones. phoneneed.se's `main-menu` and `test-menu` use all groups and `titleField: 'entity.name'` (the default `name` would rename about 300 items, e.g. "Apple" → "Apple Tillbehör").

---

## Common Patterns

### Adding a new source field
1. Add definition in `providers/source-fields.constants.ts`
2. Add it to the event data type (`libs/shared/src/events/events.types.ts`), then load it in `source-data/source-data.service.ts`, the one builder (event jobs, bulk sync, Stage 2, retries and manual sync)
   If the field is copied from another resource (like `relatedNodes` or `entity.services`), add a rule to `dependent-sync/dependent-sync.rules.ts`, or that list goes stale when the other resource changes.
   `sync-data.characterization.spec.ts` snapshots the loader's output; update it deliberately. Add the field to the fixtures in `source-fields-coverage.spec.ts`, which fails for any offered field the loader leaves empty.
   Never offer a field with no column behind it — a mapping to it silently sends nothing.

A repair's texts (`descriptionHtml`, `partDescription`, `seoTitle`, `seoDescription`, custom text values) are sent with their placeholders filled (`repairTexts` / `repairPlaceholderValues` in `@app/shared`, `fillPlaceholders` in `@tradeloom/contracts`); the Shopify adapter fills `serviceTemplate.description` objects with the same helper. Every field filled from another record is in `FILLED_TEXT_FIELDS` (`dependent-sync/lookup.rules.ts`), which the device, device-variant and repair-type rules re-sync: a new placeholder source needs its column added there.

Structured data (`jsonLd`) is built in `@app/shared` (`structured-data.ts`): a repair's from its own sync data, a device page's (`priceFrom`, `repairCount`, `jsonLd`) from its entity's active priced repairs; stores only print it. The node rules for these fields live in `SERVICE_RULES` (a repair's price, active state, name, currency or device).

A repair's `price` in sync data is its current price (`currentPrice`, `@app/shared`): the campaign price while a campaign runs, with `regularPrice` and `campaignEndsAt`; service snapshots carry the same current price. service-service queues a delayed `service.updated` job for each future campaign start and end (`EventBusService.scheduleCampaignSync`, `metadata.campaignAt`); the processor loads it with `SyncFollowUpService.withCampaignSwitch`, which sets `previous` to the price just before the moment, so dependents re-sync like after a price edit.

Fields the tenant defines are not listed in the constants: `SourceFieldsService.forTenant` adds one field per entity attribute (`attributes.<key>` on entities, `entity.attributes.<key>` on nodes and services: the value labels as a list, from `toEntityAttributes`). A device's attribute links and labels reach integration-service as entity updates whose snapshots carry `attributes` (entity-service `EntityEvents.publishChanged`), and the `entity.attributes` dependency rules re-sync the nodes and services that send them.

A repair's filled texts (description, part description, SEO, custom text fields, FAQ) also fill `{attribute.<key>}` with its device's values (`repairPlaceholderValues` from `entity.attributes`; one the device lacks is empty, `emptyAttributePlaceholder`), and a device's attribute change re-syncs its repairs where those texts are mapped (the `{entity_name}` rule copies `attributes` too).

### Adding a new provider
`provider` is the Prisma enum `Provider`; the contract list `PROVIDERS` (`packages/contracts/src/common.contracts.ts`) is generated from it. Type it as `Provider` from `@app/shared`, never `string`. A new provider: add the value to the enum in `schema.prisma` and create a migration (`ALTER TYPE "Provider" ADD VALUE '...'`), run `npm run contracts:generate`, and register its adapter in `ProviderRegistry`. Integration logs that are not about one provider use `provider: null`, never a made-up value such as `'system'`. The same holds for every closed set stored here (`SyncStatus`, `SyncStage`, `SyncJobStatus`, `BulkSyncStage`, `BulkStageStatus`, `LogLevel`, `MatchPolicy`): `schema.prisma` is the one list, and a write of any other value fails to compile.

### Adding a new message pattern (TCP endpoint)
1. Add constant to `libs/shared/src/constants/index.ts` under `MESSAGE_PATTERNS`
2. Add its payload type to `MessagePayloads` in `libs/shared/src/messages/message-payloads.ts` (the build fails until you do)
3. Add `@MessagePattern()` handler in `shopify/shopify.controller.ts` (integration service) with `@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.X>`
4. Add `@Post()` or `@Get()` route in `apps/api-gateway/src/controllers/shopify.controller.ts` calling `sendMessage(...)`
5. Add API method in `tradeloom-frontend/src/lib/api/shopify.ts` (re-exported from `@/lib/api`)

### Debugging relationship building
Check logs for these DEBUG lines:
- `Reference field mappings: ...` — which fields are being processed
- `Extracted value: undefined (type: undefined)` — source field not in `SourceDataService`
- `[shopify_reference_gid] Field: X → Y, Extracted value: ...` — GID lookup detail
- `Transformed reference fields for ...: {...}` — result of transformation

If `relatedServices[].id` or `relatedNodes[].id` returns `undefined`, the computed field is missing from `SourceDataService`.

---

## Environment Variables

Key env vars for this service:

```
INTEGRATION_SERVICE_HOST / PORT  — TCP binding (default: 4007)
SYNC_WORKER_CONCURRENCY          — BullMQ worker concurrency (default: 2)
SHOPIFY_RATE_LIMIT_MAX_TOKENS    — Shopify request token bucket size (default: 10)
SHOPIFY_RATE_LIMIT_REFILL_RATE   — tokens added per second (default: 2)
DATA_ENCRYPTION_KEYS / _ACTIVE_KEY — required; encrypt connection secrets (see root CLAUDE.md rule 11)
REDIS_HOST / REDIS_PORT          — BullMQ queue broker
DATABASE_URL                     — PostgreSQL via Prisma
```
