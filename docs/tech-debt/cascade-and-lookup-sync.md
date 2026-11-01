# Cascades and lookups reach the store

Status: done 2026-11-01, except the live check of step 2 (cascaded deletes on phoneneed.se). Effort: L (four steps, each shippable alone).

Replaces the root `CLAUDE.md` Known Debt row **Dependent sync gaps**. Dependent sync
(storefront-outputs step 2) refreshes the pages that list a changed entity, node or
service, but only for changes that publish an event. Two kinds of change publish none:
rows a delete removes or unlinks through a database rule, and edits to the lookup
tables (templates, groups, types, variants) whose fields the synced data copies.

## What changes without an event

Checked in `schema.prisma`, the services and the dev data on 2026-10-31.

### Deletes that remove or change other rows

| Delete | Database rule | Effect on rows | Size in dev data |
|---|---|---|---|
| Entity | children `Cascade` (recursive) | descendant entities deleted | up to 131 (a brand) |
| Entity | services `Cascade` | the subtree's services deleted | up to 549 |
| Entity | nodes `SetNull` | linked nodes lose their entity (`entity_name`, `entity_reference`, repairs list) | a few per device |
| Node | children `Cascade` (recursive) | descendant nodes deleted (pages and collections) | up to 405 (a top node) |
| Service template | services `Cascade` | every repair of that type deleted | up to 165 |
| Entity variant | services `SetNull` | services lose their variant | 36 services use one |
| Node type / node group / entity type | `SetNull` | nodes or entities lose their type or group | up to 852 / 446 / all entities |

Only the deleted resource itself publishes a `deleted` event. Everything else keeps its
Shopify object (orphaned or stale). No delete is guarded, and none says what it will
take with it. There are **no orphans today**: every SyncResource in dev still has its
resource.

### Lookup edits

None of `ServiceTemplateService`, `EntityVariantService`, `NodeGroupService`,
`NodeTypeService`, `EntityTypeService` publishes anything on update. phoneneed.se maps
fields from all of them:

| Lookup | Mapped on phoneneed.se | Users |
|---|---|---|
| Service template | `serviceTemplate.name` → `service_name`, `.description` → `description`, `.ui.icon` → `svg_icon`, `variantLabel` (from `variantSchema`) → `part_type` | up to 165 services |
| Entity variant | `entityVariant.name` → `variant` | 36 services |
| Node group | `nodeGroup.name` → `category_group` and collection `custom.group`, `.iconUrl` → `icon` | up to 446 nodes |
| Node type | `nodeType.key` → `type` | up to 852 nodes |
| Entity type | `entityType.key` → `type` | up to all entities |

Editing a repair template's description today changes nothing on the store until each
repair is saved again or a bulk sync runs.

### Smaller gaps

- `service.entity.parent` (the device's series, two levels up) is not followed when the
  series changes. Not mapped on phoneneed.se.
- Bulk-import updates send no `previous`, so dependent sync treats every column as
  changed (more re-syncs than needed, never fewer). All three imports already read the
  existing rows.

## Approach

### Step 1 — say what a delete will remove (S–M)

Once step 2 makes cascades reach Shopify, deleting "Apple" by mistake would remove about
680 pages from the store instead of leaving them stale. So first:

- `GET /entities/:id/delete-impact`, `/nodes/:id/delete-impact`,
  `/service-templates/:id/delete-impact` return the counts (descendants, services,
  linked nodes) the database rules would remove or unlink.
- `DELETE` refuses (409, with the counts) when the delete removes more than the resource
  itself, unless `?cascade=true`. The frontend shows the counts in the confirm dialog
  and sends `cascade=true` when confirmed.
- Lookups in use (entity variant used by services, node type / node group used by nodes,
  entity type used by entities) cannot be deleted: 409 with the count. Nulling a type on
  852 nodes is never what a delete of "an unused type" meant.

### Step 2 — a delete announces what its cascade removed (M)

- Before deleting, the owning service reads the rows its database rules will remove or
  unlink (tenant-scoped, recursive for trees) as snapshots; after the delete commits it
  publishes:
  - a `deleted` event with `previous` for every removed entity, node and service, so
    integration-service deletes their Shopify objects and refreshes the lists that held
    them (dependent sync already does this from `previous`);
  - a dependent re-sync (`EventBusService.publishDependentSync`) for every row a
    `SetNull` changed (nodes unlinked from a deleted entity).
- Entity delete covers descendant entities, the subtree's services and linked nodes;
  node delete its descendants; template delete its services.
- Reading another domain's rows here (entity-service reading services and nodes) is
  the publisher describing its own database cascade, as `emitEntityEvent` already reads
  nodes; it never writes them. Recorded as a rule in root `CLAUDE.md`.
- Dependent jobs for deleted resources are skipped when they run (their data is gone).
  A brand delete is about 680 Shopify deletes; at the client's 2 requests per second
  that is about 6 minutes in the queues.

### Step 3 — lookup edits re-sync their users (M)

- Lookup services publish a `LookupChangedEvent` (`{ tenantId, lookupType, lookupId,
  changedColumns }`) on a new `sync-lookup` queue (with `DEFAULT_JOB_OPTIONS` and
  correlation ids, like the other queues), only when a column other records copy
  changed (e.g. a template's `name`, `description`, `ui`, `variantSchema`, `position`).
- integration-service adds `LOOKUP_RULES` to `dependent-sync/`: for each lookup type,
  the dependent resources, the source fields that come from it (`serviceTemplate`,
  `variantLabel`, `entity.services[].serviceTemplate`, `nodeGroup`, `nodeType`,
  `entityType`, …) and how to find the users. `staleDependents` decides against the
  tenant's mapping sets as for entities, nodes and services, so an unmapped column
  re-syncs nothing.
- Users are re-synced with the existing debounced dependent jobs. A node-group rename
  on phoneneed.se is 446 nodes (about 900 writes, 8 minutes): correct, because the group
  name is on every page.

### Step 4 — the small gaps (S)

- A rule for `entity.parent` on services: an entity change re-syncs the services of its
  child entities when a mapping sends `entity.parent.*`.
- Bulk imports send `previous` (service import has the row; entity and node imports
  select `entitySnapshotSelect` / `nodeSnapshotSelect` in their existing lookups).

## Risks

- **Deletes reach the store.** That is the point, but it makes mistakes visible: step 1
  ships first, and the live check uses a test device created for it.
- **Large fan-outs** (a template edit, a group rename, a brand delete) take minutes in
  the queues. Dependent jobs are debounced; retries (shopify-write-reliability) cover
  rate limits.
- **Cross-domain reads** in the delete paths: reads only, documented; the alternative
  (each service listening for the others' deletes) would add service-to-service
  traffic the architecture forbids.

## Verification

- Specs: delete-impact counts; 409 without `cascade=true`; lookups in use refused; the
  events a cascade publishes (one `deleted` with `previous` per removed row, one
  dependent job per unlinked node); lookup rules against phoneneed.se's mappings (as in
  `dependent-sync.rules.spec.ts`).
- Throwaway stack: delete a series with two devices, repairs and linked nodes; the logs
  show a `deleted` sync per removed row and a dependent sync per unlinked node. Edit a
  template's description; each of its services re-syncs once.
- Live (live-store protocol): create a test device with one test repair (with a SKU: the
  `repairs` definition requires one) and a test service-type node linked to it, wait for
  them to sync, delete the device with `cascade`, then check: the repair's SyncResource
  and Shopify object are gone, the node's page no longer names the device or lists the
  repair; finally delete the test node. Step 3: edit a test template's description and
  check one repair page.
- After rollout, the orphan query (SyncResources whose resource no longer exists) stays
  at zero.

## Progress

| Step | State |
|---|---|
| 1 | Done 2026-11-01. `deleteImpact` + `GET /:id/delete-impact` for entities, nodes and service templates (`DeleteImpactSchema`, counts from the database rules: descendants via `descendantIds`, the subtree's services and linked nodes); `DELETE` without `?cascade=true` is a 409 from `confirmDelete` naming what would go (`describeDeleteImpact`, shared with the frontend). Entity variants, node types, node groups and entity types in use are refused (`refuseDeleteInUse`). The three pages confirm with the counts (`confirmDeleteWithImpact`). Browser-checked on the throwaway stack: cancel deletes nothing, confirm deletes the subtree, a group in use says why. Store unchanged: removed records still keep their Shopify objects until step 2 |
| 2 | Code done 2026-11-01. Entity, node and template deletes read the rows their database rules remove (with snapshot selects) and the nodes an entity delete unlinks, check them against `cascade`, delete, then call `EventBusService.announceCascade` (`deleted` event with `previous` per removed record, a debounced `dependentOf` re-sync per unlinked node, `cascade_announced` log; a failed publish is logged and counted, not thrown). Throwaway stack: deleting a series synced deletes for exactly its 2 devices and 2 repairs and re-synced its unlinked node once; node and template deletes likewise; no job failed. **Live check pending**: the run on phoneneed.se (create a test device with a repair and a page, delete the device) was blocked by the session's permission check; script `live-cascade.js` in the 2026-11-01 session scratchpad, steps below |
| 3 | Done 2026-11-01. Template, variant, node group, node type and entity type updates (and template and group reorders) publish `LookupChangedEvent { lookupType, lookupId, changedColumns }` on `sync-lookup` when a column in `LOOKUP_SYNCED_COLUMNS` changed (`EventBusService.publishLookupChange`, best effort). integration-service's `LookupChangeWorker` calls `DependentSyncService.scheduleLookupDependents`, which applies `LOOKUP_RULES` (`dependent-sync/lookup.rules.ts`) against the mapping sets, as built more precise than planned: `copiedByPath` rules compare the column a mapped field names (`serviceTemplate.description` → `description`), so a template reorder does not re-sync repairs that show only its name and description. Queue Monitor shows the `lookup` queue. Throwaway stack: a template description edit re-synced its 2 repairs once each; an unshown column nothing; a real template reorder its 3 repairs and 2 device pages; a group rename its 2 nodes; no job failed. On phoneneed.se: a template description, name or icon edit re-syncs that template's repairs (up to 165); a variant label edit also re-sorts the device pages; a group rename up to 446 nodes; a node type key 852 |
| 4 | Done 2026-11-01. `ENTITY_RULES` gains `entity.parent` on services (`copiedByPath`: a series rename re-syncs its devices' repairs only when a mapping sends `entity.parent.name` etc.). The service, entity and node imports pass each updated row's snapshot from the read they already did (`previousById`), so dependent sync compares real changes; the service and node bulk emitters' reads are now tenant-scoped too. Unit-tested; no throwaway or live run |
