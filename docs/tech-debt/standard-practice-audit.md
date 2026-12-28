# Standard Practice audit

Noted 2026-12-28. The root `CLAUDE.md` → Standard Practice has 11 rules (added 2026-12-27).
Writing a rule down does not make the code follow it: this note is the work list for
checking the code against each one, in order, so it is not lost between sessions.

## Status

| # | Rule | State | Open |
|---|---|---|---|
| 1 | Untrusted HTML through `safeHtml`; the widget uses `textContent` | **Done** 2026-12-27 (both screens fixed, browser-tested; the widget's `innerHTML` is its own constant markup) | — |
| 2 | Security headers on every page | **Done** 2026-12-27, live (`next.config.ts`, `deploy/Caddyfile`); scripts by nonce only since 2026-12-28 (`src/proxy.ts`) | Inline styles still allowed (Known Debt → Page security headers) |
| 3 | Outbound calls have a timeout and a size limit | **Done** 2026-12-28 (A1): every outside call bounded; SMTP's limits tightened | — |
| 4 | Queue jobs are idempotent | **Done** 2026-12-28 (A2): all 14 workers checked, nothing to fix | Two narrow repeats, accepted (A2 below) |
| 5 | Time in UTC, calendar periods in the shop's zone | **Done** 2026-12-28 (A3): `shop-time.ts`, every day, week and month cut found moved to it | Shops' own time zones (later) |
| 6 | Money: `Decimal`, numbers in sync data, minor units at Stripe, no float sums | **Done** 2026-12-28 (A4): columns match; the float sums and percentages made exact | — |
| 7 | Public contracts change only by adding | A rule for future changes; nothing to fix | — |
| 8 | Dependencies: exact pins, ≥ 2 weeks old, `npm audit` | **Done** 2026-12-28 (A6): production findings 14 → 9, the rest not reachable | `@nestjs/config` 12.1.2 from 2027-01-05; the `^` ranges pinned 2026-12-28 |
| 9 | Indexes for new filter and sort columns | **Done** 2026-12-28 (A5): five indexes added (`20261228170000_list_and_lookup_indexes`) | — |
| 10 | Accessibility basics | **Done** 2026-12-28 (A7): every screen labelled, keyboard-reachable and named; axe 2 serious findings left of about 200, both fixed | Six checkbox labels and one `autoFocus` accepted (A7 below) |
| 11 | Personal data register | **Done** 2026-12-28 (A8): [personal-data.md](../design/personal-data.md) | Four gaps (personal-data.md § Gaps; Known Debt → Personal data register) |

## Steps, in this order

Each step: read the code for the rule, fix what is small (its own commit; a bug or security
fix separately), record what is large (Known Debt or here), then update the table above.

- **A3 Time** — **done 2026-12-28.** Found and moved to `shop-time.ts`: the allowance month (chat-service `usageMonth`, billing-service `chatMonth`), the statistics months, the weekly summary's week, the retention cutoff, the bot's today (`systemPrompt`, also in `eval/`), the campaign dates in its facts (a campaign from midnight on the 24th said "from the 23rd"), the lead email's daily `onceKey`, the owner area's income months (SQL `AT TIME ZONE`), the trial-end date in emails. Left as they are: retention durations (trade-in 3 months, log cleanup: lengths, not calendar days) and the frontend (the browser's own zone). Specs: month and week edges at 00:30, both clock changes. Was: One helper for a period's start in the shop's time zone
  (`Europe/Stockholm` until shops have their own), used by the chat statistics, the weekly
  summary, the owner area's income months, and the chat allowance's month (check whether it is
  counted the same way). Check every other `getUTC*` / `Date.UTC` / `setHours` cut of days,
  weeks or months, also in the frontend. Specs at the month and week edges (00:30 on the 1st,
  summer and winter time).
- **A2 Idempotent jobs** — **done 2026-12-28**, no code change needed. What a second run does, per worker:
  - *Sync processor, retries, Stage 2:* saves update the stored id, else upsert or look up by handle (metaobjects, collections, redirects, menus); the client never re-sends a mutation that may have run; Stage 2 resumes from `syncStage: 'created'`.
  - *Billing events:* `ensure` upserts the subscription; approval acts only on `pending`, so a second approval starts no second trial (concurrency 1).
  - *Billing clock (hourly):* each step claims its state with a conditional `updateMany` (trial reminder `trialReminderSentAt`, trial end `state: 'trialing'`), grace end reads Stripe first, a price move checks it still fits and that Stripe is not on the price already; webhooks are deduplicated by `claimEvent`.
  - *Emails:* a retry of the same job reuses its log row; a `onceKey` sends once per tenant (trade-in, lead copy, weekly summary per week and admin). Billing and usage emails have no key: their producer claims first, so a rerun sends nothing (a failure mid-way loses an email rather than doubling it).
  - *Usage alerts:* each level claimed once a month per allowance.
  - *Chat index:* delete and create in one transaction; rebuilds deduplicated per second. *Chat pages:* a reread overwrites the page's text. *Retention, lookup changes, dead letters:* deletes and debounced re-syncs.
  - *Image copies (Cloudinary):* fixed `public_id` with `overwrite`, the write-back checks `expectedImage`.
  - *Collection rule requests:* update the existing override, else create.
  - Accepted, not fixed: (1) an image upload to Shopify Files that times out after Shopify made the file is retried and makes a second, unused file (listed in the connection's Unused Files tab); (2) an email SMTP accepted whose `sent` log write then fails is sent again on retry (inherent to SMTP).
  Was: Every BullMQ worker (sync processor, chat index, image upload, email,
  billing events, schedulers): what a second run of the same job does. Syncs must not create a
  second store resource (already guarded by "never re-send a create", check it holds), billing
  events must not start two trials, the weekly summary and usage alerts must not send twice.
- **A1 Outbound calls** — **done 2026-12-28.** Every outside call, with its limit:
  - *Shopify:* the GraphQL client, the client-credentials token and the staged file upload use `REQUEST_TIMEOUT_MS` (30 s); image downloads for upload go through `safe-download.ts` (deadline, 20 MB, public addresses only). No bulk-operation downloads exist. Shopify's own JSON answers are read without a size limit (a trusted API, paged).
  - *Cloudinary:* the SDK (2.11.0) has a 60 s default on uploads and API calls (`uploader.js`, `execute_request.js`); `uploadFromUrl` hands the address to Cloudinary, which fetches it itself (no download on our servers).
  - *SMTP:* **fixed**: nodemailer waited up to 2 min to connect and 10 min on a silent socket, holding one of the worker's two slots; now `SMTP_TIMEOUTS` (connect and greeting 15 s, DNS 10 s, socket 60 s), checked against a silent server (fails after 15 s).
  - *Stripe, Claude:* the SDKs' timeouts as set in `stripe-account.ts` and `claude-client.ts` (checked earlier).
  - *A shop's web pages:* `page-fetch.ts` (deadline, size limit, public addresses only).
  - *The connector → the API:* `AbortSignal.timeout(60_000)` on every request (`packages/mcp-server/src/api.ts`); the API is ours.
  - *WooCommerce:* no calls yet (the adapter only transforms); a client will need the same limits.
  Was: Every outside call not yet checked: Cloudinary SDK calls
  (image-service), SMTP (notification-service, connection and send timeouts), the Shopify file
  and bulk-operation downloads, the connector's calls to the API. Each has a timeout; anything
  read into memory has a size limit.
- **A4 Money** — **done 2026-12-28.** Every sum and percentage of money found, backend, contracts and frontend:
  - *Made exact* (results unchanged: the old and new offer agree on 796 040 cases, `percentOff` on every price to 2 000 kr): `tradeInOffer` (contracts; store, chat estimate, Preview tab) counted in öre and hundredths of a percent instead of floats with a `1e-9` nudge; the trade-in request's `offerTotal` and `finalTotal` added with `sumMoney` (`@app/shared` `money.ts`, in öre) instead of float sums of `Decimal(10,2)`; `percentOff` (campaigns) in öre; the owner area's monthly recurring income rounded once in SQL (`round(sum(numeric))::bigint`) instead of a `float8` cast.
  - *Already right:* Stripe amounts and VAT are integers (öre, cents) and summed as such (`payment.service.ts`, the income query's `sum`); the owner's typed prices become minor units once (`parseAmount`, frontend); display divides by 100 only to format. Sync data sends prices as numbers (`toNumber`). The content agent's price-change warning computes a percentage only to warn.
  Was: Search for arithmetic on prices and amounts (`price *`, `+ price`, `reduce` over
  amounts, percentages in trade-in offers, VAT shares, refunds): whole minor units or `Decimal`,
  rounding stated once.
- **A5 Indexes** — **done 2026-12-28.** Measured on the live server first (read-only `pg_stat_user_tables` and `EXPLAIN`): only `IntegrationLog` (97 000 rows) and `SyncResource` (6 600) are large; everything else is under 2 500 rows, and the chat tables are still empty there.
  - `SyncResource`: the per-job lookup by tenant, resource type and id without a provider (sync follow-up, retries, deletes, collection rule requests) could not use the unique index past `tenantId` and read the whole table, about 9 200 times since the server started (60 million rows read). New `[tenantId, resourceType, resourceId]` (cost 381 → 8 on the dev copy). Its paginated list sorts by `createdAt`: new `[tenantId, createdAt]`.
  - Tenant lists sorted by `createdAt` without a matching index: `IntegrationLog`, `SyncJob`, `TradeInRequest` get `[tenantId, createdAt]` (with one large tenant the planner walks `createdAt` and filters, which slows as shops are added).
  - Already right: the chat tables (conversations, messages, leads, questions by tenant and time), the email log (record and once-key), payments, drafts (change set and position), the log cleanup (`createdAt`).
  - Left: the `[tenantId]`-only indexes made redundant by these (`SyncResource`, `IntegrationLog`) stay until a cleanup migration; harmless.
  Was: Every `findMany` / `count` `where` and `orderBy` on a large table against the
  schema's `@@index` lines; missing ones in one migration. Check the biggest tables first
  (sync resources, logs, chat messages, conversations, email messages).
- **A6 Dependencies** — **done 2026-12-28.** `npm audit --omit=dev`: 14 findings (1 critical, 9 high) → 9 (6 high, 3 moderate), none reachable.
  - *Fixed* in the lockfile with `npm update ws cross-spawn hono parse5 --before 2026-12-14` (only releases at least two weeks old): `ws` 8.22.0 → 8.23.2 (jsdom), `cross-spawn` 7.0.6 → 7.1.2 and `hono` 4.13.19 → 4.13.26 (the MCP SDK), `parse5` 8.0.1 → 8.1.1 with `entities` 9.0.0 (jsdom, which reads page HTML in integration-service). `@types/jsdom` (types only, pulling an old `parse5`) moved to dev dependencies, pinned 27.0.0; the Docker build stage installs dev dependencies, the runtime image omits them. All tests pass.
  - *Not reachable, left:* `es-toolkit` (`@nestjs/config` imports only `compat/get`, `has`, `set`; the finding is in `template`; 12.1.2 fixes it but was released 2026-12-22, so from 2027-01-05); `effect` (Prisma CLI's config loader, reads our own `prisma.config.ts`) and `mysql2` (Prisma CLI, MySQL only; we use PostgreSQL), fixed only in Prisma 8; `cron-parser` and `semver` (BullMQ parses our constant schedules and compares the Redis version), fixed only in BullMQ 6. `cross-spawn`'s findings were Windows-only anyway.
  - *Found:* 62 dependencies use `^` ranges, not exact pins (the lockfile keeps them exact); pinned 2026-12-28: all 63 (one more than first counted, in `packages/contracts`) to the versions the lockfile already installed, so nothing installed changed.
  Was: The 14 production `npm audit` findings: upgrade where a fixed release is
  at least two weeks old, note the rest as not reachable (see also gateway-hardening-and-tests.md
  H8, H10). Never `npm audit fix --force`.
- **A7 Accessibility** — **done 2026-12-28.** A static pass (`eslint-plugin-jsx-a11y`, recommended rules, from a temporary config: 151 findings → 7) and a browser pass with axe-core 4.14 (WCAG 2 A and AA, best practice) over 46 screens and the first Create / Add dialog of each, on the throwaway stack (about 200 findings → 0).
  - *Labels:* 98 form labels tied to their fields (`htmlFor` / `id`; ids built from the row index in collection rules), the rich text editor named by its label, connection credentials, the CSV file input.
  - *Keyboard:* `Modal` is a named dialog (`role="dialog"`, `aria-modal`, its title), takes focus on opening and gives it back; every overlay (modals, the hand-built dialogs, the import drawer, the phone menu) closes with Escape, the topmost only (`ui/use-escape-key.ts`); the closed phone menu is `inert`; tree items, queue cards, the clearable select and the editor toolbar work with the keyboard; tree actions show on focus.
  - *Names and state:* icon-only buttons named (close, dismiss, menu, clear, tree expand), toggles say their state (`aria-pressed`, `aria-expanded`, `role="switch"`), the usage bar named.
  - *Structure:* landmarks (the sidebars, a named main navigation, the phone header, `main` on the sign-in pages), one `h1` per page and headings in order (card and modal titles `h2`), empty table headers given a hidden name.
  - *Contrast:* grey text `gray-400` → `gray-500` (`gray-600` on tinted backgrounds), placeholder chips darker, green buttons `green-700`, links in text underlined.
  - *The widget* (`public/chat-widget.js`) already named its controls, is a named dialog, announces replies (`aria-live`), closes with Escape and gives focus back, and picks white or dark text on the shop's colour by contrast; its grey typing and close text darkened (4.48 → 5.7 : 1).
  - *Accepted:* six labels that wrap their checkbox (valid HTML; the lint rule wants both nesting and `htmlFor`) and the booking form's `autoFocus` (opened on purpose to type the time).
  Was: A browser pass over every screen (as on the throwaway stack): inputs
  without a label, icon-only buttons without `aria-label`, things only reachable by mouse,
  state shown only by colour; the widget on a shop's site too. Fix in batches per screen folder.
- **A8 Personal data register** — **done 2026-12-28.** [personal-data.md](../design/personal-data.md): the database tables, the queues, logs, backups and browser storage, and the outside services, each with what it holds, why, who sees it, how long and how it goes; Tradeloom as controller for the shops' people and processor for the shops' customers. Found and recorded, not fixed (periods are the user's decision): ended shops and rejected signups kept with no end, a trade-in request's own note and open requests never erased, expired invitations never deleted, no in-app access or delete for a person's own data.
  Was: One document: each table or log with personal data, what it
  holds, why, who sees it, how long it is kept and how it is erased (users, invitations, chat
  conversations and leads, trade-in requests, the email log, Stripe customers, backups). Input
  for the privacy policy and the processing agreement (billing.md B7, go-to-market.md M2).

Effort: A3, A2, A1, A4, A5 about half a day each; A6 half a day to a day; A7 one to two days;
A8 half a day.
