# Storefront outputs: stale lists, explicit collections, direct links

Status: steps 1–3 done in Tradeloom 2026-10-31; open items below. Effort: M (three independent steps).

The production server (since 2026-12-04; before that the dev database) syncs to the **live
store phoneneed.se**. Every step that changes what reaches Shopify follows the
[live-store protocol](#live-store-protocol).

## How the store uses Tradeloom today

Checked against phoneneed.se and the dev database on 2026-10-31.

| Resource | Shopify output | Storefront |
|---|---|---|
| Entity (Brand › Series › Device, 454) | metaobject `entities` | `/pages/entities/<slug>` lists the brand's devices |
| Node `navigation` (81) | metaobject `category` + menu item | `/pages/categories/<slug>` lists child categories |
| Node `product` (852) | metaobject `category` + **collection** + menu item | the metaobject page forwards by script to `/collections/<slug>` (products: cases, chargers, spare parts, …) |
| Node `service` (76) | metaobject `category` + menu item | `/pages/categories/laga-<device>` lists repair prices, linking the `repairs` metaobjects |
| Service (549) | metaobject `repairs` | shown on the service node's page |

- Only product nodes get collections, because the one `CollectionRuleSetTemplate` is
  for node type `product`. Navigation and service nodes run through the collection
  mapping set too, find no template and create nothing. Old attempts are recorded as
  `synced` with no `externalId` (157 rows; `scripts/data-fixes/mark-phantom-synced-as-skipped.sql`
  reclassifies them).
- The script forward exists because the theme lists children from the metaobject's
  `children` references, and listing metaobjects and collections together, in order,
  is hard in a theme. Each category metaobject already has `collection_gid`, a
  reference to its own collection, and each collection has `custom.category_metaobject_gid`
  pointing back.

## Problems

1. **Lists on pages go stale.** A sync sends one resource's data. Lists copied from
   *other* resources only refresh when the owner is saved again:

   | Change | Stale until the owner is re-synced | Handled (step 2) |
   |---|---|---|
   | Service created, deleted, or moved to another device or variant | the device's service-node page (`repairs` list); the other repairs' `related_repairs` | yes, old and new device |
   | Entity renamed or new image | its nodes' `entity_name`, `image`, collection image | yes |
   | Entity created, deleted or moved | its parent's `children` | yes |
   | Node created, deleted, moved or linked | its entity's `associated_categories`; its parent's `children` | yes |
   | Node saved | related nodes' `related_categories` / `related_collections` | yes (was node-service on save only; now also delete and move) |
   | Node slug changed or moved | descendants' `path_slugs` | yes |
   | Children reordered | the parent's `children` order | yes (reorder re-syncs the parent) |

   A repair added to a device does not appear on its price page until someone saves
   that node or runs a bulk sync. Price changes do show (the page references the
   `repairs` metaobjects).
2. **Which node types get a collection is implicit.** It follows from which rule
   templates exist. An entity → collection mapping set is still accepted (review
   finding D2: an entity and a node with the same slug would share a collection).
3. **Every product-category click loads two pages.** The empty metaobject page then
   the collection. Search engines see a thin page that relies on a script to forward.

## Approach

### Step 1 — collections only for node types with a rule template (S, no Shopify writes)

- Collection mapping sets are accepted for `resourceType: node` only (mapping-set
  validation, and the target types the UI offers). Closes D2.
- The sync processor skips the collection target before any work when the node's
  type has no active collection rule template, and records no SyncResource row.
- Data fix: delete the node → collection SyncResource rows with no `externalId`
  (database only).

Rejected: output flags on `NodeType` (menu / page / collection). The rule template
already states "this type gets a collection" and is needed anyway to fill it; a
second switch could disagree with it. Revisit if a type ever needs a collection
without rules.

### Step 2 — re-sync dependents (M, changes Shopify writes)

integration-service already loads any resource's data (`SourceDataService`), so it
can refresh dependents itself; no new service-to-service calls.

- After processing an entity, node or service event, the sync processor works out the
  dependents from the table above (tenant-scoped queries) and enqueues a sync job for
  each.
- Only what the store would show differently: publishers send the resource's snapshot
  before an update or delete (`previous`), and a rule fires only when the mapping sets
  send a field it changed. Lists that only reference a resource (`children[].id`,
  `entity.services[].id`) change only on create, delete, move or reorder, so a price
  or description edit re-syncs nothing else.
- Deduplication: BullMQ debounce, `delay: 10_000` with
  `deduplication: { id: '<type>:<id>', ttl: 10_000, extend: true, replace: true }`.
  Each new change replaces the waiting job (so its data is the latest) and restarts
  the delay. A burst, such as a bulk import of a device's services, syncs each
  dependent once, 10 s after it settles.
- Dependent jobs do not fan out again (`metadata.dependentOf`), so cycles cannot form.
- Bulk sync and bulk Stage 2 are unchanged: they already sync everything.
- `relatedServices` and `relatedNodes` lists follow the same rule.

Every sync writes to Shopify (`syncHash` only skips unchanged images), so
deduplication matters. A service save then costs about 1–3 node writes plus the
related repairs.

### Step 3 — link straight to collections (S in Tradeloom + theme change)

Precondition (confirmed 2026-10-31): `collection_gid` on the `category` metaobject
definition is a **collection reference** field, so `child.collection_gid.value` is the
collection in Liquid.

1. **Theme** (outside this repo): where it lists children, link to the collection
   when the child has one:
   ```liquid
   {%- assign link = child.collection_gid.value.url | default: child.url -%}
   ```
2. **Menus**: menu-sync creates a node that has a collection as a `COLLECTION` menu
   item (`resourceId` = collection GID) and the others as `METAOBJECT`. Shopify menus
   mix item types in one ordered list.
3. **Old URLs**: keep the forward script on product metaobject pages, so links already
   indexed or shared keep working, and add `<link rel="canonical">` to the collection.
   A Shopify URL redirect does not apply, because the metaobject page still exists.

## Progress

| Step | State |
|---|---|
| 1 | Done 2026-10-31. Contract rule + form filter; skip in `SyncProcessorService.mayCreateCollection`; data fix `scripts/data-fixes/remove-node-collection-attempts.sql` (157 rows in dev, deleted 2026-11-01) |
| 2 | Code done 2026-10-31 (`dependent-sync/`, see integration-service CLAUDE.md). Throwaway stack: 20 repairs in a burst re-sync the device page once; price and description edits re-sync nothing; move, delete, slug change, rename and reorder reach the right pages. Dry run on dev data (read-only): adding or deleting a repair on iPhone 11 Pro Max = 11 rewrites (`laga-iphone-11-pro-max` + 10 sibling repairs); device rename = 9 (5 nodes, 4 of them also their collection); a top node's slug = 20; price, title, description edits = 0; no creates. Live check 2026-10-31 on iPhone 6s: a test Glasbyte repair appeared on `/pages/categories/laga-iphone-6s` (12 repairs) and was gone after its delete (11), each time `laga-iphone-6s` + the 11 sibling repairs re-synced once. It found a gap, fixed: Shopify first rejected the repair (no SKU), and its later creation did not refresh the page; a first provider object now counts as a create for dependents. Rename redirects, R2 and R3 still unchecked |
| 3 | Menus done 2026-10-31, `main-menu` synced live 2026-11-01: menu sync links a node with a collection to it (`COLLECTION` item), others to their metaobject. Dry run of `main-menu` (titles from `entity.name`): the same 346 items in the same order, 276 product items switch to their collection, 70 unchanged; 15 sampled collections answer 200. `test-menu` synced live and read back as planned. **`main-menu` not synced yet** (run Menu Sync with handle `main-menu`, title "Main menu", title field `entity.name`, no node group). Theme change (child links, canonical) by the user, later |

## Open items

Everything not done yet, in a sensible order. Check one off by recording it in Progress.

| # | Item | Who | Notes |
|---|---|---|---|
| 1 | ~~Sync `main-menu`~~ | done 2026-11-01 | Synced with title "Main menu", title field `entity.name`, all groups: the same 346 items in the same order, the 70 page links unchanged, 276 product items now `COLLECTION` links; the live homepage navigation links to 282 `/collections/` URLs, sampled ones answer 200. The pre-sync menu was saved as JSON in that session's scratchpad (temporary) |
| 2 | Theme: link children to their collection | user | Step 3 point 1 (`child.collection_gid.value.url \| default: child.url`) |
| 3 | Theme: keep the forward script, add `<link rel="canonical">` to the collection | user | Step 3 point 3 |
| 4 | ~~Run the dev data fixes~~ | done 2026-11-01 | `remove-node-collection-attempts.sql` deleted the 157 empty collection records of navigation and service nodes; `mark-phantom-synced-as-skipped.sql` then found nothing left (0); `mark-stuck-stage2-operations-failed.sql` marked the one bulk node operation stuck since 2026-02-11 failed. Afterwards: 3,320 sync records, none `synced` without a Shopify object, all 852 node collections have one |
| 5 | ~~Live check: rename redirect~~ | done 2026-11-01 | On test data: renaming a test repair page and a test product category made both old URLs answer 301 to the new ones |
| 6 | ~~R2 (Admin API version)~~ | done 2026-11-01 | Live: Shopify served `2026-01` for the requested `2024-01`, so Tradeloom already ran on it; `SHOPIFY_API_VERSION` is now pinned to `2026-01`, and a `shopify_api_version_mismatch` log says when Shopify retires it |
| 7 | ~~R3: retried creates can duplicate~~ | done 2026-10-31 | [shopify-write-reliability.md](shopify-write-reliability.md) step 1 |
| 8 | ~~Dependent sync gaps~~ | done 2026-11-01 (live check of cascaded deletes pending) | [cascade-and-lookup-sync.md](cascade-and-lookup-sync.md) |
| 9 | Remove the two test URL redirects | user | The 2026-11-01 live tests renamed `laga-tradeloom-testenhet` and `tradeloom-testkategori` (pages and collection since deleted); Shopify kept redirects from the old to the new handles, which now 404. Shopify admin → Online Store → Navigation → URL redirects, search "tradeloom" |
| 10 | Theme: warranty text on repairs is fixed | user, then Tradeloom | The repair-price page and the single repair page show a fixed "12 månaders garanti" for every repair, but the Skärmbyte variant schema gives Standard 6 months (Original and Premium 12). Found 2026-11-01. Interim fix in the theme; lasting fix: sync the warranty as data (proposed with the repair data additions) |
| 10 | ~~A new product category misses its own collection link~~ | fixed 2026-11-01 | One sync wrote the category metaobject before its collection existed, so `collection_gid` stayed empty until the node was synced again. Now a job that creates a new provider object next to another one re-syncs the resource once (debounced, as a dependent job, so it cannot repeat) |
| 11 | ~~False field warnings on nodes without a collection~~ | fixed 2026-11-01 | References to records with no Shopify object yet (`isPendingReference`) are no longer stored as field errors on event syncs; they heal when the object appears (dependent sync, item 10). Single-value missing references now use the same wording as lists, so bulk Stage 2 marks them pending too |

## Live-store protocol

For every step that changes what reaches Shopify:

1. Verify the data shape on the throwaway stack (no Shopify connection).
2. Dry run: list the exact Shopify writes (resource, target, field changes) for review.
3. Export `SyncResource` for the tenant (`\copy`) as a record of the mapped ids.
4. Sync one resource manually and check it on phoneneed.se.
5. Roll out; watch Queue Monitor and integration logs.

Nothing in Shopify is deleted without the user approving the list.

## Not now

- **Restricting Tradeloom to repair shops.** With no tenants, the generic model costs
  nothing to keep. When a second repair shop signs up, add a seed with today's setup
  (entity types, node types, rule template, mapping sets) rather than hard-coding the
  model.

## Verification

- Step 1: specs for the mapping-set validation and the skip; the throwaway stack syncs
  navigation and service nodes with no collection attempt or row.
- Step 2: specs for the dependency table and deduplication. On the throwaway stack,
  creating a service queues one sync of its device's service node; 20 services
  created in a burst queue it once. Live: add a test repair to one device, see it on
  `laga-<device>`, delete it.
- Step 3: check one menu with mixed items, then a product-category click goes
  straight to `/collections/<slug>`; old `/pages/categories/<slug>` links still arrive.
