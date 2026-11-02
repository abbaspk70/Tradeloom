# Repair page data

Status: approved 2026-11-01 (all five phases); phase 1 code done 2026-11-02, live rollout waiting on the shop. Owner of the theme changes: the shop.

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
4. **Fixed meanings are columns, lists are checked JSON.** Columns for values with one meaning (months, minutes, availability, campaign dates); a Zod-validated JSON column for lists (symptoms, included, FAQ). Free-form `metadata` stays free-form.
5. **Placeholders work in every repair-type text** (descriptions, symptoms, included, FAQ, SEO templates), resolved by one shared helper. The Shopify adapter keeps resolving old description objects through the same helper.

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
| `content.symptoms` | list of short texts | "Skärmen är sprucken", "Touch svarar inte" |
| `content.included` | list of short texts | "Felsökning", "Test efter reparation", "Data behålls" |
| `content.faq` | list of `{ question, answer }` | Answers allow simple HTML |
| `content.seoTitle`, `content.seoDescription` | text templates | e.g. `{service_name} {entity_name} i Stockholm – {price} kr \| PhoneNeed` |
| `ui.badge`, `ui.color` | existing, now sent | e.g. "Populärast" |
| `isPrimary` | existing, now sent | Highlights the common repairs on the list page |

`content` is a new JSON column validated by `ServiceTemplateContentSchema` in `@tradeloom/contracts`.

### Repair (`Service`)

| Field | Type | Notes |
|---|---|---|
| `availability` | enum `PartAvailability`: `in_stock`, `order`, `unavailable` | Default `in_stock` |
| `leadTimeDays` | integer, optional | Days to get the part when `order` |
| `durationMinutes` | integer, optional | Override, e.g. a model that takes longer to open |
| `campaignPrice` | decimal, optional | Price during the campaign |
| `campaignStartsAt`, `campaignEndsAt` | timestamps, optional | No start = from now; no end = until removed |
| `seoTitle`, `seoDescription` | existing | Now overrides of the generated SEO; empty means generated |

### Device and other entities (`Entity`)

No new columns. Entity attributes (already in Tradeloom: attributes with values linked to entities) become part of an entity's sync data as `attributes: { <key>: [labels] }`, and a repair's `entity.attributes` carries its device's. Model numbers (`A2846, A3089`) and release year are then attributes the shop creates; any future attribute reaches the store without code changes.

### Shop (`BusinessProfile`, one per tenant)

| Field | Notes |
|---|---|
| `name`, `phone`, `email`, `website` | |
| `street`, `postalCode`, `city`, `country`, `latitude`, `longitude` | |
| `openingHours` | Per weekday: open/close times or closed |
| `bookingUrl` | Optionally with `{service_slug}` / `{entity_slug}` so a booking link opens on the right repair |
| `locale`, `currency` | `sv-SE`, `SEK`: used for the formatted labels |

A typed table rather than `Tenant.settings` (free JSON today). One location per tenant for now; a second shop location would turn this into a list (open question 6).

## What each repair sends

New fields in a repair's sync data (`ServiceSyncData`, built by `SourceDataService.service()` and `ServiceEvents`, which must stay in step):

| Field | Resolved from |
|---|---|
| `warrantyMonths`, `warrantyLabel` | part type → repair type |
| `durationMinutes`, `durationLabel` | repair → part type → repair type |
| `availability`, `availabilityLabel`, `leadTimeDays` | repair (label e.g. "I lager", "Beställs, 2–3 dagar") |
| `price`, `regularPrice`, `campaignEndsAt` | during a campaign `price` is the campaign price and `regularPrice` the normal one; otherwise `regularPrice` is null |
| `partDescription` | part type |
| `descriptionHtml` | repair type description, placeholders filled |
| `symptoms`, `included`, `faq` | repair type content, placeholders filled |
| `seoTitle`, `seoDescription` | repair's own value → repair type template, filled |
| `isPrimary`, `badge`, `color` | repair type |
| `entity.attributes` | device attributes |
| `jsonLd` | `Service` with `Offer` (price, currency, availability, warranty, `priceValidUntil` during a campaign) and `FAQPage`, as one JSON value |

New fields for a device's repair-price page (node sync data, service nodes): `priceFrom` (lowest current price of its active repairs), `repairCount`, `jsonLd` (`ItemList` of the repairs with an `AggregateOffer`).

The shop profile syncs as its own resource (`resourceType: 'shop'`, one per tenant) with the profile fields and a `LocalBusiness` `jsonLd`.

Each new field goes into `source-fields.constants.ts`, both builders, the coverage spec, and the characterization snapshots (updated deliberately), as `integration-service/CLAUDE.md` → "Adding a new source field" describes.

### Keeping pages current

- **Repair type edits** (warranty, time, content, SEO templates, badge) re-sync the repairs of that type: the new columns join `LOOKUP_SYNCED_COLUMNS.serviceTemplate` and `LOOKUP_RULES`.
- **Repair edits** that the price page copies (`availability`, campaign, price) re-sync the device's page: they join the `entity.services` rule's copied columns.
- **Campaigns start and end on time:** saving a repair with campaign dates queues a delayed re-sync at the start and at the end (BullMQ delayed jobs with `DEFAULT_JOB_OPTIONS`, deduplicated per repair and moment). Editing or removing the campaign replaces them.
- **Repair type CSV imports** announce their changes like an edit (fixed 2026-11-01: an import updated rows without re-syncing anything).
- **Attribute edits** re-sync the entity and its repairs (a new lookup rule for attribute values).
- **Shop profile edits** re-sync only the profile; repairs refer to the business by `@id` in their structured data instead of copying the address.

## Where the shop enters it

| Screen | Change |
|---|---|
| Service templates | Part type rows: warranty in months, description, time. Repair type: warranty, time, symptoms, included, FAQ (add/remove/reorder), SEO templates with a preview for one device, badge and colour |
| Services list | Availability column and filter; **bulk edit** of the selected or filtered repairs (availability, lead time, campaign price and dates). Needs a new tenant-scoped bulk update endpoint that publishes one update event per repair with `previous` |
| Service form | Availability, lead time, time override, campaign, SEO overrides with the generated value shown as placeholder |
| CSV import/export | Columns for availability, lead time, time override, campaign |
| Entity attributes | Unchanged; model numbers and release year are created there |
| Settings | New "Business profile" section |

## Shopify

Changes to the live store follow the live-store routine: throwaway stack, a dry-run list of the exact Shopify changes for approval, one repair checked live, then rollout.

| Definition | New fields |
|---|---|
| `repairs` | warranty_months, warranty_label, duration_minutes, duration_label, availability, availability_label, lead_time_days, regular_price, campaign_ends_at, part_description, symptoms (list), included (list), faq (JSON), seo_title, seo_description, is_primary, badge, color, model_numbers, json_ld (JSON) |
| `category` (service nodes) | price_from, repair_count, json_ld |
| `shop_profile` (new, one entry with handle `main`) | the profile fields, opening_hours (JSON), json_ld |

Field mappings for these are added in Tradeloom's mapping sets like the existing ones.

**Theme (the shop's part):** replace the three fixed texts with `warranty_label`, `duration_label` and `availability_label`; show the part description, symptoms, included and FAQ on the single repair page; show "från {price_from} kr" and the badges on the list page; strike through `regular_price` during a campaign; read the address, hours and booking link from `shop_profile`; output each page's `json_ld` in a `<script type="application/ld+json">`. A reference snippet will come with phase 3.

## Phases

Each phase ships alone and is committed, tested and checked live before the next.

1. **Warranty, repair time, availability.** Columns, the part-type warranty conversion, the bulk edit endpoint and UI, CSV columns, source fields, the `repairs` fields, mappings. The theme can then drop the three fixed texts (fixes the Standard screen warranty).
2. **Texts and SEO.** Placeholder resolution moves to a shared helper; part-type descriptions; SEO templates and overrides; `isPrimary`, badge and colour sent.
3. **Content and structured data.** Symptoms, included, FAQ; `jsonLd` for repairs and repair-price pages; `priceFrom`, `repairCount`.
4. **Shop profile and attributes.** `BusinessProfile`, its sync resource and `shop_profile` definition; entity attributes in sync data.
5. **Campaigns.** Campaign columns, scheduled start and end re-syncs, the campaign fields in bulk edit.

## Progress

| Phase | State |
|---|---|
| 1 | Code done 2026-11-02 (6b769bd, c8f507f, cd2328e; fixes found on the way: f043624 template CSV import re-syncs, 0170d1f CSV picked again loads). Dev database migrated; Skärmbyte's part types converted to 12 / 12 / 6 months. Checked on the throwaway stack (`fe-repair-details.js`). **Left, needs the shop:** warranty and usual repair time per repair type in Tradeloom (all empty today); the seven `repairs` metaobject fields in the Shopify admin; then field mappings, one repair synced and checked live, the rollout sync of all repairs, and the theme switching from the fixed texts to the labels |
| 2–5 | Not started |

## Tests

- Unit specs for the shared resolvers: override order, labels in `sv-SE`, placeholder filling, JSON-LD shape, campaign windows (before, during, after, no end).
- Characterization snapshots of the repair and node sync data updated once per phase, reviewed as a diff.
- The source-field coverage spec covers every new field.
- Dependent-sync rule specs for the new copied columns and lookup columns.
- Throwaway stack: the services page browser baseline extended to bulk edit and the new form fields; campaign start/end jobs observed firing.
- Live: one repair and one repair-price page synced and read back from the public store per phase.

## Risks

- **Many re-syncs:** a repair-type edit re-syncs every repair of that type (165 for Skärmbyte today). The lookup worker already debounces; bulk edits of availability on hundreds of repairs queue that many jobs and run under the Shopify rate limit (10 tokens, 2/s), so a large edit takes minutes to reach the store.
- **Metaobject field limits:** Shopify caps fields per metaobject definition; `repairs` grows from 13 to about 33 mapped fields, within the limit, but `faq` and the lists use JSON/list fields to stay compact.
- **Theme lag:** until the theme reads the new fields the store shows what it shows today; nothing breaks, since only fields are added.
- **Wrong warranty conversion:** the data fix only converts values it can read as a number of months and lists the rest for manual entry.

## Open questions

Phase 1 goes ahead with the recommended answers to 1–3 (noted 2026-11-01; say if any should change):

1. Warranty for repair types without part types: entered by the shop per repair type in the template editor; no code decision.
2. Repair time: one usual value (minutes), not a range. A range can be added later as a second column without changing the first.
3. Availability: `in_stock`, `order` (with days) and `unavailable`. Tradeloom always sends the state; whether `unavailable` hides the booking button is decided in the theme.

Still open (needed before the phase that uses them):

4. Campaigns per repair only, or also a rule such as "all screen repairs −10 %" (phase 5)?
5. Swedish only, or English pages too (labels in phase 1 are Swedish; the formatter takes a locale)?
6. One shop location, or plan for several (phase 4)?
7. Should Tradeloom build the structured data (proposed: the theme only prints it) or should the theme build it from the fields (phase 3)?

## Future improvements

Found 2026-11-01 while checking the data and the live pages; noted for later, not part of the five phases.

| # | Improvement | What was found |
|---|---|---|
| F1 | Deactivating a repair or repair type hides it on the store | Inactive repairs stay in a device's `entity.services` (no `isActive` filter in `SourceDataService` or `NodeEvents`) and repairs do not send `isActive`, so the theme cannot hide them. None are inactive today |
| F2 | Booking knows the chosen device and repair | Every "Boka reparation" / "Skicka in för reparation" button links to `/pages/skicka-in-din-mobil-for-reparation-snabb` without parameters. The profile's `bookingUrl` placeholders (phase 4) are the data side; the booking page must read them |
| F3 | Share and search image per page | Repair pages use the shop logo as `og:image`; all 454 devices have an image, which the repair pages do not show either |
| F4 | Reviews on repair pages | Judge.me store reviews exist but are not shown with repairs. Display only: Google does not show self-serving ratings of a business as rich results |
| F5 | Coverage report | Only Apple devices have repairs (75 of 85; 0 of 344 devices of 8 other brands); 37 devices have 2–4 repair types; "Laga iPhone 16e" has no repairs but still shows the fixed warranty and time texts. A Tradeloom report of devices without repairs or with missing repair types; a decision on pages without repairs (hide, noindex, or "ask for price") |
| F6 | Opening-hours exceptions | Holidays and special days in the shop profile; "open now" |
| F7 | "Prices updated" date | A visible last-updated date per page (repairs already record `updatedAt`) |
| F8 | Accessories on repair pages | Link a repair page to the same device's product collections (screen protectors after a screen repair); `relatedNodes` only links nodes in the same node group |
| F9 | Shop policies | Data privacy during repair, "no fix, no fee", payment methods, mail-in shipping and return, as shop-profile texts |
| F10 | Trade-in | The unused `isTradeinKey` flag on entity attributes; buy-back prices per device |
