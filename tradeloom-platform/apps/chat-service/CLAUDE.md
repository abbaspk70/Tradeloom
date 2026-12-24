# Chat Service — CLAUDE.md

## Overview

The shop's chatbot on its own website (docs/design/chatbot.md). Being built in parts; built so far (2026-12-24): the shop's chat settings, its public chat keys and the copy of its knowledge. Still to come (design note, step 2): search, answering with the Claude API, the widget's public routes and limits.

## Port

```
4009 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | `ChatSettings` (one row per shop; defaults until the first save), `ChatKey` (public keys `tl_chat_…`), `ChatKnowledge` (the copy of what the bot may say: one fact per record) |
| **Takes in** | The shop's settings, key and knowledge requests from the gateway (`/chat/*`: admins, feature `chat`); notes on the `chat-index` queue (`ChatIndexJob`, queued by `EventBusService.noteForChat` after commit) |
| **Reads, never writes** | When a note runs: the tenant's plan (`features`) and business profile, its services (with entity, type, option, variant), shop locations, and entities' trade-in base prices; always by the job's `tenantId` |
| **Answers** | Settings, keys, the knowledge summary; queues a rebuild |
| **Never** | Writes another service's tables; calls another service over TCP; answers for a shop other than the payload's `tenantId` |

## Source Structure

```
src/
  main.ts                  # TCP on CHAT_SERVICE_PORT (4009), CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  chat.module.ts           # Config, Prisma; HealthController
  chat.controller.ts       # @MessagePattern handlers: CHAT_SETTINGS_GET / _SAVE, CHAT_KEY_LIST / _CREATE / _REVOKE, CHAT_KNOWLEDGE_SUMMARY / _REBUILD
  chat-settings.service.ts # get (DEFAULT_CHAT_SETTINGS without a row), save (upsert; the whole settings)
  chat-key.service.ts      # list, create (at most MAX_ACTIVE_CHAT_KEYS working, 409), revoke (updateMany by id + tenantId; 404)
  knowledge/
    facts.ts               # Pure: a service, location, business profile or entity's trade-in prices → a fact (title, body); null when the store does not show it
    chat-index.service.ts  # A note → read the record(s) again → replace their facts in one transaction (scope per target); business/all rebuild the shop; summary
    chat-index.worker.ts   # BullMQ Worker on CHAT_INDEX_QUEUE (concurrency 1, runInJobContext); requestRebuild
```

## Rules

- A chat key is public: it is in every page of the shop's site. It is stored as it is (no hash) and names the shop, nothing more. Never let a key grant more than "this is shop X's chat".
- Settings and keys are always looked up by the payload's `tenantId` (root rules 2 and 3).
- **The knowledge copy is derived, never edited**: every fact is rebuilt from its record, so a lost note costs only freshness (the rebuild fixes it). Facts follow the plan: shops without `chat` are skipped, services need `catalog`, trade-in prices `trade_in`; only what the store shows (offered services, active locations). A campaign is written with its dates, not as the current price, because nothing re-indexes when it starts or ends.
- One job at a time (worker concurrency 1): a rebuild and a record's update replace overlapping rows.
- Contracts: `packages/contracts/src/chat.contracts.ts` (`SaveChatSettingsSchema`: origins only, https or http on localhost, lower case without a trailing slash, as browsers send them in `Origin`; `ChatKnowledgeSummaryResponseSchema`). Switching the chat on in its settings queues a rebuild.

## Development

```bash
# From tradeloom-platform/
npm run start:chat:dev
```
