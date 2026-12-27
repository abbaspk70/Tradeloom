# Standard Practice audit

Noted 2026-12-28. The root `CLAUDE.md` → Standard Practice has 11 rules (added 2026-12-27).
Writing a rule down does not make the code follow it: this note is the work list for
checking the code against each one, in order, so it is not lost between sessions.

## Status

| # | Rule | State | Open |
|---|---|---|---|
| 1 | Untrusted HTML through `safeHtml`; the widget uses `textContent` | **Done** 2026-12-27 (both screens fixed, browser-tested; the widget's `innerHTML` is its own constant markup) | — |
| 2 | Security headers on every page | **Done** 2026-12-27, live (`next.config.ts`, `deploy/Caddyfile`) | Inline scripts still allowed (Known Debt → Page security headers) |
| 3 | Outbound calls have a timeout and a size limit | **Partly checked**: Shopify, Stripe, Claude, page reads (`page-fetch.ts`) and image downloads (`safe-download.ts`) | A1 |
| 4 | Queue jobs are idempotent | **Partly checked**: emails have a `onceKey` | A2 |
| 5 | Time in UTC, calendar periods in the shop's zone | **Done** 2026-12-28 (A3): `shop-time.ts`, every day, week and month cut found moved to it | Shops' own time zones (later) |
| 6 | Money: `Decimal`, numbers in sync data, minor units at Stripe, no float sums | **Columns match** (prices `Decimal(10,2)`, billing amounts `Int` öre/cents) | A4 |
| 7 | Public contracts change only by adding | A rule for future changes; nothing to fix | — |
| 8 | Dependencies: exact pins, ≥ 2 weeks old, `npm audit` | **Written down** in the repository | A6 (Known Debt → Dependency audit) |
| 9 | Indexes for new filter and sort columns | **Not checked** | A5 |
| 10 | Accessibility basics | **Not checked** (newer screens follow it) | A7 |
| 11 | Personal data register | **To do** (Known Debt → Personal data register) | A8 |

## Steps, in this order

Each step: read the code for the rule, fix what is small (its own commit; a bug or security
fix separately), record what is large (Known Debt or here), then update the table above.

- **A3 Time** — **done 2026-12-28.** Found and moved to `shop-time.ts`: the allowance month (chat-service `usageMonth`, billing-service `chatMonth`), the statistics months, the weekly summary's week, the retention cutoff, the bot's today (`systemPrompt`, also in `eval/`), the campaign dates in its facts (a campaign from midnight on the 24th said "from the 23rd"), the lead email's daily `onceKey`, the owner area's income months (SQL `AT TIME ZONE`), the trial-end date in emails. Left as they are: retention durations (trade-in 3 months, log cleanup: lengths, not calendar days) and the frontend (the browser's own zone). Specs: month and week edges at 00:30, both clock changes. Was: One helper for a period's start in the shop's time zone
  (`Europe/Stockholm` until shops have their own), used by the chat statistics, the weekly
  summary, the owner area's income months, and the chat allowance's month (check whether it is
  counted the same way). Check every other `getUTC*` / `Date.UTC` / `setHours` cut of days,
  weeks or months, also in the frontend. Specs at the month and week edges (00:30 on the 1st,
  summer and winter time).
- **A2 Idempotent jobs.** Every BullMQ worker (sync processor, chat index, image upload, email,
  billing events, schedulers): what a second run of the same job does. Syncs must not create a
  second store resource (already guarded by "never re-send a create", check it holds), billing
  events must not start two trials, the weekly summary and usage alerts must not send twice.
- **A1 Outbound calls.** Every outside call not yet checked: Cloudinary SDK calls
  (image-service), SMTP (notification-service, connection and send timeouts), the Shopify file
  and bulk-operation downloads, the connector's calls to the API. Each has a timeout; anything
  read into memory has a size limit.
- **A4 Money.** Search for arithmetic on prices and amounts (`price *`, `+ price`, `reduce` over
  amounts, percentages in trade-in offers, VAT shares, refunds): whole minor units or `Decimal`,
  rounding stated once.
- **A5 Indexes.** Every `findMany` / `count` `where` and `orderBy` on a large table against the
  schema's `@@index` lines; missing ones in one migration. Check the biggest tables first
  (sync resources, logs, chat messages, conversations, email messages).
- **A6 Dependencies.** The 14 production `npm audit` findings: upgrade where a fixed release is
  at least two weeks old, note the rest as not reachable (see also gateway-hardening-and-tests.md
  H8, H10). Never `npm audit fix --force`.
- **A7 Accessibility.** A browser pass over every screen (as on the throwaway stack): inputs
  without a label, icon-only buttons without `aria-label`, things only reachable by mouse,
  state shown only by colour; the widget on a shop's site too. Fix in batches per screen folder.
- **A8 Personal data register.** One document: each table or log with personal data, what it
  holds, why, who sees it, how long it is kept and how it is erased (users, invitations, chat
  conversations and leads, trade-in requests, the email log, Stripe customers, backups). Input
  for the privacy policy and the processing agreement (billing.md B7, go-to-market.md M2).

Effort: A3, A2, A1, A4, A5 about half a day each; A6 half a day to a day; A7 one to two days;
A8 half a day.
