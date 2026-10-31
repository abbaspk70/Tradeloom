# Reliable Shopify writes: retry what is safe, never duplicate

Status: done 2026-10-31. Effort: M (four steps, each shippable alone).

Covers two root `CLAUDE.md` Known Debt rows, **Sync API retries** and **Shopify network
retries (R3)**, which are one problem seen from two ends: the job retries too little,
the HTTP client too much. Dependent sync (storefront-outputs step 2) makes it matter
more: one save now causes 10–20 writes, and a page that misses one stays stale.

## How a write fails today

Checked in the code on 2026-10-31.

| Failure | Client (`ShopifyGraphqlClient.graphql`) | Job (`SyncProcessorService`) | Result |
|---|---|---|---|
| 429 / `THROTTLED` | retried 3× with backoff (Shopify did not run it) | — | fine |
| Network error (`TypeError` from `fetch`) | retried 3×, **mutations included** | — | a create that reached Shopify is sent again → **duplicate** (R3) |
| Timeout (30 s) | not retried | mapping set marked `failed`, job **succeeds** | stale until a manual re-sync |
| 5xx | not retried | same | stale |
| `userErrors` (e.g. "SKU can't be blank") | — | same | correct not to retry, but the reason is **not stored** on the SyncResource (`errorMessage` stays empty) |
| Image upload fails (`shopify_image_gid`) | — | the field is left out, the record is marked `synced`, the error is dropped | the old image stays; a new one never arrives until the next sync |

The job succeeds on purpose: one failed mapping set (say the collection) must not
block the others (the metaobject). BullMQ's `DEFAULT_JOB_OPTIONS` retries therefore
never apply to Shopify errors.

### Which writes are safe to repeat

| Write | How it saves | Repeating the whole save | Re-sending the HTTP request |
|---|---|---|---|
| Metaobject | update by stored id, else `metaobjectUpsert` by handle | safe | safe (upsert) |
| Collection | update by stored id, else `collectionByHandle` → update or `collectionCreate` | safe: the lookup finds a collection created by a lost response | **unsafe**: a second `collectionCreate` makes `<handle>-1` |
| Menu | `findMenuByHandle` → `menuUpdate` or `menuCreate` | safe | **unsafe** for `menuCreate` |
| Image file | `fileCreate` (after `stagedUploadsCreate`) | duplicates the file if the first one landed (an unused copy in Files; nothing on the storefront) | same |
| Publish, delete | `publishablePublish`, `*Delete` | safe (a repeated delete reports "not found") | safe |

So retries belong **at the save level**, where the handle lookup makes them safe, not
in the HTTP client.

## Approach

### Step 1 — client: retry only what cannot have run twice (S)

- Keep 429 / `THROTTLED` retries for every request (Shopify ran nothing).
- Network errors: retry a **query** (the document starts with `query` or `{`); retry
  a **mutation** only when the connection failed before the request was sent
  (`error.cause.code` is `ECONNREFUSED`, `ENOTFOUND`, `EAI_AGAIN`). Otherwise throw a
  `ShopifyTransientError` and let step 2 retry the whole save.
- 5xx also throws `ShopifyTransientError`; a query retries it in the client.
- A timeout throws `ShopifyTimeoutError` (a `ShopifyTransientError`) and is not
  retried in the client, not even a query: a hung Shopify would hold a sync worker
  for 30 s per attempt. Step 2 retries it later.
- `userErrors` and other 4xx stay plain errors (permanent).

Closes R3.

### Step 2 — job: retry the failed targets, not the whole job (M)

- `executeMappingSync` lets a `ShopifyTransientError` reach `syncToProvider`, which
  collects the failed target types and, after the loop, publishes **one retry job**
  for the resource: `metadata.retryTargets: ['collection']`, `data: null`,
  `DEFAULT_JOB_OPTIONS` (5 attempts, exponential backoff from 1 s; add a longer
  first delay, e.g. 30 s, so a Shopify incident has time to pass).
- A retry job loads its data when it runs (like `dependentOf`), syncs only the targets
  still `failed` then (as built: `metadata.retryFailed` instead of a target list), and
  **throws** on a transient error so BullMQ's backoff applies. Its last
  failed attempt leaves the SyncResource `failed` with the error.
- The original job still succeeds, so bulk Stage 1 counts it once; a retry job never
  counts towards a bulk operation and is not part of Stage 2 (a late creation is
  picked up by the existing `relationships_pending` retry and by step 2 of
  storefront-outputs: its first Shopify object counts as a create for dependents).
- Retry jobs are debounced per resource and target (BullMQ deduplication id
  `retry-<tenant>-<type>-<id>`), so a newer edit and a pending retry do not both write.
- Permanent errors are not retried.

Closes "Sync API retries".

### Step 3 — record why a resource failed (S)

- On any failure, set `errorMessage` on the SyncResource (already done for deletes),
  cleared on the next success. Sync Resources in the UI then shows the reason
  ("SKU can't be blank") instead of a bare `failed`.
- Transform errors (`transformedData.errors`, e.g. an image that failed to upload) are
  logged as a warning and stored in `errorMessage`, with status `synced`; a transient
  image error is treated like any other transient error (step 2).

### Step 4 — make Shopify trouble visible (S)

- Log `sync_retry_scheduled` / `sync_retry_exhausted` as structured events.
- Queue Monitor shows delayed retry jobs (they are on the existing sync queues).

## Not in scope

- R2 (pinning a supported Admin API version) — a separate one-line change with its own
  live check (storefront-outputs open item 6).
- Retrying deletes automatically: `delete_failed` + Manual Unsync already covers it.

## Risks

- **More writes during an outage.** Five attempts per failed target; with backoff the
  rate is low, and debouncing keeps one retry per target.
- **Stale retry data.** A retry loads current data when it runs, so it never writes an
  old version over a newer edit.
- **Image duplicates** remain possible when a `fileCreate` response is lost; they are
  unused files in Shopify Files, not visible to customers. Revisit if Files fills up.

## Verification

- Step 1 specs: a mutation network error is not retried; `ECONNREFUSED` is; a query
  is; 429 still is. Characterise the current retry behaviour first.
- Step 2 specs: a transient failure of one target schedules one retry job for that
  target only; the other targets and bulk counting are unaffected; a retry job throws
  on a transient error and does not schedule another; a permanent error schedules
  nothing.
- Throwaway stack (no Shopify): the job shape only.
- Live (live-store protocol): no forced failure on the store. Watch
  `sync_retry_scheduled` in the logs for a week; every retried resource should end
  `synced` or `failed` with a reason, and no `<handle>-1` collections should appear
  (check with a `collections(query: "handle:*-1")` query before and after).

## Progress

| Step | State |
|---|---|
| 1 | Done 2026-10-31. `ShopifyTransientError` / `ShopifyTimeoutError` (`providers/shopify/shopify-errors.ts`) with `mayHaveRun`; `ShopifyGraphqlClient.graphql` re-sends a mutation only after a throttle or a connection that failed before sending (`ECONNREFUSED`, `ENOTFOUND`, `EAI_AGAIN`, `UND_ERR_CONNECT_TIMEOUT`); queries also retry dropped connections and 5xx. Specs: `shopify-graphql.client.spec.ts`. Closes R3 |
| 2 | Done 2026-10-31. `syncToProvider` returns the first `ShopifyTransientError`; `processSyncEvent` queues one retry per provider (`EventBusService.publishRetrySync`, `metadata: { retryFailed, provider }`, `SYNC_RETRY_JOB_OPTIONS`: first after 30 s, then 1–8 min, 5 attempts, deduplicated per resource and provider). Instead of carrying target types, a retry re-syncs the targets that are `failed` when it runs, so later failures join a queued retry. A retry throws on another transient error; it schedules dependents only when it creates the first Shopify object. Logged as `sync_retry_scheduled`. Specs in `sync-processor.service.spec.ts`; dedup and delay checked on a throwaway Redis. No live check: failures are not forced on the store |
| 3 | Done 2026-10-31. A failed target stores `getErrorMessage(error)` in `errorMessage`; a success stores the transform errors (fields left out, e.g. an image whose URL would not download) or clears it, and logs them as a warning. The SyncResource is created before the transform, so a failure there is recorded and retried too. `shopify_image_gid` rethrows a `ShopifyTransientError` (the target fails and is retried); other image errors only drop the field. Manual Unsync shows the reason under each record (red when failed, amber when synced with field errors) |
| 4 | Done 2026-10-31. `sync_retry_scheduled` (step 2) and `sync_retry_exhausted`, the latter also as an error in the integration log (Logs tab) naming the resource and telling to sync it again manually. Queue Monitor needed no change: it already counts delayed jobs per queue, lists them with the Delayed filter, and shows each job's data (`retryFailed`, `dependentOf`) |
