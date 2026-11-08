# Pagination for list endpoints

**Status:** Done 2026-10-30 — all four stages; trees slimmed 2026-11-08 (stage 5); the remaining small lists stay capped · **Effort:** L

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
4. Trees: keep full load, with only the columns the tree shows (stage 5); load per parent when tenants grow past a few thousand rows.

## Progress

Real data drove the order: in the dev database one tenant has 3,477 sync resources
(1,009 of them collections) and 1,009 nodes, so the Manual Unsync and Synced Collections
screens and the collection-rule picker were already truncated at the 1000 cap. Entities
and nodes are mostly shown as trees (full load by design) or used as picker options.

| Stage | Endpoint / screens | State |
|---|---|---|
| 1 | `GET /integrations/sync-resources` (filters: provider, syncStatus, resourceType, targetType; `search` on handle/external id, also slugified; rows carry `resourceName`) → Manual Unsync, Synced Collections (paged), collection-rule override picker (server search) | Done 2026-10-29: 1,150 seeded collections, 12 pages, every row exactly once; UI paging, filter reset and picker search checked in Chrome |
| 2 | `GET /services` (search on name/slug/SKU; filters: template, entity, active) → services page (debounced search, filters reset to page 1, stale responses ignored); CSV export pages through every matching row (`fetchAllPages`); export drawer takes `preSelectedCount` | Done 2026-10-29: 1,200 generated services, pages cover every row once, filters/search/validation checked; in Chrome paging, one debounced search request, template filter, and a 600-row filtered export fetched as 6 pages |
| 3 | `GET /integrations/sync-jobs` (filters: provider, status) and `GET /integrations/logs` (filters: provider, level; `limit`/`offset` replaced by `page`/`limit`, response `{ logs, total }` → `{ data, meta }`) → the Sync Jobs and Logs tabs fetch their own pages with a status/level filter; the integrations page no longer loads jobs and logs up front (logs were cut off at the newest 50). `/sync-jobs/pending` and `/logs/by-resource` stay small, bounded lists (both removed 2026-11-03: nothing called them, see service-model.md G20) | Done 2026-10-30: 1,234 logs and 120 jobs plus another tenant's rows; 13 pages of 100 cover every log once, newest first, no foreign rows, level/status filters counted in the query, invalid values 400; in Chrome both tabs page, filters reset to page 1, no errors |
| 4 | `GET /entities` paginated (search name/slug, `entityTypeId`, `roots`, `ids` ≤ 100 for lookups, `sort=name\|recent`) → `EntityPicker` + `useEntitySearch` (server search, cancel, paging) in the services filter/form, node form, generate modal and variant link dialog; dashboard counts from page totals; node details/service form look the entity up by id; node export fetches all pages. Override responses carry `resourceName` (shared `SyncResourceService.findResourceNames`). No frontend code loads all entities or nodes any more | Done 2026-10-29: 1,200 entities; in Chrome every screen found entities past the old cap (Device 1150/1180/1199), edit form showed the entity and its variant, override list named the node, no errors |

| 5 | Trees: `GET /nodes/tree` returns only `NODE_TREE_COLUMNS` (`@tradeloom/contracts`: name, slug, flags, image, parent and links; no title, descriptions or SEO texts); the nodes page loads the selected node (details) and the edited node (form) by id, and CSV export pages through `GET /nodes` (now paginated by name, `PageQuerySchema`; it had no caller and was cut off at 1000) and writes the rows in tree order. Both services build the tree with `buildTree` (`@app/shared`). The entity tree is unchanged: its rows are small (454 entities, about 160 kB with variants) | Done 2026-11-08: phoneneed.se's node tree 2.7 MB → 464 kB (dev data, JSON of the selected columns); throwaway stack (`fe-tree.js`): tree items without content, `rootId` subtree, pages of whole nodes, limit 101 → 400, another tenant sees no node, subtree or node by id; in Chrome details and edit form show the content, an edit refreshes the details, the tree row's edit opens the whole node, export writes titles in tree order, no console errors |

Still open after stage 5:

- **Trees load the whole tenant.** Fine at a few thousand rows; past that, load the roots and each parent's children when it is opened (`GET /nodes/tree?parentId=`), with search on the server. The tree's drag and drop, export selection and `findInTree` assume the whole tree and need reworking then.
- ~~**Entity CSV export** reads attribute values with one request per exported entity~~ **Fixed 2026-11-08:** `GET /entity-attribute-values?entityIds=` (up to `ENTITY_ATTRIBUTE_VALUES_MAX_IDS` = 100, tenant-scoped; ids of other tenants match nothing; not capped, the id limit bounds it) and `entityAttributeValueApi.getForEntities`, which sends 100 ids per request: 5 requests for phoneneed.se's 454 entities instead of 454. A failed request now fails the export (shown in the drawer) instead of writing empty attribute columns.

After stage 3, `capped()` remains on small per-tenant lists (types, templates, mapping
sets, pending sync jobs, …) and the tree endpoints load the whole tenant by design.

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
