# @tradeloom/mcp-server: the content agent's connector

An MCP server that lets Claude read a shop's pages in Tradeloom and draft changes to them. Two ways to run it:

- **Hosted** (claude.ai, Claude on the phone, desktop, Claude Code): the server runs it at `https://<domain>/mcp`; you sign in to Tradeloom and approve, no token to copy. See *Hosted connector* below.
- **Local** (stdio, for development): it runs on your computer and talks to the Tradeloom API with a personal access token. See *Setup*. Design: [docs/design/content-agent.md](../../docs/design/content-agent.md).

It never changes anything itself: drafts wait in a change set until an admin approves it in Tradeloom → Drafts.

## Hosted connector

In Claude: Settings → Connectors → Add custom connector, URL `https://tradeloom.srv1136771.hstgr.cloud/mcp` (Claude Code: `claude mcp add --transport http tradeloom https://<domain>/mcp`). Claude opens Tradeloom's consent page (`/connect-claude`): sign in, choose whether Claude may draft, Allow. Every person in the shop (Admin or Staff) connects with their own login; Claude acts as that person.

- The connection is listed in Settings → API tokens as "Claude: <app>"; revoking it there ends it at once. Removing a team member ends theirs. Unused for 30 days, it ends by itself.
- Access tokens last an hour and are renewed by Claude with the refresh token (both rotate).
- How it works: `src/hosted/` is an Express app with the SDK's OAuth router (`mcpAuthRouter`, metadata, registration, authorize, token, revoke) and a stateless Streamable HTTP endpoint at `/mcp`. `TradeloomOAuthProvider` stores nothing: registrations, codes and tokens are kept by auth-service behind the gateway's `/oauth/*` routes. Every client is public (no secret, PKCE). Each `/mcp` request builds the server with the caller's token, so the tools and their API calls are the same as in stdio mode.
- A personal access token works on `/mcp` too (`Authorization: Bearer tl_pat_…`).
- Deployed by `docker-compose.prod.yml` (service `mcp-server`, `packages/mcp-server/Dockerfile`); Caddy routes `/mcp`, `/authorize`, `/token`, `/register`, `/revoke` and `/.well-known/oauth-*` to it. Settings: `TRADELOOM_API_URL` (the gateway inside the network), `MCP_PUBLIC_URL` (the address Claude reaches), `TRADELOOM_APP_URL` (the consent page), `PORT` (4011), `TRUST_PROXY` (1 behind Caddy).

## Setup

1. In Tradeloom, Settings → API tokens (admins): create a token with `content:read` (reading only), plus what it may draft: `pages:draft`, `services:draft`, `prices:draft` (prices and campaigns; needs `services:draft`). Copy it; it is shown once.
2. Build the connector: `npm run build -w @tradeloom/mcp-server` (from the repo root; writes `packages/mcp-server/dist/index.mjs`). Build it again after every pull that changes `packages/mcp-server` or `packages/contracts`, then reconnect (`/mcp` in Claude Code): deploying the server updates only the hosted connector, and a stale `dist/` lacks the new tool fields (Claude then reports the field as missing).
3. Add it to Claude with the gateway address and the token:

   **Claude Code**
   ```bash
   claude mcp add tradeloom \
     -e TRADELOOM_API_URL=http://localhost:4000/api \
     -e TRADELOOM_API_TOKEN=tl_pat_… \
     -- node /path/to/tradeloom/packages/mcp-server/dist/index.mjs
   ```

   **Claude desktop** (Settings → Developer → Edit config, `claude_desktop_config.json`)
   ```json
   {
     "mcpServers": {
       "tradeloom": {
         "command": "/full/path/to/node",
         "args": ["/path/to/tradeloom/packages/mcp-server/dist/index.mjs"],
         "env": {
           "TRADELOOM_API_URL": "http://localhost:4000/api",
           "TRADELOOM_API_TOKEN": "tl_pat_…"
         }
       }
     }
   }
   ```
   Claude desktop does not read your shell's PATH: give node's full path (`which node`, Node 22.12 or newer).

The token stays in that local configuration; never put it in the repo. Revoke it in Settings → API tokens when it is no longer used, or if it may have leaked.

## Tools

| Tool | Does | API |
|---|---|---|
| `get_guidelines` | the shop's content guidelines and SEO length limits | `GET /business-profile/content-guidelines` |
| `list_page_groups_and_types` | page groups and types with their ids | `GET /node-groups`, `GET /node-types` |
| `find_pages` | search pages, or list a parent's, group's, type's or device's pages (filters combine with search) | `GET /nodes` |
| `get_page` | one page in full, its parent path, children in order, store sync state | `GET /nodes/:id`, `GET /nodes`, `GET /integrations/sync-resources` |
| `page_tree` | an indented tree in list order, names, ids and flags | `GET /nodes/tree` |
| `find_devices` | devices (entities) with the pages linked to them | `GET /entities`, `GET /nodes` |
| `store_product_counts` | active store products by tag and/or product type, up to 50 checks per call (4 at a time) | `GET /integrations/shopify/product-count` |
| `preview_menu` | what a menu sync would change (reads only) | `POST /integrations/shopify/menu-sync/preview` |
| `get_change_set` | a set's status and each draft's outcome | `GET /content-drafts/:id` |
| `draft_pages` | new pages | `POST /content-drafts` |
| `draft_page_updates` | changes to existing pages | same |
| `draft_reorder` | a list's new order | same |
| `draft_collection_rules` | product pages' collection rules, all of a task's in one call | same |
| `find_services` | services (e.g. repairs) by search, type, device, active, availability, with prices | `GET /services` |
| `get_service` | one service in full (texts, custom fields) | `GET /services/:id` |
| `list_service_types` | service types with options, shared texts, and the custom field definitions | `GET /service-templates`, `GET /custom-fields` |
| `get_service_change_set` | a service set's status and each draft's outcome | `GET /service-drafts/:id` |
| `draft_service_updates` | changes to existing services: SKU, price, starting price ("från"), campaign, availability, lead time, time, SEO, custom fields, active | `POST /service-drafts` |
| `draft_new_services` | new services (e.g. a device's repairs): entity, type, option, entity variant and their values; name and slug from the type's name pattern | `POST /service-drafts` |
| `list_entity_types_and_attributes` | entity types by id, attributes by key with their value labels | `GET /entity-types`, `GET /entity-attributes` |
| `draft_new_entities` | new entities (e.g. devices): name, slug, parent, type, image, alt text, attribute values by label (new labels created) | `POST /entity-drafts` |
| `draft_entity_updates` | an existing entity's image (a web address, copied to the shop's storage on approval), alt text and attribute values (per attribute named: exactly the labels given, `[]` removes; others kept); nothing else; stale when the entity or its values were edited since | `POST /entity-drafts` |
| `get_entity_change_set` | an entity set's outcome, with each created entity's id for the second round | `GET /entity-drafts/:id` |
| `get_trade_in_prices` | devices' trade-in base prices per storage size (one device, or all priced ones) | `GET /trade-in/prices` |
| `draft_trade_in_prices` | a device's whole new trade-in price list, sizes by label (needs `tradein:draft`) | `GET /entity-attributes`, `POST /trade-in-drafts` |
| `get_trade_in_page_templates` | the trade-in pages' templates (description, SEO title and description) and shared FAQ, with the placeholders | `GET /trade-in/page-templates` |
| `get_trade_in_page` | a device's own trade-in texts and its page as the store gets it | `GET /trade-in/pages/:entityId` |
| `draft_trade_in_page_texts` | devices' own trade-in page texts; only the fields given change, empty = the template applies (needs `tradein:draft`) | `POST /trade-in-drafts` |
| `draft_trade_in_page_templates` | the trade-in page templates and the shared FAQ (whole list); only the fields given change (needs `tradein:draft`) | `POST /trade-in-drafts` |
| `get_trade_in_change_set` | a trade-in set's outcome, prices or texts old → new | `GET /trade-in-drafts/:id` |
| `draft_service_type_update` | a service type's description, FAQ, SEO templates, warranty, time, custom fields | same |
| `draft_service_option_update` | an option's description, warranty, time | same |
| `list_chat_questions` | the chatbot's own questions and answers (admins) | `GET /chat/questions` |
| `chat_unanswered_questions` | what visitors asked that the bot could not answer, grouped, words only (admins) | `GET /chat/unanswered` |
| `list_chat_services` | a chat-only shop's own services with prices (admins; only without `catalog`) | `GET /chat/services` |
| `draft_chat_questions` | new, changed and removed questions and answers (needs `chat:draft`) | `POST /chat-drafts` |
| `draft_chat_services` | new, changed and removed services, each whole (needs `chat:draft`; only without `catalog`) | `POST /chat-drafts` |
| `list_chat_web_pages` | the shop's web pages the chatbot reads: address, title, ticked, read or failed (admins) | `GET /chat/pages` |
| `draft_chat_web_pages` | pages to add (on the Allowed websites), tick, untick or remove (needs `chat:draft`) | `POST /chat-drafts` |
| `get_chat_change_set` | a chat set's outcome, fields now → drafted | `GET /chat-drafts/:id` |

**Tools by plan** (docs/design/content-agent.md 4b): the connector offers only the parts of Tradeloom the shop's plan has. Page, device and service tools need `catalog` (`get_page` shows the store state only with `store_sync`), `store_product_counts` and `preview_menu` `store_sync`, the trade-in tools `trade_in`, the chat tools `chat`; `get_guidelines` is in every plan. The plan comes from `GET /oauth/token-info` (`features`): the hosted connector reads it with every request, the stdio connector once at start (a failed lookup offers every tool). The instructions are built for the plan too (`instructionsFor`).

The first draft call of a task starts a change set (title and summary) and returns its `changeSetId`; later calls pass it, so one task is one set to review. Page, service, entity, trade-in and chat drafts are separate sets (each kept by the service that owns the records): a task touching several makes one of each. A new entity's pages and services are drafted after its set is approved (`get_entity_change_set` gives the new ids). `find_devices` shows each device's attribute values. Service drafts create services (`draft_new_services`) but never delete or rename one; prices change in the store when an admin approves. The server's instructions (`src/instructions.ts`) hold only what applies to every shop with that plan; each shop's rules are its content guidelines.

## Development

```bash
npm run build -w @tradeloom/mcp-server      # esbuild bundles → dist/index.mjs (stdio) and dist/http.mjs (hosted); contracts bundled from source
npm run test -w @tradeloom/mcp-server       # Vitest: a real MCP client over an in-memory transport and over HTTP (hosted app), API faked at fetch
npm run typecheck -w @tradeloom/mcp-server
```

- Tool inputs reuse the `@tradeloom/contracts` request schemas; every API answer is parsed with its response schema (`TradeloomApi`), so a changed shape fails loudly.
- API errors come back as tool errors the agent can act on (`400: <what to fix>`; 5xx with `ref <correlation id>`).
- stdout carries the protocol in stdio mode: log to stderr only, and never the token.
- A new tool needs a gateway route open to tokens (`@ApiTokenScopes`, see `tradeloom-platform/apps/api-gateway/CLAUDE.md`): reads take `content:read`, drafting the scope of what it drafts (`pages:draft`, `entities:draft`, `services:draft`, `tradein:draft`, `chat:draft`; price fields `prices:draft`). The server offers only the tools of the shop's plan and, of those, the draft tools a connection's scopes allow (`createServer(api, { scopes, features })`); a new tool goes under the feature its route needs, and `draft_service_updates` and `draft_new_services` without price fields when it lacks `prices:draft`. Never add tools that write, delete, sync or approve.
