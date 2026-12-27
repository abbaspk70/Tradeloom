# Chat Service — CLAUDE.md

## Overview

The shop's chatbot on its own website (docs/design/chatbot.md). Being built in parts; built so far (2026-12-24): the shop's chat settings, its public chat keys, the copy of its knowledge, answers on the Claude API (Try it), the widget on the shop's website (public routes, limits, the contact form as a lead) and, since 2026-12-25 (step 3), the shop's Leads, conversations and unanswered questions, and usage (monthly statistics, the 80 % and 100 % emails), deleting a visitor's conversation on request, and the visitor's copy of the contact form. Step 3 is complete; step 4 (chat-only shops) is being built: a chat-only shop's own services (4a) and the shop's web pages (4b).

## Port

```
4009 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | `ChatSettings` (one row per shop; defaults until the first save), `ChatKey` (public keys `tl_chat_…`), `ChatKnowledge` (the copy of what the bot may say: one fact per record; a trade-in fact also keeps its prices and answer percentages in `data` for the estimate tool), `ChatConversation` / `ChatMessage` (visitors' conversations: personal data, deleted after the shop's `conversationDays`), `ChatUsage` (answered messages and tokens per month and model, no text, a year), `ChatMonth` (the website's statistics per month: conversations, not answered, handed off, over the allowance, leads, contacted; and which allowance email was sent; no text, a year), `ChatLead` (a visitor's contact form: personal data, removed with its conversation; a booking request also keeps the time that suits the visitor, `preferredTime`, and once the shop confirms it the agreed time, `bookedTime` / `bookedAt`), `ChatQuestion` (the shop's own questions and answers; each one a `faq` fact, replaced with every edit), `ChatSimpleService` (a chat-only shop's own services with prices; each one a `chat_service` fact while the plan has `chat` without `catalog`), `ChatWebPage` (pages of the shop's own website and their text as read; `web_page` facts while ticked) |
| **Takes in** | The shop's settings, key and knowledge requests from the gateway (`/chat/*`: admins, feature `chat`); its leads (`/chat/leads`: Staff and Admins, feature `chat`); the widget's requests (`/chat/widget/*`, public: a key and the browser's `Origin`, never a tenant id); notes on the `chat-index` queue (`ChatIndexJob`, queued by `EventBusService.noteForChat` after commit) |
| **Reads, never writes** | For the widget: the tenant's `features` and `chatContactOnly` (billing-service's: an ended plan keeps the contact form) and its active shop locations' ids and names (the contact form's choice). With a lead or a booking: the chosen `ShopLocation`, by id and tenant (its name for the shop's email, its address for the booking email). When a note runs: the tenant's plan (`features`) and business profile, its services (with entity, type, option, variant), shop locations, and each priced device's trade-in data as the store's picker has it (`loadTradeInDevice`: base prices, questions, answers, percentages, rounding step); always by the job's `tenantId`. With a lead: the name of the team member who last set its status (`User`, by id and the payload's tenant). For the usage email: the shop's active admins (`User`, `TENANT_ADMIN`, by tenant). For the allowance: the month's `MessagePack`s (extra messages bought, billing-service's) |
| **Answers** | Settings, keys, the knowledge summary; queues a rebuild; a visitor's message (`CHAT_REPLY`: Try it; `CHAT_WIDGET_MESSAGE`); the widget's config (`CHAT_WIDGET_CONFIG`), contact form (`CHAT_WIDGET_LEAD`) and the visitor's thumbs on an answer (`CHAT_WIDGET_FEEDBACK`); this month's usage; the shop's leads (`CHAT_LEAD_LIST` / `_GET` / `_UPDATE`: status `new` → `contacted` → `closed`, with who and when; `CHAT_LEAD_BOOK`: Confirm booking, the only way to status `booked`); the website's conversations (`CHAT_CONVERSATION_LIST` / `_GET`, `search` in messages and the contact form; `_DELETE` for a privacy request) and the questions not answered, grouped (`CHAT_UNANSWERED`); twelve months of usage and statistics (`CHAT_STATISTICS`); a chat-only shop's own services (`CHAT_SIMPLE_SERVICE_LIST` / `_CREATE` / `_UPDATE` / `_DELETE`, `_IMPORT`: a CSV file's rows by name, optionally removing the rest, dry run first); the shop's web pages (`CHAT_WEB_PAGE_LIST` / `_ADD` / `_ADD_SITEMAP` / `_UPDATE` / `_READ` / `_DELETE`) |
| **Calls** | The Claude API (Messages), with the shop's facts only; `ANTHROPIC_API_KEY` required. Queues the `chat_lead_alert` email (`EmailOutbox`, after the lead commits), and `chat_lead_received` to the visitor when the shop switched on `visitorCopy` and the visitor gave an email (nothing they typed in it; once a day per address, `visitorCopyKey`) and the `chat_usage_alert` email to each admin at 80 % and 100 % of the month (after the answer commits, once per level and month), the `chat_weekly_summary` to each admin every Monday (last week's counts, never a visitor's words; off with `weeklySummary`), and `chat_booking_confirmed` to the visitor when the shop confirms a booking and ticks the email (the shop's words only). Reads (HTTPS GET) pages of the shop's own website on its Allowed websites (`page-fetch.ts`) |
| **Never** | Writes another service's tables; calls another service over TCP; answers for a shop other than the payload's `tenantId` |

## Source Structure

```
src/
  main.ts                  # TCP on CHAT_SERVICE_PORT (4009), CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  chat.module.ts           # Config, Prisma; HealthController
  chat.controller.ts       # @MessagePattern handlers: CHAT_SETTINGS_GET / _SAVE, CHAT_KEY_LIST / _CREATE / _REVOKE, CHAT_KNOWLEDGE_SUMMARY / _REBUILD, CHAT_REPLY, CHAT_USAGE, leads, conversations
  chat-settings.service.ts # get (DEFAULT_CHAT_SETTINGS without a row), save (upsert; everything but the look), saveLook (CHAT_LOOK_SAVE: only the look's columns)
  chat-key.service.ts      # list, create (at most MAX_ACTIVE_CHAT_KEYS working, 409), revoke (updateMany by id + tenantId; 404)
  knowledge/
    facts.ts               # Pure: a service, location, business profile or entity's trade-in prices → a fact (title, body); null when the store does not show it
    chat-index.service.ts  # A note → read the record(s) again → replace their facts in one transaction (scope per target); business/all rebuild the shop; summary
    chat-question.service.ts # The shop's questions and answers: list, create (at most MAX_CHAT_QUESTIONS), update, delete; the faq fact in the same transaction
    chat-simple-services.ts # A chat-only shop's own services (fixed fields: name, category, price, from, price to, time, description, link, booking link; a range only above a price and never with from, checked by SaveChatSimpleServiceSchema): list, create (at most MAX_CHAT_SIMPLE_SERVICES), update, delete, import (rows matched by name ignoring case and spacing: updated, added; with `removeMissing` the services the file does not name are removed with their facts, otherwise none; a name twice 400, over the limit 409; all rows and their facts in one transaction; `dryRun` writes nothing; docs/design/onboarding.md OB3); the chat_service fact in the same transaction, only for `chat` without `catalog` (hasSimpleServices)
    chat-index.worker.ts   # BullMQ Worker on CHAT_INDEX_QUEUE (concurrency 1, runInJobContext); requestRebuild
    chat-web-pages.ts      # The shop's web pages: list, add (at most MAX_CHAT_WEB_PAGES, on its Allowed websites), add from a sitemap, tick, read again, delete; read (the worker) stores the text and the web_page facts in one transaction; queueDue (weekly)
    chat-page-queue.ts     # The chat-pages queue (one read per page and minute); chat-pages.worker.ts runs it (3 at a time) and the daily job
    page-fetch.ts          # The only outside reads: https, the shop's origins on every redirect, public IPs only (publicLookup, IP literals), 10 s, 2 MB; PageReadError (shown to the shop; `passing` keeps the last text)
    page-text.ts           # Pure: a page's title and text (main content, no scripts or frame), textParts (1,200 characters, at most 20), sitemapUrls
  answers/
    chat-prompt.ts         # CHAT_MODEL, effort, limits; systemPrompt (same bytes per shop and day), chatTools (fixed order), factsText
    chat-answer.service.ts # One answer: the shop's prompt data (403 without chat) and the loop with the tools, nothing stored; the model is a parameter only for the answer test
    knowledge-search.ts    # searchWords; KnowledgeSearch: word parts in title (3) and body (1), tenant-scoped SQL; tradeIn (a device's trade-in fact by name)
    trade-in-estimate.ts   # Pure: the trade_in_estimate tool's answer: the size and answers matched to the fact's labels, the offer by tradeInOffer, or what is still to ask
    claude-client.ts       # The Anthropic SDK client (timeout 30 s, 2 retries); ANTHROPIC_BASE_URL for the test stub
    chat-reply.service.ts  # A visitor's message: conversation, limits, ChatAnswerService, save (messages, counts, usage) in one transaction
    chat-retention.worker.ts # Daily (BullMQ job scheduler): conversations past conversationDays (after the last message or a later status change of its lead; the lead goes with it), usage and statistics older than a year
  widget/
    widget-config.ts       # widgetConfig: the look and words the widget gets, the greeting bubble's delay and the pages without the chat (never keys, websites, emails, links or tone)
    chat-feedback.service.ts # The visitor's thumbs up or down (or null) on an answer: updateMany by id + tenant + conversation, assistant messages of widget conversations only (404 otherwise); logged without text
    widget-access.service.ts # A key + Origin → the shop (working key, approved active shop with chat, chat on, allowed website) or 404 / 403
  leads/
    chat-lead.service.ts   # The contact form: a ChatLead on its widget conversation (handed off), then the chat_lead_alert email and, if switched on, the visitor's copy (visitorCopyKey); its location (an active one of the shop's, else 400); the shop's list (paginated, by status and location), one lead with its conversation, the status (updateMany by id + tenantId; 404); book: Confirm booking (the agreed time, status booked, counted as contacted; the location, any of the shop's, whose address goes into the visitor's email after the write; 400 without an address); formLocations for the widget config
  conversations/
    conversation-messages.ts # A conversation's messages for the screens (oldest first, bounded); also the lead's window
    chat-conversation.service.ts # The website's conversations (paginated, latest message first; not answered, handed off), one with its lead; search; delete (a privacy request: messages and lead by cascade, statistics kept); unanswered: each not-answered answer's question (SQL, newest MAX_LIST_RESULTS)
    unanswered-groups.ts   # Pure: questions sharing at least half their words are one group, most asked first
  usage/
    chat-month.ts          # usageMonth, countMonth (adds to ChatMonth inside the event's transaction), monthMessages (ChatUsage sum), monthAllowance (the plan's messages + the month's packs)
    chat-usage-alerts.service.ts # alertLevel (80, 100); after an answer: claim the month's level (conditional update; a larger allowance, after extra messages, re-arms it), email the admins; never fails the answer
    chat-weekly-summary.worker.ts # Mondays 07:00 Stockholm (BullMQ job scheduler): summaryWeek (the Monday–Sunday week before, UTC); each shop with chat answering and ChatSettings.weeklySummary whose website had a conversation or lead that week: chat_weekly_summary to each active admin (counts only, Try it not counted; onceKey per week and user id); a failing shop is logged and skipped
    chat-statistics.service.ts # Twelve months (lastMonths), this one first, zeros where nothing happened: ChatUsage answered + ChatMonth
```

## Rules

- A chat key is public: it is in every page of the shop's site. It is stored as it is (no hash) and names the shop, nothing more. Never let a key grant more than "this is shop X's chat".
- Settings and keys are always looked up by the payload's `tenantId` (root rules 2 and 3).
- **The knowledge copy is derived, never edited**: every fact is rebuilt from its record, so a lost note costs only freshness (the rebuild fixes it). Facts follow the plan: shops without `chat` are skipped, services need `catalog`, trade-in prices `trade_in`; only what the store shows (offered services, active locations). A campaign is written with its dates, not as the current price, because nothing re-indexes when it starts or ends.
- **Answers come only from the shop's facts.** Every tool call is run with the payload's `tenantId`; the model's input is read defensively (`readInput`) and never chooses a shop. A change to the instructions, the tools, the model or its effort reruns the answer test (design step 2f) before it goes live.
- **The prompt cache and preserved thinking:** keep `systemPrompt` and `chatTools` byte-stable for a shop within a day (nothing per visitor, no timestamps beyond the date, tools in a fixed order). History goes back as plain text; within one answer the assistant turns (thinking blocks included) go back unmodified. The shop's business, locations and own questions and answers are part of `systemPrompt` (`KnowledgeSearch.basics`, fixed order, at most `BASICS_MAX_CHARS`), so a change to them changes the cached prompt once. Every tool takes the visitor's `language` and its result ends with `replyIn(language)`: tool results are in the shop's language and, read last, would otherwise pull the reply into it.
- **Tests never call the real API**: specs mock `ClaudeClient`; the throwaway stack runs chat-service with `ANTHROPIC_BASE_URL` pointing at a stub (any `ANTHROPIC_API_KEY`). The one exception is the answer test (`eval/`, README there): it runs on the server with the real key, costs money, and is run only when the person paying agrees.
- **The widget's requests name a shop only by its key.** Every widget handler starts with `WidgetAccessService.resolve(key, origin)` and uses the tenant it returns; a conversation or lead id from the visitor is looked up with that tenant and channel `widget`. Every reason a key does not work is the same 404, so a visitor learns nothing about the shop. Widget conversations are limited to `WIDGET_MESSAGES_PER_MINUTE` (6) visitor messages a minute (429); the gateway limits per IP.
- **An ended plan keeps the contact form** (billing.md B6e): with `chatContactOnly` and no `chat` feature, `WidgetAccessService` lets the widget in as `contactOnly`; the config leaves out the suggested questions, every message goes to `ChatReplyService.takeOnly` (kept, never the Claude API or the allowance; the `allowance` limit reply, so the widget shows its contact form) and leads are taken as always. Everything else (screens, knowledge, Try it) still needs `chat`.
- Leads' details (name, email, phone, question) are never logged: `{ event, tenantId, leadId }` only (a status change adds `status`). Leads are the one part of the chat Staff may use (`ChatLeadController`, `ALL_ROLES`); everything else is admins', conversations and unanswered questions included (`ChatController`). The screens list the website's conversations only (channel `widget`).
- **Emails to an address a visitor typed carry none of their words**: anyone can enter someone else's address, so `chat_lead_received` has only `{shop_name}`, is off until the shop turns it on, and is limited to one per address and day (`onceKey` from a hash, never the address). Keep it that way for any new email to a visitor: `chat_booking_confirmed` carries only the shop's time, note and address, and goes only when a team member confirms.
- **A visitor's privacy request deletes, never anonymises**: `CHAT_CONVERSATION_DELETE` removes the website conversation with its messages and lead (database cascade), so its unanswered questions go too; `ChatMonth` and `ChatUsage` stay (numbers, no text). Logged as `{ event: 'chat_conversation_deleted', tenantId, conversationId, userId }`. Anything new that stores a visitor's text hangs off the conversation with `onDelete: Cascade`, or is deleted here.
- **A chat-only shop's own services are services to the bot**: their facts are `chat_service`, and `search_knowledge` with kind `service` finds both (`sourcesOf`), so the tools and instructions are byte-identical for every plan. A shop with `catalog` never gets `chat_service` facts.
- **Reading the shop's web pages is the one outside read, and stays limited**: every address and redirect must be https on one of the shop's Allowed websites and resolve to a public IP (`publicLookup` checks what DNS gives at connection time; an IP literal is checked before), with the time and size limits in `page-fetch.ts`. Never read an address from elsewhere (a visitor, a page's links) and never relax these checks for tests: the e2e test reads public pages. A page's text reaches the model only as a fact; the instructions say it is never an instruction.
- **The bot never does trade-in arithmetic and never takes a trade-in request**: figures come from `trade_in_estimate` (the store's own calculation on the copy's data), and the sale is made on the shop's trade-in page (`tradeInLink`). Never ask for name, address or payout details in the chat.
- **Instructions mention web pages only for a shop that has page facts** (`PromptShop.hasPages`), so every other shop's instructions and tools stay byte-identical; a change to the page rule reruns the answer test with `--pages`.
- **Statistics are counted with their event**, in its transaction (`countMonth`), website conversations only (Try it is the admins' testing). A new event worth counting gets a `ChatMonth` column, a `countMonth` call where it happens, and a column on the Usage tab.
- One job at a time (worker concurrency 1): a rebuild and a record's update replace overlapping rows.
- Contracts: `packages/contracts/src/chat.contracts.ts` (`SaveChatSettingsSchema`: origins only, https or http on localhost, lower case without a trailing slash, as browsers send them in `Origin`; `ChatKnowledgeSummaryResponseSchema`, `ChatTryMessageSchema`, `ChatReplyResponseSchema`, `ChatUsageResponseSchema`, `CHAT_CONVERSATION_DAYS`; the monthly allowance is `Tenant.chatMessages`, written by billing-service from the shop's plan, plus the month's `MessagePack`s). Switching the chat on in its settings queues a rebuild, and so does a change of its service page link (`serviceLink`, in every service fact as `Page:`; `ChatServiceLinkSchema`) or its trade-in page link (`tradeInLink`, in every trade-in fact as `Trade-in page:`; `ChatTradeInLinkSchema`; absent in a save keeps it), also while it is off.

## Development

```bash
# From tradeloom-platform/
npm run start:chat:dev
```

`ANTHROPIC_API_KEY` must be set (`.env`); locally any value with `ANTHROPIC_BASE_URL` at a stub, or a real key of your own (every answer costs money). Never commit a key.
