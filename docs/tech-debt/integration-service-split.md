# Split the large integration-service files

**Status:** In progress — steps 1–4 done (2026-10-30) · **Effort:** L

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

Known differences between the copies, pinned as they are today (fix them in step 5,
deliberately, not as a side effect of moving code):

- **Bulk Stage 1 has no `relatedNodes` for nodes.** `publishSyncEvent` never
  computes it, although `relatedNodes[].name` / `.slug` are documented source fields
  usable as data fields: a bulk sync sends them empty, manual and event sync fill them.
- Stage 2 (`fetchSourceData`) omits several data-only fields (e.g. a node's
  `pathSlugs`, a service's SEO fields). Harmless today because Stage 2 only maps
  reference fields, but a single loader should return the same shape everywhere.

## Open behaviour fixes (from the 2026-10-30 Shopify client review)

Fix these before or between the steps above, each with its own spec:

- ~~**D1**~~ — done 2026-10-30: sync saves metaobjects and collections through
  `saveMetaobject` / `saveCollection`, which update the stored external id (handle
  included) and fall back to the handle only when that id no longer exists in
  Shopify. Without a real store this is verified by specs only.
- ~~**D3**~~ — done 2026-10-30: definitions and the menu lookup follow
  `pageInfo` cursors (`allPages`, capped at 50 pages; the menu lookup stops at the
  first page with a match).
- ~~**D4**~~ — done 2026-10-30: one `toMetaobjectFields` for create/update/upsert;
  null/undefined values are left out (the field keeps its Shopify value) instead
  of sent as the text `"null"`.
- **D2** (needs a decision) — collection handles collide across resource types
  (an entity and a node with the same slug share one collection).
- **R2** (needs a development store) — the Admin API version is pinned to
  `2024-01`, long out of support.
- **R3** — a network-error retry can repeat a non-idempotent write; record in Known
  Debt unless it shows up.

## Risks

- Moving code and changing it in one commit hides regressions: steps 2–4 only move.
- Nest DI: new providers must be registered in `SyncEngineModule` /
  `ProvidersModule` without creating a module cycle (see the module table in
  `apps/integration-service/CLAUDE.md`).
- The source-data snapshots must cover nodes with related nodes and services with
  variants, the computed fields most likely to differ between copies.

## Verification

- Step 1 specs pass unchanged after every move.
- `npm run build:all`, typecheck, backend lint at zero.
- After step 5: on a throwaway stack, a bulk sync and a manual sync of the same
  seeded resources produce identical event data (compare the queued job data).
