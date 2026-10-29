# Pagination for list endpoints

**Status:** In progress — stages 1, 2 and 4 done; stage 3 (sync jobs, logs) open · **Effort:** L

## Problem

List endpoints return everything up to a safety cap (`MAX_LIST_RESULTS` = 1000,
`capped()` logs when reached). Tenants with more rows silently see a truncated list,
and large lists are slow to load and render. 27 queries are capped; about 22 frontend
screens/components read list endpoints. Tree endpoints (`/entities/tree`,
`/nodes/tree`) load the whole tenant by design.

## Approach (pim-project convention)

- Query: `?page=1&limit=20` (`limit` ≤ 100), validated by a shared `PageQuerySchema`.
- Response: `{ data: T[], meta: { total, page, limit, totalPages } }`
  (`PaginatedResponseSchema(itemSchema)` in `@tradeloom/contracts`).
- Repository/service: `findMany({ skip, take })` + `count()` in one `$transaction`.

## Steps

1. Add `PageQuerySchema`, `PaginatedResponseSchema`, a `paginate()` helper.
2. Per endpoint, add a *new* paginated route or a `?page` opt-in so existing screens
   keep working; migrate the screen; remove the unpaginated path.
3. Order: biggest tables first (nodes, entities, services, sync resources, logs).
4. Trees: keep full load but add server-side filtering by `rootId` depth if needed.

## Progress

Real data drove the order: in the dev database one tenant has 3,477 sync resources
(1,009 of them collections) and 1,009 nodes, so the Manual Unsync and Synced Collections
screens and the collection-rule picker were already truncated at the 1000 cap. Entities
and nodes are mostly shown as trees (full load by design) or used as picker options.

| Stage | Endpoint / screens | State |
|---|---|---|
| 1 | `GET /integrations/sync-resources` (filters: provider, syncStatus, resourceType, targetType; `search` on handle/external id, also slugified; rows carry `resourceName`) → Manual Unsync, Synced Collections (paged), collection-rule override picker (server search) | Done 2026-10-29: 1,150 seeded collections, 12 pages, every row exactly once; UI paging, filter reset and picker search checked in Chrome |
| 2 | `GET /services` (search on name/slug/SKU; filters: template, entity, active) → services page (debounced search, filters reset to page 1, stale responses ignored); CSV export pages through every matching row (`fetchAllPages`); export drawer takes `preSelectedCount` | Done 2026-10-29: 1,200 generated services, pages cover every row once, filters/search/validation checked; in Chrome paging, one debounced search request, template filter, and a 600-row filtered export fetched as 6 pages |
| 3 | Sync jobs, logs (move logs from limit/offset to `PageQuerySchema`) | — |
| 4 | `GET /entities` paginated (search name/slug, `entityTypeId`, `roots`, `ids` ≤ 100 for lookups, `sort=name\|recent`) → `EntityPicker` + `useEntitySearch` (server search, cancel, paging) in the services filter/form, node form, generate modal and variant link dialog; dashboard counts from page totals; node details/service form look the entity up by id; node export fetches all pages. Override responses carry `resourceName` (shared `SyncResourceService.findResourceNames`). No frontend code loads all entities or nodes any more | Done 2026-10-29: 1,200 entities; in Chrome every screen found entities past the old cap (Device 1150/1180/1199), edit form showed the entity and its variant, override list named the node, no errors |

Infrastructure: `PageQuerySchema`, `PageMetaSchema`, `paginatedResponse()` and
`Paginated<T>` in `common.contracts.ts`; `pageArgs()` / `toPage()` in `@app/shared`
utils; `Pagination` UI component; `SearchableSelect` `onSearchChange` for server search.

## Risks

- Screens that do client-side search/sort over the full list must move that to the
  server (query params) — that's most of the effort.
- Reorder (drag & drop) endpoints assume the full sibling list; keep them on
  per-parent child lists, which stay small.

## Verification

Seed > 1000 rows; each migrated screen pages correctly, search/sort match the old
behaviour, and `capped()` no longer logs for that endpoint.
