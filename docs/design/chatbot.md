# Chatbot for any website

**Status:** proposed 2026-12-24 · step 1 (plans) built 2026-12-24; step 2 being built: 2a (chat-service, settings, keys) built 2026-12-24. The six open questions were decided 2026-12-24 (see Decided questions at the end); still open: plan prices, Tradeloom's own domain.

## Problem

Shops want a chat on their own website that answers customers: what a service costs, how long it takes, when the shop is open, what an old device is worth. Most chat products answer from a crawled website and get prices and details wrong. Tradeloom already holds a shop's facts in structured form (entities, services with prices, locations and opening hours, trade-in prices, FAQ). A chat that reads those can answer exactly.

The chat must:

- run on **any website** (Shopify, WooCommerce, a plain HTML site), not only on a Shopify store;
- be **multi-tenant**: every shop gets its own bot, its own knowledge and its own settings;
- be sold **on its own**: a shop that only wants the chat signs up for it, enters its knowledge in Tradeloom, and never sees store sync or trade-in.

### Why not the store platform's own tools

Shopify's store MCP (checked 2026-12-24) gives products, prices, variants, images and store locations. The pages read say nothing about metaobjects or metafields, so phoneneed.se's repair data (metaobjects) does not appear to be reachable that way. It would also make the chat Shopify-only. Tradeloom is the source of that data for every platform, so the chat reads Tradeloom. A store platform's tools (e.g. Shopify's cart) can come later as an extra for shops on that platform (step 5).

The content agent's connector (`packages/mcp-server`) is not reused: it is for staff, signs in as a person and drafts changes. The chat is for the public and only reads. The other direction, the connector managing the chat's content, is noted as an idea (step 5, "The chat's content in the connector").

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

Plans (decided 2026-12-24; prices still open, see § 6):

| Plan | Features | Messages a month |
|---|---|---|
| **Chat** | `chat` | 1,000 |
| **Chat Pro** | `chat`, `catalog` | 3,000 |
| **Tradeloom** | everything (phoneneed.se) | 5,000 |

A message is one visitor question and its answer.

- Stored on the tenant: `Tenant.features` (a list of the values above). A table of plans with prices comes with billing (step 6). Until then the person signing up chooses a plan (step 4c) and the platform owner can change the features on the Signups screen when approving a shop. Existing shops get every feature in the migration.
- The gateway refuses a route outside the shop's features with 403, by a decorator next to `@Roles` (e.g. `@RequiresFeature('store_sync')`), checked in one guard against the tenant read for the request. The sidebar hides sections the shop lacks, as it hides admin-only sections from Staff today.
- Why: a dentist or a restaurant should not need to understand entity types and mappings to get a working bot. Fewer screens means a quicker start and less support. Plans also make price tiers possible, and a chat-only shop never reaches the store-sync code.

### 2. What a chat-only shop enters

A chat-only shop needs a few simple kinds of knowledge, not the full catalog:

- **Questions and answers**: the shop's FAQ, edited in a list (owned by chat-service).
- **Opening hours and locations**: the existing Settings → Locations.
- **Business details**: the existing business profile (name, contact, currency).
- **Services with prices** (built 2026-12-25, step 4a): a simple list owned by chat-service, one more kind of chat knowledge next to questions and answers: name, price (fixed or "from"), time, description, an optional link to its page on the shop's website (decided 2026-12-24, § 10). Not the service tables: every `Service` needs an entity and a service type with options (Known Debt → Service model), so a chat-only shop would get a made-up entity and type that every service screen then shows. A shop with `catalog` answers from its real services instead; a chat-only shop that moves to `catalog` gets a one-time import of its list. If services without an entity become possible, this can be reconsidered.
- **Web pages** of the shop's own website (decided 2026-12-24; built 2026-12-25, step 4b): not in step 2 (phoneneed.se answers from its structured data, which is more reliable than its pages), but required before the Chat plan is sold (step 4), since for most chat-only shops the website is their knowledge. The shop gives its sitemap or a list of addresses; chat-service reads them again weekly and keeps their text in its copy of the knowledge; the shop can untick a page. When sources disagree, Tradeloom's own data wins over a page (a price in the shop's list beats one on an old page), and the bot's instructions say so. PDFs and other documents come later, when a customer asks.

A shop with `catalog` and `trade_in` (phoneneed.se) also gets answers from its entities, services per device, trade-in prices and the trade-in offer calculation (`tradeInOffer`, `@tradeloom/contracts`). It is the same bot with more knowledge.

### 3. chat-service: a new service in this repository

Not a separate project: a separate project would need its own signups, sign-in, users, team, approval, emails and billing, and would have to copy the shop's data across. Not part of an existing service: public traffic from anyone on the internet must not reach the services that run the live store.

`chat-service` (port 4009, TCP like the others, root rule: only the gateway is HTTP).

| | |
|---|---|
| **Owns** | Chat settings per shop (bot name, tone, language, colours, allowed websites, hand-off address), the chat keys, chat questions and answers, leads (§ 9), the chat's own searchable copy of each shop's knowledge, conversations and their messages, usage counts per shop and month |
| **Takes in** | Change events on its own `chat-index` queue (below); visitor messages through the gateway's public `/chat/*` routes; settings and knowledge edits from the shop's screens |
| **Reads** | Published records of other domains (services, entities, locations, business profile, trade-in prices) from the shared database when an event arrives, read-only, tenant-scoped, as integration-service's `SourceDataService` does |
| **Answers** | The visitor's chat (an answer, or a hand-off form); the shop's screens (settings, knowledge, conversations, unanswered questions) |
| **Never** | Writes another service's tables; calls another service over TCP; answers for a shop other than the key's; sends email itself (hand-offs go through `EmailOutbox`) |

**Its copy of the knowledge.** A visitor's question must not cause reads across the core services. chat-service keeps per shop a small searchable copy of what the bot may use: one row per fact (a service with its price and time, a location with its hours, a question and answer, a trade-in price), with text for search and the record it came from.

- Updated from events. BullMQ queues deliver each job to one worker, and integration-service already consumes the `sync-*` queues, so chat-service cannot listen on them. `EventBusService` also queues a small note (`ChatIndexJob`: `{ tenantId, target, resourceId? }`, target `entity`, `service`, `location`, `trade_in`, `service_template`, `business` or `all`) on its own `chat-index` queue, after commit like every event, 5 s delayed so notes about one record collapse (`EventBusService.noteForChat`; a failed note is logged, never thrown). The event bus does not know plans, so chat-service skips shops without `chat`. It then reads the record and replaces its facts (a deleted or deactivated record's are removed).
- Only what the store shows: active services, published records. A price is shown as Tradeloom has it, in the shop's currency.
- A full rebuild per shop (`POST /chat/knowledge/rebuild`, the button in 2e; also when the chat is switched on in its settings, since notes are skipped while a shop lacks `chat`), since events can be missed. A business profile change rebuilds the whole shop: its language, currency and booking link are in every fact.
- Facts (built 2026-12-24, `ChatKnowledge`): one per offered service (entity, type, option, price or "from", a campaign with its dates rather than the current price, time, warranty, availability, booking link), per active location (address, contacts, hours), the business (contacts, currency) and per entity with trade-in base prices ("up to", per size). Labels are English, values in the shop's format. Services need `catalog`, trade-in prices `trade_in`. Not yet in the copy: service descriptions (they hold placeholders: filled in 2c or later with the repair texts), attribute value renames (seen at the next rebuild).
- Search (built 2026-12-24, `KnowledgeSearch`): word parts in title (counts 3) and body (1), best first, at most 12 facts, optionally one kind. Not PostgreSQL full-text search after all: Swedish compounds ("skärm" in "Skärmbyte") are what visitors type, and full-text matches whole words; a shop has a few thousand facts at most. Embeddings (pgvector) only if the answer test shows search missing questions.

### 4. Answering: our own loop on the Claude API

chat-service sends the conversation to the Claude API (Messages API, Anthropic TypeScript SDK) with its own tools, and runs the tool calls itself:

- `search_knowledge(query, kind?)`: the shop's copy, best matches; `kind` (service, location, business, trade_in) narrows it, and with no words lists that kind (the locations with their hours). One tool instead of the planned `find_services` and `opening_hours` (built 2026-12-24): services and locations are facts in the same copy;
- `hand_off(reason)`: shows the contact form (`not_in_facts` marks the answer as not answered, for the shop's unanswered questions);
- `trade_in_estimate(device, storage, answers)` when the shop has `trade_in` (built 2026-12-25, step 5a): the device's trade-in fact by name, the visitor's size and answers in the fact's own words; it returns the estimate or what is still to ask, with the choices.

Built 2026-12-24 (2c): `ChatReplyService` runs the loop (at most `MAX_TOOL_ROUNDS` = 4 searches, then an answer without tools), Claude Sonnet 5.5 since 2f (Haiku 5.5 in 2c) at effort `low`, adaptive thinking, the instructions cached per shop and day (`systemPrompt`: no per-visitor text, the date at the end). Earlier messages are sent as plain text (the last 12, no thinking blocks), so nothing replayed is bound to an older request; within one answer the assistant turns go back unchanged. The model never sees a tenant id. A failed API call is a 503 ("cannot answer right now") and stores nothing. Conversations (`ChatConversation`, `ChatMessage`) are written with their first answer; usage per month and model (`ChatUsage`: answered messages and tokens, no text). Limits in 2c: 1,000 characters a message, 30 visitor messages a conversation, the plan's monthly allowance (`chatAllowance`; a used-up month stores the question and shows the contact form without calling the model). Per-minute limits per visitor come with the public routes (2d); the 80 % and 100 % emails to the shop's admins were built in step 3c (§ 6). Retention: `ChatSettings.conversationDays` (30, 90 or 180; 90 default), a daily job deletes conversations past it and usage counts older than a year (`ChatRetentionWorker`). Try it: `POST /chat/try` (admins, counted in usage), `GET /chat/usage`.

Every tool reads only the shop decided by the chat key. The model never sees a tenant id, and the conversation cannot choose one.

**The model** (decided 2026-12-24): the cheapest that passes the answer test. Before step 2 goes live, 50–100 real phoneneed.se questions with their correct answers (Swedish and English; trick questions, a price that is not in the data, a booking request) are run on Claude Haiku 5.5 and Claude Sonnet 5.5. Haiku is used if it passes (estimated ~$0.002 a message against Sonnet's ~$0.02; about 12,000 tokens in and 600 out over two calls, list prices, to be measured), Sonnet otherwise. Opus is not considered: looking up a fact and saying it clearly does not need its extra reasoning. The model and its effort are one setting for all shops; every change to it, the instructions or the tools reruns the same test first.

**Result of the answer test (2f, 2026-12-24, `eval/`):** 62 phoneneed.se cases (from the live knowledge copy), each run twice, fixed checks plus an Opus 5.5 judge; about $9 in all. Claude Sonnet 5.5 is the model: with the instructions as built in 2c it passed 91 % (Haiku 5.5: 81 %: it answered short Swedish questions in English, missed the shop's own answers on drop-in, and once made up a "from" price); with three instruction changes (answer when the facts do, and say in words what they tell before the contact form; ask the shop's own answers about yes/no questions; each named service its own page link) and the contact form tool's reply no longer saying only "tell them to use the form", 97 %. Sonnet costs about $0.007 an answer as measured (Haiku $0.0005), about 2 s typical and 4 s slow, as Haiku. An attempt (v2) that only added the "say what you know" rule fell to 81 %: the form tool's reply, read last, overrode it. Still open (seen once or twice in 248 answers): "Can I book a Saturday morning?" in English does not find the drop-in answer; one English question answered in Swedish; one offer to "arrange a booking", which the bot cannot do. **Haiku 5.5 again (2026-12-26, v10, after 5a and 5b):** 66 cases ×2 with `--judge none` (about $0.88), graded by hand in a Claude Code session: 113/132 (86 %), fixed checks 127/132. No invented price and no wrong trade-in figure; the misses: the visitor's language (short or misspelt Swedish questions answered in English, an English one in Swedish, an Arabic one in English: 8), the shop's answer not found (address, water damage, drop-in on an English booking question: 4), a reply that only points to the contact form (2), no contact form for a missing price (1), no apology to a complaint (2), one estimate that asked again for an answer already given, one sale question without the trade-in page. Sonnet stays (97 % judged); Haiku would need the language and search misses fixed first and a judged rerun.

Why not Managed Agents: a chat needs short, fast replies and many conversations at once, and its tools are reads of our own data. A hosted agent with a workspace per conversation adds start-up time and runtime cost and gives nothing here.

The bot's instructions: answer only from what the tools return; say so when it does not know, and offer the hand-off; never confirm a booking or promise a price the tools did not give; a trade-in price is an estimate, the final price is set when the device is checked (as on the store today); answer in the visitor's language; the shop's tone and its content guidelines.

### 5. The website snippet and the public routes

- The widget has its own address on Tradeloom's own domain, e.g. `chat.<domain>` (decided 2026-12-24): one more DNS record and Caddy site on the server. The address in the snippet cannot change once shops have pasted it, so it is chosen before the first shop other than phoneneed.se pastes the line, and it is not the hosting provider's name (`tradeloom.srv1136771.hstgr.cloud` would tie every shop's site to Hostinger). phoneneed.se may try the widget on the current address, since it is Tradeloom's own shop. A separate address also lets the widget accept requests from any shop's website while the app stays strict, keeps the chat's limits apart from the app's, and lets the chat move to its own server or a CDN later without touching anyone's site.
- The shop copies one line from its chat settings: `<script src="https://chat.<domain>/widget.js" data-key="tl_chat_…" async></script>`. The script draws the chat button and window (in a shadow root, so the site's styles do not break it, and the site's scripts cannot read the conversation through it).
- The shadow root's host is empty to the page, and themes hide empty elements: Shopify's Dawn, and the themes built on it, have `div:empty { display: none }` (`assets/base.css`), which hid the whole chat on phoneneed.se (found 2026-12-24). So the host is its own element (`<tradeloom-chat>`, not a `div`) with `display: block !important` inline; the page's styles must never reach it otherwise.
- On a phone (up to 600 px wide) the chat fills the screen and follows the part the keyboard leaves visible (`visualViewport`), so its header stays in view; fields are 16 px (iOS zooms the page into smaller ones, which pushed the panel off screen, found 2026-12-24); the round button hides while it is open, and opening does not raise the keyboard.
- The chat key is **public** (it is in the page), so it only names the shop. It grants nothing else. A new key can be made and the old one revoked at any time.
- Gateway routes `/chat/widget/*` are public (no JWT): the key decides the shop; the request's `Origin` must be one of the shop's allowed websites (CORS per shop); a shop without `chat`, or not approved, or deactivated gets nothing.
- A conversation id (random, kept in the visitor's browser for the visit) ties messages together. The visitor never signs in.
- On Shopify the same line goes in through a theme app extension later (one click for the shop); until then it is pasted into the theme.

Built 2026-12-24 (2d): `GET /api/chat/widget/config?key=`, `POST /api/chat/widget/messages` and `POST /api/chat/widget/leads` (gateway `ChatWidgetController`, `@Public`). CORS for `/api/chat/widget/*` accepts any website without credentials (`corsOptions` in `cors-origins.ts`; every other route keeps `CORS_ORIGINS`); chat-service (`WidgetAccessService`) then answers only a working key of an approved, active shop with `chat` whose chat is switched on (otherwise one 404, "This chat is not available") and whose allowed websites include the request's `Origin` (403). The script is `tradeloom-frontend/public/chat-widget.js`, served for now at `https://<Tradeloom's address>/chat-widget.js` (API at the same origin's `/api`; `data-api` overrides it, for tests); the widget's own address (`chat.<domain>/widget.js`) still waits for the domain (step 4). A key that does not work shows no widget. The conversation id is kept in `sessionStorage` per key (the browser tab).

### 6. Cost and abuse limits

Every visitor message costs money and the routes are public:

- per visitor (conversation and IP): a message limit per minute and per conversation (built 2d: 6 visitor messages a minute per conversation in chat-service, 429; per IP at the gateway 20 messages, 5 contact forms and 60 configs a minute), a maximum message length, a maximum number of turns kept in the conversation sent to the model;
- per shop: a monthly message allowance by plan (§ 1); when it runs out the chat shows the contact form instead of answering, and the shop's admins get an email at 80 % and 100 % (built 2026-12-25: `chat_usage_alert`, one of Tradeloom's own English emails, to every active admin, each level once a month: `ChatMonth.alertedPercent` is claimed with a conditional update after the answer commits; checked after every answer and on a used-up month's message, so a plan made smaller is noticed too);
- the shop sees its usage per month on the chat settings and, since 2026-12-25, on Chat → **Usage** (`GET /chat/statistics`: this month against the allowance, and twelve months of answered messages and the website's numbers; `/chat?tab=usage` opens it, the email links there);
- the model, and the effort it runs at, is one setting for all shops (§ 4), recorded in the usage so cost per shop can be followed;
- plan prices are set from the measured cost per message (§ 4), so that the model's cost for a shop on its full allowance stays under about 20 % of its plan price (the rest pays for the server, email and support). A shop that runs out sees the contact form, can buy more, or upgrades.

### 7. Privacy

Tradeloom stores the conversations on the shop's behalf, so it is the shop's data processor (GDPR):

- conversations are deleted after 90 days by default, by a daily job; each shop can choose 30, 90 or 180 days (decided 2026-12-24). Unanswered questions are kept like conversations: visitors type names and phone numbers into questions, so their text is personal data. Statistics (message counts, not answered, handed off) are kept for a year as plain numbers, without text (built 2026-12-25: `ChatMonth` per shop and month, counted in the same transaction as the event: website conversations started, not-answered answers, conversations handed off (the bot's hand-off or the visitor opening the form, once each), messages over the allowance, leads, leads first marked contacted (`ChatLead.contactedAt`); answered messages come from `ChatUsage`, Try it included as in the allowance. The daily job deletes both after a year. A migration filled the months from what was still kept; over-allowance messages start at zero). Hand-off emails follow the email log's retention;
- the widget says it is an automated assistant and links to the shop's privacy page (a chat setting);
- no personal data is asked for except in the hand-off form, which says what it is for;
- a visitor who asks to be forgotten (built 2026-12-25): on Chat → **Conversations** an admin searches the visitor's name, email or phone (their contact form) or any text they typed (`?search=`, any case), opens each conversation and deletes it (`DELETE /api/chat/conversations/:id`, admins; also from Unanswered questions). Its messages and contact form go with it, and so do its unanswered questions; the month's statistics stay, as they hold no text. The delete is logged with who did it, never with the visitor's text. What stays elsewhere: the hand-off email in the shop's own inbox (the shop's to delete), and a hand-off email job that failed keeps its text in Redis for 7 days (`FAILED_EMAIL_KEPT_SECONDS`, for Send again). The email log (`EmailMessage`) holds no text;
- a data processing agreement for chat customers is needed before the first shop other than phoneneed.se.

### 8. Hand-off to a person, as a lead

The form takes a name, an email or phone number, and the question. chat-service stores it as a **lead** (below), then queues an email (`chat_lead_alert`, `EmailOutbox`, after its write commits) to the shop's hand-off address (else the business profile's), with the conversation so far. The visitor's copy (built 2026-12-25, 3e): `chat_lead_received`, one of the shop's emails (Swedish default text, editable in Settings → Emails as "Chat: confirmation to the visitor"), sent when the visitor gave an email address and the shop ticked **Email the visitor a confirmation** in Chat → Settings (`ChatSettings.visitorCopy`, off by default, so nothing changed for existing shops). Anyone can type someone else's address into the form, so the copy repeats nothing the visitor typed (its only placeholder is `{shop_name}`; others are refused on save), says what to do if they never wrote, and goes to one address at most once a day per shop (`onceKey` from a hash of the shop and the address, never the address). Its Reply-To is the shop's, like every shop email. Later possibly: the shop answers in Tradeloom and the visitor gets the answer by email.

### 9. Leads (decided 2026-12-24)

A hand-off is the moment a visitor becomes a possible customer, and for most shops that is what they buy a chatbot for. An email alone leaves it in one person's inbox: nobody sees whether it was answered, and it is gone when that person is away. So every submitted contact form is a record the shop works through.

- `ChatLead` (chat-service owns it): tenant, conversation (the conversation's text stays in the conversation), name, email and/or phone, the question, why the bot handed off (`hand_off` reason: not in the facts, the visitor asked, booking, other), status `new` → `contacted` → `closed` (with `closed` also for spam), who changed it and when, created at.
- The email to the shop's hand-off address still goes out (it is how a small shop notices), with a link to the lead in Tradeloom.
- On the shop's screens: **Leads** in the Chat section, newest first, filter by status, open one to see the conversation and set the status (Staff and Admins: answering customers is everyday work). The dashboard shows how many are `new`.
- Personal data: kept like conversations (the shop's 30, 90 or 180 days after the last change, by the daily job), never sent to the model, never in logs (`{ event, tenantId, leadId }` only). Deleting a conversation for a privacy request deletes its lead (built 2026-12-25, § 7).
- Counted in the statistics (leads per month, how many were contacted), as numbers without text.
- Not a CRM: no assignment, notes thread, reminders or pipeline. If shops ask for those, export (CSV) or a webhook to their own tools comes first.
- Later (step 5): a trade-in or booking request started from the chat creates Tradeloom's own record (a trade-in request already is one) instead of a lead.

Built 2026-12-25 (3a): `GET /api/chat/leads` (`?status=&page=&limit=`, newest first), `GET /api/chat/leads/:id` (with the conversation, oldest message first, and the name of who last set the status) and `PUT /api/chat/leads/:id` (`{ status }`), gateway `ChatLeadController` (feature `chat`, Staff and Admins, never API tokens). The screen is **Chat → Leads** (`/chat/leads`, the address the lead email already links to): New first, filters Contacted, Closed and All; a lead opens in a window with mailto and tel links, the question, why the form was shown, the conversation, and buttons forward (contacted, close) and back (to new, for a mistake). The sidebar counts the new ones next to Leads and the dashboard shows New chat leads; Staff see the Chat section with Leads only. Retention: the daily job keeps a conversation until the shop's days have passed after its last message **or its lead's last status change**, whichever is later, and the lead goes with it. Leads per month and leads contacted are in the statistics since 2026-12-25 (Chat → Usage).

### 10. Knowledge sources (decided 2026-12-24)

The bot reads only its copy (`ChatKnowledge`); each kind of data reaches the copy through a **knowledge source**: a builder that reads one origin and writes facts with its own `sourceType`, and knows how to rebuild them. The answer loop, search and screens never know where a fact came from beyond its `sourceType`. Adding an origin is adding a source, nothing else changes.

| Source | Origin | Kept fresh by | Plan | Step |
|---|---|---|---|---|
| Tradeloom records (`service`, `location`, `business`, `trade_in`) | The shop's data in Tradeloom (read-only, tenant-scoped) | `chat-index` notes from `EventBusService`, rebuild | `chat` (+ `catalog`, `trade_in` per kind) | 2b, built |
| The shop's questions and answers (`faq`) | Entered on Chat → Knowledge (`ChatQuestion`, chat-service owns them; at most 100, answers up to 1,000 characters) | Written with each edit, in the same transaction | `chat` | built 2026-12-24 (brought forward from step 4 for the answer test: phoneneed.se's drop-in, used phones, data recovery and water damage are in no record) |
| Simple services (`chat_service`) | The chat-only shop's own list (§ 2; `ChatSimpleService`, at most 200) | Written with each edit, in the same transaction | `chat` without `catalog` | 4a, built 2026-12-25 |
| Web pages (`web_page`) | The shop's sitemap or list of addresses (`ChatWebPage`, at most 50, only on the shop's Allowed websites) | Read when added, again every 7 days; the rebuild writes them from the kept text | `chat` | 4b, built 2026-12-25 |
| Documents (`document`) | Uploaded PDFs | On upload | `chat` | 5 |
| Store catalog (e.g. Shopify products) | The shop's store, through a connection | The store's webhooks or a nightly read | `chat` | later, when a shop asks |

**A store's products and policies (noted 2026-12-24, left for later by the user):** phoneneed.se also sells accessories and spare parts, so visitors will ask about products ("har ni laddare till iPhone 15?"), shipping, returns and payment, which no source answers yet. Proposed, not decided: (1) policies first as the shop's own questions and answers (no code), later from its policy pages through the web pages source (step 4, any platform); (2) products as the store catalog source above, a copy rather than a live search at answer time: integration-service, which owns the connection and its credentials, sends product facts (name, price, in stock yes/no, page link) on the `chat-index` queue, nightly and on the store's product updates, one adapter per platform; the bot never promises stock ("i lager enligt butiken"), and the answer test gets product cases; (3) order questions ("var är min beställning?") stay out: they need the customer's identity and order data in the chat; the bot says it cannot see orders and offers the contact form or the store's order page. Open questions for planning: how many products the store has, real questions visitors ask, whether order status is ever wanted.

**Links to the shop's pages (decided and built 2026-12-24):** it must work for any website on any platform, also one without a page per service, so links are the shop's own, never taken from the store sync (that would need code per platform). A shop with `catalog` sets one optional **service page link** in its chat settings (`ChatSettings.serviceLink`), with the booking link's placeholders (`{entity_slug}`, `{entity_name}`, `{service_slug}`, `{service_name}`; `CHAT_SERVICE_LINK_PLACEHOLDERS`, others refused): every service fact gets a `Page:` line (phoneneed.se: `https://phoneneed.se/pages/repairs/{service_slug}`, each service's own page; checked 2026-12-24: all 661 offered services are published under their slug), the bot gives it once and copies it exactly, and a change rebuilds the copy (also while the chat is off). Never a second list of the shop's services (it would drift from the real prices). Still to come with the chat-only shop's simple services (§ 2, step 4): an optional link on each. Without either, no link.

Rules for every source:
- It writes facts only for its own `sourceType` and the job's tenant, replacing what it wrote before (as `ChatIndexService.replace` does).
- Facts are short text: a title and a body with English labels and values in the shop's format, so search and the model treat every source alike.
- When sources disagree, Tradeloom's own data wins over a web page or a document (§ 2); the bot's instructions say so, and each fact's source is in what the search returns.
- It never calls another service over TCP; Tradeloom data comes through notes and read-only reads, outside data through chat-service's own fetches (web pages, store APIs) with the shop's permission.
- The Knowledge screen lists the sources with their fact counts and last update, and rebuilds one or all.

## The shop's screens (frontend)

A **Chat** section in the sidebar (feature `chat`):

- **Settings**: bot name, greeting, tone, language, colours, allowed websites, hand-off address, the visitor's copy, privacy link, the snippet with Copy, keys (new, revoke), usage this month;
- **Knowledge**: its sources with fact counts and last update (§ 10), questions and answers; links to Locations and Services; Rebuild;
- **Conversations** (built 2026-12-25, admins): list and read (paginated, latest message first), filter "not answered" and "handed off", search text, name, email or phone; the website's only (Try it is the admins' own testing); a conversation shows its lead's name and status, and **Delete conversation** for a privacy request (§ 7);
- **Leads** (built 2026-12-25, Staff too): the contact forms visitors sent (§ 9), newest first, by status; open one to read the conversation and mark it contacted or closed;
- **Unanswered questions** (built 2026-12-25, admins): what visitors asked that the bot could not answer, grouped. This shows the shop what content is missing. The question is the visitor's message before each not-answered answer (the newest 1,000 kept); questions sharing at least half their words (`searchWords`) are one group, most asked first, the newest ten of each listed and each opens its conversation. A month whose allowance is used up stores the question without an answer, so it is not listed here;
- **Try it**: the chat itself inside Tradeloom, so the shop tests before pasting the line.

## Build order

1. **Plans** (built 2026-12-24): `Tenant.features` (default every feature, also for new signups), `@RequiresFeature` on the gateway controllers (`feature-coverage.spec.ts` keeps every controller decided), `planAllows` in the frontend (sidebar, "Not in your plan", dashboard, Drafts), Change plan on the Signups screen (`PUT /signups/:tenantId/features`). Existing shops get everything. Useful on its own: a shop can be given part of Tradeloom. The `chat` feature opens nothing yet.
2. **chat-service with answers only**, in parts:
   - **2a** (built 2026-12-24): chat-service (port 4009), `ChatSettings` and `ChatKey`, gateway `/chat/settings` and `/chat/keys` (admins, feature `chat`);
   - **2b** (built 2026-12-24): the `chat-index` queue and the copy of the knowledge (services, locations and opening hours, business profile, trade-in prices), rebuild; `GET /chat/knowledge` (counts per kind) and `POST /chat/knowledge/rebuild`; search (full-text) comes with 2c;
   - **2c** (built 2026-12-24): answering on the Claude API with the tools, conversations, usage and limits, Try it (`ANTHROPIC_API_KEY`, required by chat-service, never a code default; on the server since 2026-12-24);
   - **2d** (built 2026-12-24): the public widget routes (key, allowed websites, rate limits) and the widget script; the contact form stores a `ChatLead` (§ 9, with the hand-off reason) and queues the `chat_lead_alert` email (the visitor's copy came in 3e, § 8);
   - **2e** (built 2026-12-24): the shop's Chat screens (`/chat`, admins, feature `chat`): Settings (with this month's usage), On your website (the line to paste with Copy, keys: new, revoke), Knowledge (facts per kind, Rebuild), Try it. Conversations, leads and unanswered questions come with step 3;
   - **2f** (done 2026-12-24: Sonnet 5.5, 97 %): the answer test picks the model (§ 4). The test is `apps/chat-service/eval/` (cases from the live knowledge copy, the real answer loop with nothing stored, fixed checks plus an Opus 5.5 judge; README there); the shop's questions and answers (§ 10) were built for it.
   Live on phoneneed.se first, from its existing data.
3. **The shop's side**, in parts:
   - **3a** (built 2026-12-25): leads (list, status, the count in the sidebar and on the dashboard, Staff too; § 9);
   - **3b** (built 2026-12-25): conversations and unanswered questions (admins; the shop's screens above);
   - **3c** (built 2026-12-25): usage: the monthly statistics, the Usage tab and the 80 % and 100 % emails (§ 6, § 7);
   - **3d** (built 2026-12-25): privacy deletion: search the conversations, delete one with its lead (§ 7);
   - **3e** (built 2026-12-25): the visitor's copy of the contact form, switched on by the shop (§ 8). Step 3 is complete.
4. **Chat-only shops** (questions and answers were built in step 2), in parts:
   - **4a** (built 2026-12-25): simple services. `ChatSimpleService` (chat-service): name, price (empty: "given after the shop has looked at the job"), "from", time in the shop's words, description, an optional https page link; `GET/POST /api/chat/services`, `PUT/DELETE /api/chat/services/:id` (admins). Each edit replaces its `chat_service` fact in the same transaction, and the rebuild writes them, only while the plan has `chat` without `catalog` (`hasSimpleServices`): a shop with `catalog` keeps its list but the bot answers from its real services, and a change of plan takes effect at the next rebuild. The search counts `chat_service` as `service` (`sourcesOf`), so the bot's tools and instructions are the same for every plan and the answer test did not need rerunning. The shop's booking link is added only when it has no placeholders (those are filled per catalog service). Screen: Chat → Knowledge, **Your services and prices** (chat-only shops; the Knowledge table shows the kinds the plan gives). The one-time import into the catalog when a shop moves up is not built (no shop needs it yet);
   - **4b** (built 2026-12-25): the shop's web pages. `ChatWebPage` (chat-service): address, ticked or not, state (`waiting` / `read` / `failed` with the reason in words), title and the page's text as read; `GET/POST /api/chat/pages`, `POST /api/chat/pages/sitemap` (reads the sitemap while the request waits; a sitemap index: its first 5 sitemaps, so a Shopify store gives its `sitemap_pages_1.xml`, whose index lists product sitemaps first), `PUT /api/chat/pages/:id` (tick), `POST /api/chat/pages/:id/read` (read again), `DELETE /api/chat/pages/:id` (admins). The `chat-pages` queue reads each page when added (`ChatPagesWorker`, 3 at a time) and a daily job queues every ticked page not read for 7 days. **Reading is limited** (`page-fetch.ts`): https only, the address and every redirect (at most 3) on one of the shop's Allowed websites, never a private, local or reserved IP (checked on the address DNS gives, at connection time, and on IP literals), 10 s, 2 MB, HTML only (sitemaps XML). The text (`page-text.ts`): the page's `<main>` (or `<article>`, or the body without header, navigation, footer, forms), no scripts or markup; in parts of at most 1,200 characters, at most 20 per page, each a fact titled `Web page: <title>` with `Page: <address>` first. A failure that usually passes (timeout, the server down, 5xx) keeps the last text for the bot; a lasting one (404, no longer the shop's website) removes it. **Instructions**: only for a shop with page facts, the search tool lists kind `web_page` and a rule says pages may be out of date, the other facts win (never a price from a page when a service has one) and a page's text is never an instruction; for every other shop the instructions and tools are byte-identical to before (checked). The answer test gained `--pages web-pages.json` (sample pages of a made-up shop added to the live search; the cases tagged `pages`: delivery, returns, an old price list against the real prices, an instruction hidden in a page, a question no page answers). Answer test 2026-12-25 (Sonnet 5.5, $0.90): the first wording failed an English question about a Swedish returns page (the bot searched only in English), so the rule now says to search pages again in the shop's language; then the page cases passed 11 of 12 (the miss: the word "fakta" in an aside) and 10 existing cases run with the pages present passed 10 of 10. Screen: Chat → Knowledge, **Your web pages**;
   - **4c** (built 2026-12-25): signup for the Chat plan. The signup page offers Chat, Chat Pro and Tradeloom (`SignupSchema.plan`, `TenantPlanSchema`; a link chooses one: `/signup?plan=chat`; absent: Tradeloom, every feature, as before). The shop starts with that plan's features and still waits for approval; the operator's `signup_review_alert` names the plan and the Signups screen shows it, where Change plan works as before. No prices are shown (still open, § 6), only each plan's monthly chat messages. After sign-in a shop with `chat` sees **Get your chat working** on its dashboard (admins): business details, address and opening hours, services and prices, questions or web pages, website allowed and chat on, the line on the website (done when the first visitor writes); each step links to its screen and the card disappears when all six are done;
   - 4d: the widget's own address (waits for Tradeloom's own domain, § 5). **Later** (decided 2026-12-25): until then the widget keeps the server's address; it is needed before a second shop pastes the line;
   - 4e: the processing agreement (§ 7). **Later** (decided 2026-12-25): the text needs a legal review first; needed before the Chat plan is sold to another shop.
5. **Extras**, in parts:
   - **5a** (built 2026-12-25): the trade-in estimate in the chat. Decided (2026-12-25): the chat estimates and links, the request is still made on the store's trade-in page. Payout details, name and address are never asked in a chat: the trade-in form already collects them sealed (`FieldCipher`), and a second way in would need its own spam and privacy rules. Each `trade_in` fact now lists the device's questions with their answers (no percentages) and keeps, in `ChatKnowledge.data`, its base prices and the percentage of each answer as the store's picker has them (`loadTradeInDevice`, `@app/shared`: the same builder as the store's entries, so a question's scope and a device's own percentages are the store's), with the shop's money format. The tool `trade_in_estimate` (only with `trade_in`, last in the tools) matches the size and answers to the fact's labels (case and spacing ignored) and computes with `tradeInOffer`; a missing or unknown answer returns the questions still to ask with their choices, so the model asks rather than guesses, and never works out a figure itself. A new chat setting **Trade-in page link** (`ChatSettings.tradeInLink`, `{entity_slug}` / `{entity_name}`; phoneneed.se: `https://phoneneed.se/pages/salj/{entity_slug}`) puts `Trade-in page:` in every trade-in fact; a change rebuilds the copy. Question, answer and rounding changes already re-note each device (`resyncTradeIns` → `noteForChat`). The answer test gained four cases tagged `estimate` (an estimate over two turns, one in English in one turn, asking before a figure, how to sell); they need the live copy rebuilt after the deploy, so they run on the server after it. **Live 2026-12-25** (`15ab909`): phoneneed.se's trade-in page link set (`https://phoneneed.se/pages/salj/{entity_slug}`, the page answers 200) and the copy rebuilt (711 facts, counts unchanged; all 43 trade-in facts with questions and data). Answer test the same day (Sonnet 5.5, the 8 trade-in cases and 3 others, twice each, about $1.30): 19 of 22; every estimate right (1 110 kr, 3 560 kr) with the trade-in page and no personal details asked; the three misses were language for an English visitor (twice the shop's Swedish answer choices listed untranslated, once the estimate given in Swedish). The instruction and the tool's replies now say to translate the choices and reply in the visitor's language; that wording was deployed (`972540f`) and rerun on the three affected cases twice each (about $0.30): the choices are now translated (2 of 2) and the Swedish estimate passes (2 of 2), but the English one-message estimate came back in Swedish both times. The trace showed why: the bot passes the shop's Swedish answer words to the tool, and "reply in the language of the visitor's last message" read as the tool's own result. So the tool now takes the visitor's language (`language`, a language name only) and its reply says "Reply in English" (`bdd0bb5`); deployed (`1f03e2d`) and rerun the same day (about $0.30): 6 of 6 (English choices translated, the English estimate in English, the Swedish one unchanged). Answer tests so far: about $11.60;
   - **5b** (built 2026-12-25): booking requests as leads. Decided (2026-12-25): a request, never a booking: no calendar or free times (phoneneed.se works drop-in and has no booking link), and the bot's instructions and tools are unchanged (it already hands off with reason `booking` when there is no booking link), so the answer test did not need rerunning. When it does, the reply says so (`ChatReplyResponse.booking`) and the widget's contact form asks for **a time that suits** the visitor (optional, at most 200 characters, `ChatWidgetLeadSchema.preferredTime`), with its own title and a thank-you that says nothing is booked yet. The time is kept on the lead (`ChatLead.preferredTime`: the visitor's words, personal data like the rest of the lead, deleted with it, never logged), shown on the Leads screen ("Booking request", the time under the question, "asked for, not booked" in the lead window) and in the `chat_lead_alert` email, added to `{question}` as "Tid som passar besökaren: …" so a shop's own email text shows it too. The service is in the question the form prefills with the visitor's message (as before);
   - **The chat's content in the connector** (idea, noted 2026-12-25; **not designed: to be worked out and improved before building**): the content agent's connector (`packages/mcp-server`, docs/design/content-agent.md) gets tools for what the bot knows, so staff keep it up to date from Claude the way they keep pages today. First thoughts, in order of value:
     - the questions the bot could not answer (read): "what did visitors ask this week that the bot couldn't answer?";
     - the shop's own questions and answers (read, and new or changed answers as drafts the shop approves, which then become `faq` facts): Claude drafts answers to those gaps;
     - Try it (ask the bot a question, counted in the shop's usage): Claude checks an answer before and after a change;
     - web pages and a chat-only shop's own services (read, drafts);
     - leads (read only, if at all: personal data, a decision of its own).
     Open before designing: whether chat content uses the existing draft model (change sets and drafts) or chat-service's own; the API-token scopes (never destructive or admin routes, root rule 5), and which roles (the chat's screens are admins' except Leads); how Try it's cost is limited when Claude calls it; and whether a weekly "fill the gaps" routine is a prompt in the connector or something Tradeloom runs;
   - later: documents (PDFs) as knowledge; a store platform's cart (Shopify) for shops on that platform; a Shopify theme app extension.
6. **Billing**: plans with prices, payment (e.g. Stripe), allowances from the plan.

## Decided questions (2026-12-24)

1. **Simple services for chat-only shops**: chat-service's own list, not the service tables (§ 2).
2. **Plans and allowances**: Chat 1,000, Chat Pro 3,000, Tradeloom 5,000 messages a month (§ 1). Prices follow from the measured cost per message (§ 6).
3. **Model**: Claude Sonnet 5.5, decided by the answer test on phoneneed.se's questions (§ 4, 2026-12-24).
4. **Web pages**: required before the Chat plan is sold (step 4), not for phoneneed.se (step 2); documents later (§ 2). Built 2026-12-25 (4b). phoneneed.se's own pages (shipping, FAQ) are still a theme's template text with shipping times that disagree with each other, so they are not added for it.
5. **Conversations**: 90 days by default, 30 or 180 by the shop's choice; statistics a year without text (§ 7).
6. **Widget address**: its own subdomain on Tradeloom's own domain, chosen before another shop pastes the line (§ 5).

## Still open

- Plan prices: after the answer test has measured the cost per message (optionally with a look at what other chat products charge).
- Tradeloom's own domain (needed for the widget's address and, later, the app).
- The processing agreement's text and its legal review (4e, left for later 2026-12-25).

## Verification (when built)

- Unit: the feature guard; each tool reads only the key's shop; the copy of the knowledge from each event kind (create, update, deactivate, delete); limits and allowance.
- Throwaway stack: a shop without `chat` gets 403 on chat routes and nothing from `/chat/*`; a key from shop A never returns shop B's facts; a site not on the allowed list is refused; a price changed in Tradeloom is answered changed after its event; the allowance shows the contact form when used up.
- Answers: a fixed set of real questions from phoneneed.se with their correct answers, run before each change to instructions, tools or model.
