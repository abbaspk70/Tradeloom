# Observability on the live server: alerts, uptime, log search

**Status:** O1 done 2026-12-23; O3 decided 2026-12-30 (both checks) and the GitHub Actions check built 2026-12-30 (`.github/workflows/uptime.yml`), UptimeRobot waiting for the user's account; O2 and O6 decided, built and live 2026-12-30 (Tradeloom's own alert emails, see **How O2 and O6 are built**), off until `ALERT_EMAIL` is set in the server's `.env`; O4 built 2026-12-30 (every TCP service's own healthcheck); O5 open · **Effort:** M (O1 S, O2–O4 S each, O5 M)

## Today (what already works)

How to debug the live server today is in [deploy.md → Debugging the live server](../deploy.md#debugging-the-live-server).

- Every service logs as one JSON line per event (`LOG_FORMAT=json` in the server `.env`), with a `correlationId` field; see [correlation-ids.md](correlation-ids.md).
- 5xx errors on screen show `(ref <correlation id>)`; grep it across the container logs.
- `GET /api/health` probes every service (200 / 503 with detail); the gateway and connector containers have a Docker healthcheck.
- Integration logs, sync jobs and sync resources (Integrations screens) record each store write and why it failed.
- Container logs are rotated: 10 MB × 3 per container (`docker-compose.prod.yml`).

## Gaps

| # | Gap | Consequence |
|---|---|---|
| O1 | Done 2026-12-23. Was: `postgres` and `redis` had no `restart:` policy (`docker inspect` on the server 2026-12-23: `restart=no`; every other container is `unless-stopped`) | After a server reboot (Hostinger maintenance, a kernel update) the database and Redis stay down, so every service fails until someone runs `docker compose up -d` by hand |
| O2 | Nobody is told when something breaks | A 500, a failed sync or a crashed service is seen only when someone happens to look at a screen or the logs |
| O3 | No uptime check from outside | The site or `/api/health` can be down for hours unnoticed (also certificate expiry, DNS) |
| O4 | Only the gateway and connector have a Docker healthcheck | `docker ps` shows `Up` for a service that is running but stuck (no TCP answer); `/api/health` sees it, Docker does not |
| O5 | Logs live only in the rotated container files | At 10 MB × 3 a busy service keeps days, not weeks; there is no search across services except grep over SSH, and frontend (browser) errors are not recorded anywhere |
| O6 | Failed BullMQ jobs (sync, email, image upload) are only visible on screens | An email that failed all retries or a sync stuck in `failed` is not reported to anyone |

## Approach

Smallest first; each step stands alone. No new service-to-service dependency, no code defaults for secrets (DSNs and tokens come from `.env`, failing loudly when a feature is enabled without them).

### O1 — restart policy for the database and Redis (S) — done 2026-12-23

- `docker-compose.yml`: give `postgres` and `redis` `restart: unless-stopped` (the services already get it from the shared anchor).
- Verify: on the throwaway stack `docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' tradeloom-postgres`; on the server after `update.sh`, the same command shows `unless-stopped` for both. Optionally a planned `reboot` of the VPS, then `/api/health` 200 without manual steps.
- Risk: none for data (named volumes); the containers are recreated once by `up -d`.

### O2 — error alerts (S–M)

Option A, recommended: **Sentry** (free tier, EU region).
- Backend: `@sentry/nestjs` initialised in each service's `main.ts` only when `SENTRY_DSN` is set; report from `RpcExceptionsFilter` (service side, 5xx only) and the gateway's `MicroserviceErrorsFilter`, tagged with `correlationId`, `tenantId`, service name. Never send request bodies, emails or Prisma messages (rule 8: use `getErrorMessage`; scrub with `beforeSend`).
- Frontend: `@sentry/nextjs` for browser errors and `ResponseContractError`; also add `error.tsx` / `global-error.tsx` in `src/app` (none today) so a crash shows a page with the ref instead of a blank screen.
- Alert rule: email on a new issue and on more than N events per hour.

Option B, no third party: a small `AlertService` in `@app/shared` that queues an email through `EmailOutbox` to an `ALERT_EMAIL` on a 5xx, rate-limited per error kind (one mail per kind per hour). Cheaper, but no grouping, stack view or browser errors.

### O3 — uptime monitoring (S, no code)

- UptimeRobot (or Better Stack) free: HTTPS check on `https://tradeloom.srv1136771.hstgr.cloud/api/health` every 5 minutes expecting 200, and one on `/` ; keyword check optional. Alerts to email (and the phone app). Certificate expiry warning on.
- Record the monitor account in `docs/deploy.md` (not the password).

### O4 — Docker healthchecks for every service (S)

- Add a `healthcheck` to the shared service anchor in `docker-compose.yml` that asks the service itself (a tiny `node -e` script sending `MESSAGE_PATTERNS.HEALTH_CHECK` over TCP to its own port, 2 s timeout), so `docker ps` shows `unhealthy` and the gateway can `depends_on: condition: service_healthy`.
- Docker does not restart an unhealthy container by itself; together with O3 the alert says which one.
- **Built 2026-12-30**: `x-service-healthcheck` in `docker-compose.yml`, part of `x-service-defaults`, so all ten TCP services have it (the gateway keeps its `wget` of `/api/health`, Postgres and Redis their own). The `node -e` script finds the service's own port from the `*_SERVICE_HOST` set to `0.0.0.0`, sends `health.check` in Nest's TCP framing (`<length>#<json>`) and is healthy only on `"status":"ok"`; every 30 s, 3 failures, 30 s to start. Checked on the throwaway stack: every service healthy; with Postgres stopped the services with a database turned `unhealthy` within two minutes (image-service, without one, stayed healthy) and healthy again once it was back. The gateway's `depends_on: condition: service_healthy` **decided against (2026-12-31)**: it would gain nothing: `update.sh` already waits for `/api/health` (every service, 3 minutes at most) before it reports a deploy done; after a reboot Docker restarts the containers itself and ignores `depends_on`; and on a full start it only turns the gateway's own 503 into Caddy's 502 for longer, while one stuck service would keep the gateway (every screen) down instead of only that service's routes. While the database is down each check's failed `SELECT 1` also reaches the alert email (O2, at most one an hour per kind).

### O5 — central log search (M)

- **Grafana Loki + Promtail + Grafana** as three more containers in `docker-compose.prod.yml` (Grafana on `127.0.0.1` only, reached by SSH tunnel; or behind Caddy with its own login), reading the Docker json logs; retention 30 days. The JSON lines (`event`, `tenantId`, `correlationId`) become queryable fields.
- Alternative with less to run: Grafana Cloud free tier (50 GB logs/month) with only the agent on the server, or Better Stack Logs.
- Check the disk before (96 GB, 10 % used on 2026-12-23) and cap Loki's volume.
- Until then: raise rotation to `max-size: 20m`, `max-file: '5'` if a week of logs is not enough.

### O6 — failed jobs reported (S, after O2)

- When a BullMQ job fails its last attempt (`worker.on('failed')` with `attemptsMade === attempts`), report it to O2's channel with queue, job name, tenantId, resource and correlationId. Sync failures already have a row in `IntegrationLog`; this only makes them reach someone.
- Optional: a daily summary mail (failed syncs, failed emails, unused-file counts) instead of one alert per job.

## Suggested choices (2026-12-28, for the user's decision)

- **O2: Tradeloom's own alert emails (option B)** while there are few shops: no new account, nothing sent to a third party, uses the mail setup that already works (Brevo through `EmailOutbox`). One email per kind of error and hour (`onceKey` from service, error kind and the hour, so retries and repeats send nothing more), with the service, the error message (`getErrorMessage`, no request data) and the correlation id. Move to Sentry later if grouping, stack traces or browser errors are missed.
- **O3: a scheduled GitHub Actions workflow** checking `/api/health` and `/` every 15 minutes: GitHub emails the repository owner when a run fails, no new account. Its schedule can run late (5–20 minutes), so an outage is noticed within about half an hour. UptimeRobot (every 5 minutes, certificate expiry, a phone app) if that is too slow; it needs an account the user creates.
- Then **O6** (failed jobs through the same alert email) and **O4** (healthchecks); **O5** (log search) only when grep over SSH is no longer enough.

## Decided (2026-12-30, the user)

- **O3: both.** A scheduled GitHub Actions workflow (`.github/workflows/uptime.yml`, built
  2026-12-30): every 15 minutes `/api/health` and `/` must answer 200, three tries 20 s
  apart so a restart of about a minute is no alarm; GitHub emails a failed run to whoever
  last changed the schedule. And UptimeRobot (every 5 minutes, certificate expiry), set up
  by the user in their own account: steps in [deploy.md → Monitoring](../deploy.md#monitoring).
- **O2 and O6: Tradeloom's own alert emails** (option B above; built on an own queue, not `EmailOutbox`, below), to
  `ALERT_EMAIL` in the server's `.env` (the operator's own address; never in the
  repository). Sentry later only if grouping, stack traces or browser errors are missed.

### How O2 and O6 are built (2026-12-30)

- **Its own queue, not the shop email log.** `EmailMessage` belongs to a shop (`tenantId`
  required) and alerts belong to none, so an alert is an `AlertJob` on the `alert` queue
  (`@app/shared` `alerts/`), not an `EmailJob`. notification-service's alert worker sends
  it to `ALERT_EMAIL` as Tradeloom, in English (the operator's language). A failing
  alert never touches the email queue, so a broken SMTP relay cannot make alerts about
  alerts.
- **Raised in three places:** a service's unexpected error (`RpcExceptionsFilter`, the
  branch that answers 500), the gateway's own unexpected error (`MicroserviceErrorsFilter`,
  not a service's 500 passed on: that one was already raised by the service), and a
  queue job's last failed attempt in every worker (`alertOnFinalFailure`, O6).
- **One email per kind of error and hour:** the job id is the service, the kind, a
  fingerprint of the message (digits and ids taken out) and the UTC hour; BullMQ ignores
  a job whose id it still holds (completed jobs kept 2 hours). So retries, a scheduler
  firing twice and a burst of the same error send one email.
- **What it holds:** the service, the queue and job name, the error text as the logs
  already have it (`getErrorMessage`: Prisma's query values removed), the tenant and
  record ids, the correlation id and the time. No names, addresses or request data.
- **Off without an address:** without `ALERT_EMAIL` notification-service logs
  `alerts_off` once at start and drops alerts (development, the throwaway stack), like
  payments without a Stripe key.

## Order

O1 → O3 → O2 → O6 → O4 → O5. O1 and O3 take minutes and cover the worst case (everything down, nobody knows).

## Verification

- O1: restart policy shown by `docker inspect`; after a reboot health is 200 by itself.
- O2/O6: on the throwaway stack, a forced 500 and a job failing every attempt each produce one alert with the correlation id and no personal data; the same correlation id is in the container log.
- O3: the throwaway stack is not reachable from outside, so test the alert with a second monitor pointed at a path that returns 404; delete it once the alert arrives.
- O5: a correlation id from a screen error is found in Grafana across gateway, service and worker lines.
