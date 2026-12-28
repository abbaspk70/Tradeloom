# Trade-in (buy-back)

Status: approved 2026-12-05 (own model, storage as an attribute, receiver A). **Step 1 built and live 2026-12-05; step 2 (sync) built and live 2026-12-05** (see Step 2 as built). The shop created the `trade_in` definition on phoneneed.se 2026-12-05 (device field references Entities); a device's entry is synced as soon as it has a base price. **Step 3 (theme picker, basket and form) built by the shop 2026-12-06; step 4 part 2 live 2026-12-06: the first request (1001, a test, two devices) arrived through `/apps/trade-in` with the offer matching the picker's.**

**Device search on the store (decided 2026-12-06):** one search box on every category page and on the sell-your-phone page, served by the shop's own search API (on Vercel, Admin GraphQL with the store's credentials), which searches the device entries (547). The page decides where a result leads:
- The search section carries the page's target: `data-search-target="category"` with the category's handle on a category page, `data-search-target="trade_in"` on the sell-your-phone page, none elsewhere.
- The API returns with each device its hub URL, its category pages (from the references it already reads) and `tradeIn` (`{ url, maxPrice }` or `null`). A device's `trade_in` entry has the same handle as its `entities` entry (both mapped from the entity's `slug`), so the API finds them with aliased `metaobjectByHandle(handle: { type: "trade_in", handle })`, handles as variables, one query per search.
- The theme picks the link: the device's page in that category, or its trade-in page (with "up to X kr"); when the device has no such page the result goes to the device hub (on the sell-your-phone page: shown dimmed, "we don't buy this model yet"), never to a 404.
- No index metaobject and no Liquid list of every entry: the search already depends on that API, so trade-in adds no dependency, and the lookup stays one query as devices grow. Nothing changes in Tradeloom's sync. A device's slug is also its trade-in handle: changing a slug moves both.

**Decided 2026-12-07 (page texts and terms):**
- **Payout** within 2 working days after the final price is confirmed (the time Tradeloom's shop pays out, not when a bank transfer arrives).
- **Declined final price:** the device comes back free if collected in the shop; by post the customer buys a return label and sends it to the shop, which ships the device with it.
- **Records:** the shop believes the purchase record is kept in Tradeloom (to confirm with its accountant, item 20). Then contact, address, payout details and the store customer id are erased 3 months after closing as now, while the name stays with the devices, prices and dates until the bookkeeping period ends (the end of the 7th calendar year after closing), then is erased too. **Not built:** `eraseExpired` still erases the name at 3 months; the change (two stages, the request window showing which one applies) waits for the accountant's answer, and must be live before 2027-03 (the first erasure possible). Whether the seller's address must also be kept for 7 years is part of the accountant's answer.

**Still open (2026-12-06):** the theme showing the pages' description and FAQ (the shop; the texts are live since 2026-12-07); the sell page's device search and the redirect `/pages/salj` (the shop; the page and its menu item are live since 2026-12-07, "The sell page" below); emails to the customer and the shop (provider chosen 2026-12-08: Brevo; "Emails" below); how the prepaid label reaches the customer; spam protection beyond Shopify's signature, only if spam appears; the terms text (shop item 18 in [repair-page-data.md](repair-page-data.md)). Details under Step 4, part 2.

## The shop's request (2026-12-05)

A customer picks a device on the store and answers a few questions. The page then shows what the shop pays for it. The customer adds it to the basket, can add more devices, and checks out with their postal details and how they want to be paid.

What sets the price, in the shop's words:

| Factor | Answers |
|---|---|
| Storage | the device's sizes (64 GB … 1 TB) |
| Screen condition | one of a list |
| Sides and back condition | one of a list |
| Faults | several from a list; some faults exist only on some devices (Face ID, S Pen) |
| Bent or moisture damage | No / Yes / Yes but working / Yes and not working |
| Battery health | iPhones only |

Order of the picker (decided 2026-12-05): **colour first, then storage, then the questions.** Colour is asked but does not change the price.

Decisions 2026-12-05:
- Deductions are a **percentage of the device's base price**.
- They **vary per device**.
- Where the shop makes no offer, the page shows **0 kr**.
- The offer goes **into a sale basket of its own** (decided 2026-12-05, as a competitor does). The store's shopping cart stays untouched. The customer can add several devices, then sends the basket with their postal and payout details. Nothing is paid online: the shop pays once the device has arrived and been checked.

## Why not one service per combination

The first idea was F10 in [repair-page-data.md](repair-page-data.md): a "Trade-in" service type with a price per device, condition as its options and storage as entity variants. With six factors that would take thousands of prices per device. For one phone, 4 storages × 4 screens × 4 backs × 4 moisture answers × 4 battery answers is already 1,024, before any faults.

The services route has two more problems:
- Every service syncs to the store's Repairs metaobject.
- The device page mapping `entity.services[].id → fields.repairs` lists all of a device's services. Trade-in offers would therefore show up among the repairs, unless the store mappings learn to filter by service type.

Trade-in is also the other direction of business: the shop buys. Campaigns, generation, coverage and repair pages mean nothing for it. It gets its own small part of the model instead.

## How an offer is calculated

```
offer = max(0, base price − base price × (sum of the chosen answers' percentages) / 100)
```

- The **base price** is the price for the device and storage in perfect condition.
- **Each chosen answer** deducts its percentage. A question with several answers (faults) deducts each one chosen.
- **0 kr:** an answer of 100 % (e.g. "Yes and not working" for moisture), or answers adding up to 100 % or more, give 0 kr. No separate "no offer" flag is needed.
- **Rounding:** the result is rounded to the shop's step (open question 1).

## Model (proposed)

All rows carry `tenantId`, and every query is scoped by it.

| Table | Holds |
|---|---|
| `TradeInBasePrice` | `entityId`, `attributeValueId` (the storage value; null for a device sold in one size), `price` (Decimal). Unique per device and value |
| `TradeInQuestion` | `key`, `label`, `multiple` (one answer or several), `position`, and where it is asked |
| `TradeInAnswer` | `questionId`, `key`, `label`, `position`, `deductionPercent` (the default for every device), and where it applies |
| `TradeInDeduction` | `answerId`, `entityId`, `deductionPercent`: a different percentage for one brand, series or device |

**Storage is an entity attribute.** It is the attribute marked `isTradeinKey`, which finally gets a use; one attribute per tenant carries the mark. Its values (64 GB, 128 GB …) are linked to each device as attribute values, which also tells the store which sizes a device comes in. The live data has no attributes yet (2026-12-05), so the shop sets up the attribute and links the sizes per device. This needs the entity CSV import or a bulk screen, because there are 522 devices.

**Where, per device, along the entity tree.** A question, an answer or a deduction can be limited to entities: a brand, a series or a device. It then applies to that entity and everything under it. A device sees:
- the questions with no limit, plus those limited to it or one of its ancestors ("Battery health" → Apple);
- among a question's answers, those that apply to it ("Face ID not working" → Apple);
- per answer, the percentage set on the **nearest** entity: the device, else its series, else its brand, else the answer's default.

This follows the parent chain that pages and entities already use (`nodePathSlugs`, cycle-safe).

## What reaches the store

**Decided 2026-12-05: one `trade_in` metaobject entry per device that has a base price, each with its own page.** The device's own entry is not changed.

Options considered:

| | A. A field on the device entry | **B. One trade-in entry per device (chosen)** | C. Entries per question or per price |
|---|---|---|---|
| Device entry | Gets a `trade_in` field | Untouched | Untouched |
| A page per model ("Sälj iPhone 15") | No | Yes (web pages on the definition) | No |
| Picker logic in the theme | Reads the data | Reads the data | Must work out the nearest percentage itself: Tradeloom's rule repeated, easy to get wrong |
| Sync status and log | The device's | Its own per device | Many entries per device |

B keeps devices and trade-in apart. It gives each model a landing page, which helps searches such as "sälja iPhone 15", and is the natural home of the picker. It works like the Repairs entries.

**The `trade_in` definition** is created by the shop in Shopify, with web pages on (e.g. `/pages/salj/iphone-15`). Its fields (names can be adjusted when the mapping is made):

| Field | Type | From |
|---|---|---|
| `title` | Single line text | the device's name |
| `device` | Metaobject reference (`device`) | the device's own entry (a Stage 2 reference, like the repairs' device) |
| `max_price` | Decimal | the highest base price ("we pay up to …"), for listings |
| `data` | JSON | the device resolved, `TradeInDeviceSchema`: colours, storage label and prices, questions with this device's percentages, rounding step |

The handle is the device's slug.

```json
{
  "roundingStep": 10,
  "attributes": [{ "key": "color", "label": "Färg", "values": [{ "value": "black", "label": "Svart" }] }],
  "storageLabel": "Lagring",
  "prices": [{ "attributeValueId": "…", "storage": "128 GB", "price": 4200 }],
  "questions": [
    { "key": "screen", "label": "Skärmens skick", "multiple": false,
      "answers": [{ "key": "som_ny", "label": "Som ny", "percent": 0 },
                  { "key": "sprucken", "label": "Sprucken", "percent": 35 }] }
  ]
}
```

**How it syncs** (changed 2026-12-05 while building step 2, see "Step 2 as built"):
- **Its own resource type, `trade_in`**, with its own mapping set targeting the `trade_in` definition. The first plan, a second device mapping set, would have broken the store: a `SyncResource` is keyed by resource and target type (`metaobject`), not by metaobject type, so the device entry and the trade-in entry would have shared one record and overwritten each other.
- **Only priced devices have one.**
  - A device gets its entry when its first price is saved.
  - It loses the entry when its last price is removed.
  - Brands and series never get one.
- The theme's picker reads `data` and calculates the offer in the browser with the same rule as `tradeInOffer`. A "Sälj din mobil" page lists the trade-in entries by brand.
- **The picker asks one step at a time** (decided 2026-12-06): the asked attributes (colour), then storage with its price ("upp till …"), then each question on its own screen, with a progress line ("Steg 3 av 7") and a back button. A one-answer question moves on when an answer is tapped; a several-answer question has a "Nästa" button and cannot be left empty. The offer shows only on the last screen, a summary with each answer and an "Ändra" link, and "Lägg i säljkorgen". Questions are kept to one answer where possible so the customer moves on with one tap.
- **The offer is preliminary** (decided 2026-12-06): it is an estimate, not a promised price. The shop's terms explain how the offer works and that the final price is set when the device has been checked (the request's "final price" status). Answers can therefore stay rough (one fault, not every fault).
- **Tradeloom stays off the public internet** for the picker: the data is already on the store.
- **Re-syncs:**
  - a change to a device's base prices re-syncs its trade-in entry;
  - a change to a question, answer or deduction re-syncs the entries it reaches (all of them, or those under the brand or series);
  - so do colour or storage attribute changes, and a device's rename.
  These are dependent re-syncs, as for lookups. Deleting a brand or series also re-syncs the devices whose percentages fall back.
- **Rules to follow:** the data is built in one place (`SourceDataService`). A computed source field reaches every publisher listed in `integration-service/CLAUDE.md` → "Adding a new source field".

## The sale basket

Decided 2026-12-05: trade-in has its own basket, separate from Shopify's cart. Shopify gives a visitor one cart only, so the sale basket lives in the theme (kept in the browser). Sending it needs a receiver. The choice is open:

| | A. Tradeloom receives it (recommended) | B. A Shopify form |
|---|---|---|
| How | The theme posts the basket to a Shopify **app proxy** URL on the shop's own domain. Shopify forwards it to Tradeloom with a signature, and Tradeloom accepts only signed requests | The basket goes out as a contact form, or through a form app, by email to the shop |
| The offer | Tradeloom **recalculates** each device from the answers, so an edited offer in the browser counts for nothing | What the browser sent; the shop recalculates by hand |
| The shop's work | A **Trade-ins** screen: each request with its devices and answers, and its status (received, device arrived, checked, final price, paid, returned) | An email inbox |
| Privacy | Name, address and bank or Swish details are kept in Tradeloom, so the payout details are encrypted (`FieldCipher`), with a deletion rule | Kept in email |
| Email to the customer | Needs a mail provider, still unchosen (Known Debt: password reset email). Until then the shop's own email, or Shopify Flow | Shopify's form confirmation |
| Size | The largest part of this design: a public endpoint through the app proxy, requests, statuses, a screen | Theme work only |

A is the only option that gives the shop a trustworthy offer and a list to work from. B is a quick start that A can replace later, since the picker stays the same.

## Decisions on the open questions (2026-12-05)

The user agreed to all the open points. Where the draft offered no single answer, these defaults were taken; each is a setting the shop can change:

1. **Rounding:** down to the nearest 10 kr. The step is a tenant setting, since other shops may round differently.
2. **The receiver:** A, Tradeloom.
3. **Payout:** Swish, bank transfer and store credit. Which ones the customer is offered is a tenant setting. Store credit is issued by the shop itself in Shopify (a gift card) when the request is paid; Tradeloom only records the choice.
4. **0 kr devices** can go in the basket. The page says the shop recycles them, and the request shows 0 kr.
5. **The question list** is the shop's to write and enter on the new screen. It is still waiting on the shop.

## Steps

1. **Model and screens.**
   - The migration.
   - Mark the storage attribute.
   - Base prices on the device's page, plus CSV export and import for all devices at once.
   - A Trade-in screen for questions, answers, limits and deductions.
   - A preview: pick a device and answers, see the offer.
2. **Sync.** The `trade_in` entries: the source fields, the second device mapping set that applies only to priced devices (create and remove), the dependent re-syncs; then a dry run against the development store.
3. **Store (the shop).**
   - The `trade_in` metaobject definition with web pages on (fields above).
   - The theme picker.
   - The sale basket in the theme, and the app proxy (A) or the form (B).
4. **Requests (A).**
   - The app proxy endpoint, accepting only requests Shopify signed.
   - `TradeInRequest` and its devices. Each offer is recalculated on arrival, and payout details are sealed with `FieldCipher`.
   - The Trade-ins screen with statuses, and a deletion rule for personal data.
   - Emails wait for the mail provider (Known Debt).
5. **Live.** The `trade_in` mapping set on the server, check one device, then roll out. Each step needs approval, as for every sync change.

The service-type route in F10 is dropped.

**Checked 2026-12-06 (read-only): phoneneed.se's app cannot have an app proxy.** The live connection uses "PhoneNeed: phoneneed_ab", a custom app created in the Shopify admin (`developerType` MERCHANT, `shpat_` token). Shopify offers app proxies only to apps made in the Dev Dashboard (or Partner Dashboard): the proxy is set in the app's configuration (`[app_proxy]` in `shopify.app.toml`, deployed with Shopify CLI, or under Versions) with the `write_app_proxy` scope, prefix `apps`, `a`, `community` or `tools`. So step 4 needs a new Dev Dashboard app, private to phoneneed.se (custom distribution). That app could later carry the store sync too, through the client-credentials connection (built 2026-11-03, not yet run against a real store), so the shop keeps one app.

**App created 2026-12-06** by the shop ("PhoneNeed Trade-in", Dev Dashboard, installed on phoneneed.se; prefix `apps`, subpath `trade-in`, proxy URL `https://tradeloom.srv1136771.hstgr.cloud/api/trade-in/proxy`). Checked the same day: `GET https://phoneneed.se/apps/trade-in` reaches the gateway as `GET /api/trade-in/proxy/` (trailing slash) with `shop=essential-10012.myshopify.com`, `logged_in_customer_id` (empty), `path_prefix=/apps/trade-in`, `timestamp` and `signature`, and the gateway answers 404 because no route exists yet. The client secret is not yet in Tradeloom.

**Decided 2026-12-06 for step 4:**
- **Shipping: a prepaid label.** The customer sends the device with a label the shop pays for. How the label reaches the customer is still open: the shop makes it in the carrier's portal and sends it (until a mail provider is chosen, by hand), or later through a carrier's API (PostNord, DHL, Budbee). The request records the address the label is for.
- **Payout: Swish, bank transfer and store credit**, all three offered.
- **Personal data is kept 3 months** (the operator's period since 2026-12-28, owner area → Shops → Data retention; personal-data.md) after a request is paid or returned, then name, address, contact and payout details are erased; the devices, answers and prices stay (no personal data).

**Step 4, part 1 built 2026-12-06: the signed endpoint.** The app's secret is a field of the Shopify connection, not a trade-in setting: the connection already seals secrets and knows the shop's domain. `app_proxy_secret` (Integrations → Connections, "App Proxy Secret"; empty = the connection's own `client_secret`, for when one Dev Dashboard app does both). `GET /api/trade-in/proxy` (`@Public`, gateway `TradeInProxyController`) sends the whole query to integration-service (`SHOPIFY_APP_PROXY_VERIFY`, `app-proxy/`), which finds the active connections with that `shop` and returns the tenant whose secret verifies the signature; older than 5 minutes, unsigned or signed by no one is a 401. For now it answers `{ ok: true }`. Checked on the throwaway stack: two tenants with the same shop domain each verified by their own secret only, with and without the trailing slash and with extra storefront parameters; wrong secret, a 10-minute-old request, a parameter added after signing and an inactive connection refused; the secret stored `enc:v1:` and never returned. Rate limit: the gateway's 600 a minute per IP, and every proxy request comes from Shopify's addresses, so all customers share it; enough for now. **Live 2026-12-06** (`c116e89`): the shop saved the app's client secret as the connection's `app_proxy_secret` (stored sealed; the connection still syncs with its `access_token`, no client ID or secret, since a Dev Dashboard app's client ID and secret would replace the token and this app has only `write_app_proxy`); `GET https://phoneneed.se/apps/trade-in` answers `{"ok":true}`. **Step 4, part 2 built 2026-12-06: requests.**
- **Receiving:** the theme POSTs the basket as JSON to `/apps/trade-in` (gateway `POST /trade-in/proxy`: the signature is checked first, then entity-service `TRADE_IN_REQUEST_CREATE`). Body `CreateTradeInRequestSchema`: `customer` (name, email, phone, street, postalCode, city), `payout` (`swish` + `swishNumber`, `bank_transfer` + `clearingNumber` + `accountNumber`, or `store_credit`), `devices` (1–10: `device` = the entry's handle/slug, `storage` = the chosen price's `attributeValueId` or null, `attributes` = asked attribute key → value, `answers` = question key → answer key, or a list for a several-answer question), `acceptedTerms: true`. Anything else is a 400 (an `offer` sent by the browser too).
- **Recalculated:** each device is priced from `loadTradeInDevice` now (`priceDevice`, `trade-in/requests/priced-device.ts`): the size, every asked attribute and every question must be answered with what the device offers, else a 400 naming each problem. The answer is the receipt: `{ number, offerTotal, devices: [{ deviceName, storage, offer }] }`.
- **Stored:** `TradeInRequest` (numbered per tenant from 1001, status `received` → `device_arrived` → `checked` → `final_price` → `paid` / `returned`) and `TradeInRequestDevice` (names, answers and prices copied, `entityId` without a relation: a request outlives its device). The payout details are sealed with `FieldCipher` (context `TradeInRequest.payoutDetails:<tenantId>`), so entity-service now needs `DATA_ENCRYPTION_KEYS` too. The logged-in store customer's id is kept.
- **Trade-in → Requests** (the first tab): a page of requests (status filter, search by number, name, email or phone); a request opens in a window with the customer, the payout details, each device with its answers, a final price per device, the status and a note for the shop; Delete for spam.
- **Erasure:** `paid` or `returned` sets `closedAt` (reopening clears it); after the operator's closed period (`RetentionSettings.tradeInClosedMonths`, 3 at first) name, contact, address, customer id, payout details and the shop's note are erased (and, when the operator sets `tradeInOpenMonths`, a request never closed and unchanged that long) (`TradeInRequestRetention`: a minute after entity-service starts, then every 6 hours, all tenants).
- **Checked 2026-12-06** against the built services on a separate local database (the throwaway stack could not start: Docker's disk was full): 14 API checks (offer recalculated 4 600 − 20 % = 3 680, numbering, wrong signature, unknown choices and an extra `offer` refused, search, payout decrypted, another tenant gets 404 on read, update and delete, closing sets the erase date), the payout stored `enc:v1:`, a request backdated 4 months erased by the timer, and the screen in a browser.
- **Live 2026-12-06** (f1640ac). The shop built the theme side (step 3) and sent a test request: number 1001, two devices (iPhone 13 and 14), offers recalculated by Tradeloom (1 850 + 2 170 = 4 020 kr, matching the picker), Swish details stored sealed. Retention of 3 months confirmed by the shop.
- **Still open:** emails to the customer and the shop (no mail provider; the shop sees new requests on the screen); spam protection beyond Shopify's signature (anyone can post through the store page; every proxy request comes from Shopify's addresses, so the per-IP limit is shared: a honeypot field or a per-shop hourly cap if spam appears); how the prepaid label reaches the customer.


## Step 5: the trade-in pages' content (designed 2026-12-06, built 2026-12-07, not live)

The trade-in entries are web pages on the store (`/pages/salj/<handle>`). Besides the picker they need text of their own, for visitors and for search engines.

**Where they live in Tradeloom.** A trade-in page is not a node: it is made from a device with a base price (one `trade_in` entry per priced device; removing the price removes it), managed on the Trade-in screen. Nodes would be a second, hand-kept copy of every device, and a page without a price would offer to buy a phone for nothing.

**Parents on the store.** The entry's `device` field references the device's `entities` entry, which has `parent` (series) and its `parent` (brand). The theme builds the breadcrumb (Sälj din mobil › Apple › iPhone 13-serien › iPhone 13) and "more from this series" from that chain in Liquid; a moved device's breadcrumb follows its `parent`, and a renamed device or new slug already re-syncs its entry. Brand and series levels are views of the sell page (filter by brand), not entries of their own; real pages for them only if they should rank by themselves.

**New fields** (the shop adds them to the `trade_in` definition and sets the two SEO fields as its web pages' SEO title and description):

| Field | Type | Content |
|---|---|---|
| `description` | rich text | The page's body text: the device-specific part of the template (activation lock, Face ID, accessories), the layout stays in the theme |
| `seo_title` | single line text | e.g. "Sälj din iPhone 13 – få upp till 2 500 kr \| PhoneNeed"; without it Shopify shows only "iPhone 13", the same as the repair page |
| `seo_description` | multi-line text | e.g. "Få ett prisförslag direkt. Svara på några frågor …" |
| `faq` | JSON | List of `{ question, answer }`, as `faq` on repairs |

**Where the text comes from.**
- A template for each of description, SEO title and SEO description, and one shared FAQ list, in the trade-in settings. Every page has text from the first sync.
- Optional per-device description, SEO title and SEO description on the Trade-in screen; a filled one replaces the template for that device. Stored in a new table, one row per device that has its own text (`entityId` unique per tenant). The content agent can later draft them, approved as its page drafts are.
- No per-device FAQ questions for now (device-specific points go in the description); extra questions appended to the shared ones can come later if needed.
- Placeholders in all four (`TRADE_IN_PLACEHOLDERS`, named like the repair ones): `{entity_name}` (the device), `{parent_name}` (the entity above it, e.g. iPhone), `{top_entity_name}` (the top of its chain, e.g. Apple), `{max_price}` ("2 500 kr", in the business profile's language and currency), filled by `fillPlaceholders` like the repair texts; an unknown placeholder is left as written so a typo shows.
- Why a field and not only shared theme text: 500 pages differing only by the model name read as near-duplicates to search engines, and some points apply to one device only.
- No `json_ld` for now: since 2023 Google shows FAQ rich results only for government and health sites, and there is no fitting type for buying a device. The theme shows the FAQ as page text.

**Sync.** `SourceDataService.tradeIn` sends `description`, `seoTitle`, `seoDescription` and `faq`, filled; four mapping rows. Re-syncs: a template or FAQ edit re-syncs every priced device; a device's own text re-syncs its entry; a price change already re-syncs (and changes `{max_price}`).

**As built (2026-12-07).**
- `TradeInSettings` gained `descriptionTemplate`, `seoTitleTemplate`, `seoDescriptionTemplate` and `faq` (JSON, `FaqSchema`); `TradeInPageText` holds a device's own texts (unique per tenant and entity; a save with every text blank deletes the row). Migration `20261207090855_trade_in_page_texts`.
- `loadTradeInPageTexts` (`@app/shared`, `prisma/trade-in-page.ts`) is the one builder, used by the sync data and the screen's preview; `tradeInPageTexts` / `tradeInPlaceholderValues` (`utils/trade-in.ts`) do the filling (own text over template, blank or an empty editor's `<p><br></p>` counts as none, values HTML-escaped in the description and FAQ answers).
- API: `GET/PUT /trade-in/page-templates`, `GET/PUT /trade-in/pages/:entityId` (entity-service `TradeInPageService`; the device must be the tenant's, else 404). The GET returns the own texts and the page as the store gets it (`null` without a base price).
- Re-syncs: saving templates re-syncs every priced device; a device's own text its entry; renaming or moving an entity the entries under it (`ENTITY_RULES`, the names in the texts); the business profile's language or currency every entry (`LOOKUP_RULES.businessProfile`). All only when the store's mapping sends the field.
- Screen: Trade-in → **Pages**: templates with the placeholders, the shared FAQ (`FaqEditor`, shared with service types) and a device's own texts with the page as the store gets it.
- **Live 2026-12-07** (`14c2bc6`): the shop added `description` (rich text), `seo_title`, `seo_description` (set as the web pages' SEO) and `faq` (JSON) to the `trade_in` definition; the texts were saved on the server (templates and 8 FAQ questions; FAQ 8 states today's 3-month erasure until the name retention is built), which re-synced the 43 entries unchanged (no rows yet: 43 completed, none failed); four rows added to mapping set `448e3b3e` (`description` → richtext, `seoTitle` → string, `seoDescription` → multi_line_text, `faq` → json); a dry run on iPhone 13 gave the planned values; a manual sync of iPhone 13 alone filled the four fields and left title, max_price, data, device and status unchanged; `phoneneed.se/pages/salj/iphone-13` shows the new title and meta description. Then the other 42 (manual sync per device, approved): all 43 entries `synced`, no failures or errors; iPhone 14, 6s Plus and Air read back with the four fields filled and their other fields in place, their pages show the new titles. **Next:** the theme shows `description` and `faq` on the trade-in template (the shop).
- Checked 2026-12-07 on the throwaway stack: 17 API checks (filling, escaping, own text over template, empty editor and blanks fall back, unpriced device without page, unknown keys and over-long texts refused, another tenant 404 on read and write, a renamed ancestor in the text) and the screen in a browser.

**Order.** Built and tested on the throwaway stack (done 2026-12-07); deploy; the shop enters the texts (drafts in Swedish proposed 2026-12-07) and adds the four fields to the `trade_in` definition (`description` rich text, `seo_title` single line, `seo_description` multi-line, `faq` JSON; the two SEO fields set as the web pages' SEO); four mapping rows; then the live steps: dry run, one entry checked on the store, the other entries.

**The menu (decided 2026-12-07: option 1).** One top-level item "Sälj din mobil" to the sell page, no brand › series › device tree (the main menu has 394 items and three levels; up to 547 more would come and go with prices). Tradeloom's menu sync replaces the whole menu and makes only page-entry and collection items, so a hand-added link disappears at the next sync. Either the sell page becomes a Tradeloom node marked as a menu item (recommended: no code change, its text and SEO edited in Tradeloom; the theme renders the sell page on that entry's template) or the menu sync learns fixed links. The shop chose the node (2026-12-07).

## The sell page (designed 2026-12-07, not built: the shop's content first)

"Sälj din mobil", the page the menu item leads to: search, brand tiles, how it works.

**One Tradeloom page (node), synced as a `category` entry like the other menu pages** (Laga, Reservdelar, …, which are `navigation` pages at `/pages/categories/<handle>`). Its title, text and SEO are edited in Tradeloom; the menu sync links to it like any page entry.
- **Its own node type** (e.g. key `trade_in_page`), not `navigation`: navigation pages share the category template (sub-pages and products), the sell page needs another layout. A node type's store template is set through its sync target config (`templateSuffix`, as `service` → `repairs` and `product` → `products`), so the entry gets the theme template `metaobject/category.trade-in` (the suffix name is the shop's choice).
- **No sub-pages.** Brand and series are views of the page (tiles filter the list), as decided in Step 5; pages of their own only if "Sälj Samsung" should rank by itself.
- **Address:** `/pages/categories/salj-din-mobil` (a `category` entry's address always contains `categories`), plus a Shopify URL redirect `/pages/salj` → it, so the sell page sits above the device pages at `/pages/salj/<handle>`.
- **Menu:** top level, the node marked as a menu item; the menu sync with its preview first, as always.
- **What the theme template shows:** the entry's title and description; the device search with `data-search-target="trade_in"` (see "Device search on the store"); brand tiles and the `trade_in` entries grouped by brand (read by the theme from Shopify: 43 entries today, under 250, so one page). The breadcrumb on the device pages starts here.
- **FAQ:** pages (nodes) have no FAQ field, and the trade-in FAQ is per device ("Vad får jag för min iPhone 13?"). A few general questions go in the description for now; a FAQ field on pages only if other pages need one too.

**Checked 2026-12-07 (read-only, server database and code):**
- **The mapping set takes every page type.** Node mapping set `f998a054` (→ `category`) applies to all nodes; its node type filter `{service}` only decides whose data carries their services (`prepareNodeDataForSync`). All 141 navigation, 2,136 product and 80 service pages have a `category` entry. A new type is synced with no mapping change.
- **No collection.** The node → collection set (`1737f7f3`) makes a collection only for a type with a collection rule template (`mayCreateCollection`); only `product` has one, so the sell page gets none.
- **The template works per node type.** `findTemplateSuffix` looks up the sync target config by resource type `node`, the type's key and `metaobject`, and sends it as the entry's `onlineStore.templateSuffix` (as `service` → `repairs`, `product` → `products`). One new config row, `node` / `trade_in_page` / `metaobject` / suffix `trade-in`, is all step 1 needs; no code.
- **Inactive → draft only if the `category` definition has statuses.** An inactive page is still synced; it is sent as `DRAFT` (no store page) only when the definition's "Active / draft status" (Shopify `publishable`) is on, otherwise it is published like any page. Not readable from the database or logs (the status is not logged; no page is inactive today); **the shop checked: off** (2026-12-07). So an inactive page would be published, not hidden: the page is created only once the theme template is ready, not marked as a menu item until approved, so it is reachable by its address alone. The setting stays off (it applies to every category entry).

**Order, when the shop's content is ready:**
1. Tradeloom: the node type and its sync target config (template suffix). Nothing reaches the store. **Done 2026-12-07:** node type `trade_in_page` ("Trade-in page", `cf4e5475`) and sync target config `node` / `trade_in_page` / `metaobject` / `trade-in` (`efba7bce`) on the server; no page has the type yet, nothing synced.
2. The shop: the `category.trade-in` template in the theme.
3. Tradeloom, once the template is ready: the page created (active, not a menu item; the category definition has no draft status), synced with approval, checked by the shop at its address. **Done 2026-12-07:** node `24eb63e3` "Sälj din mobil" (slug `salj-din-mobil`, the draft texts), synced (`category` entry `gid://shopify/Metaobject/724815085912`, template suffix `trade-in` sent); `/pages/categories/salj-din-mobil` answers 200 with the SEO title and description. At first it rendered with the default Category template (the store's cache); checked again the same day it uses `category.trade-in` (its own section ids): the shop's trade-in list (all 43 entries with "Upp till …") and the Tradeloom description (Så går det till, Vanliga frågor). The device search is not on the page yet (no `data-search-target`).
4. Live: the URL redirect added by the shop, the page marked as a menu item, then the menu sync (preview, then sync with approval). **Done 2026-12-07:** the page marked as a menu item, placed after Laga by the shop; preview of `main-menu` (title field `entity.name`, as the menu was built: `name` would have renamed 350 items) added only "Sälj din mobil" (394 → 395 items, nothing removed, moved, renamed or reordered; 756 pages deeper than three levels left out as before); synced with approval (395 items). The redirect `/pages/salj` is the shop's.

**Draft texts (2026-12-07, Swedish, for the shop to edit).** Facts as decided: payout within 2 working days by Swish, bank transfer or store credit; prepaid label; the offer is preliminary and confirmed after the check; up to ten devices per request; devices worth 0 kr are recycled.
- Title: `Sälj din mobil`
- SEO title: `Sälj din mobil – prisförslag direkt | PhoneNeed`
- SEO description: `Sälj din begagnade mobil till PhoneNeed. Svara på några frågor, få ett prisförslag direkt och skicka telefonen med förbetald frakt. Betalt via Swish, banköverföring eller tillgodo.`
- Description:

```html
<p>Har du en mobil som ligger oanvänd i en låda? Sälj den till PhoneNeed. Sök efter din modell, svara på några frågor om skicket och få ett prisförslag direkt – utan att lämna soffan.</p>
<h3>Så går det till</h3>
<ol>
<li><p><strong>Hitta din modell</strong> – sök eller välj märke nedan.</p></li>
<li><p><strong>Få ett prisförslag</strong> – välj lagring och svara på frågorna om skicket.</p></li>
<li><p><strong>Skicka telefonen</strong> – lägg den i säljkorgen, skicka förfrågan och använd vår förbetalda fraktsedel.</p></li>
<li><p><strong>Få betalt</strong> – när vi har kontrollerat telefonen och bekräftat priset betalar vi ut inom 2 arbetsdagar.</p></li>
</ol>
<h3>Därför säljer du till oss</h3>
<ul>
<li><p>Prisförslag direkt, utan budgivning eller köpare som hör av sig.</p></li>
<li><p>Frakten är betald av oss.</p></li>
<li><p>Betalt via Swish, banköverföring eller som tillgodo i butiken.</p></li>
<li><p>Din telefon får ett nytt liv – eller återvinns på rätt sätt om den inte går att använda.</p></li>
</ul>
<h3>Vanliga frågor</h3>
<h4>Vilka telefoner köper ni?</h4>
<p>Modellerna du hittar i sökningen. Finns inte din modell köper vi den inte just nu.</p>
<h4>Köper ni trasiga telefoner?</h4>
<p>Ja, skicket påverkar priset. En telefon vi inte kan betala för tar vi emot och återvinner.</p>
<h4>Är prisförslaget det pris jag får?</h4>
<p>Prisförslaget bygger på dina svar. När telefonen har kommit fram kontrollerar vi den och bekräftar slutpriset. Blir det lägre kontaktar vi dig innan något betalas ut, och du kan få tillbaka telefonen.</p>
<h4>Kan jag sälja flera telefoner samtidigt?</h4>
<p>Ja, upp till tio i samma förfrågan.</p>
```

## Emails (provider chosen 2026-12-08)

**Brevo**, compared on 2026-12-08 with Scaleway TEM, Amazon SES, Resend and Postmark. The volume is small (about two emails per request, a few status emails, password resets), so all were free or nearly free; the choice was where the customer data in the emails is kept. Brevo is a French company with EU data, 300 emails a day free, an established sender. Resend and Postmark keep data in the US; SES needs the most setup; Scaleway TEM was the runner-up (EU, almost free, less proven delivery).

- **Sending:** plain SMTP (one mail module, host, port, user, password and sender from config, failing loudly when missing as every secret does), so another provider is a configuration change. The SMTP key is entered on the server only, never in chat, the repo or memory.
- **The shop:** creates the Brevo account; adds Brevo's SPF and DKIM records (and DMARC if missing) to phoneneed.se's DNS (who hosts the DNS: to ask); picks the sending address (e.g. `no-reply@phoneneed.se`, or `info@phoneneed.se` so replies reach the shop); checks whether the free plan adds Brevo branding to transactional emails (if it does: Brevo's cheapest paid plan).
- **Drafted 2026-12-08 in [emails.md](emails.md)** (for approval): which emails (the customer's confirmation with the request number and how to send the device, the shop's alert, status changes such as the final price, the password reset), their texts (Swedish, the shop approves them) and where Tradeloom sends them from (one service or each its own). Designed before anything is built.

## Improvements (candidates, 2026-12-06)

Proposed after step 4 went live; none built. Suggested order: 1–3 before real volume (1 waits on the shop's choice of mail provider, 2 on its accountant), then 4–5 together, then 7 and 8, the rest after.

**Before real volume**
1. **Confirmation to the customer and the shop.** Today the customer sees only the on-screen receipt and the shop sees new requests only on the Requests tab. A mail provider (Brevo, chosen 2026-12-08: see Emails) gives the customer a confirmation with the request number and how to send the device, the shop an alert, and also unblocks the password reset email (Known Debt).
2. **Bookkeeping vs erasure (the shop asks its accountant; Waiting on the shop, item 20).** Buying a device from a private person is a purchase; Bokföringslagen normally keeps its record (seller, what, amount, date) for 7 years. Erasing name and payout details after 3 months is fine only if the accounting system keeps that record (e.g. the payout receipt). Also whether second-hand trade rules require recording the seller's identity or the IMEI. The retention period may change with the answer.
3. **IMEI or serial number,** to check the device is not stolen or blocked and to match the device that arrives: optional for the customer, filled in by the shop on arrival; plus a check "Activation Lock / Google account removed" on arrival.

**Fairness and fewer questions**
4. **Offer validity,** e.g. 14 days (`offerValidUntil` on the request): a device arriving later may be re-priced; the terms say so.
5. **The customer answers a lower final price** through a link on the store's own address (app proxy, like the form): "Accept 2 000 kr" or "Return my device", moving the request to `final_price` accepted / `returned` without a phone call. A status such as "awaiting the customer" is needed.
6. **Status page for the customer:** request number + email shows the status, through the app proxy; logged-in customers could see their requests in their account (`shopifyCustomerId` is stored).

**More sales**
7. **Bonus for store credit,** e.g. +10 % when the customer picks store credit: one trade-in setting; the picker shows both amounts, the request records it and Tradeloom recalculates it like the offer.
8. **Repair and trade-in pages point to each other** when it helps: a repair costing more than a share of the device's trade-in value (e.g. half) shows "Sälj den istället – upp till 1 850 kr"; the trade-in page shows "Laga den från 799 kr". Tradeloom has both prices; computed fields on the repair-price page and the trade-in entry.

**Running it**
9. **Learn from final prices:** per answer, how far final prices land from offers (e.g. "Som ny" ends 12 % lower on average), to tune the percentages. A read-only report from the requests' answers, offers and final prices.
10. **Search engines:** check in Google Search Console that the trade-in pages are in the sitemap and indexed once step 5's SEO titles are live.

## Step 2 as built (2026-12-05)

- **Resource type `trade_in`:**
  - `resourceId` is the device's entity id, so a device has one trade-in entry next to its own.
  - Queue `sync-trade-in`.
  - Mapping sets, manual sync (`POST /integrations/manual-sync/trade-in/:entityId`, and bulk `trade_in` on the Manual Sync screen), manual unsync and the queue monitor all know the type.
- **Sync data** (`SourceDataService.tradeIn`):
  - `id`, `name`, `slug`, `entity` (`id`, `name`, `slug`), `maxPrice`, and `tradeIn`, the device as the picker asks it.
  - `tradeIn` is built by `loadTradeInDevice` (`@app/shared`), the same code as the Trade-in preview.
- **No price, no entry:** a device without base prices (or deleted) is "not found". Its job then becomes a `deleted` sync, which removes the entry synced before; a device that never had one is left alone.
- **Re-syncs**, debounced like dependent re-syncs (10 s, one job per device), with `dependentOf` naming the cause (`EventBusService.resyncTradeIns`):
  - **entity-service:**
    - saving or importing prices re-syncs those devices;
    - a question created, changed or deleted re-syncs the priced devices it is asked for, before and after (all of them when asked everywhere);
    - the rounding step and the question order re-sync every priced device;
    - so does a change to the storage or an asked attribute (name, key, order, the marks, a value's key, label or order, a value deleted).
  - **integration-service** (`ENTITY_RULES`): a device's rename, new slug or linked values (colours) re-sync its own entry; a moved entity re-syncs the entries of everything under it (percentages follow the chain); a deleted device re-syncs its entry, which removes it. These find devices with a price or a synced trade-in entry.
- **Checked on phoneneed.se 2026-12-05** (deployed as `0010ad0`, with the user's approval; the development store was skipped because its app credentials are not saved):
  - the read-only mapping preview for one device gave the planned fields;
  - the server's `trade_in` mapping set (`448e3b3e`, active) maps `slug` → handle, `name` → `title`, `entity.id` → `device` (reference to the device's own `entities` entry), `maxPrice` → `max_price`, `tradeIn` → `data` (json);
  - a test price on iPhone 15 (4 200 kr, no size) synced one entry: ACTIVE, the four fields stored with their types, the reference resolving to iPhone 15's entry, which was not touched;
  - removing the price deleted the entry in Shopify and its sync record.
  The test price is gone; the mapping set stays, so real prices entered on the Trade-in screen reach the store.
- **Set up on the server 2026-12-05** (at the user's request): the attributes Färg (`color`, asked first, no values yet: the shop adds each device's colours) and Lagring (`storage`, the trade-in attribute: 16 GB to 2 TB); five questions with starting percentages for the shop to adjust: Skärmens skick, Sidor och baksida, Fungerar något inte? (several answers; Face ID only for the iPhone series; on 2026-12-06 renamed "Finns det något funktionsfel på den?", one answer, "Nej" 0 % first and "Annat fel" 15 % last for a fault not listed, so a customer reports one fault and the shop checks the rest when the device arrives), Är den böjd eller fuktskadad?, Batterihälsa (iPhone series only).
- **Next (as of 2026-12-05):** the shop checks the percentages, links each device's colours and storage sizes and enters base prices, then the theme picker. The picker was built 2026-12-06; see the Status line for where things stand.

## Prices only for assigned sizes (built 2026-12-05)

A device is priced only for the storage sizes assigned to it (its values of the trade-in attribute, linked like any attribute value), so the picker never offers a size the device does not come in.

- **Base prices tab:** a device shows one price field per assigned size, in the attribute's order; a device without sizes shows one price, with a hint to assign sizes under Entities → Attributes.
- **Save and CSV import** (`sizeProblem`, `TradeInPriceService`) refuse a price for a size the device does not have, a sized price for a device without sizes, and the one price for a device with sizes. Removing a price (CSV `-`) is always allowed.
- **Unassigning a priced size is refused (409)** by the attribute screen (set and remove) and by the entity CSV import (`refuseUnassignPricedSizes`, `trade-in/priced-sizes.ts`): remove the price first, so a device never keeps a price for a size it no longer has.
- **Sync:** unchanged; entries carry the prices that exist.
- **Named generically on screen:** the mark is "Trade-in price attribute" (badge "Trade-in prices"), since any one attribute can carry it (storage on phoneneed.se); messages name the attribute ("has no Lagring values assigned"). The CSV column stays `storage` so saved files keep working.
- The entity CSV import replaces only the attributes a row names (`attr:` columns with a value; `-` clears that attribute), fixed the same day: before, a row replaced every attribute of its entity.

## Step 1 as built (2026-12-05)

- **Model:** migration `20261205120000_trade_in` adds the six tables and `TradeInSettings` (rounding step, default 10). Applied on the local copy and, with the colour migration, on the server (2026-12-05).
- **entity-service:** `TradeInService` and `TradeInPriceService`. Routes go through the gateway under `/trade-in` (settings, questions, prices, prices/import, devices/:entityId).
- **Shared code:** the offer is `tradeInOffer` (`@tradeloom/contracts`), so the screens, step 2's sync data and step 4's recalculation all use one calculation. Which questions, answers and percentages apply to a device is `resolveTradeInQuestions` (`@app/shared`).
- **Storage attribute:** marking an attribute as trade-in storage moves the mark from another one. Unmarking it, or deleting it or one of its values, is refused while its values have prices.
- **Screen:** Trade-in in the menu, with three tabs:
  - Questions, with the rounding step;
  - Base prices, one device at a time, or every device by CSV;
  - Preview: a device and answers give the offer.
- **Checked:** 859 backend and 61 frontend tests; a run against the local copy over TCP covered:
  - the nearest percentage wins (iPhone 15 40 % over Apple's 30 %, Galaxy the default 35 %);
  - battery health asked only under the iPhone series, Face ID offered only on Apple devices;
  - the CSV import (rows saved, removed and reported);
  - the refusals.
  Its data was removed afterwards. The screens were not tried in a browser: that needs a throwaway stack, and the Docker disk was too full.
- **Colour (added the same day):** an attribute marked "Asked first in trade-in" (`EntityAttribute.tradeInAsked`, migration `20261205140000_trade_in_asked_attributes`) is asked before storage, with the device's own linked values. It has no effect on the price, and a device with no values of it is not asked. The device view (`TradeInDeviceSchema`) now sends `attributes` (in attribute order), `storageLabel` (the storage attribute's name), `prices` and `questions`, in the order the picker asks them. The shop links each device's colours as attribute values (entity CSV `attr:` columns).
- **For step 2:**
  - Deleting an entity takes its prices, limits and percentages with it (database cascade). Once trade-in data is synced, the devices under a deleted brand or series need a re-sync, because their percentages fall back to the brand's or the default.
  - Marking or unmarking the storage or an asked attribute, renaming a value, and linking a colour to a device change what devices send.
