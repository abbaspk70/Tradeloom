# Split the large integration-service files

**Status:** Done 2026-10-31 · **Effort:** L

## Problem

Four integration-service files hold most of the sync logic, mixing several
responsibilities each, with few specs:

| File | Lines | What it mixes |
|---|---|---|
| `providers/shopify/shopify-api.service.ts` | 1,542 | GraphQL transport (rate limit, retries, timeout) + metaobjects, collections, files, publications, menus, definitions |
| `sync-engine/relationship-builder.service.ts` | 1,384 | Bulk Stage 2 + per-resource relationship building + retry/rebuild flows + source-data loading |
| `sync-engine/sync-processor.service.ts` | 1,322 | BullMQ worker lifecycle + Shopify-specific input building (metaobject/collection, metafield extraction) + delete handling |
| `sync-orchestrator/two-stage-sync-orchestrator.service.ts` | 883 | Bulk operation lifecycle + source-data loading for events |

The costliest part is not size but duplication: **the data a resource syncs with
is built in four places** that must be kept in step by hand (see "Adding a new
source field" in `apps/integration-service/CLAUDE.md`):

1. node-service `emitSingleNodeEvent` / `emitRelatedNodesEvents` (and the entity
   and service services' `emit*Event`) — event-based sync
2. `manual-sync.service.ts` `syncEntity` / `syncNode` / `syncService`
3. `two-stage-sync-orchestrator.service.ts` `publishSyncEvent` — bulk Stage 1
4. `relationship-builder.service.ts` `fetchSourceData` — bulk Stage 2

When one copy misses a field, Stage 1 and Stage 2 (or manual and event sync) send
different data for the same resource.

## Target layout

```
providers/shopify/
  shopify-graphql.client.ts      transport only: rate limiter, retries, timeout, domain check
  shopify-metaobjects.api.ts     metaobject create/update/upsert/delete, definitions
  shopify-collections.api.ts     collection find/create/update/upsert/delete
  shopify-files.api.ts           staged upload + file create (uses safe-download)
  shopify-publications.api.ts    publications, publish/unpublish, status
  shopify-menus.api.ts           menu find/create/update
  shopify-api.service.ts         thin facade with today's methods, so callers do not change
  shopify-sync-target.ts         from sync-processor: metaobject/collection input, metafields
sync-engine/
  sync-processor.service.ts      worker + job lifecycle, mapping-set loop, delete flow
  relationship-builder.service.ts  per-resource relationship building
  relationship-retry.service.ts  retryRelationships / retryAllPending / forceRebuild
source-data/
  source-data.service.ts         ONE loader for entity/node/service sync data (copies 2–4)
```

The node/entity/service-side copy (1) lives in other services; whether it moves to
`@app/shared` (as a pure builder fed by each service's Prisma query) is decided
in step 5.

## Steps

Each step is one commit with no behaviour change unless it says so.

1. **Characterization specs.** Pin today's behaviour before moving anything:
   - the GraphQL each Shopify method sends and how it reads replies (stub `fetch`);
   - the event data `publishSyncEvent` and `fetchSourceData` build for a seeded
     entity, node and service (snapshot), and that manual sync builds the same.
2. **Shopify client split.** Extract the GraphQL client, then one area at a time;
   the facade keeps every caller unchanged. Spec suite from step 1 must pass
   untouched.
3. **Sync processor.** Move the Shopify input building into
   `shopify-sync-target.ts`; the processor keeps the job lifecycle.
4. **Relationship builder.** Move retry/rebuild flows into their own service.
5. **One source-data loader** (behaviour-neutral, verified by the snapshots):
   replace copies 2–4 with `SourceDataService`; then decide copy 1.
6. Update `apps/integration-service/CLAUDE.md` (Key Files, "Adding a new source
   field" becomes one place).

## Progress

| Step | State |
|---|---|
| 1 | Done 2026-10-30: `shopify-api.service.spec.ts` (fetch stubbed; 14 snapshots of every method's query + variables; retries, timeouts, user errors) and `sync-data.characterization.spec.ts` (9 snapshots: Prisma queries + produced data of the three integration-service copies for an entity, node and service). Writing them found that Shopify's real throttle reply was never retried (fixed, 7ba3fac). |
| 2 | Done 2026-10-30: `shopify-api.service.ts` (1,542 lines) is now a 100-line facade over `shopify-graphql.client.ts` and seven area files; all 29 methods moved unchanged (checked token by token), characterization specs and snapshots pass untouched. The facade uses explicitly typed delegates: `bind()` returns `any` because `strictBindCallApply` is off, which silently untyped every caller. |
| 3 | Done 2026-10-30: the Shopify side of a sync (`syncToShopify`, metafield extraction, deletes; ~420 lines) moved verbatim from `sync-processor.service.ts` (1,322 → 905 lines) into `providers/shopify/shopify-sync-target.ts`, registered in `ProvidersModule` (which now imports `CollectionRulesModule`; no cycle). Specs build the real target over the stubbed Shopify API; a throwaway stack boots with all services healthy. |
| 4 | Done 2026-10-30: characterization specs first (4f7ef35), then `retryAllPendingRelationships` / `forceRebuildAllRelationships` moved verbatim into `sync-engine/relationship-retry.service.ts` (builder 1,384 → 836 lines); their snapshots pass unchanged. To avoid a builder ↔ retry cycle, the retry after each Stage 2 moved from `completeStage2` to the Stage 2 job (same order: mark complete, then retry; failures still only logged). The unused single-resource `retryRelationships` was deleted. `fetchSourceData` is public until step 5 replaces it. |
| 5 | Copies 2–4 done 2026-10-31: `source-data/source-data.service.ts` (`SourceDataService`) is the one loader for bulk Stage 1, Stage 2, relationship retries and manual sync; the orchestrator (883 → 448 lines), builder (836 → 555) and manual sync (739 → 214) lost their copies. The variant label/position helpers and the service order are shared (`variantOptionLabel`, `compareServicesForSync` in `@app/shared`). Deliberate changes: bulk Stage 1 now sends `relatedNodes`; Stage 2 gets the event shape instead of raw Prisma rows (every source field mapped in the dev database is in it); `entity.services` is sorted in manual sync too and carries `serviceTemplate.position`. Verified on a throwaway stack: bulk and manual sync queue identical data for every seeded entity, node and service. |
| 5 (copy 1) | Done 2026-10-31: event-based sync stays in the owning services: the data needs each service's own Prisma queries, and `@app/shared` holds pure helpers only. They now build the same shape: node-service sorts `entity.services` with `compareServicesForSync` (two variants of one template were sent in creation order) and `emitRelatedNodesEvents` reuses `emitSingleNodeEvent` instead of a 150-line copy; entity-service orders `nodes` by node-group position like every other path; children and related nodes carry `position`. On a throwaway stack, event, bulk and manual sync queue identical data for every seeded entity, node and service (resources re-saved first, since entity/service events are only sent when that resource is saved). |
| 6 | Done with step 5: `apps/integration-service/CLAUDE.md` module table, Key Files, "Source Data" section and "Adding a new source field" (now: event type + `SourceDataService` + the owning service's emitter). |