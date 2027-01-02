# CLAUDE.md

## Project Overview

**Tradeloom** — a multi-tenant SaaS platform, built as an npm workspaces monorepo with a NestJS microservices backend (`tradeloom-platform/`), a Next.js frontend (`tradeloom-frontend/`) and shared Zod contracts (`packages/contracts`). The platform manages hierarchical entities, content nodes, services, and external e-commerce integrations (Shopify, WooCommerce).

## Tech Stack

- **Backend**: NestJS 12 (`@nestjs/*` pinned to exact versions; `@nestjs/core` is ESM-only and the CommonJS bundles load it through Node's `require(esm)`, so Node ≥ 22.12; the webpack helpers `webpack-node-externals`, `tsconfig-paths-webpack-plugin` and `fork-ts-checker-webpack-plugin` are our own dev dependencies since CLI 12; `@nestjs/schematics` stays on 11, as 12 needs TypeScript 6), TypeScript 5.7, Prisma 7 (PostgreSQL), BullMQ (Redis), Cloudinary
- **Frontend**: Next.js 16, React 19, Tailwind CSS 4, TypeScript 5
- **Infrastructure**: Docker Compose, one shared multi-stage Dockerfile for the backend (`--build-arg APP=<service>`) and `tradeloom-frontend/Dockerfile` (Next.js standalone), build context = repo root; on a server `docker-compose.prod.yml` is added on top (see Common Commands) and runs the images GitHub Actions builds (`.github/workflows/images.yml`, `docker-bake.hcl`, `ghcr.io/abbaspk70/tradeloom`)
- **Monorepo**: npm workspaces (`packages/*`, `tradeloom-platform`, `tradeloom-frontend`, `tradeloom-website`); `packages/mcp-server` is bundled with esbuild (`@modelcontextprotocol/sdk` 1.32); the backend webpack config (`tradeloom-platform/webpack.config.js`) keeps hoisted packages external and bundles `@tradeloom/*` from source

## Repository Structure

```
package.json             # npm workspaces root (one package-lock.json); npm run dev starts infra + all services + frontend
.dockerignore            # Docker build context is the repo root
packages/
  contracts/             # @tradeloom/contracts: Zod request schemas + z.infer types, used by backend and frontend
  brand/                 # @tradeloom/brand: the product's name (BRAND_NAME), read by the dashboard, the website and the emails (docs/design/dashboard-redesign.md → Product values), and the theme (theme.css: light and dark colours, font, corners; docs/design/ui-rules.md)
  mcp-server/            # @tradeloom/mcp-server: the content agent's MCP connector: stdio (personal access token) and hosted at /mcp (OAuth sign-in, src/hosted/); offers the tools and instructions of the shop's plan (content-agent.md 4b); see its README
tradeloom-platform/           # Backend monorepo
  apps/
    api-gateway/         # Port 4000 — only HTTP entry point; JWT + tenant guards; TCP clients to all services
    tenant-service/      # Port 4001 — tenant/org management; the operator's retention periods and deleting rejected signups and ended shops by them (docs/design/personal-data.md); deleting demo shops (the operator's Delete, and 30 days after they were made unless handed over); Tradeloom's own company details (public GET /company)
    auth-service/        # Port 4002 — JWT issue/validate, refresh tokens, password resets, email confirmation, team members and invitations, signup approval and shop plans, demo shops (docs/design/go-to-market.md → M3: made from a prospect's website, handed over by invitation; M3b: a demo's public page from an emailed link, `/prova`, in chat-service)
    entity-service/      # Port 4003 — entities, attributes, variants, hierarchies
    node-service/        # Port 4004 — content nodes, SEO, hierarchical content
    image-service/       # Port 4005 — Cloudinary image management, image-upload queue
    service-service/     # Port 4006 — service templates and instances
    integration-service/ # Port 4007 — external platform sync, collection rules (feature folders)
    notification-service/ # Port 4008 — sends the emails other services queue (email queue, EmailMessage log, SMTP)
    billing-service/     # Port 4012 — plans, prices, each shop's subscription and the features and chat allowance its plan gives (docs/design/billing.md; B3: Stripe in test mode, payments off on the server until B7; B4: trials while payments are on, the grace days, the billing emails, an hourly clock; B5: extra chat messages; B6a–e: a shop's own deal, price and Free, payments and the owner's Billing screen, moving shops off an earlier price with notice (Billing settings, 30 days), refunds, an ended shop's contact form)
    chat-service/        # Port 4009 — the shop's chatbot on its own website (docs/design/chatbot.md; being built: settings, chat keys, the knowledge copy, answers, the widget, the Chat screens, Leads, conversations (search, delete on a visitor's request), unanswered questions, usage (statistics, the 80 % and 100 % emails, a weekly summary to the admins) and the visitor's copy of the contact form (step 3 complete); step 4 (chat-only shops) being built: a chat-only shop's own services (4a), the shop's web pages (4b: the only outside reads, limited to its Allowed websites and public addresses), signup with a plan and the dashboard's chat checklist (4c); step 5a: the trade-in estimate in the chat (the sale stays on the store's trade-in page); 5b: booking requests as leads with a time that suits the visitor (never a booking); 5c: the shop confirms one (status booked, the visitor's confirmation email), a booking link per chat-only service, and a lead's location for a shop with several (the form's choice, the Leads filter, the booking email's address); § 11: product questions searched live in the shop's own online store (Shopify, WooCommerce; off until the shop switches it on); L6: a chat-only shop's price list read from a link every night (a CSV file or a published Google Sheet, applied as Import CSV); the widget script is `tradeloom-frontend/public/chat-widget.js`)
  libs/shared/           # @app/shared: interfaces, constants, events, Prisma, utils; re-exports @tradeloom/contracts
  prisma/                # Schema and migrations
  scripts/data-fixes/    # One-off SQL data fixes

tradeloom-website/            # The public website (draft; a review copy at /preview on the server, noindex, image `website`): home and /priser in Swedish, prices from GET /plans (hourly), signup links into the app; dev port 4013 (docs/design/go-to-market.md → M1)

tradeloom-frontend/           # Next.js frontend — port 4010
  src/app/               # App Router — (auth) and (dashboard) route groups
  src/components/        # Feature-based component folders + ui/
  src/contexts/          # AuthContext
  src/lib/api/           # One API module per feature, re-exported from @/lib/api
  src/types/             # Response types; request types are z.input<> of @tradeloom/contracts schemas
```

## Live data vs the local copy

The shop's real data lives on the production server (https://tradeloom.srv1136771.hstgr.cloud, see [docs/deploy.md](docs/deploy.md)), the only Tradeloom syncing to the live store. The local Docker database (`tradeloom-postgres-dev`) is a development copy that may be out of date and has its store connection switched off.

- Questions about the shop's data (how many devices, which pages, what a page says, sync state) are answered with the `tradeloom` MCP tools, which read the server. Never answer them from the local database, the local API or local files.
- If the `tradeloom` tools are not available in the chat, say so (the connector is set up per README in `packages/mcp-server`; check with `/mcp`) instead of falling back to the local copy.
- The local database is for development and testing only: reading it to build or debug code is fine, but say that it is the local copy whenever its numbers are shown.

This project runs alongside `pim-project` on the same machine. Its ports are deliberately offset (4000–4010, Postgres 5433/5434, Redis 6380/6381) — never move them back to 3000–3005, 5432 or 6379.

## Common Commands

### Root (`/`)

```bash
npm install                    # Installs every workspace (never run npm install inside a workspace folder)
npm run dev                    # Dev Postgres/Redis containers + all 11 services + frontend (`notification-service` needs the mail catcher: `docker compose -f tradeloom-platform/docker-compose.dev.yml up -d mailpit`)
npm run dev:api | dev:web      # Backend only / frontend only
npm run dev:site               # The public website draft on 127.0.0.1:4013 (prices from the live GET /plans)
npm run infra:up | infra:down  # Dev containers only
npm run test | build | lint    # Across workspaces (test: backend Jest, frontend Vitest, connector Vitest)
npm run test:screens -w tradeloom-frontend   # The frontend's screen tests (Playwright + axe; docs/design/ui-rules.md → 12)
npm run contracts:generate     # Regenerate packages/contracts/src/records.generated.ts after schema.prisma changes
npm run build -w @tradeloom/mcp-server   # Bundle the content agent's connector (dist/index.mjs stdio, dist/http.mjs hosted)
npm install <pkg> -w tradeloom-platform   # Add a dependency to one workspace
```

### Backend (`tradeloom-platform/`)

```bash
npm run start:all              # Start all services concurrently (dev/watch)
npm run start:gateway:dev      # Start individual service in watch mode
npm run build:all              # Build all services
npm run test                   # Jest unit tests (*.spec.ts next to the code)
npm run lint                   # ESLint WITH auto-fix — reformats every file; see Known Debt
npm run format                 # Prettier
npm run prisma:migrate         # Run database migrations
npm run db:push                # Push schema without a migration — throwaway DBs only (causes drift)
npm run prisma:studio          # Open Prisma Studio GUI
npm run docker:dev             # Dev compose (DB + Redis)
npm run docker:up              # Full stack: DB, Redis, migrations, all 11 services (gateway on 4000; needs JWT_SECRET and the SMTP_* values)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
                               # Server (images from ghcr.io, built by GitHub Actions; deploy/update.sh pulls the commit's and names them <image>-deployed, TRADELOOM_TAG in .env): + frontend, connector and Caddy (deploy/Caddyfile: HTTPS for APP_DOMAIN, /api/* → gateway,
                               # /mcp and the OAuth paths → mcp-server, /preview → the website's review copy (noindex), the rest → frontend, one origin); no published DB/Redis ports; every password required
                               # from .env (template .env.production.example); only 80/443 open.
                               # The live server, updates (deploy/update.sh), backups and restores: docs/deploy.md
```

### Frontend (`tradeloom-frontend/`)

```bash
npm run dev                    # Next.js dev server on 127.0.0.1:4010
npm run build                  # Production build
npm run lint                   # ESLint
npm run test                   # Vitest (pure helpers)
```

## Service Topology

```
Browser (tradeloom-frontend :4010)
        │  HTTP  /api/*   Authorization: Bearer <JWT>   x-tenant-id (must equal JWT tenant)
        ▼
  ┌─────────────┐
  │ api-gateway │ :4000  JwtAuthGuard (validates via auth-service) + TenantGuard, @ZodBody/@ZodQuery
  └──────┬──────┘
         │  NestJS TCP  sendMessage(client, MESSAGE_PATTERNS.X, payload)   (request/response)
   ┌─────┼────────┬─────────┬──────────┬─────────┬──────────────┐
   ▼     ▼        ▼         ▼          ▼         ▼              ▼
 tenant auth   entity ──► image ◄── node     service      integration
 :4001  :4002  :4003  TCP :4005 TCP :4004     :4006          :4007
                 │          │         │          │              ▲
                 │          │ image-upload queue │              │
                 └──────────┴─────────┴──────────┘              │
                   BullMQ (Redis): sync-entity / sync-node / sync-service / sync-location
                   ───────────────────────────────────────────►  SyncProcessorService

   entity (trade-in), auth ── BullMQ `email` queue (EmailOutbox) ──►  notification :4008 ──► SMTP (Brevo)

   gateway /chat/* ──► chat :4009 (the shop's chatbot; docs/design/chatbot.md)
   gateway /plans, /owner/*, /billing/* ──► billing :4012 (plans, subscriptions) ──► Stripe API
   Stripe ── webhook POST /api/billing/stripe/webhook (raw body, signed) ──► gateway ──► billing :4012
   auth ── BullMQ `billing-events` (signed up, approved) ──► billing :4012
```

**Communication rules:**
- The gateway is the only HTTP surface. Services expose `@MessagePattern` handlers over TCP only and are never published to the host.
- Message pattern names live in `MESSAGE_PATTERNS` (`libs/shared/src/constants`). Never inline a pattern string.
- Every pattern's payload is declared once in `MessagePayloads` (`libs/shared/src/messages/message-payloads.ts`). Send with `sendMessage(client, MESSAGE_PATTERNS.X, payload)` (or `message$(...)` when the call needs rxjs operators such as `timeout`); handlers declare `@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.X>`. Never call `client.send` directly. Results are `unknown` to the sender unless listed in `MessageResults` — add an entry (wire-format type, e.g. `XRecord`, not a Prisma type with `Date`s) only when the sender reads the result. The build fails when a pattern has no payload entry; `message-payloads.spec.ts` fails when a handler's payload names another pattern or code bypasses the helpers.
- Allowed service → service TCP calls: entity-service → image-service, node-service → image-service, image-service → entity/node-service (image URL write-back). Do not add new service-to-service TCP dependencies; publish a BullMQ event instead.
- Emails reach notification-service only through `EmailOutbox.queue` on the `email` queue, after the producer's transaction commits; the producer decides when and to whom, notification-service only delivers (its boundary: `notification-service/CLAUDE.md`). The operator's alerts (an unexpected 500, a job's last failed attempt) go on their own `alert` queue through `raiseAlert` / `alertOnFinalFailure` (`@app/shared` `alerts/`), already called by `RpcExceptionsFilter` and every worker: a new BullMQ worker adds `worker.on('failed', (job, error) => alertOnFinalFailure(service, QUEUE, job, error))`.
- Domain changes reach integration-service only through `EventBusService.publish*Event()` on the `sync-*` queues — never by calling integration-service directly.

## Key Architectural Rules

These are hard rules. Code that breaks one is a bug, even if it works.

1. **Tenant identity comes from the JWT, never from the client.** In gateway controllers use `@CurrentUser() user` → `user.tenantId`, or `@TenantId()` (which resolves to the JWT tenant). Never read `request.headers['x-tenant-id']` in a controller. `JwtAuthGuard` rejects a header that differs from the token.
2. **Every query on tenant data is scoped by `tenantId`.**
   - Reads: `where: { tenantId, ... }`.
   - Update/delete by id: first `findOne(tenantId, id)` (throws if not owned), or use `updateMany`/`deleteMany` with `{ id, tenantId }`. Never `update({ where: { id } })` on an id that came from a request without one of these.
   - Bulk operations on client-supplied id lists (reorder, bulk publish) must scope every id — see `entity-variant.service.ts#reorder`.
   - `tenantId` must never be `undefined` in a `where`: Prisma silently drops undefined fields, turning a tenant-scoped query into a cross-tenant one.
3. **`tenantId` is the first parameter** of every service method that touches tenant data, and the first field of every TCP payload.
4. **Validate at the gateway boundary, trust inside.** Every body and query in a gateway controller is validated:
   - New endpoints use Zod: `@ZodBody(XBodySchema) body: XBody` and `@ZodQuery(XQuerySchema) query: XQuery` (`apps/api-gateway/src/decorators/zod.decorator.ts`). Schemas live in `packages/contracts/src/*.contracts.ts` (`@tradeloom/contracts`, re-exported by `@app/shared`), import only `zod`, and export `XSchema` + `type X = z.infer<typeof XSchema>`.
   - Bodies use `z.strictObject` (unknown keys → 400); query schemas use `z.object` with `z.coerce` for numbers. Lists cap `limit` at 100 (`QueryLimitSchema`).
   - A schema's own message (`.refine`, `.regex`, `.min` with a text) is a key of `CONTRACT_MESSAGES` (`contract-messages.contracts.ts`), never a literal: the dashboard shows it in the reader's language (`contractMessages.<key>`, a frontend test fails until every language has it).
   - Optional fields: `.nullish()` when the DB column is nullable (null clears it — the UI relies on this, e.g. `parentId: null`), `optionalNotNull(...)` when it is NOT NULL (null is treated as not provided).
   - Request types keep the `XDto` names (`type CreateEntityDto = z.infer<typeof CreateEntitySchema>`). Because they are types, import them with `import type` wherever they appear in a decorated signature (TS1272).
   - Path parameters with a fixed set of values use `@ZodParam('provider', ProviderSchema)`.
   - Never type a body or query inline (`@Body() body: { ... }`) or as a bare `@Query('x') x: string` — neither is validated.
   - Services do not re-validate gateway-validated payloads.
5. **Roles** use the shared `UserRole` enum values (`super_admin`, `tenant_admin`, `user`) via `@Roles(...)` (`ADMIN_ROLES`, `ALL_ROLES` in the gateway's `roles.decorator.ts`); the screens call `tenant_admin` Admin and `user` Staff (docs/design/team-members.md). `super_admin` is Tradeloom's operator: given only by `scripts/data-fixes/make-platform-owner.sql`, it approves signups (Signups screen; a new shop's people cannot sign in until then, docs/design/signup-approval.md). Its screens are the owner area (sidebar **Tradeloom**, `/owner/*`: Signups, Shops, Demos, Plans, Billing; docs/design/billing.md § 1, Demos: go-to-market.md → M3), the only screens and routes (`/owner/*`, `/signups`) that read across shops. Integrations (`/integrations/*`) are admin-only except the reads the content agent uses; a new admin-only area gets `@Roles(...ADMIN_ROLES)` and is hidden from Staff in the sidebar. A missing role is a 403. Endpoints taking a tenant id in the path must also check ownership (`assertCanAccessTenant` in `tenant.controller.ts`).
   **Plans**: a shop's `Tenant.features` (`chat`, `catalog`, `store_sync`, `trade_in`; with `Tenant.chatMessages`, its monthly chat allowance, and `Tenant.chatServices`, how many of the chat's own services it may keep) decide which parts of Tradeloom it has. They come from its plan: plans and prices are data (`Plan`, `PlanPrice`, edited on the owner area's Plans screen, never in code), each shop's `Subscription` names its plan, and billing-service writes the plan's features, messages and services to the shop (approval, Change plan, a plan's edit; docs/design/billing.md). Gateway controllers carry `@RequiresFeature(...)` (403 without it) or are listed as part of every plan in `feature-coverage.spec.ts`, which fails until a new controller chooses; the frontend hides those screens (`src/lib/plan-features.ts`). The operator sets a shop's plan on the Signups or Shops screen (`PUT /owner/shops/:tenantId/plan`); signup offers the plans marked offered (`GET /plans`). A shop pays through Stripe from Settings → Billing (`/billing/*`, admins); Stripe's webhooks are the only thing that marks it paid.
   **Personal access tokens** (`Bearer tl_pat_…`, Settings → API tokens) act as their user, but only on routes marked `@ApiTokenScopes(...)` with a scope the token holds; every other route refuses them (403). Mark a route only for the content agent's needs, never a destructive or admin route — see `api-gateway/CLAUDE.md` → Personal access tokens.
6. **Multi-table writes run in `this.prisma.$transaction(async (tx) => ...)`.** Events (`EventBusService`) and queue jobs are published **after** the transaction commits, never inside it.
7. **Prisma includes are defined once.** When the same `include` is used more than once, extract a `const xInclude = { ... } satisfies Prisma.XInclude` and derive the type with `Prisma.XGetPayload<{ include: typeof xInclude }>` (see `serviceListInclude`, `relatedServiceSelect`).
8. **No `any`.** ESLint enforces `@typescript-eslint/no-explicit-any` in the backend. Use Prisma's generated `WhereInput`/`UpdateInput`/`GetPayload` types, `unknown` + narrowing, or a precise local type. In `catch`, use `getErrorMessage(error)` from `@app/shared` and pass `getErrorStack(error)` as the stack — never log `error.message`/`error.stack` raw: Prisma messages contain query values (emails, password hashes).
9. **Shared code lives in `@app/shared`.** request schemas and types in `@tradeloom/contracts` (`packages/contracts`, re-exported here), event types in `events/`, constants in `constants/`, helpers in `utils/`. Apps never import from another app's `src/`.
10. **Secrets never have code defaults.** Read them from config and fail loudly when missing (`JWT_SECRET` in compose uses `${JWT_SECRET:?}`).
11. **Connection credentials go through `ConnectionCredentialsService`** (integration-service): `read()` to use them, `seal()` before every write. Never read or write `ExternalConnection.credentials` directly — secret fields are encrypted at rest and a direct write would store them in plaintext.

## Layering

Each service follows Controller → Service → Prisma. There is no repository layer yet; do not introduce one piecemeal — propose it for a whole service.

| Layer | Its only job | Must NOT |
|---|---|---|
| Gateway controller | Map HTTP → `sendMessage(client, PATTERN, { tenantId, ... })`, apply guards/validation | Business logic, DB access, reading tenant from headers |
| Service `@MessagePattern` controller | Unpack payload, call one service method | Prisma queries, business rules |
| Domain service | Business rules, tenant-scoped Prisma access, publish events after commit | Call another domain's service, HTTP concerns |
| `@app/shared` | Types, DTOs, constants, pure helpers | Import from `apps/*`, NestJS app modules |
| BullMQ processor (`sync-engine/`) | Job lifecycle + orchestration | Trust event payloads without tenant scoping |

New feature code in integration-service goes into a feature folder, one module each (`connections/`, `mappings/`, `collection-rules/`, `sync-resources/`, `sync-jobs/`, `logs/`, `manual-sync/`, `shopify/`, `providers/`, `sync-engine/`, `dependent-sync/`, `source-data/`, `app-proxy/`), not into `src/` root; see `integration-service/CLAUDE.md` → Source Layout & Modules.

## Engineering Principles

- **Separation of concerns / SRP** — one service per domain concept; a method over ~40 lines is a signal to extract a private helper. A domain service never calls another domain's service; cross-domain effects go through events. A read-only report may read another domain's tables (`ServiceCoverageService` reads entities and nodes); it never writes them.
- **DRY** — before adding a third copy, extract. Established helpers to reuse, never re-implement:
  - `getErrorMessage(error, fallback?)` — `@app/shared` utils
  - `toSlug(name)` — `@app/shared` utils (Swedish transliteration); never call `simply-slugy` directly
  - `RecordIndex` / `found` / `idOfCell` — `@app/shared` utils: a CSV cell to a record by id, handle (slug, key) or name; a shared name is the row's error. Every import resolving references uses them. An import's row error is `importMessage(key, values)` (`IMPORT_MESSAGES`, `@tradeloom/contracts`), never a literal: the dashboard reads it back and shows it in the reader's language (`importMessages.<key>`). A draft's warning or a skipped draft's reason is `draftMessage(key, values)` (`DRAFT_MESSAGES`) the same way (`draftMessages.<key>`)
  - `wouldCreateParentCycle(id, parentId, parentOf)` — `@app/shared` utils: whether a new parent is the record itself or one of its descendants; every write that sets a `parentId` on an existing entity or node checks it (updates and imports)
  - `nodePathSlugs(nodeId, findNode)` — `@app/shared` utils: slugs from the root down to a node (cycle-safe); services pass their own tenant-scoped lookup
  - `toText(value)` — `@app/shared` utils: an `unknown` source value as text (objects as JSON, arrays comma-joined, null → ''); never `String(value)` on data that may be an object
  - `FieldCipher` — `@app/shared` crypto: AES-256-GCM field encryption with key ids and a context per field; never hand-roll crypto
  - `DEFAULT_JOB_OPTIONS`, `REDIS_CONFIG`, queue name constants — `@app/shared` events
  - `EventBusService.publishEntityEvent / publishNodeEvent / publishServiceEvent`
  - `FieldMappingFilterService` for Stage 1/Stage 2 field splits
- **KISS / YAGNI** — no abstractions until a second call site needs them; no optional parameters "for later"; no base classes for a hierarchy of one.
- **Fire-and-forget boundary** — `.catch()` that swallows is allowed only for best-effort observability (integration logs, metrics). Domain writes, sync-resource status updates and mapping upserts are always awaited. When a bulk loop tolerates item failures, log each failure with context and count them.
- **Bounded work** — list endpoints that can grow past a few hundred rows are paginated: the query schema extends `PageQuerySchema` (`?page=&limit=`, limit ≤ 100), the service runs `findMany({ where, orderBy: [..., { id: 'asc' }], ...pageArgs(query) })` and `count({ where })` in one `$transaction` and returns `toPage(rows, total, query)`; the response schema is `paginatedResponse(itemSchema)`. Filters and search run in the query, never on the client. Remaining unpaginated list endpoints use `take: MAX_LIST_RESULTS` and are wrapped in `capped(rows, 'service.method')` (`@app/shared`), which logs when the cap is hit. Never cap internal processing (bulk sync, imports, tree building) — it would silently drop rows. Independent awaits in a loop use `Promise.all`.
- **Readability** — names describe intent (`existingMapping`, not `m`); comments explain *why*, not *what*; no magic strings — use `MESSAGE_PATTERNS`, queue constants, enums.
- **Consistency** — `findOne(tenantId, id)` throws `NotFoundException` when missing; `findAll(tenantId)` lists; reorder methods take `(tenantId, ids)` and write positions descending (`totalItems - 1 - index`); delete endpoints return `{ success: true }`.
- **Deletes that take other records with them** (database `Cascade` / `SetNull` on synced data) never surprise: the service exposes `deleteImpact(tenantId, id)` (`GET /:id/delete-impact`, `DeleteImpactSchema`) and its `delete` calls `confirmDelete(impact, cascade)` (`@app/shared`), so `DELETE` without `?cascade=true` is a 409 naming what would go. A lookup that records still use (type, group, variant) is refused with `refuseDeleteInUse(count, lookup, by)` (named kinds, the 409 carries the code `deleteInUse`). The frontend confirms with `useConfirmDeleteWithImpact()` (`src/lib/delete-confirm.ts`, the question in the reader's language). Before deleting, the service reads the rows its rules will remove or unlink (snapshot selects, `descendantIds` for trees); after the delete commits it calls `EventBusService.announceCascade` so every removed record gets a `deleted` sync and every unlinked one a re-sync. These reads may cross domains (entity-service reads the services and nodes its cascade touches): they describe the publisher's own cascade and never write. A new delete with such a rule follows the same pattern.

## Standard Practice

Rules every change follows, beside the architectural rules above (added 2026-12-27). Whether the code already follows each one is checked step by step in [standard-practice-audit.md](docs/tech-debt/standard-practice-audit.md) (all done 2026-12-28).

- **Untrusted HTML and text.** HTML from data (imports, the store, the content agent, a shop's own text) is rendered in the dashboard only through `safeHtml` (`tradeloom-frontend/src/lib/safe-html.ts`); never `dangerouslySetInnerHTML` with a raw value. The chat widget (`public/chat-widget.js`) puts visitor and bot text in with `textContent`; `innerHTML` only for its own constant markup.
- **Security headers.** Every page and API response carries the standard headers: the gateway through helmet, the frontend's pages through `src/proxy.ts` (the CSP, a nonce per request) and `next.config.ts` (the rest), Caddy adds HSTS (`deploy/Caddyfile`). A new origin a page loads from (a payment, image or script host) is added to the Content-Security-Policy in the same change.
- **Outbound calls are bounded.** Every call to another system (Shopify, Stripe, Claude, Cloudinary, a shop's website) has a timeout, and a download or fetched page a size limit (`safe-download.ts`, `page-fetch.ts`). Addresses a shop or visitor gives are fetched only through these helpers, which refuse private and local addresses.
- **Queue jobs are idempotent.** BullMQ retries a job (`DEFAULT_JOB_OPTIONS`) and a scheduler may fire twice, so running a job again must not do its work twice: emails carry a `onceKey`, writes are upserts or check the state first, a sync of an unchanged record changes nothing.
- **Time.** Stored and sent between services in UTC (`DateTime`, ISO strings in contracts). Shown, and used for calendar rules (a week, a month, opening hours, a scheduler's `tz`), in the shop's time: `Europe/Stockholm` until shops have their own time zone, always through `@app/shared` `shop-time.ts` (`SHOP_TIME_ZONE`, `shopDate`, `shopMonth`, `shopWeekday`, `shopMidnight`, `shopMonthStart`, `addDays`, `addMonths`); never `toISOString().slice(…)` or `getUTC*` to cut a day or month. Never `new Date()` arithmetic on calendar days without the zone.
- **Money.** Prices of the shop's records are `Decimal` columns, `number` in sync data and responses (never a `Decimal` object, which serialises to a string). Tradeloom's own billing amounts are integer minor units (öre, cents) as Stripe takes them. No floating-point sums of money: add in minor units or with `Decimal` (`sumMoney`, `@app/shared` `money.ts`); percentages of a price are counted in hundredths (`tradeInOffer`, `percentOff`).
- **Public contracts change only by adding.** The widget's routes and script, other public routes, the Stripe webhook, the store's app proxy and the connector's tools are used by code we do not deploy together (a shop's cached widget script, an MCP app): a change only adds optional fields or values; a removal or rename gets a new name and the old one kept until nothing uses it.
- **Dependencies.** Exact versions (`--save-exact`), at least two weeks old when added or upgraded, from a maintained package; check `npm audit` for the package before adding it. Known findings: Known Debt → Dependency audit.
- **Indexes.** A new column a list filters or sorts on, or a foreign key, gets an index in the same migration (`@@index([tenantId, …])` for tenant lists).
- **Accessibility.** Form fields have a label, buttons that show only an icon have an `aria-label`, state is not told by colour alone (a text or icon with it), and dialogs and menus work with the keyboard. The widget follows the same rules on the shop's website.
- **Product values.** The product's name is `BRAND_NAME` (`@tradeloom/brand`), in dashboard messages `{brand}` (filled in once when they load; a test fails on the name written out); Tradeloom's own company details (legal name, numbers, address, support email, website, terms, privacy policy, processing agreement) are the operator's `OperatorProfile`, read through `GET /company`, never written into a screen, page or email; plan names, prices and allowances always come from the API; the default currency is `DEFAULT_CURRENCY`, never `'SEK'` typed into a screen; a rule shown to the user takes its number from the contract that checks it (`PASSWORD_MIN_LENGTH`). See docs/design/dashboard-redesign.md → Product values.
- **Personal data.** A new column or log holding personal data (names, emails, phone numbers, what a visitor wrote) is named in the change's design note with its purpose and how long it is kept; logs never hold it (rule 8). Every place is listed in [personal-data.md](docs/design/personal-data.md), updated in the same change.

## Contracts

### Errors (service → gateway → client)

- Services throw Nest `HttpException`s (`NotFoundException`, `ConflictException`, ...). `RpcExceptionsFilter` (`@app/shared`, registered in every service `main.ts`) sends them to the gateway as `{ status, message }`; Prisma `P2002` → 409 and `P2025` → 404. Anything else is logged in the service and sent as a generic 500.
- The gateway's `MicroserviceErrorsFilter` (`APP_FILTER`) turns `{ status, message }` back into the HTTP response. Controllers just `return sendMessage(...)` — no per-controller error mapping.
- Throw `HttpException`s for caller errors; a plain `Error` means "server failure" and becomes a 500.
- An error a screen shows carries a code: `throw new ConflictException(apiError('chatKeyLimit', { max }))` (`API_ERRORS` in `packages/contracts/src/api-errors.contracts.ts`: code → English message with `{name}` values). Both filters pass `code` and `values` on, the response is `{ statusCode, message, error, code?, values? }`, and the dashboard shows the code's text in the reader's language (`apiErrors.<code>` in its message files; docs/design/languages.md step 4). A new code is added to `API_ERRORS` and to every language's `apiErrors` (a frontend test fails until it is); the English `message` stays for the connector and logs.

| Code | Meaning |
|---|---|
| 400 | Validation failure, inactive/invalid tenant |
| 401 | Missing/invalid JWT, removed or deactivated user |
| 403 | Insufficient role, tenant header mismatch, tenant ownership violation, a route closed to API tokens |
| 404 | Entity not found in the caller's tenant |
| 409 | Unique constraint (slug/key) conflict |

### Responses (gateway → frontend)

- Every endpoint's response shape is a Zod schema in `packages/contracts/src/*.responses.ts`, composed from the generated records (`XRecordSchema.extend({ relation: ... })`). Columns stored as strings are narrowed to the values the API accepts on write.
- The frontend reads every endpoint through `fetchParsed(schema, ...)`, which rejects a mismatching response with `ResponseContractError`. A new endpoint therefore needs a response schema, and a changed response shape needs its schema updated in the same change.
- Where the backend computes a response (no Prisma row), it types the return value with the inferred contract type, so drift also fails the backend build.

### Sync events (BullMQ)

- Published by entity/node/service services (and tenant-service for locations and business profile changes) via `EventBusService` after commit; trade-in entries (`trade_in`, one per device with a base price, `resourceId` = the device) are re-synced through `EventBusService.resyncTradeIns` (entity-service); consumed by integration-service `SyncProcessorService`.
- **Creates and updates carry `data: null`.** integration-service loads the data when the job runs (`SourceDataService`, the one builder of sync data; a resource deleted meanwhile is skipped), so the publishers (`EntityEvents` / `NodeEvents` / `ServiceEvents`) only say what changed and send `previous`. Deletes also carry `data: null`: the row is gone. Only bulk Stage 1 and manual sync, both in integration-service, queue jobs with data, built by the same `SourceDataService`.
- Shape: `SyncEvent` (`libs/shared/src/events/events.types.ts`) — `{ tenantId, resourceType, resourceId, action, timestamp, data, previous?, metadata? }`. `metadata` is set by two-stage bulk sync (`{ bulkOperationId, syncStage, provider }`; a bulk job syncs to that provider only) by dependent re-syncs (`{ dependentOf }`) and by retries after a transient provider error (`{ retryFailed, provider }`); integration-service queues the last two with `data: null` and loads the data when they run.
- Updates and deletes send `previous`: the resource's snapshot before the change (`toEntitySnapshot` / `toNodeSnapshot` / `toServiceSnapshot`, `libs/shared/src/events/sync-snapshots.ts`). integration-service compares it with the row after the change to re-sync the resources whose data lists or copies this one (a device's repair page after a repair is added). A new update or delete path passes the row it read before writing; without `previous` every column counts as changed.
- Jobs always use `DEFAULT_JOB_OPTIONS` (attempts + exponential backoff). Never enqueue without retry config.
- Event `data` (bulk and manual jobs) must match its type exactly — e.g. `price` is a `number`, never a Prisma `Decimal` (it serialises to a string).
- Adding a computed source field requires updating every publisher listed in `integration-service/CLAUDE.md` → "Adding a new source field".
- chat-service keeps its own copy of the shop's knowledge (docs/design/chatbot.md § 3): `publishEntityEvent`, `publishServiceEvent`, `publishLocationEvent`, `publishTradeInEvent`, dependent syncs and lookup changes of service types and the business profile also queue a `ChatIndexJob` on the `chat-index` queue (`EventBusService.noteForChat`, delayed `CHAT_INDEX_DELAY_MS` so notes collapse; nodes are not in it). A new kind of record the bot should know gets a target there and in `ChatIndexService`.
- An approved content draft's collection rule (node-service) reaches integration-service as a `CollectionRuleRequest` on the `content-collection-rule` queue (`EventBusService.requestCollectionRule`, `COLLECTION_RULE_JOB_OPTIONS`: retried until the page has a store collection), never by TCP.
- Lookups (service templates, entity variants, node groups and types, entity types) publish a `LookupChangedEvent` on the `sync-lookup` queue when an update or reorder changes a column synced data copies (`EventBusService.publishLookupChange`, columns in `LOOKUP_SYNCED_COLUMNS`); integration-service re-syncs the records showing them. A new lookup column copied into sync data goes into `LOOKUP_SYNCED_COLUMNS` and `LOOKUP_RULES`.

## Health & Logging

- `GET /api/health` (public) probes every service over TCP (`MESSAGE_PATTERNS.HEALTH_CHECK`, 2 s timeout); services with a database run `SELECT 1`. 200 when all answer, 503 with per-service detail otherwise. The compose gateway healthcheck uses it.
- New services register `HealthController` from `@app/shared`, and in `main.ts` pass `logger: new CorrelationLogger()` and register `RpcExceptionsFilter` and `CorrelationInterceptor`.
- Log with Nest `Logger` (`private readonly logger = new Logger(X.name)`), never `console.*`. Per-record detail goes to `logger.debug`.
- **Correlation ids**: the gateway assigns `x-correlation-id` per request (a valid incoming one is kept) and returns it in the response; `message$`/`sendMessage` carry it in every TCP payload, `CorrelationInterceptor` restores it in the receiving service, `EventBusService` and the image queue put it in job data, and workers restore it with `runInJobContext(job.data, ...)`. `CorrelationLogger` prints it on every line (`[cid:...]`, or a `correlationId` field with `LOG_FORMAT=json`). A new BullMQ worker or queue must do the same; never read or set `correlationId` in a handler — the interceptor strips it from payloads.
- Log events worth querying as objects, not sentences: `logger.log({ event: 'sync_completed', tenantId, resourceType, resourceId, durationMs })` (one JSON line with `LOG_FORMAT=json`, one line in text mode).
- 5xx errors in the frontend show `(ref <correlation id>)`; grep that id across the service logs.

## Testing

| Layer | Test type | Mock |
|---|---|---|
| Pure helpers, transformers, field filters | Unit | Nothing |
| Domain services | Unit | `PrismaService` (typed stub), `EventBusService`, TCP clients |
| Provider adapters (Shopify) | Unit | `ShopifyApiService`, `SyncResourceService` — never call Shopify |
| Gateway guards/controllers | Unit or e2e via compose stack | TCP clients |

- Specs live next to the code as `*.spec.ts`; Jest roots are `apps/` and `libs/`. Frontend helpers have Vitest tests (`*.test.ts`, see `tradeloom-frontend/CLAUDE.md` → Tests).
- `npm run test` runs Jest with `NODE_OPTIONS=--experimental-vm-modules` so specs can load ESM-only packages (jsdom, used by `html-to-richtext.util.ts`); a bare `npx jest` needs the same option. Jest needs Node 24.9 or newer: it loads the ESM-only `@nestjs/*` packages only there (on Node 22 every suite importing them fails with "Must use import to load ES Module"); the services themselves run on Node 22. The Images workflow tests on Node 24.
- Security-relevant fixes (tenant scoping, roles) are verified end-to-end against a throwaway stack: `API_GATEWAY_HOST_PORT=4900 CLOUDINARY_CLOUD_NAME= CLOUDINARY_API_KEY= CLOUDINARY_API_SECRET= docker compose -p tradeloom-test up -d --build` (compose otherwise takes the real Cloudinary credentials from `tradeloom-platform/.env`, and any image URL in test data is sent to that account; the empty shell variables win), then `docker compose -p tradeloom-test down -v --rmi local`. Compose also needs `JWT_SECRET`, the `SMTP_*` values, `APP_URL` and `ANTHROPIC_API_KEY` set for both commands (any value for a test: chat-service's answers are tested with `ANTHROPIC_BASE_URL` pointing at a stub of the API, never the real one; the paid answer test `apps/chat-service/eval/` runs only on the server, with the user's agreement). Signups there wait for approval like on the server; add `SIGNUP_AUTO_APPROVE=true` to that command for tests that need a signed-in shop at once, and `SIGNUP_LIMIT_PER_HOUR=1000` for tests that sign up more than 5 shops (the gateway's hourly limit per IP). Never test with signups in the shared dev database.

## Definition of Done

Before a change is complete:
1. `npx tsc --noEmit -p tsconfig.json` passes (backend) / `npx tsc --noEmit` (frontend).
2. ESLint reports no **new** problems in touched files (`npx eslint <files>`; do not run `npm run lint`, which auto-fixes the whole tree).
3. `npm run test` passes; new logic in a pure helper or adapter has a spec.
4. `npm run build:all` succeeds if service wiring, modules or shared types changed.
5. Tenant scoping reviewed for every new query and every client-supplied id (the `tenant-scope-reviewer` agent, `.claude/agents/`, checks a diff against rules 1–5 and reports).
6. The relevant `CLAUDE.md` (root or per-service) is updated when structure, contracts or rules change.

## Database

PostgreSQL with Prisma ORM (`prisma-client-js` generator, `@prisma/adapter-pg`, URL from `prisma.config.ts`). Schema at `tradeloom-platform/prisma/schema.prisma`.

Key models: Tenant, User, EntityType, Entity, EntityAttribute, AttributeValue, EntityVariant, NodeType, Node, NodeGroup, ServiceTemplate, ServiceOption, Service, CustomField, ExternalConnection, SyncResource, SyncJob, BulkSyncOperation, MappingSet, FieldMapping, IntegrationLog, SyncTargetConfig, CollectionRuleSetTemplate, CollectionRuleOverride.

- Every tenant-owned model has `tenantId`; unique constraints are scoped per tenant (e.g. `@@unique([tenantId, slug])`).
- Schema change workflow: edit `schema.prisma` → `npm run prisma:migrate` (creates + applies the migration) → services pick up the regenerated client. Migrations must be backwards-compatible: remove code using a column before dropping the column.
- Applying migrations someone else wrote (after a pull): `npm run prisma:migrate:prod` (`prisma migrate deploy`) — applies pending migrations without the drift check.
- Never use `npm run db:push` on a database you keep: it changes the schema outside migration history, and `prisma migrate dev` then reports drift and offers to **reset (wipe) the database**. Always decline that prompt; fix drift with a migration (use `IF NOT EXISTS` when the change already exists in some databases) and apply it with `prisma:migrate:prod`.
- After any `schema.prisma` change also run `npm run contracts:generate`: it regenerates the wire-format record schemas (`XRecordSchema` / `XRecord`) the frontend's response types are built on. `records.generated.spec.ts` fails while the file is stale.
- `prisma generate` needs `DATABASE_URL` set (any value) because `prisma.config.ts` reads it.

## Other Architecture Notes

- **Hierarchical data**: Entity and Node both support parent/child via `parentId`.
- **Service types and options**: the screens call `ServiceTemplate` a *service type* (the code keeps the name; store mappings use `serviceTemplate.*`). Every type has at least one `ServiceOption` (a repair's part type); while it has one, that one may be unnamed. Every service points to an option of its type, its entity variant is one of its entity's, and the database allows one service per entity, type, option and entity variant (`ServiceIntegrity` checks all three on every write). Sync data still sends `variantKey`, `variantLabel` and `serviceTemplate.variantSchema`, built from the options — see `docs/design/service-model.md`.
- **Shop-defined data**: devices carry entity attributes (option lists); repair types and repairs carry custom fields (`CustomField` definitions, values in each record's `customFields` map, checked on write by `CustomFieldService.applyChanges`). Both reach the store without code changes: the mapping picker lists one source field per attribute and per custom field (`SourceFieldsService`). A value Tradeloom calculates, checks, filters or bulk-edits is a column instead — see `docs/design/repair-page-data.md` principle 4.
- **Two-stage sync**: Stage 1 (create/update resources) → Stage 2 (build GID relationships). See `integration-service/CLAUDE.md`.
- **Collection rules**: `CollectionRuleSetTemplate` (tenant-wide defaults) and `CollectionRuleOverride` (per-resource); overrides take full precedence.
- **Per-service CLAUDE.md files**: each service and the frontend has its own with service-specific detail.

## Code Conventions

- **TypeScript strict null checks**; single quotes, trailing commas (Prettier)
- **Lint at zero** in backend and frontend (reached 2026-10-30 / 2026-11-01): a change adds no ESLint problem. SDKs that return `any` (Cloudinary, Shopify GraphQL) are typed once at the boundary with a local interface; frontend effects follow the loading patterns in `tradeloom-frontend/CLAUDE.md`
- **NestJS**: Module → Controller → Service per feature
- **Request validation**: Zod contracts in `packages/contracts` (`@tradeloom/contracts`); class-validator, class-transformer and the global ValidationPipe were removed. The frontend derives request types with `z.input<typeof Contracts.XSchema>` (input, not infer: requests are pre-transform)
- **Frontend**: App Router, feature-based component folders, Context API for auth; API calls only through `@/lib/api`
- **Naming**: kebab-case files, PascalCase classes/components, camelCase variables/functions

## Known Debt

Rules above describe the target. These areas do not comply yet — fix them when touching the code, and do not copy their patterns:

Larger refactors have their own design notes in [`docs/tech-debt/`](docs/tech-debt/README.md) (problem, approach, steps, risks, verification).

| Area | State | Rule |
|---|---|---|
| Pagination | `/integrations/sync-resources`, `/integrations/sync-jobs`, `/integrations/logs`, `/services` and `/entities` are paginated and entity pickers search the server; the remaining small lists are still capped at `MAX_LIST_RESULTS` = 1000 (`capped()` warns when hit); tree endpoints (`/entities/tree`, `/nodes/tree`) load the whole tenant, the node tree only the columns it shows (`NODE_TREE_COLUMNS`; 464 kB for phoneneed.se's 1,009 nodes, was 2.7 MB), so loading children per parent waits until a tenant has several thousand; entity CSV export reads attribute values 100 entities per request (`GET /entity-attribute-values`, 2026-11-08) — see [pagination.md](docs/tech-debt/pagination.md) | Bounded work |
| Service model | Options are rows since 2026-11-03 (`ServiceOption`, one service per combination); still open: every service needs an entity (`entityId` required) so services not tied to a device cannot be modelled; the shop's currency is on the business profile since 2026-11-08 (G10 done); the service type's `ui` JSON and `isPrimary` go (decided 2026-12-05; icon → column `iconUrl`, `isPrimary` → custom field `is_primary`, badge and colour dropped): built and live 2026-12-05 (Repairs `svg_icon` now maps `serviceTemplate.iconUrl`); `ui` removed from sync data and both columns dropped 2026-12-08 — see [service-model.md](docs/design/service-model.md) | Layering, DRY |
| Images | Decided 2026-11-20: the entity owns the image, a page may override it, services lose theirs, files by signed direct upload. Steps 1–2 done 2026-11-20 (forms clear images and upload files straight to Cloudinary, every other address is copied into the tenant's folder, imports sync at once); step 3 (page override, service image removed, empty collection image removed) built 2026-11-20, live 2026-11-20 (checked on two pages); entity alt text done 2026-11-20 (a page's empty alt text still sends nothing: changing it touches all category entries, needs approval); `Service.image` dropped 2026-11-20; failed import copies listed on the Entities and Pages screens 2026-11-20; a page's empty alt text sends what its image shows 2026-11-20; thumbnails and cleanup 2026-11-20 (Cloudinary released automatically, also by imports; Settings → Image storage lists unused Cloudinary files, the Shopify connection's Unused Files tab unused Shopify files; both delete only what the user selects). See [images.md](docs/design/images.md) | Definition of Done |
| Switched-off store connections | Fixed 2026-12-09: every screen action that calls the store takes its credentials through `ConnectionCredentialsService.forStore`, which refuses a switched-off connection (409); syncs, Menu Sync and store counts already used only active connections. Still open: Settings → Image storage on the dev copy works on the real Cloudinary account (`tradeloom-platform/.env`), so never delete files there locally | Separation of concerns |
| Off-server backups | The server dumps its database nightly (14 days, `/var/backups/tradeloom`) and Hostinger backs up the whole server weekly, but every copy is at Hostinger. **Skipped on purpose 2026-12-04** ("too much at this stage"): a copy elsewhere (the Mac pulling the dumps, or B2/R2) once real data is on the server — see [deploy.md](docs/deploy.md) → Backups | — |
| Shopify client-credentials connections | Built 2026-11-03 (client ID + secret, token fetched and renewed by `ShopifyAccessTokens`) and unit-tested; **not yet run against a real store**: waiting for the user to save the dev store app's new client ID and secret. Then: throwaway stack connected by client ID and secret only, sync a device and repairs, secret stored sealed and never returned, a wrong secret fails with a clear log | Definition of Done |
| Observability | Noted 2026-12-23 (`postgres` and `redis` restart after a reboot since 2026-12-23, O1): nobody is alerted on 5xx, failed jobs or downtime; every service has a Docker healthcheck since 2026-12-30 (O4; was only the gateway and connector); logs live only in rotated container files (10 MB × 3). Debugging today: [deploy.md](docs/deploy.md) → Debugging the live server; plan (uptime check, Sentry or alert mails, failed-job reports, healthchecks, Loki): [observability.md](docs/tech-debt/observability.md). **Decided 2026-12-30**: O3 both an uptime check in GitHub Actions (`.github/workflows/uptime.yml`, built 2026-12-30) and UptimeRobot (the user's account, steps in deploy.md → Monitoring); O2 and O6 Tradeloom's own alert emails to `ALERT_EMAIL` (built and live 2026-12-30; off until `ALERT_EMAIL` is set in the server's `.env`); O4 built 2026-12-30, O5 later. Noted 2026-12-24: a failed `update.sh` step 3 can leave every container `Created` (site down; a Compose name conflict when a second deploy ran at the same time) fixed 2026-12-30: `update.sh` takes a lock (a second update stops at once) and, when `up -d` fails, removes the half-made `<id>_tradeloom-…` container and tries once more; recovery by hand in [deploy.md](docs/deploy.md) → Updating. Noted 2026-12-30: the server rebooted by itself at 23:55 on 2026-12-29 (cause unknown; Postgres shut down cleanly, every container came back by itself within a minute); nobody was told, which O2 (an outside uptime check) would have done | Health & Logging |
| Deploys | Noted 2026-12-27: `deploy/update.sh` built every image on the live server (10–20 minutes on 2 cores, every container recreated, no test gate). **Built and live 2026-12-28**: GitHub Actions (`.github/workflows/images.yml`) tests every push to `main` and pushes the images (`docker-bake.hcl`) to `ghcr.io/abbaspk70/tradeloom:<image>-<sha>` (public); `update.sh` waits for that run, pulls and restarts only changed services (first deploy about 1½ minutes); `update.sh <sha>` goes back. Fixed 2026-12-29: every container restarted because the compose image names carried the commit; the compose file now runs fixed names (`<image>-deployed`, tagged by `update.sh`), so only changed images restart — see [prebuilt-images.md](docs/tech-debt/prebuilt-images.md) → Status. Fixed 2026-12-30: `deploy/checks/public.mjs` tested a route's refusal only with GET and POST (a PUT or PATCH route showed as failing, 404); a route is now given with its method (`PUT:/api/auth/profile`) | Definition of Done |
| Stored HTML in the dashboard | Fixed 2026-12-27: a page's `descriptionHtml` (`NodeDetails.tsx`) and the service type template preview (`service-templates/page.tsx`) are rendered through `safeHtml` (`src/lib/safe-html.ts`, DOMPurify 3.5.1), checked in a browser with a script, an `onerror`, a `javascript:` link and an iframe in a page. Still open: the HTML is stored as it came (decided to keep it: the store gets what the shop wrote; only the dashboard renders it) | Security |
| Page security headers | Fixed 2026-12-27: the pages send a Content-Security-Policy (`frame-ancestors 'none'`, scripts and connections only from the site, the API and Cloudinary's upload address), `X-Frame-Options: DENY`, nosniff, a referrer and a permissions policy (`tradeloom-frontend/next.config.ts`), and Caddy adds HSTS on every response and the same defaults where a service sent none (`deploy/Caddyfile`); checked in a browser (sign-in, the main screens, the chat preview, the widget on another site, framing refused). Fixed 2026-12-28: no more `'unsafe-inline'` for scripts: `tradeloom-frontend/src/proxy.ts` sends the CSP with a nonce per request and `'strict-dynamic'` (every page dynamic; `/login` and `/dashboard` 3–4 ms on a local production build), checked in a browser (every script tag carries the response's nonce, a new one per response, an injected `onerror` and `javascript:` link refused, the screens and the chat preview without a violation). Fixed 2026-12-28: style elements only with the nonce (the editor's `injectNonce`, the widget's style takes its script tag's nonce), style attributes stay allowed (`style-src-attr 'unsafe-inline'`: React's `style={…}`, which cannot carry a nonce); Zod's `new Function` probe, reported as a violation on every page, is switched off (`src/instrumentation-client.ts`, `jitless`); the deploy checks now see violations without a console message. Checked on a local production build (every screen, the editor, the chat preview, an injected `<style>` refused) | Security |
| Dependency audit | Production findings reviewed 2026-12-28 (standard-practice-audit.md A6): 14 → 9. Fixed by lockfile updates to releases at least two weeks old (`npm update … --before`): `ws`, `cross-spawn`, `hono`, `parse5` (+ `entities`); `@types/jsdom` moved to dev dependencies. Not reachable, left: `es-toolkit` via `@nestjs/config` (only `get`/`has`/`set` imported, the finding is `template`; **upgrade `@nestjs/config` to 12.1.2 from 2027-01-05**, two weeks after its release), `effect` and `mysql2` via the Prisma CLI (our own config file; MySQL never loaded; fixed only in Prisma 8, a major upgrade), `cron-parser` and `semver` via BullMQ (our constant schedules, the Redis version; fixed only in BullMQ 6). Dev-only findings (Jest, ESLint, Vite, jsdom in tests) not reviewed. Fixed 2027-01-01: `ws` 8.23.2 (two DoS advisories) → 8.23.4, two weeks after its release (`npm update ws --before`, only `ws` changed in the lockfile); it came through `puppeteer-core` (root: the deploy checks' connection to Chrome, run on the Mac) and `jsdom` (frontend tests), nothing that runs on the server. The 63 `^` ranges (44 backend, 17 frontend, 1 root, 1 contracts) pinned 2026-12-28 to the versions the lockfile already installed (no installed version changed) | Standard Practice → Dependencies |
| Personal data register | Written 2026-12-28 ([personal-data.md](docs/design/personal-data.md), A8): every table, queue, log, backup and outside service holding personal data, its purpose, who sees it and how long it is kept. Retention periods built the same day: the operator sets them on the owner area's Shops screen (Data retention; rejected signups, ended shops, closed and open trade-in requests; a change counts after 24 hours), the trade-in note is erased too, expired invitations go after 7 days. Still open: **the new periods are empty (never) until the operator sets them on the live server**; a deleted shop's Cloudinary files stay (no personal data); the owner's account goes only with the shop. A person's own data built 2026-12-28, live 2026-12-30: Settings → Profile → Your data downloads it and deletes one's own account (docs/design/personal-data.md → A person's own data) | Standard Practice → Personal data |
| Calendar periods in UTC | Fixed 2026-12-28 (standard-practice-audit.md A3): days, weeks and months are cut on the shop's clock by `@app/shared` `shop-time.ts` (`SHOP_TIME_ZONE` Europe/Stockholm, `shopDate`, `shopMonth`, `shopMidnight`, …): the chat's allowance and statistics months (chat-service and billing-service's packs), the weekly summary's week, the retention cutoff, the bot's today and its campaign dates, the lead email's once-a-day key, the owner area's income months, the trial-end date in emails. Still open: shops have no time zone of their own (the constant becomes a column then) | Standard Practice → Time |
| Standard Practice audit | Noted 2026-12-28: rules 1–6 and 8–11 (A1–A8) done; work list in order A3 (time) → A2 → A1 → A4 → A5 → A6 → A7 → A8 in [standard-practice-audit.md](docs/tech-debt/standard-practice-audit.md) | Standard Practice |
| Billing gaps | Noted 2026-12-27 after B6d (B2–B6 built and live, payments off on the server until B7; refunds, an ended shop's contact form, the yearly label and the Shops state filter done in B6e the same day): run against a real Stripe test account 2026-12-28 (every step passed; fixed on the way: a cancel in the portal, Change plan charging the difference at once); the price notice is a setting since 2026-12-28 (Billing settings, 30 days); B7 waits on the company, brand, terms and VAT handling; its signup changes are built 2026-12-28 (Approve signups by hand on / off, a shop opening when its owner confirms the email, 5 signups an hour per IP; signup-approval.md), approval stays by hand until B7 switches it off — see [billing.md](docs/design/billing.md) → Still open → Gaps in what is built | Definition of Done |
| Onboarding | Noted 2026-12-27 (docs/design/onboarding.md): OB1 built (signup received email, email confirmation), OB2 built (the dashboard's Set up your shop checklist), OB3 built (CSV import and export of a chat-only shop's services), all three live 2026-12-27; still open: reminder emails for a stalled trial setup (OB4, after B7; needs the checklist's done-check on the server), help in the app (OB5, after the website), smaller items in onboarding.md → Still open | — |
| Dashboard language | Noted 2026-12-29: what visitors see is Swedish (the widget follows the chat's language, emails to visitors and the public website are Swedish), but everything the shop's own people see is English only: the dashboard (154 screen files, `<html lang="en">`, no translation library), Tradeloom's own emails to the shop (sign-up, confirm, invitations, password reset, usage, weekly summary, trial and payment emails) and the API's error messages. The first market is Swedish shops. Plan approved the same day: texts in message files per language (Swedish and English from the start, more languages later as one file each), the glossary approved first, the screens a Chat or Chat Pro shop sees first. Built 2026-12-29, live 2026-12-30 (3448fa1): step 1 (sign-in, the frame, the dashboard), step 2 (Chat, Leads, Conversations, Unanswered questions, Settings), step 3 (Tradeloom's emails to the shop, in the recipient's language, else the shop's), step 4 (error codes from the API for the moved screens, their texts in the message files), step 5a (the Entities screens, the import and export drawer, the delete question; entity-service's and the deletes' errors coded), step 5b (Pages, page types and groups; their errors coded), step 5c (Services, coverage, service types, custom fields; service-service's errors coded), step 5d (Drafts; the change sets' errors coded), step 6a (Trade-in and the Connect Claude page; the trade-in questions' and requests' errors coded), step 6b (Integrations: connections, syncs, logs, queues, Manual sync and unsync, the Shopify connection's frame and sales channels; integration-service's errors there coded), step 6c (field mappings, target settings and the template check; their errors coded), step 6d (collection rules, synced collections, Menu Sync, unused files; the rule errors coded). Steps 5 and 6 done: every step of the plan built, the owner area stays English; still English on moved screens: Shopify's own answers on the store tabs; the language switch is also in the sidebar's foot since 2026-12-30 (was only in Settings → Profile) — see [languages.md](docs/design/languages.md) | — |
| Dashboard design | Noted 2026-12-31: no design system in the dashboard (no shared fields, tables, tabs, badges or toasts; about 245 raw inputs, 37 raw tables, colours written per screen). Decided the same day: shadcn/ui inside the current app, screen by screen (the chat-only pilot's screens first), hard UI rules with a build check, dark mode following the device with a manual choice; the look chosen (A's look and home, B's signup in steps), the foundations, the menu by use and the product values decided; built 2026-12-31: the product values (`packages/brand`, the company details in the owner area, shown on the sign-in pages, the sidebar, the website and Tradeloom's emails; empty on the server until the company exists); the UI rules written and checked 2026-12-31 ([ui-rules.md](docs/design/ui-rules.md): `ui-rules.test.ts` fails on a new raw field, table, button, overlay or colour class; 157 old files listed with their counts in `tradeloom-frontend/ui-rules.exceptions.json`, which only shrinks); the theme (`packages/brand/theme.css`), the components (`src/components/ui`; the old ones in `components/legacy`), the gallery (`/dev/ui`) and its screen tests (Playwright and axe, in the Images workflow) built 2026-12-31; TanStack Table comes with the first list screen; the frame built 2026-12-31 (the menu by use from one definition asking `can()`, the phone's bottom bar, locked items for admins, the counts through TanStack Query, browser error reports to `POST /client-errors` → a `browser_error` alert; `src/components/frame`); step 4a (the pages before sign-in, signup in three steps without the short name) built 2026-12-31; step 4b (the home by the shop's state: the setup path, then the customers waiting, the unanswered questions, the month's numbers; the month, not the design's week, until chat-service counts weeks) built 2026-12-31; step 4c (Leads: the first `DataTable`, filters and the open lead in the address, the lead in a sheet, the lead email linking to the lead) built 2026-12-31; step 4d (Conversations and Unanswered questions: the conversation in a sheet both open, search and filter in the address, Delete through a question) built 2026-12-31; step 4e (the Chatbot screen: its tabs in the address, Settings, On your website, Try it, Usage, Look with `ImageField`, Knowledge with its questions, services, CSV import and web pages; `/chat` themed) built 2026-12-31; step 4f (Settings, every tab: the tabs in the address and grouped, Profile, Security, Team, Billing, Business, Locations, Content guidelines, Emails, Image storage, API tokens; `/settings` themed) built 2026-12-31; review gaps decided the same day (the domain before the first pilot outside phoneneed, the widget's neutral names first, sign-in in a secure cookie with the domain, one `can()` helper, browser error reports, screen tests from the first screen, locked plan items for admins, one form pattern) — see [dashboard-redesign.md](docs/design/dashboard-redesign.md) | Consistency |
| Duplicate field mappings | Noted 2026-12-29: `MappingSet`'s unique index (`tenantId, provider, resourceType, targetType, targetSubtype`) does not stop a second set when `targetSubtype` is null (Postgres treats nulls as distinct), so the form can create two "entity → product" sets, and the sync uses every matching set (two store records per record). None on the live server (checked 2026-12-29). Fix: a migration making the index `NULLS NOT DISTINCT` (Postgres 15+) after checking each database has no duplicates, so the create answers 409 (`alreadyExists`, shown by the form since 2026-12-29) Fixed 2026-12-30: a second index, unique where `targetSubtype` is null (`MappingSet_no_subtype_key`, migration `20261230120000`; a partial index Prisma models, as `Service_combination_no_variant_key`), so a second set answers 409 `alreadyExists`; none on the server or the development copy before | Consistency |
| Hosted connector (Claude OAuth) | Built 2026-12-08 (content-agent.md 4a): registered `OAuthClient` rows are never deleted, also when no connection uses them (anyone can register one; rate-limited by `PASSWORD_THROTTLE`); expired codes are deleted only when a new one is made. (Staff see and revoke their own connections in Settings → Connected apps since 2026-12-08.) Live and used 2026-12-08 from several apps (iPhone Skal pages, one repair price; all drafts applied and synced). Open registration for any MCP app is intended (decided 2026-12-08), not debt | Bounded work, Roles |

## Environment

See `tradeloom-platform/.env.example` for all config variables. Key groups: DATABASE_URL, service host/port pairs, JWT secret/expiry, Cloudinary credentials, CORS origins, Redis config.
