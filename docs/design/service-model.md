# Service model: service types, options and generation

Status: approved 2026-11-02 (open questions stay open; they do not block step 1). Options rule (at least one per type, the first unnamed) agreed 2026-11-02. Nothing changes on the store: the sync output stays identical.

Progress: step 1 (options as rows, one service per combination, G3–G5, steps 1–4 and 6 of the migration) coded and verified 2026-11-03, see **Step 1 as built**; dev database migrated and one repair live-checked on phoneneed.se the same day (**Live rollout**). G6 (name patterns, rename, generation as its own service) done 2026-11-03. G8 and G9 (CSV matching by id, handle or name; lookups once per request) done 2026-11-03. Step 7 (one builder for sync data) done 2026-11-03, see **One builder as built**; live-checked on phoneneed.se the same day. G18 (entity and node CSV matching) done 2026-11-03. G15, G13, G19 and G20 done 2026-11-03; G11 built the same day; hiding a deactivated repair's own page (option 1, Shopify statuses) built, tested on the development store and rolled out on phoneneed.se. Next: that decision, or the gaps that wait (G10, G12, G14).

## Why

Tradeloom may serve businesses other than repair shops (undecided, 2026-11-02). Their own data already needs no code: custom fields for services and attributes for entities ([repair-page-data.md](repair-page-data.md), principle 4). The structure around services is the part still shaped for one business and one use:

- `ServiceTemplate` does five jobs in one table:
  1. a category (name, position, `ui`);
  2. shared content every service reads live (description, FAQ, SEO templates, warranty, duration, custom fields);
  3. the list of part types;
  4. the generator's input;
  5. the values the generator copies once into each service (name, slug, price).
  The name "template" suggests a one-time copy, but a template is a live parent: an edit re-syncs all of its services.
- Part types are options inside `ServiceTemplate.variantSchema` (JSON). Phases 1 and 3 gave them warranty, repair time and a description, so they are records without a record's protection:
  - `Service.variantKey` is a free string with no foreign key, so renaming or removing an option orphans its services without an error;
  - the options come in two formats (array and object, `variant-options.ts`);
  - they cannot be filtered or reported on in SQL.
- Nothing prevents a duplicate service. The only unique rule is `(tenantId, slug)`, and generation checks for duplicates itself; CSV import and the API do not.
- A service's sync data was built twice: by `ServiceEvents` (event sync) and by `SourceDataService` (bulk, Stage 2, retries, manual). Every phase of the repair-page work changed both. One builder since 2026-11-03 (step 7).

## Today (dev database, 2026-11-02)

| | |
|---|---|
| Service templates | 10; 1 with options (array format, 3 options), 9 without |
| Services | 549; 165 with a `variantKey`, 36 with an entity variant; 0 duplicate combinations, 0 `variantKey` missing from its template |
| Active store mappings touching templates or options | `serviceTemplate.name`, `serviceTemplate.description`, `serviceTemplate.ui.icon`, `variantLabel`, `entityVariant.name` (all on the `repairs` metaobject) |

## Principles

1. **A service type is a live parent, not a copy.** It holds what is true for all its services; each service and option overrides only what differs. It is the same as `EntityType` and `NodeType`, and generic: "Screen repair", "Haircut", "Window cleaning".
2. **Options are rows.** A service type's options (a repair shop calls them part types; a salon might call them length or stylist level) are a table with a foreign key, a position and their own overrides.
3. **Generation is an action, not a model.** It creates services from a choice of entities × types × options; no column exists only for it.
4. **One combination, one service.** The database refuses a second service for the same entity, type, option and entity variant.
5. **One builder per resource's sync data.** Defined once and used by every sync path.
6. **Store mappings never break.** Source field paths (`serviceTemplate.*`, `variantKey`, `variantLabel`) keep their names and values. A rename on the screens is free; a rename of a source field needs both names working side by side until the shop has moved its mappings (not part of this plan).

## Proposed model

### Service type (table `ServiceTemplate`, unchanged name)

Keeps its columns: `key`, `slug`, `name`, `isActive`, `position`, `description`, `warrantyMonths`, `durationMinutes`, SEO templates, `faq`, `customFields`.

- `hasVariants` becomes derived: a type has variants when it has named `ServiceOption` rows. The column stays while `serviceTemplate.hasVariants` is a source field and is written by the code from the rows (it is not mapped on phoneneed.se).
- `variantSchema` stops being the source of options (see migration). The source field `serviceTemplate.variantSchema` keeps sending the same JSON, built from the rows in the array format.

Renaming the table and the Prisma model is not worth what it touches (every query, contract, response type, source field and lookup rule). The screens, docs and API descriptions say "Service type"; the code keeps `ServiceTemplate`, with a comment on the model saying so.

### Service option (new table)

```prisma
model ServiceOption {
  id                String   @id @default(uuid())
  key               String   // the old variantKey; sent as variantKey
  label             String
  position          Int      @default(0)
  isActive          Boolean  @default(true)
  // Override the type's values for every service with this option
  warrantyMonths    Int?
  durationMinutes   Int?
  description       String?  // placeholders allowed
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  serviceTemplateId String
  serviceTemplate   ServiceTemplate @relation(fields: [serviceTemplateId], references: [id], onDelete: Cascade)

  tenantId String
  tenant   Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  services Service[]

  @@unique([serviceTemplateId, key])
  @@index([tenantId])
}
```

**Every service type has at least one option; every service has one** (agreed 2026-11-02, the same as a Shopify product's default variant):

- The first option has **no name** (`label` empty, `key` null in sync data). While a type has only that one, the screens hide options, and its services send `variantKey` null and `variantLabel` empty, as today. A default name such as "Standard" would appear on the 384 repair pages that send an empty label today.
- **Add option** first asks for a name for the existing one ("Original"), then for the new one. With two or more options, every option needs a name. Existing services stay on the first option, so nothing moves.
- **The last option cannot be deleted.** It can be renamed, and with two or more, an option no service uses can be deleted.
- `hasVariants` means "has named options".
- **Renaming an option does not rename the services generated with it.** Their names were copied at generation, as with a renamed device. The rename screen may offer to update them; that is decided later.
- Generation and CSV import need no option choice for a type with one option.

`Service` gains `serviceOptionId String` (required once the migration has filled it) (relation `onDelete: Restrict`: an option in use is refused with `refuseDeleteInUse`, like the other lookups). `Service.variantKey` stays during the migration and is then dropped (step 6); sync data still sends `variantKey` = the option's key, so mappings and themes see no change.

Custom fields for options (`CustomFieldScope.serviceOption`) are left out until a shop needs one (YAGNI); the override order (service → option → type) already exists for the columns.

### Uniqueness

```sql
CREATE UNIQUE INDEX "Service_combination_key" ON "Service"
  ("tenantId", "entityId", "serviceTemplateId", "serviceOptionId",
   COALESCE("entityVariantId", ''));
```

An expression index for the entity variant, which stays optional (no variant = the service applies to every variant of the device): Postgres treats NULLs as distinct in a plain unique constraint (`NULLS NOT DISTINCT` would also do it on Postgres 15+; check the production version first). The option needs no expression, since every service has one. Prisma does not model expression indexes: it lives in the migration only, with a comment in `schema.prisma`, and `migrate diff` ignores it. A violation surfaces as `P2002` → 409 through `RpcExceptionsFilter`. Generation and CSV import report it per row instead of failing the batch.

### Generation (an action)

`POST /services/generate` and `GenerateServiceModal` stay; what changes:

- the request names options by id (`serviceOptionIds`); the old `variantKeys` are accepted for one release and resolved to ids;
- it is moved out of `service-import.service.ts` into its own `ServiceGenerationService` (it is not an import);
- existing combinations are skipped and counted by the unique rule, not by a pre-read only.

Later, without model changes: generate for every entity of a type or with an attribute value, and a "missing combinations" view (entities × types × options that have no service yet).

### One builder for sync data

The sync data of a service, node and entity is built only by `SourceDataService` in integration-service. Events carry only what changed:

- `SyncEvent.data` becomes `null` for create and update events published by entity/node/service-service. The processor already loads data when `data` is null (dependent, retry and campaign jobs). `previous` (the snapshot) stays and is still built by the publisher, because only it has the row before the change.
- Deletes send `data: null` (they already did, directly and through `announceCascade`); the processor never loads a delete's data.
- `ServiceEvents` / `NodeEvents` / `EntityEvents` shrink to choosing what to publish (snapshot, campaign moments, cascades); their data builders and the `*-events.characterization.spec.ts` snapshots of data are removed. `sync-data.characterization.spec.ts` remains the one snapshot.
- Cost: one more read per event in integration-service (the same queries the publisher runs today, moved). It also makes event sync pick up writes that commit between publish and processing, which today's copied data misses.

This is the largest step and independent of the others; it can also go first.

### One builder as built (2026-11-03)

- **Publishers:** `EntityEvents`, `NodeEvents` and `ServiceEvents` publish creates and updates with `data: null` and the snapshot before the change as `previous`; `ServiceEvents` still queues the campaign re-syncs. Their data builders and the three `*-events.characterization.spec.ts` are removed. The includes they loaded became response includes in the services that return them (G19).
- **Processor:** a create or update job without data loads it with `SourceDataService` when it runs (`withCurrentData`, the path dependent and retry jobs already took); a resource deleted meanwhile is skipped. Jobs queued with data (bulk Stage 1, manual sync, and any queued before the change) are synced as before.
- **Dry run (dev database, read-only):** both builders run for every record: 454 entities, 1,009 nodes, 549 services, 0 differences, byte for byte including key order. Event sync therefore sends the store exactly what it sent before.
- **Throwaway stack:** 10 checks on the publishing paths (create, update, reorder, attribute links, CSV imports, campaign re-sync, a service deleted before its job ran: every job queued without data and completed); the dependent (16), cascade (7) and lookup (6) suites pass.
- **Live check done 2026-11-03:** the user edited a repair with the dev services running; its page on phoneneed.se updated as before.

### Device variants (entity variants) — no default option

Asked 2026-11-02 whether the options rule (at least one, the first unnamed) should also apply to device variants. Not now:

- **They already avoid the problem options had.** `EntityVariant` is its own table: a tenant-wide list ("Pro", "Max") linked to devices through `EntityEntityVariant`. A service points to one by foreign key (`SetNull` on delete). Nothing lives in JSON.
- **"No variant" has a meaning.** A repair without an entity variant applies to every variant of its device (513 of today's 549 repairs; 36 name a variant), so a default variant would replace that meaning with a fake record. That is why `entityVariantId` stays optional and the unique index uses `COALESCE` for it.
- **What they still need is in the gaps:** G1 (fixed: generation links only the device's own variants) and G5 (create, update and CSV import accept only variants linked to the repair's device; unlinking one that repairs use is refused).

**When it would change:** if device variants ever carry their own data per device (stock, a price per storage size, an image per colour), they become per-device records like options: a row per device and variant with its own values, and the same "at least one" rule. Designed when a shop needs it.

### Service without an entity — not now

`Service.entityId` is required: every service belongs to an entity (a device). A business with general services ("Diagnostics", "Data recovery" for any device) cannot model them. Making it optional touches names and slugs (generated from the entity), device pages (`entity.services`), dependency rules keyed on `entityId`, and the unique rule. Recorded in Known Debt as a limitation; designed when a real case needs it. **Discussed 2026-11-03:** the one case on phoneneed.se is Felsökning (diagnostics, any device). One service does not pay for the change (naming, device pages and their "från" price, related repairs, delete redirects, the unique rule, sync rules, the theme); it is covered without code by a Felsökning repair type generated for every device (listed on each device page, one price kept with bulk edit) or a plain Shopify page. Revisit when several general services exist.

### Service type display fields: `ui` and `isPrimary` (decided 2026-12-05)

Principle 4 ([repair-page-data.md](repair-page-data.md)) applied to the service type: what Tradeloom only shows becomes a custom field; what it works with stays a column. **Steps 1–4 done 2026-12-05** (built, dry-run, deployed, store mapping switched and checked); step 5 done 2026-12-08 (5a sync data, 5b columns dropped).

**Checked on the server (read-only, 2026-12-05):**

| Field | Values | Mapped on phoneneed.se |
|---|---|---|
| `ui.icon` | all 10 types: an SVG in the tenant's Cloudinary folder | `serviceTemplate.ui.icon` → `svg_icon` (Repairs metaobject) |
| `isPrimary` | 2 of 10 true (Skärmbyte, Batteribyte) | no (Category's `is_primary` reads the page's own `Node.isPrimary`, which stays) |
| `ui.badge`, `ui.color` | empty on all 10 | no; `badge` has been a custom field since 2026-11-22 |

**Decisions:**

- **`ui.badge`, `ui.color`: dropped.** Nothing to copy, nothing on the store changes.
- **`isPrimary`: becomes a yes/no custom field `is_primary`** (scoped to service types, so a repair can override it). The migration creates the definition for tenants with a true value and copies the true values. The yellow "Primary" tag on the service types list goes: showing it would mean code that knows a shop-defined key. Showing custom fields in lists ("Show in list" on a definition) waits until a shop asks.
- **`ui.icon`: becomes a column `iconUrl`**, as `NodeGroup.iconUrl`, not a custom field. Tradeloom works with it: it is on the list of images in use (`imageAddressesInUse`), which the Cloudinary cleanup (Settings → Image storage) and the Shopify unused-files check keep. In a text custom field the 10 icons would be listed as unused and could be deleted. An "image" custom-field type was weighed and left out: it is several times the work (validation, upload input, CSV, cleanup over every custom field value, copying into the tenant's folder, a transformer, definition deletes), it would give services an image again (decided against 2026-11-20, [images.md](images.md)), and no shop needs a second image field. Moving to it later is a copy and a mapping switch.
- The `ui` JSON column is then dropped, as is `ServiceTemplate.isPrimary`.

**Steps** (principle 6: the mapped field keeps working until the store has moved; live-store rules for step 4):

1. **Migration (additive):** `ServiceTemplate.iconUrl` filled from `ui->>'icon'`; the `is_primary` definition (key free in the tenant, else stop and report) and its true values in `customFields`.
2. **Code:** `iconUrl` in the type form (an address field with a preview on the Basic tab, as node groups have; the "UI & Meta" tab is gone), contracts (`ImageUrlSchema`: a web address or empty), CSV (an `iconUrl` column replaces `ui` and `isPrimary`; an older export's `ui` and `isPrimary` columns are ignored), `imageAddressesInUse`, source field `serviceTemplate.iconUrl`, sync data and the `serviceTemplate` lookup columns. Until step 5, `serviceTemplate.ui` in sync data and the `ui` lookup column are built from `iconUrl` (`templateUiColumn`, `@app/shared`), so `serviceTemplate.ui.icon` sends the same address and an icon edit re-syncs the repairs mapping either field. `isPrimary`, `ui.badge` and `ui.color` left the form, CSV, contracts, source fields, lookup columns, sync data and the list's tag. Like node group icons, a replaced icon is not deleted from Cloudinary on save; Settings → Image storage lists it.
3. **Dry run (2026-12-05):** the Docker disk had 4 GB free, too little for a stack build, so the dev copy was restored into a scratch database in the dev Postgres (store connection off, credentials emptied) and service- and integration-service ran from the working tree against it. Migration: 10 of 10 icons copied unchanged, `is_primary` defined and true on Skärmbyte and Batteribyte only, the images-in-use icons identical, `prisma migrate diff` empty. Mapping preview for one repair of each of the 10 types: `serviceTemplate.ui.icon` and `serviceTemplate.iconUrl` both send the type's address. An icon edit saves `iconUrl`, leaves `ui` alone and re-schedules the 171 Skärmbyte repairs (`changedColumns: iconUrl,ui`), which found no active connection. The scratch database was dropped. Not checked in a browser (the form change is type-checked and linted only).
4. **Deploy; on the server** switch the Repairs mapping `serviceTemplate.ui.icon` → `serviceTemplate.iconUrl` and sync one repair to check `svg_icon` is unchanged (same address, so no rollout of the rest is needed). **Done 2026-12-05:** server updated to `dd85458` (backup first; migration: 10 of 10 icons, 0 `is_primary` mismatches); the preview of iPhone 15 Skärmbyte Premium on live data gave the same address for both fields, then the mapping row was switched (`field_mapping.update`); one re-sync of that repair (`dependentOf`, 827 ms) sent `svg_icon` = the Skärmbyte icon as before, status synced, no error. The other repairs keep their stored value, which is the same address.
5. **Then:** remove `ui` from sync data, the `ui` lookup column and the source field `serviceTemplate.ui.icon` (no mapping reads it since 2026-12-05), then a later migration drops `ui` and `isPrimary` (code first, column after).
   - **5a done 2026-12-08:** `ui` removed from sync data, the `serviceTemplate` lookup columns and the source fields (`templateUiColumn` gone). Checked on the server first: no mapping reads `serviceTemplate.ui` (the one enabled `isPrimary` mapping is the Category page's `Node.isPrimary`, which stays).
   - 5a deployed 2026-12-08 and checked: iPhone 15 Byte laddkontakt re-synced to the live store, `synced`, no errors.
   - **5b built 2026-12-08:** migration `20261209120000_drop_service_template_ui_is_primary` drops `ServiceTemplate.ui` and `ServiceTemplate.isPrimary` (`IF EXISTS`); records regenerated, `service.responses.ts`'s `ui` override removed.

## Migration

1. **Migration `service_options`**:
   - creates the table and `Service.serviceOptionId`;
   - copies each template's `variantSchema.options` into rows, handling both formats, with `label`/`Label`, `position`, `warrantyMonths`, `durationMinutes`, `description` and `active`;
   - gives each template without options one unnamed option (9 today);
   - sets `serviceOptionId` from `(serviceTemplateId, variantKey)`, and services without a `variantKey` get their type's unnamed option (384 today); then makes the column NOT NULL;
   - raises an exception if any service keeps a `variantKey` with no matching option (0 today), so it can never orphan silently.
2. **Code reads options from rows**:
   - `repairDetails`, `repairTexts`, `variantOptionLabel` / position, `compareServicesForSync`, `SourceDataService`, `ServiceEvents`, `NodeEvents`;
   - lookup rules move from the `variantSchema` column to a new `serviceOption` lookup type (`LOOKUP_SYNCED_COLUMNS.serviceOption`: `key`, `label`, `position`, `warrantyMonths`, `durationMinutes`, `description`), publishing on option create, update, reorder and delete.
   - `serviceTemplate.variantSchema` in sync data is built from the rows. Characterization snapshots must not change.
3. **Screens**:
   - the service type page edits options as rows (add, rename label, reorder, deactivate; the key fixed once created, like custom fields);
   - the CSV columns keep `variantKey` and resolve it to the option;
   - "Service templates" becomes "Service types" in nav, headings and docs.
4. **Unique combination index** (migration), after checking duplicates are 0 on every database it runs on; the migration aborts with the duplicates listed otherwise.
5. **Generation** moves to `ServiceGenerationService` and takes option ids.
6. **Cleanup migration**: drops `Service.variantKey` and `ServiceTemplate.variantSchema` once no code reads them (backwards-compatible order, root CLAUDE.md → Database).
7. **One builder** (independent; see above).

Each step is its own commit; steps 1–3 must ship together on a database the store syncs from.

## Risks

- **The live store.** `variantLabel` and `serviceTemplate.description` (placeholders `{variant_name}`) are mapped on phoneneed.se. Verify with:
  - the characterization snapshots unchanged;
  - a dry-run list of the 165 repairs with an option, comparing old and new `variantLabel` and description;
  - a one-resource live check.
  No bulk sync is needed: the data does not change.
- **Two option formats.** The object format exists in older data only; the migration handles both and the test covers both.
- **Lookup rules.** Option edits must re-sync exactly the services they did as `variantSchema` edits. Port the existing lookup rule specs to the new lookup type before changing the code.
- **One builder.** Event jobs read the database when they run. A service deleted in between is already handled (skipped). A job that runs after a later edit sends the newer data, which is correct for a sync.

## Verification

- Definition of Done (root CLAUDE.md), including `npm run build:all` and `npm run contracts:generate`.
- Specs:
  - the migration's copy on both formats;
  - the unique index (P2002 → 409; generation and import count skips);
  - the option lookup rules;
  - `sync-data.characterization.spec.ts` unchanged by steps 1–6.
- Throwaway stack (port 4900) e2e:
  - create a type with options, generate, rename an option label and check the services re-sync with the new `variantLabel`;
  - deleting an option in use → 409;
  - generating twice creates nothing new;
  - a CSV import with a duplicate row reports it.
- Live: dry run plus one repair checked on phoneneed.se before rollout.

## Further gaps (review 2026-11-02)

Found by reading service-service and checking the dev database (549 repairs on 75 of 429 devices, 1 tenant). Grouped by what to do with them.

### Fixed (bug)

| # | Gap | Where | Fix |
|---|---|---|---|
| G1 | **Generation links any entity variant id it is sent.** `entityVariantSelections` ids are passed to `connect` without checking that they belong to the tenant or are linked to the entity (the name lookup uses the entity's links, the `connect` does not). Another tenant's variant would be linked and its name returned in the response and sync data. Breaks root rule 2. | `ServiceImportService.generate` / `createGeneratedService` | **Fixed 2026-11-02:** only the entity's own linked variants (links read with `tenantId`) are used; the others are reported per entity, and an entity whose chosen variants are all unlinked gets nothing. Unit specs plus e2e on the throwaway stack (two tenants). |

### Part of the restructuring (fits the steps above)

| # | Gap | Fix |
|---|---|---|
| G2 | **A generated repair without a price gets 0 kr** (`price ?? 0`). It would show "0 kr", become the device page's "från 0 kr" and be offered at 0 in structured data. None today: every generation so far sent a price. | **Fixed 2026-11-02:** generation saves `price: null` when none is given; the generate screen starts empty ("No price") and says the repairs are not offered until priced. |
| G3 | **Generation finds duplicates by slug only.** A renamed device, variant or option gives a new slug, so the same combination is created again. | **Fixed 2026-11-03 (step 1):** the unique indexes refuse a second service for a combination, and generation, CSV import, create and update check it first (`ServiceIntegrity.assertCombinationFree`, a 409 naming the service that has it). |
| G4 | **Changing a repair's type keeps its old `variantKey`**, which then points at an option of another type. | **Fixed 2026-11-03 (step 1):** a service moved to another type gets that type's only option, or the request must name one of its options (400 otherwise). |
| G5 | **A repair's entity variant is not checked against its device** (create, update, CSV import: any variant of the tenant is accepted; CSV matches the variant by name tenant-wide). 0 mismatches today. | **Fixed 2026-11-03 (step 1):** create, update and CSV import accept only a variant linked to the service's entity (CSV looks it up among the entity's variants); unlinking a variant, setting an entity's variants or an entity CSV import that would take away a variant its services use is a 409 (`refuseUnlinkInUse`, entity-service). |
| G6 | **Names and slugs are copied at generation** ("iPhone 15 Skärmbyte Original"); renaming a device, type, variant or option leaves them. Both are mapped on the store, and `slug` is the page handle (its URL). | **Fixed 2026-11-03:** `ServiceTemplate.namePattern` (null = `DEFAULT_SERVICE_NAME_PATTERN`, `{entity_name} {entity_variant_name} {template_name} {variant_name}`, the order generation always used; all 549 names on the dev database match it). A pattern needs `{entity_name}` and may use only the four name placeholders (`ServiceNamePatternSchema`); `serviceName` (contracts) fills it for generation and the screens' example. **Rename services** (service types list; `POST /services/rename/preview` and `/services/rename`, by type or by entity) names services from the pattern again, slugs only when chosen; each renamed service syncs with its row before, and a slug another service has is skipped and reported. Generation moved to `ServiceGenerationService` (migration step 5). |

### CSV import

| # | Gap | Fix |
|---|---|---|
| G7 | **A file without a column resets it on update:** `isActive` becomes true, `currency` SEK, the entity variant is removed. Importing a price list would reactivate deactivated repairs. | **Fixed 2026-11-02:** on update, `isActive`, `currency` and the entity variant are written only when the row has them; a new row still gets active and SEK. `entityVariant: null` clears the variant through the API. The screen drops empty cells (`parseCSVFile`), so in a file an empty variant cell keeps the variant, like every other column; clear it in the form. |
| G8 | **Rows are matched by name:** the device by name (names are not unique; 0 duplicates today, but e.g. two "iPhone SE" in different series are allowed), the type by name or key, the repair by slug. | **Fixed 2026-11-03:** each column that names a record takes its id, handle or name, in that order, case-insensitive: type by id, key or name; device and device variant by id, slug or name (the variant among the device's own); option by id, name or key. A name several records share is the row's error, naming their handles ("Entity "iPhone SE" matches 2: iphone-se-2020, iphone-se-2022; use the slug or id"). The export writes an **ID** column; a row with an id updates that service (an unknown id is an error) and, without a slug column, keeps its slug. A slug another service has is refused instead of failing on the database. |
| G9 | **4–6 queries per row, one row at a time.** Fine at 549 rows; slow at 20,000 (a whole shop's price list). | **Fixed 2026-11-03 for services:** everything the rows refer to (types with options, devices, their variants, the rows' services, the combinations taken, the custom field definitions) is read in one query each per request (`service-import-lookups.ts`); rows are then written one statement each, in file order, with foreign keys as columns (a nested `connect` made each write a transaction of several statements). At most 1000 rows per request (`BULK_IMPORT_SERVICES_MAX`); the screen sends larger files in chunks. Throwaway stack: 1000 rows in about 3 s (about 7 s with nested `connect` writes; the old import was not timed); 4000 rows with their sync events running alongside in 22–25 s, so a 20,000-row price list takes about two minutes. The entity and node imports already read their lookups once; their writes stay one row at a time (fine at their sizes), see G18 for their matching. |

### Later (record, design when needed)

| # | Gap | Note |
|---|---|---|
| G10 | ~~**Currency is stored on each repair**~~ (solved 2026-11-08) (default SEK). A shop has one currency; mixed currencies would make `priceFrom` and the device page's offers wrong (they take the first repair's currency). | **Step 1 done 2026-11-08:** `BusinessProfile.currency` (Settings → Business, `CurrencySchema`, default `SEK`, `DEFAULT_CURRENCY` without a profile) is the currency of every price sync data sends (a repair's `currency`, its related services, a device page's services, structured data, filled prices); a change re-syncs them (`LOOKUP_RULES.businessProfile`). Services no longer take a currency (form, generation, API, CSV import and export); the list shows the shop's. phoneneed.se: profile SEK, all 549 repairs SEK, so no store value changed. **Step 2 done 2026-11-08:** `Service.currency` dropped (migration `20261108125650_drop_service_currency`; every value was SEK, as the profile) and removed from the service snapshot. |
| G11 | ~~**Deleting a repair removes its store page and URL** at once, with no redirect. A repair no longer offered is usually better hidden (F1) than deleted.~~ **Done 2026-11-03** (built, dev-store tested, live on phoneneed.se; only the delete redirect is not yet seen live). | Make **deactivate** the default action in the screen, and delete a deliberate second step; on delete, redirect the old URL to the device page (the store target already redirects renamed handles). **Published, as the data shows it (2026-11-03):** a repair has a store page when its `SyncResource` (`provider: shopify`, `resourceType: service`) has an `externalId` and is not `deleted` / `unsyncing` / `delete_failed`; `externalHandle` is the page's URL (`/pages/repairs/<handle>`). All 549 repairs are published: event sync creates the page as soon as a repair is saved. The metaobject's own status (active/draft) is not used, and repairs do not send `isActive` (F1), so deactivating a repair does not hide its page today. "Delete only what was never published" would therefore allow almost no deletes; a redirect on delete fits better. **Built 2026-11-03 (user's go-ahead), except hiding the repair's own page:** (1) deactivating is the row action on the repairs list (Deactivate / Activate) and delete a confirmed second step whose message names the redirect and suggests deactivating; (2) a store lists only offered repairs (`offeredServiceWhere`: active, of an active type) in a device's `entity.services` and a repair's `relatedServices`; `isActive` is a membership column of those rules and a synced `serviceTemplate` lookup column (device summaries too), so deactivating a repair or type re-syncs the lists showing it; (3) deleting a repair whose metaobject has an online store page redirects `/pages/<prefix>/<handle>` to its device's repair page (`DeletedPageRedirectService`, `saveUrlRedirect`; the device page is the device's node synced by a mapping set that sends `entity.services`); a failure is a Logs-tab warning, not a failed delete. Live: no repair or type is inactive (0 of 549, 0 of 10), so the list change alters nothing; the app has `write_online_store_navigation`. **Open (user's decision):** the deactivated repair's own page stays reachable by its URL. Options: turn on "publishable" for the Repairs metaobject type and send active/draft (a store setting; Shopify's docs do not say what status existing entries get, and new entries start as draft, so it needs a test first), remove the page and redirect as on delete (reactivating recreates it), or send `isActive` and let the theme hide it (theme work). **Tested on the development store tradeloom-ussxrdcc.myshopify.com (2026-11-03,** throwaway stack connected to it, the Repairs and Category types recreated with phoneneed.se's URL handles): device page, repair pages, deactivate (off the device page, own page kept), reactivate, and delete with the redirect `/pages/repairs/<handle>` → `/pages/categories/<handle>` and its Logs-tab entry all work against real Shopify. Publishable, as Shopify behaves: turning it on makes **every existing entry DRAFT** (on phoneneed.se all 549 repair pages would go offline at once); entries Tradeloom then creates or updates stay DRAFT, because it sends no status; sending a status while the type is not publishable is a userError (`Capability is not enabled: publishable`), which would fail the whole save; Shopify keeps an entry's status when publishable is turned off and on again, and entries never given one come back DRAFT. Option 1 therefore needs code that sends ACTIVE/DRAFT only to publishable types, and a rollout that sets every page ACTIVE straight after turning it on. **Option 1 chosen and built 2026-11-03:** a repair's sync data has `isOffered` (active, of an active type); every metaobject save to a publishable type sends `ACTIVE`/`DRAFT` from `isPageShown` (a node's `isActive`; entities always ACTIVE) and a type without statuses gets none (`ShopifySyncTarget`, capabilities read once a minute per type); every metaobject mapping set counts as sending `isOffered`/`isActive`, and a `serviceTemplate` rule re-syncs a type's repairs when its `isActive` changes. Dev store, 9 checks pass: no status while publishable is off; turning it on makes pages DRAFT and a re-sync of every repair (after the one-minute read) sets them ACTIVE within seconds; deactivating a repair or its type makes the same pages DRAFT, activating makes them ACTIVE; a new repair is ACTIVE. The redirect, G11, dependents, lookup and cascade suites still pass. **Rolled out on phoneneed.se 2026-11-03** (the user turned on publishable for Repairs in Shopify's admin at about 15:37 UTC, which made all 549 pages DRAFT; 549 `dependentOf: 'manual:repairs-publishable-2026-11-03'` jobs queued at 15:38:40 finished at 15:41:17 with 0 failures; all 549 ACTIVE at 15:41:28, sample pages answer 200, 549 info log entries; pages were offline about 4 minutes). Plan as followed: the dev services run the new code (nothing changes: no synced type is publishable — `repairs`, `category` false; check `entities` again first); turn on publishable for Repairs; wait a minute; re-sync all 549 repairs with `dependentOf` jobs (no fan-out). The repair pages are DRAFT, offline, from turning it on until their re-sync (152 pages took 30 s, so about 2 minutes); check a sample of pages and statuses after. A DRAFT page answers 404 on the storefront (checked by the user on phoneneed.se, 2026-11-03); not verified live: the redirect on phoneneed.se. |
| G12 | **No history** of prices or campaigns. A shop cannot see what a price was or who changed it. | A small `ServicePriceChange` log (old, new, user, time) written by every price path, once a shop asks. |
| G13 | **Unused columns:** `Service.icon` and `Service.image` are empty on all 549 repairs and not mapped; the type's `ui.icon` is what the store shows. | **Fixed 2026-11-03:** `Service.icon` dropped (migration `20261103140000_drop_service_icon`, applied to the dev database: 0 of 549 set, one tenant, no mapping read it). Removed from the contracts, sync data, the mapping picker's source fields, the form, the table and the CSV columns. `image` stays (another business may show a picture per service). |
| G14 | **Price is set per repair only:** generation sets one price for every device; there is no price on the type or option to start from. | Not needed while bulk edit covers it; a default price per option is the natural place if shops ask. Location prices stay F11. |
| G15 | **Two unused list endpoints:** `GET /services/by-entity/:id` and `/services/by-template/:id` are capped at `MAX_LIST_RESULTS` and nothing in the frontend calls them; the paginated `GET /services?entityId=&serviceTemplateId=` does the same. | **Fixed 2026-11-03:** both removed (gateway routes, `SERVICE_FIND_BY_ENTITY` / `SERVICE_FIND_BY_TEMPLATE` patterns and payloads, service methods, and the frontend's uncalled `serviceApi.getByEntity` / `getByTemplate`). |

### Found while building step 1

| # | Gap | State |
|---|---|---|
| G16 | **The service-type CSV import reset columns the file did not have**, like G7: `isActive` became true, `isPrimary` false, `description` and `ui` were emptied. | **Fixed 2026-11-03** with the options import (same code): those columns are written only when the file has them. |
| G17 | **The source fields `serviceTemplate.variantSchema.options[variantKey]` and `….label` never resolved on live data:** the lookup only worked on the old object format; phoneneed.se stores the array format. Not mapped anywhere. | **Fixed 2026-11-03:** a `[key]` lookup on a list finds the item with that `key` (`base.adapter.ts`). |
| G18 | **The entity and node CSV imports match by name the way services did (G8):** a parent, entity, node group or node type named by a name several records share silently takes one of them (the last read). | **Fixed 2026-11-03:** `RecordIndex`, `found` and `idOfCell` moved to `@app/shared` (`utils/record-index.ts`) and all three imports use them: a cell is tried as an id, then as the handle (slug; key for entity and node types; a node group has only its id), then as a name (a type's label), case-insensitive; a name several records share is the row's error naming their handles. A parent created earlier in the same file can be named. Order matters in one case: a name that equals another record's slug matches that record. 0 shared names on the dev database, so no file that imported before fails now. |
| G19 | **Create and update responses load relations only the old event builders needed:** a node comes back with its entity and all the entity's services, an entity and a service with their full relations. | **Fixed 2026-11-03:** each save returns what its read returns: an entity or node its own columns (the screens only read the new id), a service the four relations of `GET /services/:id` (`serviceListInclude`); generation loads none. The response schemas lost the fields nothing returns (`EntityResponseSchema.entityType` / `parent`, `NodeResponseSchema.entity` / `nodeGroup` / `parent`). The include constants are gone; the entity's update, image update and delete read only its snapshot columns. Checked on the throwaway stack by parsing every save response with the frontend's contract schemas. |
| G20 | **More endpoints nothing calls**, found while removing G15: about 30 frontend API methods no screen calls and gateway routes with no frontend caller. | **Fixed 2026-11-03.** Removed 22 routes whose TCP patterns no service sends and whose data another route already gives (gateway route, message pattern and payload, handler, the service method when nothing else used it, the frontend method): `GET /entities/children[/:parentId]`, `/entities/slug/:slug`, `/nodes/children[/:parentId]`, `/nodes/slug/:slug`, `/nodes/by-entity/:id`, `/nodes/by-node-group/:id`, `/nodes/related/:id`, `/services/slug/:slug`, `/service-templates/slug/:slug`, `/integrations/connections/provider/:provider`, `/integrations/mapping-sets/by-provider/:provider`, the collection-rule template and override and sync-target-config `by-key` / `by-sync-resource` lookups and `upsert`s, `/integrations/sync-resources/by-resource/…`, `/integrations/logs/by-resource/…`, `/integrations/sync-jobs/pending`; also the contract schemas only they used. **Kept on purpose:** reads by id (`GET /services/:id`, `/service-templates/:id`: ordinary API surface); `POST /auth/refresh` and `/auth/reset-password` (sessions; the deferred password reset); operations actions without a screen: queue job get/remove, dead-letter list and reprocess, log cleanup, Shopify unpublish, bulk manual sync, image upload from URL, `GET /tenants/slug/:slug`, the target subtypes route. Checked on the throwaway stack: the removed routes answer 404 (none 500), the lists the screens use answer 200. |
| G21 | **Services CSV, checked 2026-11-08** on a throwaway stack with a copy of the dev data (549 services, Shopify connection removed): export → import as exported and as Swedish Excel saves it (byte order mark, semicolons, CRLF) updated all 549 with no error and no field changed. Gaps found: import errors had no row number (entity and node imports counted data rows, so their "Row 1" was spreadsheet row 2); the download had no byte order mark, so Excel showed å, ä and ö garbled and saved them back so; an image cell such as `not a url` was stored | **Fixed 2026-11-08:** every import (entities, nodes, services, service types) reports the spreadsheet row (`ImportRowErrorSchema`, `spreadsheetRows`; service chunks counted across); `downloadCSV` writes the byte order mark (the service types export uses it too); images must be web addresses (`ImageUrlSchema` on entity, node and service writes, a row error in the entity and node imports and the services CSV) |
| G22 | **Swedish Excel opens the export in one column.** Excel splits a CSV on the computer's list separator, `;` in Swedish; the export uses `,`. The import reads both | **Fixed 2026-11-08 (chosen: by locale):** `separatorForLocale` writes `;` for `sv-SE` and `,` for `en-GB` (`businessProfileApi.csvSeparator`, the profile's default `sv-SE` without one) in every export and import template; checked on the dev data copy (549 services round trip with `;`) |
| G23 | **A CSV cannot clear a value.** An empty cell keeps the stored value (so an export with fewer columns cannot wipe data), so SKU, SEO texts, image, lead time or a campaign cannot be removed through a file | **Fixed 2026-11-08 (chosen: a marker):** in the services CSV a cell holding only `-` (`CLEAR_CELL`) clears SKU, price, entity variant, lead and repair times, campaign, SEO texts, image and custom fields; an empty cell still keeps the value; the import dialog says so (`formatNote`). Entity imports (image, parent, type) and node imports (parent, entity, group, type, texts, image) have it too since 2026-11-08 (`cells.ts`, `import-rows.ts`); the node import's yes/no columns now refuse an unreadable cell, as the services CSV does. The service types CSV follows the same rule since 2026-11-08 (an empty cell had cleared the options label, warranty, times, SEO templates and custom fields; `-` clears them now, and empties the FAQ), and an unreadable JSON cell (description, ui, FAQ) is the row's error instead of being dropped |
| G24 | **A campaign price at or above the price is accepted** (single edit, bulk campaign, import); the store would show a "campaign" that costs more. None in the data | **Fixed 2026-11-08 (chosen: refuse):** `campaignNotBelowPrice` (`campaign-columns.ts`) on create, update and import (400 / the row's error) with the values the write leaves; bulk edit leaves such services unchanged and returns them as `skipped`, which the screen names |
| G25 | **A row without an id is matched by its slug**, which is made from its name: a row naming an existing service updates it, and moves it when the row names another entity (the export always writes the id, so only hand-made rows can do this) | **Fixed 2026-11-08:** a row matched only by its slug that names another entity is the row's error ("give this row its own slug, or add the ID column to move that service"); a row with the id still moves the service |

## Step 1 as built (2026-11-03)

- **Schema:** `ServiceOption` as designed, with `key` and `label` nullable (the unnamed option). `ServiceTemplate.optionsLabel` holds what the options are called (the old `variantSchema.label`, "Skärmtyp"); the old `key`/`type` of the JSON are dropped (unused). `Service.serviceOptionId` is required, its relation `NoAction` so a template's delete takes its services and options together. `Service.variantKey`, `ServiceTemplate.variantSchema` and `hasVariants` are dropped (`20261103090100_drop_variant_schema`), so the compiler found every reader.
- **Uniqueness without drift:** two unique indexes, both in `schema.prisma`: `Service_combination_key` on all five columns, and the partial `Service_combination_no_variant_key` (`WHERE "entityVariantId" IS NULL`, preview feature `partialIndexes`). An expression or `NULLS NOT DISTINCT` index would not be modelled and `prisma migrate diff` would drop it.
- **Sync data unchanged:** `variantKey` (the option's key), `variantLabel` (its label, '' when unnamed), `serviceTemplate.hasVariants` (has named options) and `serviceTemplate.variantSchema` (the options in the old array shape, null without named options) are built from the rows (`templateOptionColumns`, `@app/shared` `service-options.ts`). `relatedServices[].serviceTemplate` no longer carries `variantSchema` (not a source field).
- **Lookups:** instead of a new `serviceOption` lookup type, a template write publishes the `serviceTemplate` lookup change with `hasVariants` and `variantSchema` built from its options before and after, so option edits re-sync exactly what a `variantSchema` edit did and the existing rules and specs apply unchanged.
- **Writes:** `ServiceOptionWriter` (`service-options.ts`) saves a type's whole option list (keys from labels, fixed once set; a name kept once given; options in use cannot be removed); `ServiceIntegrity` (`service-integrity.ts`) holds the option, variant and combination checks every service write runs. The update skips them when the combination does not change.
- **Screens:** "Service Types" in the navigation and headings; the type form's **Content & options** tab edits options (`ServiceOptionsEditor`): a type with only its unnamed option shows "+ Add options", which asks for the current option's name first. The repair form shows the option select only for types with named options, labelled with `optionsLabel`; the generate screen asks for options only for types with several.
- **CSV:** services keep the `Service Variant` column (option by name or key); service types have `options` ("Original|Premium": names the type lacks are added, the first naming its unnamed option) and `optionsLabel` columns instead of `variantSchema`.
- **Verified:** 475 backend tests, the three sync-data characterization snapshots reviewed (option rows loaded; no change to `variantKey`, `variantLabel`, prices or texts), migration run on a copy of the dev database (549 repairs, 0 differences in key, label, warranty, time, description, position and active per repair against the old JSON; the indexes refuse a duplicate; `migrate diff` empty), e2e on the throwaway stack (21 checks) and the screens in a browser (7 checks).

## Live rollout (2026-11-03)

- Backup: the dev database copied to `tradeloom_before_options` in the same Postgres before migrating (drop it once step 1 has run a while without problems).
- `npm run db:deploy` applied both migrations; `prisma migrate diff` empty; the repairs per option match the dry run (384 unnamed, 81 Original, 46 Standard, 38 Premium).
- One repair synced manually (Apple Watch SE (2022) 40mm Skärmbyte Original): `part_type` Original and every other field as before. Its page changed in one way only: the description now shows **Original** and the device in bold, because the Skärmbyte description template (edited 2026-02-25) was never synced to this repair (last sync 2026-02-17).
- **Re-synced 2026-11-03 (user's approval):** 152 of the 165 Skärmbyte repair pages were last synced before that template edit. Each was queued as a re-sync without dependents (`metadata.dependentOf`, so no device page or sibling repair was re-synced with it), after checking that the dev queues were empty. All 152 completed in about 30 s with no errors; all 165 are now synced after the edit. Three sampled pages changed only in the description: the part type is now bold.

## Open questions

1. Order: the one builder first (it makes every later step one edit instead of two), or options first (the integrity gap)? Proposal: options and uniqueness first, since they are the data risk; the one builder next.
2. Should "Service" itself be called something else on the screens for repair shops ("Repairs") through the phase 5 business profile, while the model stays generic?
3. Do options need custom fields (e.g. a part's supplier or a colour swatch)? Proposal: not until a shop asks.
