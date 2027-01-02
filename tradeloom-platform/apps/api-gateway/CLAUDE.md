# API Gateway — CLAUDE.md

## Overview

The API Gateway is the single HTTP entry point for all frontend clients. It runs on **port 4000**, accepts REST requests, enforces authentication and tenant isolation, and proxies commands to downstream microservices via **NestJS TCP transport**.

No business logic lives here — it is purely a routing and security layer.

## Port

```
4000 (HTTP REST)
```

## Boundary

| | |
|---|---|
| **Owns** | The only HTTP surface: routes, validation (`@ZodBody`, `@ZodQuery`, `@ZodParam`), the guards (rate limits, JWT and API tokens, tenant, roles, plan features, token scopes), correlation ids, mapping service errors to HTTP. No database, no business rules |
| **Takes in** | HTTP from the frontend, the content agent's connector (API tokens, OAuth), the chat widget (public routes, the shop from its key and Origin), Stripe's webhook (raw body, signed) and Shopify's app proxy (signed) |
| **Reads, never writes** | Nothing directly: every read and write is a TCP message to the service that owns it |
| **Answers** | HTTP only; services never call the gateway |
| **Calls** | Every service over TCP with `sendMessage` / `message$` (`MESSAGE_PATTERNS`), the tenant always from the JWT (`user.tenantId`) |
| **Never** | Reads the tenant from a header or body; holds business logic or Prisma queries; lets a route through without validation, a role and a feature decision (`feature-coverage.spec.ts`) |

## Responsibilities

- Expose all REST endpoints under `/api/...`
- Validate JWT tokens (`JwtAuthGuard` applied globally via `APP_GUARD`)
- Enforce tenant isolation (`TenantGuard` applied globally via `APP_GUARD`)
- CORS: `CORS_ORIGINS` (comma-separated, `cors-origins.ts`); unset, the dev frontend (`localhost:4010`, `127.0.0.1:4010`) outside production, and the gateway refuses to start in production — never any origin; the one exception is the chat widget's routes (`/api/chat/widget/*`, `WIDGET_PATH_PREFIX`): any website, without credentials (`corsOptions`), because chat-service checks the shop's own allowed websites. Never add another route under that prefix that needs a login
- Security headers with `helmet()` (nosniff, HSTS, frame and referrer policy; no `X-Powered-By`)
- JSON bodies up to 1 MB; Stripe's webhook raw (a Buffer, `STRIPE_WEBHOOK_ROUTE`: the signature covers the exact bytes); the four CSV import routes (`LARGE_BODY_ROUTES` in `main.ts`) up to 50 MB. A new route that takes a whole file goes into that list
- Rate-limit requests per client IP (`ThrottlerGuard`, `throttle.ts`): 600 a minute on every route; 10 a minute on the routes that check a password or send a token (signup, login, forgot/reset password, password change; `PASSWORD_THROTTLE`) and 30 on refresh (`REFRESH_THROTTLE`); signup also 5 an hour (`SIGNUP_THROTTLE`, the named `hour` throttler, 36,000 an hour elsewhere; `SIGNUP_LIMIT_PER_HOUR` raises it on test stacks, pinned empty on the server); the chat widget 20 messages, 5 contact forms, 30 thumbs and 60 configs a minute (`WIDGET_*_THROTTLE`); the dashboard's browser error reports 10 a minute (`CLIENT_ERROR_THROTTLE`); `/health` is exempt. A new route of that kind takes `@Throttle(PASSWORD_THROTTLE)`. Over the limit: 429 with `Retry-After`. Behind proxies set `TRUST_PROXY` to their number, or every client shares the proxy's budget; unset, `X-Forwarded-For` is ignored. Counters are in memory: several gateway instances need the Redis storage
- Forward requests to the correct downstream service using `ClientProxy.send()`
- Return upstream responses directly to the HTTP client

## Source Structure

```
src/
  app.module.ts              # Registers all TCP clients + global guards
  main.ts                    # Bootstrap — listens on port 4000
  controllers/               # One controller per downstream resource group
    auth.controller.ts
    api-token.controller.ts    # /auth/api-tokens: list, create, revoke (tenant_admin, super_admin); /auth/api-tokens/mine (GET, DELETE /:id): everyone's own tokens and Claude connections
    service-draft.controller.ts # /service-drafts: service change sets (design 2b); POST services:draft (price fields also prices:draft: the token's scopes go in the payload, service-service refuses with 403), reads content:read, approve/reject admins only and no scope
    entity-draft.controller.ts  # /entity-drafts: entity change sets (design 2c); POST entities:draft, reads content:read, approve/reject admins only and no scope
    trade-in-draft.controller.ts # /trade-in-drafts: trade-in price change sets (design 2d); POST tradein:draft, reads content:read, approve/reject admins only and no scope
    chat-draft.controller.ts   # /chat-drafts: the chatbot's questions, web pages and a chat-only shop's services (design 2f; chat-service); admins only (as the Chat screens), feature chat; POST chat:draft, reads content:read, approve/reject no scope
    oauth.controller.ts        # /oauth/*: the hosted connector's OAuth backend (auth-service OAuthService). clients, token, revoke public (throttled); authorize needs a login (not a token); token-info content:read
    team.controller.ts         # /team: members and invitations (admins); POST /team/invites/lookup and /accept are public (PASSWORD_THROTTLE, token in the body)
    tenant.controller.ts
    entity.controller.ts
    entity-type.controller.ts
    entity-attribute.controller.ts
    entity-attribute-value.controller.ts
    entity-variant.controller.ts
    node.controller.ts
    node-group.controller.ts
    node-type.controller.ts
    image.controller.ts         # /images: uploads, copy failures; /images/unused (Settings → Image storage, every plan: the report from entity-service)
    service-template.controller.ts
    service.controller.ts
    external-connection.controller.ts
    sync-resource.controller.ts
    sync-job.controller.ts
    mapping-set.controller.ts
    field-mapping.controller.ts
    integration-log.controller.ts
    provider-metadata.controller.ts
    resource-type.controller.ts
    queue-monitor.controller.ts
    sync-target-config.controller.ts
    manual-sync.controller.ts
    manual-unsync.controller.ts
    collection-rule-set-template.controller.ts
    collection-rule-override.controller.ts
    shopify.controller.ts
    email.controller.ts        # GET /emails?resourceType=&resourceId= (a record's emails), POST /emails/:id/retry ("Send again"); notification-service, tenant-scoped there
    email-template.controller.ts # GET /email-templates, PUT|DELETE /email-templates/:kind (admins; DELETE = reset to default), POST /email-templates/:kind/preview; notification-service
    signup-review.controller.ts  # /signups: super admin only — list, approve, reject; the screen is /owner/signups (the plan is set through /owner/shops/:tenantId/plan)
    owner-demos.controller.ts  # /owner/demos (super admin; go-to-market.md M3): GET, POST (auth-service makes the demo, chat-service reads its site; `site` null when that fails), POST /:tenantId/read-site, GET /:tenantId/pages, POST /:tenantId/try, POST /:tenantId/hand-over, POST /:tenantId/extend (30 days from today), GET /:tenantId/services and POST /:tenantId/services/import (option C: the demo's own prices by CSV, the chat-only import with its dry run), DELETE /:tenantId (tenant-service), the demo's link (M3b): GET / POST / DELETE /:tenantId/link, PUT /:tenantId/suggestions; the services refuse a shop that is not a demo
    demo-link.controller.ts    # /demo-link (public, M3b): POST page | ask | interest, each with the link's secret in the body (never a tenant id); chat-service finds the demo by the secret's hash (404 `demoLinkNotFound` once switched off, replaced or no longer a demo); DEMO_LINK_PAGE_THROTTLE, the widget's message and lead throttles
    owner.controller.ts        # /owner/*: Tradeloom's owner area (docs/design/billing.md § 1), super admin only, the only routes reading across shops: GET /owner/shops, PUT /owner/shops/:tenantId/plan, /owner/plans (GET, POST, PUT order, PUT|DELETE /:key, PUT /:key/prices), GET|PUT /owner/billing-settings (billing-service), GET|PUT /owner/retention-settings (tenant-service: the retention periods and the shops they delete in the next 30 days), PUT /owner/company (tenant-service: Tradeloom's own company details)
    plan.controller.ts         # GET /plans: @Public, the plans offered at signup with their prices (billing-service)
    client-errors.controller.ts # POST /client-errors: @Public, the dashboard's browser error reports (ClientErrorReportSchema; cleaned again with scrubClientErrorText), logged as `browser_error` and raised as a `browser_error` alert, at most 20 an hour per gateway (browser-alert-budget.ts); 204, nothing stored
    company.controller.ts      # GET /company: @Public, Tradeloom's own company details (tenant-service; the signup page, the sidebar, the website, empty fields until set)
    billing.controller.ts      # /billing: Settings → Billing, admins (ADMIN_ROLES), no API tokens: GET, POST checkout, POST portal, PUT plan (billing-service)
    stripe-webhook.controller.ts # POST /billing/stripe/webhook: @Public, Stripe's webhooks; the body stays raw (main.ts, STRIPE_WEBHOOK_ROUTE) and goes with Stripe-Signature to billing-service, which checks it
    chat-widget.controller.ts  # /chat/widget/config|messages|leads: @Public, the chat widget on shops' websites; passes the key and the Origin header to chat-service, which names the shop
    trade-in-proxy.controller.ts # GET/POST /trade-in/proxy: @Public, the store's app proxy (phoneneed.se/apps/trade-in); integration-service checks Shopify's signature and names the tenant, then POST stores the sale basket (entity-service)
  guards/
    jwt-auth.guard.ts          # Validates Bearer JWT via auth-service (which reads the user: removals and role changes apply at once), sets request.user, enforces @Roles,
                               # rejects an x-tenant-id header that differs from the JWT tenant (403);
                               # also accepts personal access tokens (`tl_pat_…`, see below); then checks @RequiresFeature against the shop's plan
    tenant.guard.ts            # Resolves x-tenant-id / x-tenant-slug to an active tenant (public routes)
  decorators/
    current-user.decorator.ts  # @CurrentUser() — AuthenticatedUser from the JWT
    tenant.decorator.ts        # @TenantId() — JWT tenant for authenticated requests
    public.decorator.ts        # @Public() — skips JwtAuthGuard
    roles.decorator.ts         # @Roles() — role-based access control; ADMIN_ROLES, ALL_ROLES. A missing role is 403.
                               # Every /integrations/* controller is @Roles(...ADMIN_ROLES); the three content-agent reads
                               # (sync-resources list, product-count, menu-sync preview) override it with ALL_ROLES
    api-token-scopes.decorator.ts # @ApiTokenScopes(...) — opens a route to personal access tokens
    requires-feature.decorator.ts # @RequiresFeature('catalog' | 'store_sync' | 'trade_in' | 'chat') on a controller — the shop's plan must have it (403,
                               # "Your shop's plan does not include …"); features come with the validated token from auth-service.
                               # feature-coverage.spec.ts: every controller has one or is listed as part of every plan
    zod.decorator.ts           # @ZodBody(schema), @ZodQuery(schema)
  pipes/
    zod-validation.pipe.ts     # Zod parse → 400 with message[] + field-level errors
```

## Downstream Service Clients

Registered in `app.module.ts` via `ClientsModule.registerAsync`:

| Constant          | Env Vars                              | Default Port |
|-------------------|---------------------------------------|--------------|
| `SERVICES.AUTH`   | `AUTH_SERVICE_HOST/PORT`              | 4002         |
| `SERVICES.TENANT` | `TENANT_SERVICE_HOST/PORT`            | 4001         |
| `SERVICES.ENTITY` | `ENTITY_SERVICE_HOST/PORT`            | 4003         |
| `SERVICES.NODE`   | `NODE_SERVICE_HOST/PORT`              | 4004         |
| `SERVICES.IMAGE`  | `IMAGE_SERVICE_HOST/PORT`             | 4005         |
| `SERVICES.SERVICE`| `SERVICE_SERVICE_HOST/PORT`           | 4006         |
| `SERVICES.INTEGRATION`| `INTEGRATION_SERVICE_HOST/PORT`   | 4007         |
| `SERVICES.NOTIFICATION`| `NOTIFICATION_SERVICE_HOST/PORT` | 4008         |

Inject a client in a controller:
```typescript
constructor(@Inject(SERVICES.AUTH) private readonly authClient: ClientProxy) {}
```

## Guard Order

The guards are applied globally via `APP_GUARD` and run in registration order — `ThrottlerGuard` (so a limited request never costs an auth-service call), `TenantGuard`, then `JwtAuthGuard`. Use `@Public()` to bypass auth on public endpoints (e.g. login, signup).

## Personal access tokens

API clients (the content agent's connector, docs/design/content-agent.md) send `Authorization: Bearer tl_pat_…`. `JwtAuthGuard` resolves the token through `AUTH_VALIDATE_API_TOKEN` and the request runs as the token's user (`request.user.apiTokenScopes` set). Rules:

- A route accepts tokens only when it carries `@ApiTokenScopes(...)`, and only tokens holding every scope listed; every other route answers 403 without looking the token up. Roles and the tenant header check still apply.
- Open a route to tokens only when the connector (`packages/mcp-server`) needs it, with the narrowest scope: reads take `content:read`; draft creation the scope of what it drafts: `pages:draft` (page sets), `services:draft` (service sets; their price fields also `prices:draft`, `API_TOKEN_SCOPES` in contracts, design 1a). Never open routes that write domain data, delete, sync, change connections or mappings, or manage users and tokens.
- Opened so far (`content:read`): `GET /nodes` (filters `search`, `parentId` or `root`, `nodeGroupId`, `nodeTypeId`, `entityId`, `sort=name|position`), `/nodes/tree`, `/nodes/:id`, `/entities`, `/entities/tree`, `/entities/:id`, `GET /integrations/sync-resources` (`resourceType` + `resourceId` for one record), `GET /integrations/shopify/product-count`, `POST /integrations/shopify/menu-sync/preview` (reads only), `GET /content-drafts`, `GET /content-drafts/:id`, `GET /business-profile/content-guidelines`, `GET /node-groups`, `GET /node-types`, `GET /services`, `GET /services/:id`, `GET /service-templates`, `GET /service-templates/:id`, `GET /custom-fields`, `GET /service-drafts`, `GET /service-drafts/:id`, `GET /entity-types`, `GET /entity-attributes`, `GET /entity-attribute-values`, `GET /entity-drafts`, `GET /entity-drafts/:id`, `GET /trade-in/prices`, `GET /trade-in-drafts`, `GET /trade-in-drafts/:id`, `GET /chat/questions`, `GET /chat/services`, `GET /chat/pages`, `GET /chat/unanswered`, `GET /chat-drafts`, `GET /chat-drafts/:id` (the chat's: admins only, as the Chat screens). `pages:draft`: `POST /content-drafts`; `entities:draft`: `POST /entity-drafts`; `tradein:draft`: `POST /trade-in-drafts`; `chat:draft`: `POST /chat-drafts`; `services:draft`: `POST /service-drafts` (store drafts; nothing changes until approval).
- Never open approval to tokens: `POST /content-drafts/:id/approve` and `/reject` (and the same on `/service-drafts`, `/entity-drafts`, `/trade-in-drafts` and `/chat-drafts`), and an admin's edit `PUT /content-drafts/:id/drafts/:draftId` (and the same on `/service-drafts`) carry `@Roles(SUPER_ADMIN, TENANT_ADMIN)` and no scope, so tokens and the `user` role get 403. `PUT /business-profile/content-guidelines` likewise.
- Claude's hosted connections (OAuth, `/oauth/*`) are `tl_pat_…` tokens too, with the scopes the person approved; the same rules apply. `POST /oauth/authorize` refuses tokens (a connection cannot make another).
- `request.user.apiTokenId` names the token; `POST /content-drafts` stores it on the change set.

## Conventions

- Each controller method returns `sendMessage(this.client, MESSAGE_PATTERNS.X, payload)`; the payload is type-checked against `MessagePayloads` in `@app/shared`. Results are `unknown` unless the controller reads them (then add a `MessageResults` entry)
- Message patterns are defined in `@app/shared` constants
- Controllers do NOT contain any business logic
- All input is validated **here**, not in the services:
  - `@ZodBody(XSchema) body: XDto`, `@ZodQuery(XQuerySchema) query: XQuery` with schemas from `@app/shared` (`packages/contracts`, `@tradeloom/contracts`); import the types with `import type`
  - Never `@Body() body: { ... }` or `@Query('x') x: string` — those bypass validation
- `tenantId` comes from the JWT: `@CurrentUser() user` → `user.tenantId`, or `@TenantId()`. Never read the `x-tenant-id` header in a controller
- Endpoints that take a tenant id in the path check ownership (`assertCanAccessTenant` in `tenant.controller.ts`)

## Development

```bash
# From tradeloom-platform/
npm run start:gateway:dev     # Start in watch mode
```
