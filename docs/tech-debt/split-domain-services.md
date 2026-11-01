# Split the large domain services, the sync processor and three screens

Status: done 2026-11-01 (steps 1–5). Effort: L (each step shippable alone).

[integration-service-split.md](integration-service-split.md) (done 2026-10-31) split the
four large integration-service files. It never covered the domain services or the
frontend, and the sync processor has grown again with the features added since
(retries, dependent sync, collection checks).

## Where the size is

Measured 2026-11-01 (non-test source; method sizes in lines):

| File | Lines | Largest parts |
|---|---|---|
| `entity-service/src/entity.service.ts` | 1,179 | `bulkImport` 370, `emitEntityEvent` 93, `update` 77, `delete` 75, image upload 48 |
| `node-service/src/node.service.ts` | 1,147 | `bulkImport` 244, `publishNodeEvent` 156, `update` 119, `create` 86, image upload 48 + `updateImage` 51 |
| `service-service/src/service.service.ts` | 917 | `bulkImport` 183, `generate` 126 + `createGeneratedService` 72, `emitServiceEvent` 112 |
| `integration-service/src/sync-engine/sync-processor.service.ts` | 1,128 (905 after the earlier split) | `executeMappingSync` 279, `syncToProvider` 89, `handleDeleteSync` 88, `processSyncEvent` 81, `prepareNodeDataForSync` 60 |
| `tradeloom-frontend/.../services/page.tsx` | 1,155 | 25 `useState`: list, filters, form, import, generate in one component |
| `tradeloom-frontend/.../integrations/MappingSetForm.tsx` | 926 | 24 `useState`: set settings, field-mapping editor, metadata loading |
| `tradeloom-frontend/.../import-export/ImportExportDrawer.tsx` | 794 | import steps, export, column mapping |

Each domain service mixes CRUD, bulk import, sync-event building and image upload; CLAUDE.md
asks for a private helper past ~40 lines and one responsibility per service. Long lists
(`source-fields.constants.ts`, `message-payloads.ts`) are long by nature and stay.

## Approach

Moves, not rewrites, each behind specs first (as in the integration split): characterize,
move verbatim, keep the snapshots passing.

1. **Sync events per domain** — `entity-events.ts` / `node-events.ts` / `service-events.ts`
   in each service: the event include, building the event `data` (`emitXEvent` /
   `publishNodeEvent`), bulk emitters and snapshots. The domain service calls it after
   commit. Characterize the published data first (the shapes `SourceDataService` must
   match).
2. **Bulk import per domain** — `entity-import.service.ts`, `node-import.service.ts`,
   `service-import.service.ts`: row validation, lookups by name/slug, create/update, result
   counts; it calls the events module. `generate` moves with the service import (it is a
   bulk create from templates).
3. **Image upload** — the shared `uploadImageIfNeeded` (entity and node) into one helper
   both use.
4. **Sync processor** — `executeMappingSync` (279 lines) into a mapping-sync class
   (prepare data, transform, provider call, record result); delete handling and the
   after-sync follow-ups (retries, dependents, self re-sync) into their own small classes.
   The processor keeps the worker lifecycle and the order of steps.
5. **Screens** — split `services/page.tsx` into list + filters, form modal, import and
   generate components; `MappingSetForm` into the set settings and a field-mapping editor;
   `ImportExportDrawer` into import and export parts. Browser pass per screen.

## Risks

- Behaviour drift while moving: specs and characterization snapshots first, verbatim moves.
- Circular imports inside a service: the events module depends on Prisma and EventBus only;
  import depends on events, never the reverse.

## Verification

Per step: `tsc`, lint at zero, all tests (characterization snapshots unchanged), `build:all`,
a throwaway stack boot; for events, event / bulk / manual sync still queue identical data for
seeded records (as in integration-service-split step 5); for screens, a browser pass.

## Progress

| Step | State |
|---|---|
| 1 | Done 2026-11-01. Characterization first (`*-events.characterization.spec.ts`: one publishing path per service, snapshotting every Prisma call and the published event; b616c13), then `EntityEvents` / `NodeEvents` / `ServiceEvents` (`entity-events.ts`, `node-events.ts`, `service-events.ts`) took the event include, its row type and the emitters verbatim (node: also the path-slug helper; service: the related-services query); the snapshots pass unchanged. `entity.service.ts` 1,179 → 1,029 lines, `node.service.ts` 1,147 → 894, `service.service.ts` 917 → 705. The throwaway-stack dependent, cascade and lookup suites pass. Left for later: node `updateImage` still repeats the event include inline (rule 7) |
| 2 | Done 2026-11-01. `EntityImportService` / `NodeImportService` / `ServiceImportService` (`*-import.service.ts`) took `bulkImport` (and, for services, `generate` + `createGeneratedService`) verbatim; the controllers call them; entity and node imports reach `getNextPosition` / `queueImageUpload` through the domain service (one-way). The service-template variant types moved to `variant-schema.ts`. Checked with a golden run on the throwaway stack before and after (imports in two rounds with failing rows, generation with template and entity variants; results, every resulting row and the published events): identical. `entity.service.ts` → 658 lines, `node.service.ts` → 647, `service.service.ts` → 309. Found by the golden run, fixed in its own commit: generation stopped a template's remaining variants for a device at the first one that already existed (one `try/catch` per template); each combination is now created on its own, and the golden run differs by exactly that one service |
| 3 | Done 2026-11-01. The two `queueImageUpload` copies (entity, node: identical but for resource type and folder) became `queueImageUpload(client, logger, job)` in `@app/shared` (`messages/queue-image-upload.ts`, like `message$` it takes the client; spec); each service keeps a five-line method filling in its type and folder. The two `uploadImageIfNeeded` copies (48 lines each) had no callers and were deleted. Checked on the throwaway stack: an entity and a node import queued their image jobs and a Cloudinary URL was skipped. That check reached the real Cloudinary account through the stack's `.env` credentials (rejected, nothing stored): the test command in CLAUDE.md now blanks them. `entity.service.ts` 575 lines, `node.service.ts` 564 |
| 4 | Split done 2026-11-01: characterization first (`sync-processor.characterization.spec.ts`: seven jobs on one product node — create, update, a Shopify outage, the retry, a dependent re-sync, a bulk Stage 1 job, delete — through the real sync target over a stubbed Shopify API and an in-memory SyncResource table; aada5c2), then `MappingSyncService`, `SyncDeleteService` and `SyncFollowUpService` took their methods verbatim (the follow-up tail of `processSyncEvent` became `afterSync`); the processor dropped its unused `MappingService` and went 1,128 → 445 lines. Snapshot and the 22 processor specs pass unchanged; the dependent, cascade and lookup suites pass on the throwaway stack. Then `executeMappingSync` (279 lines) became a 100-line sequence of named steps in `MappingSyncService` (`fieldMappingsForStage`, `findTemplateSuffix`, `transform`, `recordFailure`, `recordResult` → `logFieldErrors` / `recordSkipped` / `recordSynced`), same calls in the same order: the snapshot passes unchanged |
| 5 | Done 2026-11-01. `services/page.tsx` 2026-11-01: a browser baseline first (`fe-services.js` on the throwaway stack: list and pager, search, template and status filters, edit with entity and template variants on every tab, create, delete, import and export drawers with and without filters, generate modal; two runs identical), then `ServiceFilters`, `ServiceTable` and `ServiceForm` (owns the form state, the entity-variant lookup and submit; mounted per service) in `components/services/`, the CSV columns and row mapping in `service-csv.ts`, the icons in `icons.tsx`; JSX moved verbatim. The page went 1,155 → 381 lines; the baseline is identical after. Found by the baseline, fixed in its own commit: the edit form sent `undefined` for emptied optional fields, so clearing a service's entity variant, SKU, price, SEO text, image or icon kept the old value; it sends `null` now. `MappingSetForm` done 2026-11-01: a baseline of the field-mapping editor (`fe-mapping-editor.js`: add three rows, change fields, a reference transformer with its config, a template transformer, disable, remove an unsaved row, node type filter, create; then edit, change, remove a saved row, re-enable, clear the filter, save; the saved set read back from the API each time) plus the settings checks (`fe-mapping.js`), then `FieldMappingEditor` (rows, add/update/remove, grouped field lists), `FieldMappingRow` (one row and its transformer config; `LocalFieldMapping`) and `NodeTypeFilterPicker`, JSX verbatim. 926 → 583 lines (settings, metadata loading, submit); the baseline is identical and the settings checks pass. Its five metadata effects, which set state from `async` functions, were moved to the loading patterns afterwards (2026-11-01; a baseline with a stubbed connection, `fe-mapping-dynamic.js`, covers subtypes, subtype fields and metafields): lists loaded once use a promise chain with a cancel flag; source fields, subtypes and target fields keep the request they answer and derive loading from it, so a late answer for an earlier choice is ignored (before, a slow subtype's fields could replace the current subtype's). Found by that baseline, fixed in its own commit: editing a metaobject mapping set lost its subtype and never loaded that subtype's fields. `ImportExportDrawer` done 2026-11-01: a baseline of both tabs (`fe-drawer.js`: template download, a header-only file, a CSV with good and bad rows, preview, import result and the rows read back from the API, export column choices and the downloaded CSVs on the services page; import and export of a tree selection on the entities page), then the file's own parts moved out verbatim: `types.ts` (`ColumnDef`, `ImportResult`, the drawer props; the drawer re-exports them so callers keep their imports), `parse-csv-file.ts`, `ColumnSelector`, `ImportTab`, `ExportTab`. 794 → 115 lines; the drawer and services baselines are identical. Found by the baseline, fixed in its own commit: the entities and nodes pages closed the drawer when an import succeeded, so a partial import's row errors and the entity image notice were never seen; they now reload their tree and keep the drawer open, like the services page |
