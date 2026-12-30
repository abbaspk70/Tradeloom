# Deploying Tradeloom to the server

The production stack runs on one VPS with Docker Compose: `docker-compose.yml` plus
`docker-compose.prod.yml` (Caddy with HTTPS, the frontend, the hosted connector at
`/mcp`, no published database ports, every password from `.env`). Address: https://tradeloom.srv1136771.hstgr.cloud.

Since 2026-12-04 the server holds the real data (moved from the dev database) and is the
only Tradeloom syncing to the live store phoneneed.se. The dev database on a developer's
Mac is a copy whose phoneneed connection is switched off (`isActive = false`); syncs skip
inactive connections. Never switch it back on locally, and switch it off again after
copying a newer dump to the Mac.

## Server layout

| What | Where |
|---|---|
| Code (git clone of this repo) | `/opt/tradeloom` |
| Settings and secrets | `/opt/tradeloom/tradeloom-platform/.env` (mode 600; template `.env.production.example`) |
| Proxy config | `tradeloom-platform/deploy/Caddyfile` (certificates in the `caddy_data` volume) |
| Database dumps | `/var/backups/tradeloom` (nightly, 14 days) |
| Backup log | `/var/log/tradeloom-backup.log` |
| Firewall | ufw: SSH, 80, 443 only |
| Access | SSH as `root` with the key `~/.ssh/tradeloom_vps` on the Mac (`ssh tradeloom-vps`, alias in `~/.ssh/config`), key only since 2026-12-26: `/etc/ssh/sshd_config.d/00-tradeloom-hardening.conf` sets `PasswordAuthentication no`, `KbdInteractiveAuthentication no` and `PermitRootLogin prohibit-password` (read before `50-cloud-init.conf`, whose `yes` would otherwise win: sshd keeps the first value). Hostinger's hPanel browser terminal is the fallback: it logs in with a temporary RSA key it adds to `authorized_keys` and removes again (the blank lines there), so it works without passwords. Lost the Mac key: hPanel's browser terminal, or its recovery mode. No fail2ban (with passwords off, guessing gets nowhere) |

`.env` is never committed. Its `DATA_ENCRYPTION_KEYS` must stay the keys the database's
connection secrets were sealed with: losing them makes stored store credentials unreadable.
Keep a copy of `.env` somewhere safe outside the server (a password manager).

## Updating after a change

Nothing is built on the server (since 2026-12-28, [prebuilt-images.md](tech-debt/prebuilt-images.md)).
Every push to `main` runs the **Images** workflow in GitHub Actions
(`.github/workflows/images.yml`): `npm ci`, Prisma generate, `tsc` (backend, frontend,
connector), `npm run test`, `npm run build:all`, then `docker-bake.hcl` builds every image
and pushes it to the one public package `ghcr.io/abbaspk70/tradeloom`, tagged
`<image>-<commit sha>` (`api-gateway-<sha>`, `frontend-<sha>`, `migrate-<sha>`, …). A failing
check means no images, so that commit cannot be deployed. The backend images get fixed file
times, so a service whose code did not change gets the same image and keeps running.

From the Mac: commit on `main` and push. Then on the server, one command:

```bash
ssh tradeloom-vps /opt/tradeloom/tradeloom-platform/deploy/update.sh
```

`deploy/update.sh` stops at the first failing step and says which:

1. a database dump (`backup.sh`), so a bad migration never costs more than the update;
2. `git fetch` of `main`, listing the new commits (nothing changes on the server yet);
3. waits for that commit's Images run (`deploy/wait-for-images.py`, the public Actions API,
   up to 40 minutes; a failed run stops here and nothing was changed), then
   `git merge --ff-only` (compose files, Caddyfile, scripts);
4. `docker pull` of the commit's images (`<image>-<sha>`; Postgres, Redis and Caddy are not
   pulled);
5. names them `<image>-deployed`, the names the prod compose file runs, and writes the commit to
   `.env` as `TRADELOOM_TAG` (which images to keep, and where going back starts from). The names
   never change, so `up -d` recreates only the containers whose image did (Compose would
   recreate every container if the name carried the commit). Then `up -d`: migrations run
   first (`migrate`, `prisma migrate deploy`), so they must be backwards-compatible (see
   CLAUDE.md → Database); only the services whose image changed restart (seconds each).
   If the update changed `deploy/Caddyfile`, the proxy is recreated (`--force-recreate proxy`):
   the merge replaces the bind-mounted file, so a running Caddy would keep the old one;
6. waits up to 3 minutes for `/api/health`, then removes the images older than the previous
   deploy's (the running and the previous ones stay, for going back).

**Going back**: `ssh tradeloom-vps /opt/tradeloom/tradeloom-platform/deploy/update.sh <full sha>`
names that commit's images `-deployed` and starts them (a dump first; no git change and no migrations: the database
stays, which works because migrations are backwards-compatible). The previous deploy's sha is
printed by the failing step; the images of any commit whose Images run succeeded can be
pulled. For data, restore the dump step 1 made (below). Deploying `main` again
(`update.sh` without a sha) returns to the newest images.

Every compose command on the server (`up -d`, a restart after a reboot) runs the `-deployed`
images. Never `compose pull`: those names exist only on the server, not in the registry.

**The registry package must stay public** (GitHub → the profile's Packages → `tradeloom` →
Package settings → visibility): the server pulls without a login. The images hold only the
repository's public source; every secret comes from `.env` when the containers start.

A docs-only change needs only `git pull` in `/opt/tradeloom`, no restart.

After an update, the `deploy-checker` agent (`.claude/agents/deploy-checker.md`) runs the read-only checks (the log's result, health, pages, new routes 401 without a sign-in, the widget script, migrations, container restarts, errors and warnings per service) and the browser checks in `tradeloom-platform/deploy/checks/` (no sign-in, the live shop's chat, and signed in as the test shop; README there), and reports.

**Before the first update that includes notification-service (built 2026-12-08):** the
server's `.env` needs `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_USER` (the
Brevo SMTP login), `SMTP_PASSWORD` (the Brevo SMTP key, entered on the server by the shop,
never sent by chat or email) and `SMTP_FROM_ADDRESS` (the verified sender). Compose refuses
to start the stack without them, so `update.sh` stops at step 5 and the running version
keeps serving.

**`up -d` stops with "Conflict. The container name "/<id>_tradeloom-…" is already in use"**
(since 2026-12-30 `update.sh` does the steps below once by itself and refuses to run while another update runs; by hand only when its second try failed too)
(happened 2026-12-24, about 10 minutes down, because a second deploy was started from the hosting panel after saving `.env` while `update.sh` ran: run one deploy at a time; a `.env` change is picked up by the next `update.sh`): Compose had stopped the old containers and left
every Tradeloom container in `Created`, so the site is **down**, not on the old version. The
data is in the named volumes and untouched. Remove the half-made container whose name starts
with an id (`docker ps -a | grep _tradeloom-`, then `docker rm <its id>`; it never ran) and
start the stack from the images already pulled:
`cd /opt/tradeloom/tradeloom-platform && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`.
Then check `/api/health` and the front page.

**chat-service needs `ANTHROPIC_API_KEY`** in the server's `.env` (since 2026-12-24, step 2c of docs/design/chatbot.md; entered on the server by the shop, never sent by chat). Compose refuses to start the stack without it.

## The test shop

A shop on the live server for Tradeloom's own testing: checking signed-in screens after a
deploy (created 2026-12-27). It is a test account, not a demo shown to shops (those are the
demo shops of go-to-market.md M3, made per prospect):
**Tradeloom test shop** (`tradeloom-test-shop`). Its admin's sign-in is the platform owner's
second email address; the password is only in the Mac's Keychain (service
`tradeloom-live-test-shop`), never in the repository, a chat or a note.

- It is a real shop in the live database, so it counts in the owner area's Shops and Billing
  numbers (on Free given by Tradeloom it adds no income).
- It never gets a store connection and its chat stays switched off with no chat key: no sync to
  a live store, and no Claude usage. Try it is used only with the user's agreement (real cost).
- Checks sign in through the login page in a browser, like a person; never by minting a token.
  They change only the test shop's own records and leave them as they found them.

## Debugging the live server

Logs, correlation ids, health and read-only queries replace the local terminal and debugger;
never attach a debugger to the live services. Gaps and planned improvements (alerts, uptime
checks, log search): [tech-debt/observability.md](tech-debt/observability.md).

- **Browser**: DevTools work as locally (Console, Network; every `/api` response carries `x-correlation-id`).
- **Logs** (JSON lines, `LOG_FORMAT=json`), on the server in `/opt/tradeloom/tradeloom-platform`:
  `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f --tail=200 entity-service`,
  or all services `logs --since=30m`. Rotated at 10 MB × 3 per container: look soon after a problem.
- **One request across services**: a 5xx on screen shows `(ref <id>)`;
  `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs --since=2h | grep <id>`.
- **Health**: `https://tradeloom.srv1136771.hstgr.cloud/api/health` (503 names the service down); `docker ps` (every service shows `healthy` or `unhealthy`: its own healthcheck asks it for `health.check` every 30 s; `docker inspect -f '{{json .State.Health}}' <container>` shows the last answers).
- **Data**: read-only `psql` in `tradeloom-postgres` (wrap in `BEGIN READ ONLY; … ROLLBACK;`); the
  Integrations screens (sync jobs, logs, sync resources) show what reached the store and why a write failed.
- **Stepping through code**: reproduce on the Mac or the throwaway stack with similar data; if the
  logs say too little, add a `logger.log({ event: ... })` line and deploy.

## Monitoring

Decided 2026-12-30 ([observability.md](tech-debt/observability.md) → Decided).

- **GitHub Actions, Uptime** (`.github/workflows/uptime.yml`): every 15 minutes (GitHub
  may start it 5–20 minutes late) `/api/health` and `/` must answer 200, three tries 20 s
  apart. A failed run is emailed by GitHub to the account that last changed the schedule
  in the file; check GitHub → Settings → Notifications → Actions is set to email failed
  workflows. Run it by hand: the repository's Actions tab → Uptime → Run workflow.
- **UptimeRobot** (the operator's own free account; its login is never written here):
  1. Create an account at uptimerobot.com.
  2. Add an HTTP(s) monitor for `https://tradeloom.srv1136771.hstgr.cloud/api/health`,
     every 5 minutes, alert by email (and the phone app if wanted).
  3. Add a second for `https://tradeloom.srv1136771.hstgr.cloud/`.
  4. Turn on the SSL certificate expiry reminder in a monitor's advanced settings.
  A deploy restarts the services for under a minute; a single alert during a deploy is
  expected.
- **Alert emails from Tradeloom** (O2, O6): an unexpected 500 in a service or the gateway, and
  a queue job that failed its last attempt, email `ALERT_EMAIL` (the operator's own address,
  set only in the server's `.env`; unset = off, `alerts_off` in notification-service's log).
  One email per kind of error and hour; the email's Reference is the correlation id to grep
  (Debugging the live server). After setting it: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
  notification-service` (only it reads the address) and check its log has no `alerts_off`.

## Backups

- **Nightly dump** (`deploy/backup.sh`, root cron `/etc/cron.d/tradeloom-backup`, 02:30 UTC):
  `pg_dump` in custom format, kept only if `pg_restore` can read it, 14 days.
- **Copy off the server: not set up yet** (skipped 2026-12-04). Every copy is at Hostinger until
  the dumps are also copied elsewhere: the Mac pulling them daily (a launchd job with
  `rsync tradeloom-vps:/var/backups/tradeloom/`), or the server uploading to B2/R2.
- **Hostinger weekly backup** of the whole server (2 kept): the last resort if the server is lost.

Run a dump by hand: `/opt/tradeloom/tradeloom-platform/deploy/backup.sh`.

### Restoring

Check a dump first in a scratch database, then restore over the real one only when sure:

```bash
F=/var/backups/tradeloom/tradeloom-<stamp>.dump
docker exec tradeloom-postgres createdb -U postgres tradeloom_check
docker exec -i tradeloom-postgres pg_restore -U postgres -d tradeloom_check --no-owner < "$F"
# … look at the data with psql -d tradeloom_check …
docker exec tradeloom-postgres dropdb -U postgres tradeloom_check
```

Restoring over the live database replaces everything since the dump. Stop the services
first so nothing writes or syncs meanwhile, restore, then start them again:

```bash
cd /opt/tradeloom/tradeloom-platform
C="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
$C stop tenant-service auth-service entity-service node-service image-service service-service integration-service api-gateway
docker exec -i tradeloom-postgres pg_restore -U postgres -d tradeloom --clean --if-exists --no-owner < "$F"
$C up -d
```

## Moving to another domain

Point the domain's DNS (A record) at the server, set `APP_DOMAIN` in `.env`, and
`up -d` again: Caddy gets the new certificate. The content agent's connector then
uses `https://<domain>/api` (stdio) or `https://<domain>/mcp` (hosted; people connected in
claude.ai remove and add the connector again with the new address).
