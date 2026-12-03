# @tradeloom/mcp-server: the content agent's connector

An MCP server that lets Claude (Claude Code or Claude desktop) read a shop's pages in Tradeloom and draft changes to them. It runs on your computer and talks to the Tradeloom API with a personal access token. Design: [docs/design/content-agent.md](../../docs/design/content-agent.md).

It never changes anything itself: drafts wait in a change set until an admin approves it in Tradeloom → Drafts.

## Setup

1. In Tradeloom, Settings → API tokens (admins): create a token with `content:read` (reading only) or `content:read` + `content:draft` (drafting too). Copy it; it is shown once.
2. Build the connector: `npm run build -w @tradeloom/mcp-server` (from the repo root; writes `packages/mcp-server/dist/index.mjs`).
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
| `find_pages` | search pages, or list a parent's, group's, type's or device's pages | `GET /nodes` |
| `get_page` | one page in full, its parent path, children in order, store sync state | `GET /nodes/:id`, `GET /nodes`, `GET /integrations/sync-resources` |
| `page_tree` | an indented tree in list order, names, ids and flags | `GET /nodes/tree` |
| `find_devices` | devices (entities) with the pages linked to them | `GET /entities`, `GET /nodes` |
| `store_product_count` | active store products by tag and/or product type | `GET /integrations/shopify/product-count` |
| `preview_menu` | what a menu sync would change (reads only) | `POST /integrations/shopify/menu-sync/preview` |
| `get_change_set` | a set's status and each draft's outcome | `GET /content-drafts/:id` |
| `draft_pages` | new pages | `POST /content-drafts` |
| `draft_page_updates` | changes to existing pages | same |
| `draft_reorder` | a list's new order | same |
| `draft_collection_rule` | a product page's collection rule | same |

The first draft call of a task starts a change set (title and summary) and returns its `changeSetId`; later calls pass it, so one task is one set to review. The server's instructions (`src/instructions.ts`) hold only what applies to every shop; each shop's rules are its content guidelines.

## Development

```bash
npm run build -w @tradeloom/mcp-server      # esbuild bundle → dist/index.mjs (contracts bundled from source)
npm run test -w @tradeloom/mcp-server       # Vitest: a real MCP client over an in-memory transport, API faked at fetch
npm run typecheck -w @tradeloom/mcp-server
```

- Tool inputs reuse the `@tradeloom/contracts` request schemas; every API answer is parsed with its response schema (`TradeloomApi`), so a changed shape fails loudly.
- API errors come back as tool errors the agent can act on (`400: <what to fix>`; 5xx with `ref <correlation id>`).
- stdout carries the protocol: log to stderr only, and never the token.
- A new tool needs a gateway route open to tokens (`@ApiTokenScopes`, see `tradeloom-platform/apps/api-gateway/CLAUDE.md`): reads take `content:read`, drafting `content:draft`. Never add tools that write, delete, sync or approve.
