# Chat Service — CLAUDE.md

## Overview

The shop's chatbot on its own website (docs/design/chatbot.md). Being built in parts; built so far (2026-12-24): the shop's chat settings and its public chat keys. Still to come (design note, step 2): the copy of the shop's knowledge (`chat-index` queue), answering with the Claude API, the widget's public routes and limits.

## Port

```
4009 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | `ChatSettings` (one row per shop; defaults until the first save), `ChatKey` (public keys `tl_chat_…`) |
| **Takes in** | The shop's settings and key requests from the gateway (`/chat/*`: admins, feature `chat`) |
| **Reads** | Nothing of other domains yet |
| **Answers** | Settings, keys |
| **Never** | Writes another service's tables; calls another service over TCP; answers for a shop other than the payload's `tenantId` |

## Source Structure

```
src/
  main.ts                  # TCP on CHAT_SERVICE_PORT (4009), CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  chat.module.ts           # Config, Prisma; HealthController
  chat.controller.ts       # @MessagePattern handlers: CHAT_SETTINGS_GET / _SAVE, CHAT_KEY_LIST / _CREATE / _REVOKE
  chat-settings.service.ts # get (DEFAULT_CHAT_SETTINGS without a row), save (upsert; the whole settings)
  chat-key.service.ts      # list, create (at most MAX_ACTIVE_CHAT_KEYS working, 409), revoke (updateMany by id + tenantId; 404)
```

## Rules

- A chat key is public: it is in every page of the shop's site. It is stored as it is (no hash) and names the shop, nothing more. Never let a key grant more than "this is shop X's chat".
- Settings and keys are always looked up by the payload's `tenantId` (root rules 2 and 3).
- Contracts: `packages/contracts/src/chat.contracts.ts` (`SaveChatSettingsSchema`: origins only, https or http on localhost, lower case without a trailing slash, as browsers send them in `Origin`).

## Development

```bash
# From tradeloom-platform/
npm run start:chat:dev
```
