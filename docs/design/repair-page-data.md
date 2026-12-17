# Repair page data

Status: approved 2026-11-01; re-planned 2026-11-02 around custom fields (six phases, approved). Phase 1 code done 2026-11-02, live rollout waiting on the shop. Owner of the theme changes: the shop.

## Goal

Give the repair-price page (one per device, e.g. `/pages/categories/laga-iphone-15`) and the single repair page (`/pages/repairs/iphone-15-batteribyte`) the information customers need to choose and book: warranty, repair time, whether the part is in stock, what each part type means, symptoms, what is included, FAQ, a campaign price, and the shop's details. Also give search engines prices, offers and FAQ as structured data.

All of it is entered once in Tradeloom and sent as data, so the theme only displays it and another platform (or another shop using Tradeloom) gets the same information.

## Today

| On the page | Where it comes from |
|---|---|
| Repair name, part type (Original/Premium/Standard), price, repair-type icon and description, related repairs | Synced from Tradeloom (`repairs` metaobject: 13 field mappings) |
| "12 månaders garanti", "Klar på 30 minuter", "Testad reservdel" | Fixed theme text, the same on every repair. Wrong for Standard screens: the part type stores 6 months |
| Address, phone, e-mail, opening hours, booking buttons | Fixed theme text |
| SEO title and description | Empty on all 549 repairs; the single repair page's title is "iPhone 15 Batteribyte – PhoneNeed" |
| Structured data | `Organization` only: no price, offer, FAQ or breadcrumb |

Data that exists but is not sent: each part type's `warranty` (text, "12 Månader"), the repair type's `isPrimary`, `ui.badge` and `ui.color` (empty), and entity attributes (never part of sync data).

Placeholders in repair-type texts (`{entity_name}`, `{variant_name}`) are filled in by the Shopify adapter, so another platform would receive the raw template.

## Principles

1. **Enter each value where it is true for the most repairs.** A repair type's repair time applies to every device; a part type's warranty to every device with that part; availability to one repair. More specific values override less specific ones.
2. **Each repair sends the resolved value.** Tradeloom works out the final warranty, repair time, texts and SEO for each repair (shared helpers in `@app/shared`, used by both sync paths, like `variantOptionLabel` today). A platform never repeats the override rules.
3. **Numbers stay numbers.** Warranty is months, repair time is minutes, prices are numbers. A formatted label in the shop's language is sent next to each (`12 månaders garanti`, `30 min`), so a theme can show it as is while another platform can format its own.
4. **A column when Tradeloom works with the value, a custom field when it only shows it.** Columns for values Tradeloom calculates, labels, checks, filters, bulk-edits or builds structured data from (months, minutes, availability, campaign dates, FAQ). Everything about a repair that is only displayed (symptoms, what is included, a sales line) is a custom field the shop defines itself; everything describing a device (colours, storage, RAM, processor, model numbers) is an entity attribute. Either way a new one needs no code change. The free-form `metadata` JSON is retired (empty on all 454 devices and 10 repair types, mapped nowhere, 2026-11-02).
5. **Placeholders work in every repair-type text** (descriptions, custom text values such as symptoms and included, FAQ, SEO templates), resolved by one shared helper. The Shopify adapter keeps resolving old description objects through the same helper.

## The data

### Part type (variant option in the repair type's `variantSchema`)

| Field | Type | Replaces / notes |
|---|---|---|
| `warrantyMonths` | integer | Replaces the text `warranty` ("12 Månader"); a data fix converts the stored values (12, 12, 6) |
| `description` | short text, placeholders allowed | What the part type means, e.g. "Originaldel från Apple" |
| `durationMinutes` | integer, optional | When one part type takes longer to fit than the repair type's usual time |

### Repair type (`ServiceTemplate`)

| Field | Type | Notes |
|---|---|---|
| `warrantyMonths` | integer column, optional | Used when the part type has none (repair types without part types) |
| `durationMinutes` | integer column, optional | Usual time on the bench |
| `content.faq` | list of `{ question, answer }` | Answers allow simple HTML; typed because the `FAQPage` structured data is built from it |
| `seoTitleTemplate`, `seoDescriptionTemplate` | text columns (max 500) | e.g. `{template_name} {entity_name} i Stockholm – {price} kr \| PhoneNeed`; columns rather than JSON (one meaning each, principle 4) |
| `ui.badge`, `ui.color` | existing, now sent | e.g. "Populärast" |
| `isPrimary` | existing, now sent | Highlights the common repairs on the list page |

Placeholders (`REPAIR_PLACEHOLDERS` in `@tradeloom/contracts`): `{entity_name}`, `{variant_name}`, `{entity_variant_name}`, `{service_name}`, `{template_name}`, `{price}` ("1 299", "99,50"), `{price_from}` (the repair type's price for the device and variant with its unit: "från 799 kr" when its part types differ in price, "2 400 kr" when the device has one price; added 2026-11-04, so one FAQ answer fits devices with three part types and devices with one), `{warranty}`, `{duration}`, and `{attribute.<key>}` for each of the shop's attributes (added 2026-12-16): the device's value labels, comma-joined (`{attribute.screen_type}` → "OLED"), empty when the device has none, so a text using one fits only devices that have values (the service type form lists them and warns about unknown placeholders). Another placeholder without a value is left as written so a typo shows. A change to a device's values re-syncs its repairs where a filled text is mapped. The FAQ (phase 4) will be a checked JSON column of its own.

### Repair (`Service`)

| Field | Type | Notes |
|---|---|---|
| `availability` | enum `PartAvailability`: `in_stock`, `order`, `unavailable` | Default `in_stock` |
| `leadTimeDays` | integer, optional | Days to get the part when `order` |
| `durationMinutes` | integer, optional | Override, e.g. a model that takes longer to open |
| `priceIsFrom` | boolean, default false | The price is a starting price ("från 1 990 kr"; added 2026-12-15): for services whose final price depends on the device, e.g. laptop and console repairs on a generic entity. A column, not a custom field: Tradeloom fills `{price}` / `{price_from}` and the structured data from it (principle 4). Form checkbox, bulk edit, CSV column `Starting Price`, drafts (needs `prices:draft`) |
| `campaignPrice` | decimal, optional | Price during the campaign |
| `campaignStartsAt`, `campaignEndsAt` | timestamps, optional | No start = from now; no end = until removed |
| `seoTitle`, `seoDescription` | existing | Now overrides of the generated SEO; empty means generated |
| `descriptionHtml` | HTML text (max 20 000), optional, placeholders allowed | Its own description (added 2026-12-10), edited with the rich-text editor; empty sends the repair type's. A column, not a custom field: Tradeloom chooses between it and the type's (principle 4), and custom text fields are plain text |

### Device and other entities (`Entity`)

No new columns. A device's specifications are **entity attributes** (decided 2026-11-02): colour, storage, RAM and processor options, model numbers (`A2846, A3089`), release year. They exist today (an attribute with its allowed values, linked to devices; 0 defined so far) and keep their own screens, filtering and trade-in flags. Phase 2 makes them reach the store:

- **Sync data**: an entity sends `attributes: { <key>: [labels] }` (a device can have several values, e.g. three colours); a repair's and a page's `entity.attributes` carry the device's.
- **Mapping**: one source field per attribute (`attributes.<key>`, `entity.attributes.<key>`), listed from the tenant's attributes.
- **Keeping pages current**: linking or unlinking a value re-syncs the device and its repairs and pages; renaming a value's label re-syncs every device using it (a lookup rule).

### Custom fields (phase 2)

Fields the shop adds without a code change, for values that are only displayed.

- **Definitions** (`CustomField`, per tenant): `key` (unique per tenant), `label`, `appliesTo` (`serviceTemplate` or `service`), `type` (`text`, `number`, `boolean`, `textList`), `position`. Key, type and scope are fixed once created, because mappings and stored values depend on them; only the label and order change. An `option` type (a list of allowed values) and a `unit` can be added when a field needs them.
- **Values**: a `customFields` JSON column on `ServiceTemplate` and `Service`, `{ <key>: value }`. The domain service checks every write against the tenant's definitions (unknown key or wrong type → 400), so the JSON is never free-form. One column per model keeps sync data and CSV simple; nothing filters on these values (a value that needs filtering becomes a column).
- **Repair inherits from its repair type**: a definition with `appliesTo: serviceTemplate` can also be set on a single repair; the repair's value wins (principle 1). A repair sends the resolved map.
- **Sync data**: `customFields` on every repair type and repair; a repair also carries `serviceTemplate.customFields`. The mapping editor lists one source field per definition (`customFields.<key>`, with its label and type), read from the definitions, so no path is typed by hand.
- **Keeping pages current**: `customFields` joins `LOOKUP_SYNCED_COLUMNS.serviceTemplate`, so a repair type edit re-syncs the repairs that send a custom field. Device pages do not list their repairs' custom fields (add them to `entity.services` and its rule when a page needs them). Deleting a definition in use needs confirmation: `GET /custom-fields/:id/usage` counts the repair types and repairs holding a value, `DELETE ?cascade=true` clears them and re-syncs those records.
- **Devices use entity attributes, not custom fields** (see Device), so each kind of record has one way to add data.
- **Retiring `metadata`**: after custom fields ship, `metadata` is removed from the forms, CSV, source fields and sync data in one change, and the columns are dropped by a later migration (code first, column after, as the database rules require). Both are empty and unmapped today; the migration checks again and stops if any row has a value.

### Shop: business profile and locations

Any shop using Tradeloom can have one location or many (decided 2026-11-02; phoneneed.se has one today and may add more).

**Business profile** (`BusinessProfile`, one per tenant): what is the same for every location.

| Field | Notes |
|---|---|
| `name`, `website`, `email`, `phone` | The business; a location can have its own phone and e-mail |
| `bookingUrl` | Optionally with `{service_slug}` / `{service_name}` / `{entity_slug}` / `{entity_name}` so a booking link opens on the right repair (no `{location_slug}`: one location so far) |
| `locale` | `sv-SE` or `en-GB`: the language of the formatted labels. Built without `currency` (2026-11-04): each repair has its own, which formats its price |

**Locations** (`ShopLocation`, any number per tenant):

| Field | Notes |
|---|---|
| `name`, `slug` | e.g. "PhoneNeed Södermalm", `sodermalm` |
| `street`, `postalCode`, `city`, `country`, `latitude`, `longitude` | |
| `phone`, `email` | Optional; the profile's when empty |
| `openingHours` | Per weekday: open/close times or closed (checked JSON) |
| `isActive`, `position` | Order on the store; an inactive location is not offered |

Typed tables rather than `Tenant.settings` (free JSON today). **Every repair is offered at every active location** for now; per-location availability or prices are future item F11.

**Sync**: each location is its own synced record (a new resource type `location`, one metaobject entry per location, handle = slug), so the theme can list them, give each a page or map pin, and a booking form can offer them. Location data carries the business profile fields too (`business.name`, `business.website`, …), so one mapping set covers both; editing the profile re-syncs every location. A location sends `jsonLd`: a `LocalBusiness` (name, address, geo, phone, opening hours) that is `department` of the business `Organization` (`@id` = website + `#organization`). Repairs and device pages name the business as `provider` by that `@id` and list the active locations as `availableAtOrFrom`, so their structured data never copies an address.

## What each repair sends

New fields in a repair's sync data (`ServiceSyncData`, built by `SourceDataService.service()` and `ServiceEvents`, which must stay in step):

| Field | Resolved from |
|---|---|
| `warrantyMonths`, `warrantyLabel` | part type → repair type |
| `durationMinutes`, `durationMaxMinutes`, `durationLabel` | repair → part type → repair type; both ends of a range from the same level (`30–60 min`, added 2026-11-03) |
| `availability`, `availabilityLabel`, `leadTimeDays` | repair (label e.g. "I lager", "Beställs, 2–3 dagar") |
| `price`, `regularPrice`, `campaignEndsAt` | during a campaign `price` is the campaign price and `regularPrice` the normal one; otherwise `regularPrice` is null |
| `priceIsFrom` | repair (also `entity.services[].priceIsFrom` on device pages, `relatedServices[].priceIsFrom`). When true, `{price}` is "från 1 990" and `{price_from}` "från 1 990 kr" even with one part type, and the structured data's offer has `priceSpecification.minPrice` instead of an exact `price` (repair pages and the device page's offer catalog; the `AggregateOffer` range is unchanged). Changing it re-syncs the device pages listing the repair and its siblings that send the list |
| `partDescription` | part type |
| `descriptionHtml` | the repair's own description, else the repair type's, placeholders filled |
| `faq` | repair type content, placeholders filled |
| `seoTitle`, `seoDescription` | repair's own value → repair type template, filled |
| `isPrimary`, `badge`, `color` | repair type |
| `customFields` | repair → repair type (text values with placeholders filled from phase 3); e.g. symptoms and what is included |
| `entity.attributes` | device attributes, e.g. model numbers, colours, storage |
| `priceFrom`, `priceTo` | the lowest and highest current price of its type for its device and variant (itself and its other part types); a price change of one part type re-syncs the others where they send these or a filled text |
| `jsonLd` | `Service` with `Offer` (price, currency, availability, warranty, `priceValidUntil` during a campaign) and `FAQPage`, as one JSON value |

New fields for a device's repair-price page (node sync data, service nodes): `priceFrom` (lowest current price of its active repairs), `repairCount`, `jsonLd` (`ItemList` of the repairs with an `AggregateOffer`).

Each location syncs as its own resource (`resourceType: 'location'`) with the business profile fields and a `LocalBusiness` `jsonLd` (see Shop).

Each new field goes into `source-fields.constants.ts`, both builders, the coverage spec, and the characterization snapshots (updated deliberately), as `integration-service/CLAUDE.md` → "Adding a new source field" describes.

### Keeping pages current

- **Repair type edits** (warranty, time, content, SEO templates, badge) re-sync the repairs of that type: the new columns join `LOOKUP_SYNCED_COLUMNS.serviceTemplate` and `LOOKUP_RULES`.
- **Repair edits** that the price page copies (`availability`, campaign, price) re-sync the device's page: they join the `entity.services` rule's copied columns.
- **Campaigns start and end on time:** saving a repair with campaign dates queues a delayed re-sync at the start and at the end (BullMQ delayed jobs with `DEFAULT_JOB_OPTIONS`, deduplicated per repair and moment). Editing or removing the campaign replaces them.
- **Repair type CSV imports** announce their changes like an edit (fixed 2026-11-01: an import updated rows without re-syncing anything).
- **Custom field edits** re-sync the record and what copies it (repairs of a repair type, a device's page); see Custom fields.
- **Attribute edits** re-sync the device and its repairs and pages; see Device.
- **Business profile and location edits** re-sync the locations; repairs and device pages refer to the business by `@id` and list locations by reference, so only adding, removing or (de)activating a location or changing the business name or website re-syncs their structured data.

## Where the shop enters it

| Screen | Change |
|---|---|
| Custom fields (new screen) | Define fields per record kind: key, label, type, unit, allowed values, order |
| Service templates | Part type rows: warranty in months, description, time. Repair type: warranty, time, FAQ (add/remove/reorder), SEO templates with a preview for one device, badge and colour, and one input per custom field (replaces the raw `metadata` JSON box) |
| Services list | Availability column and filter; **bulk edit** of the selected or filtered repairs (availability, lead time, campaign price and dates). Needs a new tenant-scoped bulk update endpoint that publishes one update event per repair with `previous` |
| Service form | Availability, lead time, time override, campaign, SEO overrides with the generated value shown as placeholder, custom fields (the repair type's value shown as placeholder) |
| CSV import/export | Columns for availability, lead time, time override, campaign; one column per custom field (lists separated by `\|`) |
| Entity attributes | Unchanged screens; the values a device has are sent from phase 2 |
| Settings | New "Business profile" section |

## Shopify

Changes to the live store follow the live-store routine: throwaway stack, a dry-run list of the exact Shopify changes for approval, one repair checked live, then rollout.

| Definition | New fields |
|---|---|
| `repairs` | warranty_months, warranty_label, duration_minutes, duration_label, availability, availability_label, lead_time_days, regular_price, campaign_ends_at, part_description, faq (JSON), seo_title, seo_description, is_primary, badge, color, json_ld (JSON); plus one field per custom field the shop maps (e.g. symptoms and included as lists, model_numbers) |
| `category` (service nodes) | price_from, repair_count, json_ld |
| `shop_location` (new, one entry per location, handle = slug) | name, address fields, latitude, longitude, phone, email, opening_hours (JSON), business_name, booking_url, json_ld |

Field mappings for these are added in Tradeloom's mapping sets like the existing ones.

**Theme (the shop's part):** replace the three fixed texts with `warranty_label`, `duration_label` and `availability_label`; show the part description, symptoms, included and FAQ on the single repair page; show "från {price_from} kr" and the badges on the list page; strike through `regular_price` during a campaign; read addresses, hours and the booking link from the `shop_location` entries; output each page's `json_ld` in a `<script type="application/ld+json">`. A reference snippet will come with phase 3.

## Phases

Each phase ships alone and is committed, tested and checked live before the next.

1. **Warranty, repair time, availability.** Columns, the part-type warranty conversion, the bulk edit endpoint and UI, CSV columns, source fields, the `repairs` fields, mappings. The theme can then drop the three fixed texts (fixes the Standard screen warranty).
2. **Custom fields.** Definitions and their screen; `customFields` on repair types and repairs, checked on write; inputs in the forms and CSV columns; entity attributes in sync data; one mapping source field per definition and per attribute; re-syncs on edits, attribute changes and definition deletes; then `metadata` retired (code, later the columns). From here the shop adds display fields itself — symptoms and included on repairs, model numbers on devices are the first.
3. **Texts and SEO.** Placeholder resolution moves to a shared helper (also filling custom text values); part-type descriptions; SEO templates and overrides; `isPrimary`, badge and colour sent.
4. **FAQ and structured data.** FAQ; `jsonLd` for repairs and repair-price pages; `priceFrom`, `repairCount`.
5. **Business profile and locations.** `BusinessProfile` and `ShopLocation` with their Settings screens; the `location` resource type through the sync engine (queue, loader, manual and bulk sync, mapping sets); location `jsonLd`; repairs' and device pages' `provider` and `availableAtOrFrom`; labels in the profile's locale.
6. **Campaigns.** Campaign columns, scheduled start and end re-syncs, the campaign fields in bulk edit.

Re-planned 2026-11-02: custom fields come second so the later phases add fewer columns; symptoms and included (were phase 3) became custom fields, and entity attributes in sync data moved up from phase 4.

## Progress

| Phase | State |
|---|---|
| 1 | Code done 2026-11-02 (6b769bd, c8f507f, cd2328e; fixes found on the way: f043624 template CSV import re-syncs, 0170d1f CSV picked again loads). Dev database migrated; Skärmbyte's part types converted to 12 / 12 / 6 months. Checked on the throwaway stack (`fe-repair-details.js`). **Left, needs the shop:** warranty and usual repair time per repair type in Tradeloom (all empty today); the `repairs` metaobject fields in the Shopify admin (seven, plus `duration_max_minutes` for ranges); then field mappings, one repair synced and checked live, the rollout sync of all repairs, and the theme switching from the fixed texts to the labels |
| 2 | **2a done** 2026-11-02 (b608e97): device attributes in entity, node and repair sync data (`attributes`, `entity.attributes`), one mapping source field per attribute, re-syncs on link, key, label, order and delete changes. **2b + 2c done** 2026-11-02: `CustomField` definitions (screen, API, usage and cascade delete), values on repair types and repairs (forms, CSV columns, checked on write), resolved `customFields` in repair sync data, one source field per custom field, re-syncs on template edits and deletes. Built smaller than described above: types are text, number, yes/no and text list (no `option` type, no `unit` yet); device pages do not list their repairs' custom fields. Dev database migrated; no fields are defined, so nothing synced changes. Checked on the throwaway stack (`fe-custom-fields.js`). **2d:** `metadata` removed from the code 2026-11-02 (forms, CSV, API, sync data, mapping picker; still empty and unmapped); columns dropped by migration `20261102150000_drop_metadata` (stops if any row has a value). **Phase 2 code complete**; nothing synced to the store changes until the shop defines attributes or custom fields and maps them |
| 3 | **Done** 2026-11-02: one placeholder helper (`fillPlaceholders`, contracts) used by both sync builders, the Shopify adapter and the screens' previews; repairs send `descriptionHtml` (HTML-escaped values), `partDescription` (new per part type), `seoTitle` / `seoDescription` (the repair's own, else the repair type's SEO template filled) and custom text values filled; badge, colour and `isPrimary` offered in the mapping picker. Re-syncs: a device rename, a device variant rename and the repair type's name, part types, warranty, time, description and SEO templates re-sync the repairs whose mapped texts use them. **Fixed on the way:** a device rename never re-synced its repairs' descriptions on the store (`serviceTemplate.description` is filled with `{entity_name}` by the adapter); it now does. Nothing is sent differently until texts are mapped, except that rename. Checked on the throwaway stack (`fe-repair-texts.js`) |
| 4 | **Done** 2026-11-02: repair types have a FAQ (checked list, editor with reorder, CSV column), sent filled as `faq`; repairs send `jsonLd` (Service with Offer: price, currency, availability, warranty in months; FAQPage when there are questions); device pages (nodes with an entity) send `priceFrom`, `repairCount` and `jsonLd` (Service with AggregateOffer and the active priced repairs as an OfferCatalog). Re-syncs: a repair's price, active state, name, currency or device change re-syncs its device's pages that send these; FAQ and SEO template edits re-sync the repair type's repairs. No `provider` / `@id` yet: the shop profile (phase 5) adds the business. Checked on the throwaway stack (`fe-faq-jsonld.js`) |
| 5 | **Business profile done** 2026-11-04 (step 1 of 2): `BusinessProfile` (tenant-service; Settings → Business) with name, website, e-mail, phone, booking link and the language of store texts (`sv-SE`, `en-GB`). Labels (warranty, repair time, availability, `{price_from}`'s "från") come in the profile's language, prices in the repair's own `currency` (`formatMoney`: "1 290 kr", "SEK 1,290", "€99.50"); `{price}` stays a number in the locale's format. Services send `business` (name, website, e-mail, phone, locale) and `bookingUrl` (the profile's link with `{service_slug}` / `{entity_slug}` filled; also the `{booking_url}` placeholder), nodes send `business`; repairs' and device pages' structured data name the business as `provider` (`Organization`, `@id` = website + `#organization`). A save publishes a `businessProfile` lookup change and re-syncs what shows a changed value. No profile: Swedish labels, no business, as before. The profile has no `currency`: each repair keeps its own. **Live on phoneneed.se** 2026-11-04: profile PhoneNeed, https://phoneneed.se, support@phoneneed.se, 0736350983, no booking link, Svenska (written to the database, dry run on 4 repairs, one live check, then all 549 synced: bulk operation `41761929`, no errors); the repairs' structured data names PhoneNeed as provider, labels unchanged. **Step 2 built** 2026-11-04 (not yet on phoneneed.se): `ShopLocation` (Settings → Locations) is the `location` resource type (`sync-location` queue, tenant-service publishes after each write; manual and bulk sync); its data sends the address, contacts (its own, else the profile's), `openingHoursLabel` ("Måndag – Fredag: 10:00 – 18:00", one line per run of days) and a `LocalBusiness` `jsonLd`; repairs list the active locations as `availableAtOrFrom`. Device pages list them too since 2026-11-08 (`deviceRepairsJsonLd`'s `AggregateOffer.availableAtOrFrom`). **Live on phoneneed.se** 2026-11-08: dry run 218 pages (75 service, 143 product) gaining PhoneNeed Odengatan and nothing else; live check on Laga iPhone 15 (only `json_ld`'s `availableAtOrFrom` changed among its 26 fields), then bulk sync of all service (76, operation `7f3d3c39`) and product pages (852, `9d32fbea`), no errors; spot checks Laga iPhone 13 and iPhone 11 Mobiltelefoner. The theme does not print device pages' `json_ld` yet (Waiting on the shop, item 10). **Live on phoneneed.se** 2026-11-04: Odengatan is location `stockholm-odengatan` (written to the database from the entry; phone and e-mail empty, so the profile's), mapped to the `shop` metaobject: handle and `slug` ← slug, `address` ← street, `postal_code`, `city`, `phone_number`, `email`, `opening_hours` ← openingHoursLabel. A dry run showed every mapped field unchanged; the sync updated the existing entry (same id, Shopify kept its date) and re-synced the 549 repairs, whose offers now name it as `availableAtOrFrom` (no errors). Shopify keeps `name`, `street` (the display line), `image`, `map_embed`, `intro_text`, `seo_*`, `service_description`, `featured_services` and `testimonials`. Planned as: locations synced into the store's existing `shop` metaobject definition (one entry today, `stockholm-odengatan`, page /pages/shop/…, Butiker menu), matched by handle so the entry, its URL and its Shopify-only fields (image, map, texts, featured services, testimonials) stay; locations (`ShopLocation`, the `location` resource type, `LocalBusiness`, `availableAtOrFrom`); until then the theme keeps its fixed address and hours |
| 6 | **Done** 2026-11-02: repairs have `campaignPrice`, `campaignStartsAt`, `campaignEndsAt` (form, bulk edit with price / percent off / remove, CSV columns; a campaign ending before it starts is refused). While one runs a repair sends the campaign price as `price`, with `regularPrice` and `campaignEndsAt`; the `{price}` placeholder, structured data (`priceValidUntil`), sibling repairs and device pages ("från" price, price range) use it. A delayed job per repair and moment (`campaignAt`) re-syncs at the start and the end, with the price just before as `previous`, so device pages and sibling repairs follow. The list shows running campaigns struck through and scheduled ones. Checked on the throwaway stack (`fe-campaigns.js`) |

## Waiting on the shop

What the code is ready for but needs the shop (recorded 2026-11-02; remove a line when it is done):

**Done 2026-11-04:** repair times on every service (iPhone Skärmbyte 15–30 min, other iPhone repairs 15–60 min, every iPad and Apple Watch repair 1–3 days; set per service because they differ by device family), 12 months' warranty on every repair type (Skärmbyte Standard keeps its part type's 6), a FAQ on every repair type (5 shared questions plus 1–2 per type). The `repairs` metaobject got `warrantylabel`, `durationlabel` (single line text), `faq` and `jsonld` (JSON): Shopify made the keys without underscores, the theme reads them so. Mapped, checked live on one repair, then all 549 synced (bulk operation `c4873773`, no errors). Values were written to the database directly, so no sync went out before the check.

1. ~~**Theme:** replace the fixed warranty and time texts with `warrantylabel` and `durationlabel`, show `faq` on the single repair page and print `jsonld` in `<script type="application/ld+json">{{ … | json }}</script>`. Until then the store has the data but shows the old texts.~~ **Done 2026-11-05** by the shop.
2. **Later:** the warranty per repair type (12 months for now, to be changed); `availability` / `availability_label` / `lead_time_days` and the raw numbers (`warranty_months`, `duration_minutes`, `duration_max_minutes`) if the theme needs them.
3. **Shop's decision (coverage report):** what a page whose entity offers no service does (hide, noindex or "ask for price"), e.g. Laga iPhone 16e.
4. **Testad reservdel:** the third fixed text; needs `availability_label` (point 2).
6. **Not done, the shop's call (2026-11-04):** the repairs' and device pages' `Service` has no `url` of its own (Google recommends one). It could be built from the profile's website, the definition's page path (`getMetaobjectPagePrefix`) and the slug; left out for now. `provider.url` is the website, as it should be.
7. **Later, for shops outside Sweden (noted 2026-11-04):** a default country on the business profile (the currency is the profile's since 2026-11-08, service-model.md G10). Today a new location gets `SE`, whatever the shop; slugs use Swedish letter rules (`toSlug`); label words exist in Swedish and English only (`STORE_LABELS`). Nothing to change for phoneneed.se.
5. **Locations (2026-11-04):** the address, phone, e-mail and opening hours of a `shop` entry are now kept in Settings → Locations; an edit in Shopify is overwritten by the next sync, and deleting a location in Tradeloom deletes its entry. A new location becomes a new `shop` entry with only the mapped fields: add its name, display line, image and texts in Shopify (or map `name` and `street` too). Optional: add `json_ld` (JSON) to the `shop` definition so the page can print the location's `LocalBusiness` data.
5. **Phase 2, optional:** create custom fields (e.g. Symptoms and What's included, set on repair types) and device attributes (e.g. model numbers), fill them in, add matching `repairs` fields in Shopify; then mappings, a one-repair live check and the rollout, as above.
6. **Phase 3, optional:** write SEO title and description templates and part type descriptions on the repair types; add `seo_title`, `seo_description`, `part_description` (and, if wanted, `description` switched to the filled `descriptionHtml`, `badge`, `is_primary`) to the `repairs` metaobject; then mappings, a one-repair live check and the rollout, as above. The theme then outputs `seo_title` / `seo_description` in the page head.
7. ~~**Phase 4, rest:** device page fields~~ **Done 2026-11-05:** the shop added `price_from` (Decimal), `repair_count` (Integer) and `json_ld` (JSON) to `category`; mapped from `priceFrom` / `repairCount` (`number`) and `jsonLd` (`json`); a missing number now clears the field instead of sending 0 (40d2d77). Dry run: 75 of 76 service pages and 143 of 852 product pages (those of a device) get a price and structured data, navigation pages none. Live check on Laga iPhone 15 (599.0, 11, JSON-LD with 11 offers), then all 1,009 pages synced (bulk `67ab02b8`, no errors; every page `synced`, so the 157 pages left `relationships_pending` by the `collection_gid` fix cleared). Spot checks: Laga iPhone 16 (599.0, 11), Laga iPhone 16e (empty, 0, empty). **Theme (decided 2026-11-05):** product pages carry the device's values too, so the theme shows `price_from` / `repair_count` and prints `json_ld` only when `type == 'service'` (and hides `repair_count` 0); a page type setting in Tradeloom was the alternative, not built.
9. **Booking (F2, 2026-11-08):** (a) in the theme, add the section `docs/theme/booking-form.liquid` to the booking page and remove the Shopify Forms block; (b) in Settings → Business set the booking link to `https://phoneneed.se/pages/skicka-in-din-mobil-for-reparation-snabb?enhet={entity_name}&reparation={service_name}&kod={service_slug}`; (c) add `booking_url` (URL) to the `repairs` metaobject; Tradeloom then maps `bookingUrl` → `fields.booking_url`, with a dry run, a one-repair live check and the rollout; (d) in the theme, point the repair's "Boka reparation" button at `booking_url` (the plain page when empty), and a device page's at the booking page with `?enhet=` and the device's name (`url_encode`), which the theme builds itself. Send a test booking and check the e-mail.
10. **Device pages' structured data (seen 2026-11-08):** the `category` entries carry `json_ld` (offers, provider, locations) but the page (e.g. /pages/categories/laga-iphone-15) prints only the theme's own Organization. Print `json_ld` in `<script type="application/ld+json">` when `type == 'service'`, as decided in item 7.
8. **Phase 6, optional:** add `regular_price` (number) and `campaign_ends_at` (date) to `repairs`, map them, and in the theme strike through `regular_price` and show "t.o.m. {campaign_ends_at}" when set.
9. **Earlier theme items** in `storefront-outputs.md` (open items 2, 3, 9, 10) and open questions 4–7 below.
10. **Felsökning:** a plain Shopify page (`/pages/felsokning`: price, description, booking link), made in Shopify by the shop (decided 2026-11-03; service-model.md → Service without an entity).
11. **Prices as Money fields (2026-11-21):** the `money` transformer is built (fa7032e): a price with the profile's currency, so the theme can drop the hard-coded "kr" and print `{{ field.value | money }}`. **Done 2026-11-21:** the shop added `price_money` and `regular_price` (Money) to `repairs`; mapped `price` → `price_money` and `regularPrice` → `regular_price` (`money`; `regular_price` stays empty while no campaign runs); dry run, live check on iPhone 15 Batteribyte (999.00 SEK, checked by the shop), then all 571 repairs synced, no errors. The theme reads `price_money` with `| money` (done by the shop 2026-11-21), and the mappings `price` → `price` and `price` → `price_integer` were removed the same day. The shop deleted the `price` and `price_integer` fields in Shopify the same day.
12. **Repairs' structured data (2026-11-21):** the theme builds a repair's structured data from its other fields, so the mapping `jsonLd` → `jsonld` on `repairs` was removed (device pages keep `json_ld`). The shop deleted the `jsonld` field in Shopify the same day. A device page's `price_from` stays a number (`priceFrom` has the currency only on repairs).

13. **Default device picture (decided 2026-11-22):** a device without a picture (e.g. Samsung Galaxy A17, added 2026-11-22 before Phonecare had one) syncs no image, and the theme shows a placeholder wherever a collection or page has none. Kept out of Tradeloom on purpose: a stored default would be sent as each device's own image with its name as alt text. Left for the shop: the placeholder in the theme, and the A17's picture on the device once there is one.

14. **Badge (2026-11-22):** custom field `badge` (text, set on a repair type, overridable per repair) created in Tradeloom for labels such as "Rekommenderas". The shop added a single line text field `badge` to the `repairs` metaobject, and `customFields.badge` → `fields.badge` (`string`) is mapped. "Rekommenderas" is set on each of the 40 Skärmbyte Premium repairs individually (not on the type), so a single repair can be changed; first checked on iPhone 15 Skärmbyte Premium, then the other 39 synced, each alone (a custom field change re-syncs no other page). Left for the shop: showing the badge in the theme. A repair without a value sends an empty text, which clears the field, so a removed badge disappears from the page.

15. **Accessory pages for other brands (2026-12-03):** Skal, Skärmskydd and Plånboksfodral have model pages for Apple only (iPhone, 2026-12-02); the other brand pages have no children. Decided with the shop:
    - **Brands next:** Samsung, Google Pixel, OnePlus and Xiaomi (Redmi and Poco included). The other brand pages (Huawei, Sony, Asus, Motorola) stay as they are until the shop's catalog is updated.
    - **Which models:** models up to 5–6 years old, and older ones still sold (checked against the store's products). Samsung and Xiaomi pages go brand → series → model (e.g. Samsung Skal → Samsung Galaxy S Skal → Samsung Galaxy S25 Skal); Google and OnePlus brand → model, as their devices have no series.
    - **Order:** every list newest first, by release date (as Skal: iPhone Duo → 6s). A new page gets the highest position and shows first, so after adding an older model later, reorder its list (`node.reorder`) at once.
    - **Collections** fill when products are tagged with the exact page name ("Samsung Galaxy S25 Skal"); the shop tags them after its catalog update.
    - **Newest devices first.** A brand's pages are built only once its newest models exist as devices (entities), so the lists do not start with a gap. A new device gets a Reservdelar and a Tillbehör page under its series' (Z series: Reservdelar only, as its other devices), texts from a sibling, no picture (item 13).
    - **Samsung and Google done 2026-12-03.** Devices added (no pictures): Galaxy Z Fold8 Ultra, Z Fold8, Z Flip8, A27, A07, A06, A05s, A05, A04s, A03s, A03, A02s, A33, A20s, S10 Lite; Pixel 10a, Pixel 10 Pro Fold, Pixel 9 Pro Fold, Pixel Fold. The A, S, Z and Google device lists and their Reservdelar/Tillbehör lists were put newest first (A series: generation by the model number's last digit, A?0 = 2019 last; then tier; s/e variants before the plain model). Accessory pages: 402 (134 per tree: Galaxy S, A, Z, XCover and Note series pages and 129 models; Google models directly under the brand page): every model from 2020 on, and older ones the store sells accessories for (S10e, A50s, A50, A20s, A20e, Note9, Pixel 4 XL, 3 XL, 3).
    - **Main menu synced 2026-12-03** after a dry-run diff (8 Google device pages added, nothing removed, moved or renamed; 368 items). Synced again after OnePlus and Xiaomi (26 OnePlus device pages added, 394 items). Xiaomi device pages are not in the menu: they sit a level deeper (Reservdelar › Xiaomi › Redmi Series › device) than the three levels Shopify menus allow, like the Xiaomi devices before them.
    - **OnePlus and Xiaomi done 2026-12-03.** Devices added (no pictures), 54, each with its Reservdelar and Tillbehör page:
      - OnePlus: Nord, 10T, 11, Nord CE4, Nord CE4 Lite, 13, 13R, Nord 5, Nord CE5, 15, 15R, Nord 6, Nord CE6.
      - Xiaomi: 14T Pro, 15, 15 Ultra, 15T, 15T Pro, 17, 17 Ultra, 17T, 17T Pro; Mi 10 Lite 5G.
      - Redmi: Note 9 Pro, Note 10 5G, Note 11 Pro Plus 5G, Note 11S 5G, 10 5G, Note 12 5G, Note 13 5G, Note 13 Pro 5G, Note 14 5G, Note 14 Pro 5G, Note 14S, A5, 15C, 15C 5G, 15, 15 5G, Note 15 4G, Note 15 5G, Note 15 Pro 4G, Note 15 Pro 5G, Note 15 Pro Plus 5G. Existing Redmi names without 4G/5G are the 4G models.
      - Poco: F5, C75, M7 Pro 5G, F7 Pro, F7 Ultra, F7, F8 Pro, F8 Ultra, X8 Pro, X8 Pro Max.
      - Left out as unconfirmed for Europe: OnePlus 15T, Nord CE6 Lite; Poco X8, F8; Redmi 16C, A6. Add them like the others if the shop sells them.
      - The OnePlus list and the Xiaomi series lists (devices and their Reservdelar/Tillbehör pages) were put newest first (release date; the same day: higher tier first). This also moved Mi 11 Lite and Poco M3 Pro, which were last.
      - Accessory pages: 537 (179 per tree): OnePlus models under the brand page; Xiaomi through the series pages Xiaomi Series, Xiaomi Redmi, Xiaomi Poco and Xiaomi Mi ("Xiaomi Series" kept, the shop's decision). Every model from 2020 on, and older ones the store sells accessories for (OnePlus 7T Pro, 7T, 3; Mi Note 10, Mi 9T Pro; Redmi Note 8T, Note 8 Pro).

16. **iPhone Reservdelar pages (2026-12-03):** iPhone 17, Air, 17 Pro, 17 Pro Max and 17e got their Reservdelar page (under iPhone Reservdelar, texts from the matching iPhone 16 page), newest first. **Open, the shop's call:** iPhone 18 Pro, 18 Pro Max and Duo get theirs when the shop says so (left out on purpose); add them like the others, newest first. Not in the main menu: iPhone device pages sit a level deeper than the three levels Shopify menus allow.

17. **Reservdelar subcategories (2026-12-03):** like Tillbehör, a device's Reservdelar page (primary, in the menu) gets sub pages in the same group (not primary, not in the menu), which reach it through `related_collections` (same device and group). Three trees as Skal: Skärmar, Batterier and Bakglas → Apple … → iPhone … → model ("iPhone 13 Skärm"), navigation pages above, product pages for the models. Pilot: iPhone 11–17, a model page only where the store had at least 2 products of the type (27 Skärm, 21 Batteri, 16 Bakglas, 73 pages with the tree pages).
    - **Collections need no tagging:** each model page's collection has a rule override "tag = <device> Reservdelar AND product type = Skärm / Batteri / Bakglas" (`CollectionRuleOverride`, match all), so it fills from the tags the products already carry; Shopify matches the tag regardless of case. An override applies on the collection's next sync, so a new page is created, gets its override, then is re-synced (an unchanged `node.update`).
    - **Checked in the store 2026-12-03:** all 64 collections have products (526 in all, e.g. iPhone 13 Skärm 11, iPhone 15 Bakglas 20), none of another product type or another model. iPhone 11 Pro Max Bakglas has only 1.
    - **Bakglas** exists as a product type for iPhone 11 and iPhone 14 Plus onwards; iPhone 12 and 13 parts are "Baksida" (the housing), not covered.
    - **Next, the shop's call:** more models (iPhone 17e, 17 Pro and Air Skärm, 16 models' Batteri when stocked), Samsung S/A, and more types (Kamera, Laddkontakt, Baksida).
    - **Samsung Galaxy S Skärm (2026-12-04):** 28 model pages drafted through the content agent (change set "Skärm pages for Samsung Galaxy S"). Left out under the ≥ 2 product rule, decided with the shop to wait rather than make an exception: S26 Ultra (1), S26 Plus (1), S26 (0), S26 FE (0), S25 (1), S10 Lite (0). Add each when the store has 2 Skärm products tagged "<device> Reservdelar", at its newest-first place in Samsung Galaxy S Skärmar.

16. **Trade-in questions (2026-12-05, [trade-in.md](trade-in.md)):** the shop writes the questions and answers, with each answer's default deduction in percent: screen, sides and back, faults (with which devices each fault applies to), bent or moisture damage, battery health (iPhones). The values are entered once the Trade-in screen exists. The shop also adds the storage sizes as an attribute and lists which sizes each device comes in.
18. **Trade-in terms (2026-12-06):** the shop writes the terms for selling a device: the offer is preliminary, the final price is set after the device is checked, and what happens if the customer declines it (device returned, and who pays the shipping). The picker links to them before "Lägg i säljkorgen". **Decided 2026-12-07** (for the terms and the page FAQ): payout within 2 working days after the final price is confirmed; a declined final price: the device is collected free in the shop, or the customer buys a return label and sends it to the shop.
19. **Trade-in app (2026-12-06, [trade-in.md](trade-in.md) step 4):** the shop creates a Dev Dashboard app private to phoneneed.se (e.g. "PhoneNeed Trade-in"), with scope `write_app_proxy` and an app proxy: prefix `apps`, subpath `trade-in`, URL `https://tradeloom.srv1136771.hstgr.cloud/api/trade-in/proxy`; releases the version and installs it on phoneneed.se. The client secret is entered in Tradeloom only once the endpoint exists (it verifies Shopify's signature), never sent by chat or email. **Created and installed 2026-12-06**; the proxy reaches Tradeloom. **Done 2026-12-06:** its client secret is saved as the Shopify connection's App Proxy Secret (only there: Client ID and Client Secret stay empty, or the sync would switch to this app) and phoneneed.se/apps/trade-in answers `ok`.
20. **Trade-in bookkeeping (2026-12-06, [trade-in.md](trade-in.md) → Improvements, item 2):** the shop asks its accountant whether a device bought from a private person needs its record (seller, device, amount, date) kept for 7 years under Bokföringslagen, and whether that record is kept in the accounting system (then Tradeloom's 3-month erasure of name and payout details can stay) or must stay in Tradeloom; and whether second-hand trade rules require recording the seller's identity or the device's IMEI. **2026-12-07:** the shop believes the record is kept in Tradeloom; Tradeloom will keep the seller's name for 7 years once the accountant confirms (and says whether the address must be kept too).
21. **Mail provider (2026-12-08, [trade-in.md](trade-in.md) → Emails):** Brevo chosen. The shop creates the Brevo account, adds Brevo's SPF and DKIM records (and DMARC if missing) to phoneneed.se's DNS, picks the sending address, and checks whether the free plan brands transactional emails. The SMTP key is entered on the server, never sent by chat or email. **Done 2026-12-08:** account created, phoneneed.se's DNS records added at one.com and verified in Brevo, sender `support@phoneneed.se`, key on the server; emails 1–2 live; the test emails reached the inbox at Gmail and at support@phoneneed.se, without Brevo branding. Item closed.
22. **Repair pages' SEO (2026-12-10):** recommended after reading two live repair pages (iPhone 14 Byte laddkontakt, iPhone 14 Skärmbyte Original); the store's bot check hides each page's head from scripts, so titles, meta descriptions and structured data were not read. In order:
    - **(a) One page per device and repair type, the shop's decision:** Skärmbyte Original, Premium and Standard are three pages competing for the same search ("skärmbyte iPhone 14"). Choose the main page per device (e.g. Original, or the one the shop wants found) and in the theme either give the other two a canonical link to it or `noindex`, the qualities staying as the price choice on the page. Theme work; nothing in Tradeloom changes.
    - **(b) SEO templates with price and time:** each repair type's SEO title and description templates (Service types → SEO) can use `{price}` and `{duration}`, e.g. `{template_name} {entity_name} – {price}, klart på {duration} | PhoneNeed`. Look in Google Search Console first for the phrases people use to find the repair pages ("byta laddingång" or "laddkontakt").
    - **(c) A repair's own description, for the most searched repairs:** today a repair's text is its type's description with the device filled in, the same on about 550 pages except the name. **Built 2026-12-10** (not a custom field after all: those are plain text, the description is HTML): `Service.descriptionHtml`, edited on the repair's Description tab (rich-text editor, "Start from the type's description"), a CSV column, and a field Claude drafts (`draft_service_updates`), approved in Drafts; empty sends the type's. The store gets it through the `descriptionHtml` source field. **Done 2026-12-10:** the shop switched the `repairs` set's `fields.description` row from `serviceTemplate.description` to `descriptionHtml` (`richtext`); the same text for every repair without its own, since the adapter fills only the placeholders a type lists, `descriptionHtml` all, and all 10 live repair types list every one they use (checked read-only; on the throwaway stack both gave the same rich text). One-repair live sync (iPhone 14 Byte laddkontakt): synced, description unchanged. The guidelines get the section on writing them (text given to the shop 2026-12-10).
    - **(d) Check the structured data** (item 12: the theme builds it from the repair's fields) in Google's Rich Results Test on one repair page: a Product or Service with the price in SEK, BreadcrumbList, the store as LocalBusiness, review scores if the reviews have them; and that the page says `lang="sv"` (the bot check page said `en`). FAQ rich results are rarely shown for shops any more.
23. **Starting prices on the store (2026-12-15):** Tradeloom sends `priceIsFrom` (Services → a service's "Starting price" checkbox, bulk edit, CSV). For the store to show "från": add a true/false field `price_is_from` to the `repairs` metaobject definition and map `priceIsFrom` to it (Integrations → mappings); in the theme, print "från" before the price on a repair page and in a device page's price table when it is true (the page's list can map `entity.services[].priceIsFrom` the same way). The price itself goes to the money field `price_money` (`money` transformer: amount and currency only), so "från" is the theme's to print from `price_is_from`. Texts filled by Tradeloom (`{price}`, `{price_from}`) say it without a theme change. The theme builds the structured data (JSON-LD) itself from the store's fields; Tradeloom's `jsonLd` is not printed (repairs do not map it, device pages' `json_ld` is unused, item 10). So the theme's JSON-LD should give a starting price as `priceSpecification` with `minPrice` instead of `price` when `price_is_from` is true; otherwise Google is told the price is exact (inaccurate, not an error). Then: the laptop and console pages' entities and services (see the 2026-12-15 discussion: Laptop and PlayStation entities, the six new service types).
24. **Page images from the entity (2026-12-15, [images.md](images.md)):** if wanted, the theme shows the linked entity's image (`entity_reference`) where a page has none, everywhere a page image appears; then the `category` mapping switches `image` → `ownImage` and `imageAltText` → `ownImageAltText` (one page checked first). Until then nothing changes.
25. **Attribute guidelines (2026-12-17, [attributes.md](attributes.md)):** the shop reviews the proposed guidelines. If accepted: Swedish labels for `device_category`, `biometrics` and `color` (product names such as Face ID stay), Swedish names for `biometrics` and `parts_pairing`, and the values Ja and Nej on `parts_pairing` before it is filled. Each label change re-syncs the devices that have it.

## Tests

- Unit specs for the shared resolvers: override order, labels in `sv-SE`, placeholder filling, JSON-LD shape, campaign windows (before, during, after, no end).
- Custom fields: value checks per type (unknown key, wrong type, option not allowed), repair-over-repair-type resolution, tenant scoping of definitions, re-sync on value edits and definition deletes.
- Characterization snapshots of the repair and node sync data updated once per phase, reviewed as a diff.
- The source-field coverage spec covers every new field.
- Dependent-sync rule specs for the new copied columns and lookup columns.
- Throwaway stack: the services page browser baseline extended to bulk edit and the new form fields; campaign start/end jobs observed firing.
- Live: one repair and one repair-price page synced and read back from the public store per phase.

## Risks

- **Many re-syncs:** a repair-type edit re-syncs every repair of that type (165 for Skärmbyte today). The lookup worker already debounces; bulk edits of availability on hundreds of repairs queue that many jobs and run under the Shopify rate limit (10 tokens, 2/s), so a large edit takes minutes to reach the store.
- **Metaobject field limits:** Shopify caps fields per metaobject definition; `repairs` grows from 13 to about 33 mapped fields, within the limit, but `faq` and the lists use JSON/list fields to stay compact.
- **Theme lag:** until the theme reads the new fields the store shows what it shows today; nothing breaks, since only fields are added.
- **Custom fields used for the wrong things:** a value that later needs calculating or filtering has to move to a column (a migration copying it out of `customFields`). Principle 4 is the test before a field is defined.
- **Wrong warranty conversion:** the data fix only converts values it can read as a number of months and lists the rest for manual entry.

## Open questions

Phase 1 goes ahead with the recommended answers to 1–3 (noted 2026-11-01; say if any should change):

1. Warranty for repair types without part types: entered by the shop per repair type in the template editor; no code decision.
2. Repair time: one usual value (minutes), not a range. A range can be added later as a second column without changing the first.
3. Availability: `in_stock`, `order` (with days) and `unavailable`. Tradeloom always sends the state; whether `unavailable` hides the booking button is decided in the theme.

Still open (needed before the phase that uses them):

4. ~~Campaign rules or per repair?~~ Decided 2026-11-02: per repair, set in bulk on the selected or filtered repairs as one price or a percentage off each price (rounded to whole units); repairs added later do not join a running campaign.
5. Swedish only, or English pages too (labels in phase 1 are Swedish; the formatter takes a locale)? Custom text values would then need a value per language.
6. ~~One location or several?~~ Decided 2026-11-02: any number per shop; every repair is offered at every active location for now (F11).
7. ~~Who builds the structured data?~~ Decided 2026-11-02: Tradeloom builds it, the theme only prints it.

## Future improvements

Found 2026-11-01 while checking the data and the live pages; noted for later, not part of the phases. The findings are phoneneed.se's (repairs, devices); the improvements are written in the generic service model's terms (entities, service types, services, pages: [service-model.md](service-model.md) principle 1), and each was re-checked on 2026-11-04 against that model: several need no code any more.

| # | Improvement (generic) | What was found on phoneneed.se | Re-checked 2026-11-04: what it needs |
|---|---|---|---|
| F1 | A service or service type taken out of use leaves the store | Deactivated repairs stayed listed | **Done 2026-11-03** (service-model.md G11): entity pages and related-service lists list only active services of active types; a service's own page is DRAFT while not offered (Shopify statuses), live on phoneneed.se since the same day |
| F2 | Booking knows the chosen entity and service | Every "Boka reparation" / "Skicka in för reparation" button links to `/pages/skicka-in-din-mobil-for-reparation-snabb` without parameters; the page's form is the Shopify Forms app (form 871352), which cannot be filled from the link | **Built 2026-11-04** (phase 5): services send `bookingUrl`, the profile's booking link with `{service_slug}` / `{entity_slug}` filled (also the `{booking_url}` placeholder); `{service_name}` / `{entity_name}` added 2026-11-08, and a renamed device or new slug re-syncs its repairs' `bookingUrl`. **Booking page (decided 2026-11-08):** Shopify's own contact form instead of Shopify Forms, as a theme section: [`docs/theme/booking-form.liquid`](../theme/booking-form.liquid) (Dawn 15). It fills Enhet, Reparation and a hidden Reparationskod from `?enhet=&reparation=&kod=` and shows "Du bokar: …"; bookings arrive as the contact e-mail. **Open, the shop:** see Waiting on the shop, item 9 |
| F3 | Share and search image per page | Repair pages use the shop logo as `og:image`; all 454 devices have an image, which the repair pages do not show either | **No code:** a service's sync data already has `image` and `entity.image` (source fields). The shop maps one to an image field of the `repairs` metaobject and the theme uses it as `og:image` and on the page |
| F4 | Reviews on service pages | Judge.me store reviews exist but are not shown with repairs | **No code:** theme only (display; Google does not show self-serving ratings of a business as rich results) |
| F5 | Coverage report | Only Apple devices have repairs (75 of 85; 0 of 344 devices of 8 other brands); 37 devices have 2–4 repair types; "Laga iPhone 16e" has no repairs but still shows the fixed warranty and time texts | **Report done 2026-11-04**: Services → Coverage (`/services/coverage`), in generic terms; the labels come from the tenant's entity and node types, so phoneneed.se sees "By brand". Entities per top-level entity and service type, pages whose entity offers no service, entities listed by gap (no services, missing a type, has a page of a type). On the dev data: 75 of 429 devices offer services, 354 none; one service page (Laga iPhone 16e) has none. **Open, the shop's decision:** what a page whose entity offers no service does (hide, noindex, or "ask for price") |
| F6 | Opening-hours exceptions | Holidays and special days; "open now" | **Later (decided 2026-11-08).** Locations exist since 2026-11-04 (weekly hours); exceptions need a list of dates per location and "open now" is the theme's (it knows the time) |
| F7 | "Prices updated" date | No visible date on the pages | **A service's own page: no code** (`updatedAt` is a source field; it moves on any edit, not only a price change). An entity page (its "från" price) would need a computed field, the newest `updatedAt` of its offered services: small code, built when the shop wants the date there |
| F8 | Related products on service pages | Screen protectors are not linked from a screen repair; `relatedNodes` links only nodes in the same node group | **Built 2026-11-04** (decided: on device pages and repairs, one field per node type): `entityPages.<nodeTypeKey>[].id` ("Pages: Product", "Pages: Service", …), the entity's active pages of that type in every group, in group order, without the page itself; references, so a theme links e.g. the device's product collections. Re-synced when a page joins, leaves, moves or is (de)activated. **2026-11-05:** the shop added `product_collections` (list of collection references) to `category` and `repairs`; mapped from "Pages: Product" (`shopify_reference_gid`, node → collection) in both sets; dry run (851 pages and 418 of 549 repairs get links) and live check on Laga iPhone 15 (its 4 collections; the device's pages and repairs re-synced, no errors). **Rolled out 2026-11-05:** all 549 repairs (bulk `28891a91`) and 1,009 pages (bulk `6cf1e92c`, 852 collections saved again unchanged), no errors; spot checks Laga iPhone 16 (4), iPhone 16 Skal (3), iPhone 16 Batteribyte (4), Laga iPad Pro 11 (none, untouched). **Theme block done 2026-11-05** (the shop shows `product_collections` on repairs and device pages). **Found on the way (older), fixed 2026-11-05:** the `category` set maps the page's own `id` → `collection_gid` (node → collection); the 76 service and 81 navigation pages have no collection, so they stayed `relationships_pending` and were retried after every Stage 2. A reference to a collection a node never gets (its type has no active collection template) is now empty instead of pending |
| F9 | Business policies | Data privacy during repair, "no fix, no fee", payment methods, mail-in shipping and return | A policy shared by a service type is a custom field on the service type today (no code). Texts on the business profile only if the shop wants one text for every page |
| F11 | Services per location | Today every repair is offered at every active location | **Later (decided 2026-11-08):** worth it once a shop has several locations with different offers (phoneneed.se has one). Locations exist; this adds which services, prices or availability each has |
| F10 | Trade-in (buy-back) | The unused `isTradeinKey` flag on entity attributes; buy-back prices per device | **Own design since 2026-12-05: [trade-in.md](trade-in.md)** (approved the same day). The shop prices by storage, screen, sides and back, faults, bent or moisture damage and battery health, so a service per combination (the earlier idea) is dropped: base price per device and storage, minus percentage deductions per answer; on the store one `trade_in` entry (with its own page) per priced device |
