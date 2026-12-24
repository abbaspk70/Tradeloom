# Chatbot for any website

**Status:** proposed 2026-12-24 · nothing built. Open questions at the end; decide them before step 1.

## Problem

Shops want a chat on their own website that answers customers: what a service costs, how long it takes, when the shop is open, what an old device is worth. Most chat products answer from a crawled website and get prices and details wrong. Tradeloom already holds a shop's facts in structured form (entities, services with prices, locations and opening hours, trade-in prices, FAQ). A chat that reads those can answer exactly.

The chat must:

- run on **any website** (Shopify, WooCommerce, a plain HTML site), not only on a Shopify store;
- be **multi-tenant**: every shop gets its own bot, its own knowledge and its own settings;
- be sold **on its own**: a shop that only wants the chat signs up for it, enters its knowledge in Tradeloom, and never sees store sync or trade-in.

### Why not the store platform's own tools

Shopify's store MCP (checked 2026-12-24) gives products, prices, variants, images and store locations. The pages read say nothing about metaobjects or metafields, so phoneneed.se's repair data (metaobjects) does not appear to be reachable that way. It would also make the chat Shopify-only. Tradeloom is the source of that data for every platform, so the chat reads Tradeloom. A store platform's tools (e.g. Shopify's cart) can come later as an extra for shops on that platform (step 5).

The content agent's connector (`packages/mcp-server`) is not reused: it is for staff, signs in as a person and drafts changes. The chat is for the public and only reads.

## Decisions (proposed)

### 1. Plans: a shop gets the features it pays for

A shop has a **plan** that lists its features. The chat-only plan does not give access to the whole of Tradeloom.

| Feature | What it opens |
|---|---|
| `chat` | Chat settings, chat knowledge, conversations, the website snippet |
| `catalog` | Entities, attributes, pages, service types and services (what Tradeloom has today) |
| `store_sync` | Integrations: connections, mappings, sync, menu sync |
| `trade_in` | Trade-in questions, prices, pages, requests |

Every plan keeps: Settings (business profile, locations, team, API tokens, emails), Dashboard.

Suggested plans, names and prices to be decided: **Chat** (`chat`), **Chat + catalog** (`chat`, `catalog`), **Tradeloom** (everything; phoneneed.se).

- Stored on the tenant: `Tenant.features` (a list of the values above). A table of plans with prices comes with billing (step 6). Until then the platform owner sets the features on the Signups screen when approving a shop. Existing shops get every feature in the migration.
- The gateway refuses a route outside the shop's features with 403, by a decorator next to `@Roles` (e.g. `@RequiresFeature('store_sync')`), checked in one guard against the tenant read for the request. The sidebar hides sections the shop lacks, as it hides admin-only sections from Staff today.
- Why: a dentist or a restaurant should not need to understand entity types and mappings to get a working bot. Fewer screens means a quicker start and less support. Plans also make price tiers possible, and a chat-only shop never reaches the store-sync code.

### 2. What a chat-only shop enters

A chat-only shop needs a few simple kinds of knowledge, not the full catalog:

- **Questions and answers**: the shop's FAQ, edited in a list (owned by chat-service).
- **Opening hours and locations**: the existing Settings → Locations.
- **Business details**: the existing business profile (name, contact, currency).
- **Services with prices**: the simple form of a service (name, price, time, description). A shop with `catalog` gets the full service model instead. Whether chat-only shops use the existing service tables with a default entity and type, or a plain list in chat-service, is open question 1.
- Later: **web pages and documents** the bot reads from (open question 4).

A shop with `catalog` and `trade_in` (phoneneed.se) also gets answers from its entities, services per device, trade-in prices and the trade-in offer calculation (`tradeInOffer`, `@tradeloom/contracts`). It is the same bot with more knowledge.

### 3. chat-service: a new service in this repository

Not a separate project: a separate project would need its own signups, sign-in, users, team, approval, emails and billing, and would have to copy the shop's data across. Not part of an existing service: public traffic from anyone on the internet must not reach the services that run the live store.

`chat-service` (port 4009, TCP like the others, root rule: only the gateway is HTTP).

| | |
|---|---|
| **Owns** | Chat settings per shop (bot name, tone, language, colours, allowed websites, hand-off address), the chat keys, chat questions and answers, the chat's own searchable copy of each shop's knowledge, conversations and their messages, usage counts per shop and month |
| **Takes in** | Change events on its own `chat-index` queue (below); visitor messages through the gateway's public `/chat/*` routes; settings and knowledge edits from the shop's screens |
| **Reads** | Published records of other domains (services, entities, locations, business profile, trade-in prices) from the shared database when an event arrives, read-only, tenant-scoped, as integration-service's `SourceDataService` does |
| **Answers** | The visitor's chat (an answer, or a hand-off form); the shop's screens (settings, knowledge, conversations, unanswered questions) |
| **Never** | Writes another service's tables; calls another service over TCP; answers for a shop other than the key's; sends email itself (hand-offs go through `EmailOutbox`) |

**Its copy of the knowledge.** A visitor's question must not cause reads across the core services. chat-service keeps per shop a small searchable copy of what the bot may use: one row per fact (a service with its price and time, a location with its hours, a question and answer, a trade-in price), with text for search and the record it came from.

- Updated from events. BullMQ queues deliver each job to one worker, and integration-service already consumes the `sync-*` queues, so chat-service cannot listen on them. `EventBusService` also publishes a small `ChatIndexEvent` (`{ tenantId, resourceType, resourceId, action }`) on a new `chat-index` queue, after commit like every event, only for shops with `chat`. chat-service then reads the record and updates its copy (a deleted or deactivated record is removed).
- Only what the store shows: active services, published records. A price is shown as Tradeloom has it, in the shop's currency.
- A full rebuild per shop (a button on the chat settings, and when a shop gets `chat`), since events can be missed.
- Search: PostgreSQL full-text search first (per-shop language configuration, Swedish for phoneneed.se). Embeddings (pgvector) only if full-text search measurably misses questions.

### 4. Answering: our own loop on the Claude API

chat-service sends the conversation to the Claude API (Messages API, Anthropic TypeScript SDK) with its own tools, and runs the tool calls itself:

- `search_knowledge(query)`: the shop's copy, best matches with their source;
- `find_services(query)`: services with price, time and warranty (the device when the shop has `catalog`);
- `opening_hours(location?)`;
- `trade_in_estimate(device, size, answers)` when the shop has `trade_in`;
- `hand_off(reason)`: shows the contact form.

Every tool reads only the shop decided by the chat key. The model never sees a tenant id, and the conversation cannot choose one.

Why not Managed Agents: a chat needs short, fast replies and many conversations at once, and its tools are reads of our own data. A hosted agent with a workspace per conversation adds start-up time and runtime cost and gives nothing here.

The bot's instructions: answer only from what the tools return; say so when it does not know, and offer the hand-off; never confirm a booking or promise a price the tools did not give; a trade-in price is an estimate, the final price is set when the device is checked (as on the store today); answer in the visitor's language; the shop's tone and its content guidelines.

### 5. The website snippet and the public routes

- The shop copies one line from its chat settings: `<script src="https://<domain>/chat/widget.js" data-key="tl_chat_…" async></script>`. The script draws the chat button and window (in a shadow root, so the site's styles do not break it, and the site's scripts cannot read the conversation through it).
- The chat key is **public** (it is in the page), so it only names the shop. It grants nothing else. A new key can be made and the old one revoked at any time.
- Gateway routes `/chat/*` are public (no JWT): the key decides the shop; the request's `Origin` must be one of the shop's allowed websites (CORS per shop); a shop without `chat`, or not approved, or deactivated gets nothing.
- A conversation id (random, kept in the visitor's browser for the visit) ties messages together. The visitor never signs in.
- On Shopify the same line goes in through a theme app extension later (one click for the shop); until then it is pasted into the theme.

### 6. Cost and abuse limits

Every visitor message costs money and the routes are public:

- per visitor (conversation and IP): a message limit per minute and per conversation, a maximum message length, a maximum number of turns kept in the conversation sent to the model;
- per shop: a monthly message allowance by plan; when it runs out the chat shows the contact form instead of answering, and the shop's admins get an email at 80 % and 100 %;
- the shop sees its usage per month on the chat settings;
- the model, and the effort it runs at, is one setting for all shops (open question 3), recorded in the usage so cost per shop can be followed.

### 7. Privacy

Tradeloom stores the conversations on the shop's behalf, so it is the shop's data processor (GDPR):

- conversations are kept for a set time (open question 5), then deleted by a daily job;
- the widget says it is an automated assistant and links to the shop's privacy page (a chat setting);
- no personal data is asked for except in the hand-off form, which says what it is for;
- a data processing agreement for chat customers is needed before the first shop other than phoneneed.se.

### 8. Hand-off to a person

The form takes a name, an email or phone number, and the question; chat-service queues an email (`chat_hand_off`, `EmailOutbox`, after its write commits) to the shop's hand-off address, with the conversation so far. The visitor gets a copy. Later possibly: the shop answers in Tradeloom and the visitor gets the answer by email.

## The shop's screens (frontend)

A **Chat** section in the sidebar (feature `chat`):

- **Settings**: bot name, greeting, tone, language, colours, allowed websites, hand-off address, privacy link, the snippet with Copy, keys (new, revoke), usage this month;
- **Knowledge**: questions and answers; links to Locations and Services; Rebuild;
- **Conversations**: list and read (paginated, newest first), filter "not answered" and "handed off";
- **Unanswered questions**: what visitors asked that the bot could not answer, grouped. This shows the shop what content is missing;
- **Try it**: the chat itself inside Tradeloom, so the shop tests before pasting the line.

## Build order

1. **Plans**: `Tenant.features`, the feature guard, the sidebar, features on the Signups screen. Existing shops get everything. Useful on its own: a shop can be given part of Tradeloom.
2. **chat-service with answers only**: settings, key, `chat-index` queue and its copy of the knowledge, the tools above, the public routes with limits, the widget, Try it. Live on phoneneed.se first, from its existing data.
3. **The shop's side**: conversations, unanswered questions, usage, privacy deletion.
4. **Chat-only shops**: questions and answers and simple services, signup for the Chat plan, the processing agreement.
5. **Extras**: web pages and documents as knowledge; starting a trade-in or booking request from the chat; a store platform's cart (Shopify) for shops on that platform; a Shopify theme app extension.
6. **Billing**: plans with prices, payment (e.g. Stripe), allowances from the plan.

## Open questions

1. Simple services for chat-only shops: the existing service tables (with a default entity and service type created for the shop) or a plain list in chat-service? The first keeps one model and lets a shop grow into `catalog`; the second keeps chat-service independent.
2. Plan names, prices and monthly message allowances.
3. Which Claude model and effort answer visitors (quality against cost per message); measured on phoneneed.se's real questions before chat-only shops start.
4. Web pages and documents as knowledge: needed for the first chat-only shops, or later?
5. How long conversations are kept (e.g. 90 days).
6. The widget's own address: the main domain (`/chat/*`), or its own (`chat.<domain>`) so its traffic and limits are separate from the app.

## Verification (when built)

- Unit: the feature guard; each tool reads only the key's shop; the copy of the knowledge from each event kind (create, update, deactivate, delete); limits and allowance.
- Throwaway stack: a shop without `chat` gets 403 on chat routes and nothing from `/chat/*`; a key from shop A never returns shop B's facts; a site not on the allowed list is refused; a price changed in Tradeloom is answered changed after its event; the allowance shows the contact form when used up.
- Answers: a fixed set of real questions from phoneneed.se with their correct answers, run before each change to instructions, tools or model.
