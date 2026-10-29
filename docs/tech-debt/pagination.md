# Pagination for list endpoints

**Status:** Planned · **Effort:** L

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

## Risks

- Screens that do client-side search/sort over the full list must move that to the
  server (query params) — that's most of the effort.
- Reorder (drag & drop) endpoints assume the full sibling list; keep them on
  per-parent child lists, which stay small.

## Verification

Seed > 1000 rows; each migrated screen pages correctly, search/sort match the old
behaviour, and `capped()` no longer logs for that endpoint.
