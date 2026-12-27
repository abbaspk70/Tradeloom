# Technical debt — larger refactors

Items too big to fix "while touching the code". Each file states the problem, the
current numbers, the proposed approach, steps, risks and how to verify it. Smaller
debt lives in the Known Debt table in the root `CLAUDE.md`.

| Refactor | Status | Effort |
|---|---|---|
| [Integration-service module split](integration-module-split.md) | Done | M |
| [Typed TCP message contracts](typed-tcp-contracts.md) | Done (payloads; results the sender reads) | L |
| [Response contracts and runtime parsing](response-contracts.md) | Done (strict parsing everywhere; provider and every status, stage, log level and match policy are DB enums) | M |
| [Correlation ids and structured logs](correlation-ids.md) | Done | M |
| [Pagination for list endpoints](pagination.md) | Done (sync resources, services, entities, sync jobs, logs) | L |
| [Protect sensitive data at rest](data-encryption.md) — tokens, store credentials, user email/name | Done: tokens hashed, store credentials encrypted, logs audited; user email/name deliberately left to infrastructure encryption | L |
| [Split the large integration-service files](integration-service-split.md) — one source-data loader instead of four | Done 2026-10-31 | L |
| [Split the large domain services, the sync processor and three screens](split-domain-services.md): entity/node/service services (917–1,179 lines: import, events, CRUD in one), sync processor grown back to 1,128, three 800–1,150-line screens | Done 2026-11-01 (steps 1–5) | L |
| [Cascades and lookups reach the store](cascade-and-lookup-sync.md): deletes say and sync what they remove, lookup edits (templates, groups, types, variants) re-sync their users | Done 2026-11-01 (deletes say what they remove and sync it; lookups in use cannot be deleted; lookup edits re-sync their users; series changes reach repairs; imports send the before-state); live-checked 2026-11-01 | L |
| [Reliable Shopify writes](shopify-write-reliability.md): retry failed targets with backoff, never re-send a create, store why a sync failed | Done 2026-10-31 (no duplicate creates; transient failures retried; failure reasons stored and shown; retries logged) | M |
| [Storefront outputs](storefront-outputs.md): stale lists on pages, collections only for node types with rules, menus linking straight to collections | Done 2026-11-01 (main-menu synced, data fixes run, live-checked); open for the user: the theme change and two test URL redirects (see its Open items) | M |
| [Gateway hardening and test gaps](gateway-hardening-and-tests.md): no rate limit on login, CORS `*` fallback, no security headers, 50 MB body on every route, a high `npm audit` finding; auth-service, sync relationship code and the frontend untested | Done 2026-11-19 (H1–H7, T1–T4), H9 `next` 2026-11-20; open: unreachable `npm audit` findings waiting on releases (H8 `effect` via Prisma, H10 `glob`/`minimatch` in Jest, Nest CLI and typescript-eslint) and the service-types screen split | M |
| [Observability on the live server](observability.md): no error alerts, no uptime check, healthchecks only on the gateway, logs only in rotated container files | O1 (restart policy for Postgres and Redis) done 2026-12-23; open in order O3 → O2 → O6 → O4 → O5 | M |
| [Deploy prebuilt images](prebuilt-images.md): every deploy builds all images on the live server (10–20 min of load), restarts every container and needs a rebuild to go back; build and test in GitHub Actions, pull tagged images instead | Noted 2026-12-27, not started | S |
| [Standard Practice audit](standard-practice-audit.md): the code checked against the 11 Standard Practice rules in the root CLAUDE.md (time, idempotent jobs, outbound limits, money, indexes, dependencies, accessibility, personal data) | Noted 2026-12-28; rules 1–2 done, A3 (time) first | M |

Effort: S ≈ under a day, M ≈ 1–3 days, L ≈ a week or more.

When you finish one, update its status here, remove or update the matching row in the
root `CLAUDE.md` Known Debt table, and keep the file as the record of what was done.
