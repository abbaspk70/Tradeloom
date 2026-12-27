# Deploy prebuilt images instead of building on the server

Noted 2026-12-27. Not started.

## Problem

`deploy/update.sh` (see [deploy.md](../deploy.md) → Updating after a change) builds every
image on the live server with `docker compose … up -d --build`:

- **Slow, and on the live machine.** The build takes 10–20 minutes on the server's 2 cores
  while it serves the shop's site, store sync and chat widget (load average about 4.5 during
  the 2026-12-27 deploy).
- **Everything restarts.** Step 4 deletes the build cache (`docker builder prune -af`, it grows
  by gigabytes), so every image is rebuilt from scratch, gets a new id and Docker recreates
  every app container: on 2026-12-27 all 11 services, the frontend and the connector were
  recreated although three had changed.
- **About 30 seconds down per update.** A container is stopped, then its replacement starts
  (the gateway 19:05:18 → 19:05:51 that day); the site and the chat widget answer with errors
  meanwhile.
- **Slow rollback.** Going back means `git checkout <before>` and another 10–20-minute build.
- **No gate.** Tests run only on the Mac before a push; nothing stops a push that fails them
  from being deployed.

## Approach

Build once in GitHub Actions, deploy the same images.

1. A workflow on every push to `main`: `npm ci`, the tests (`npm run test`), `tsc` and
   `npm run build:all`, then builds the images (the backend's shared Dockerfile once per
   `APP`, the frontend, the connector) and pushes them to the GitHub Container Registry
   (`ghcr.io`), each tagged with the commit (`:<sha>`) and `:main`. Layer caching in Actions
   (`cache-from/cache-to: type=gha`) keeps builds short. A failing test means no images.
2. `docker-compose.prod.yml` names the images (`image: ghcr.io/…/<service>:${TRADELOOM_TAG}`)
   instead of building them.
3. `update.sh`: backup → `git pull` (compose files, Caddyfile, scripts) → wait until the
   workflow for that commit has finished (or fail) → `docker compose pull` → `up -d` (the
   `migrate` job runs first as now) → health. No build and no build cache on the server.
   An unchanged image keeps its id, so only the services whose image changed restart.
4. Rollback: `update.sh <sha>` (or `TRADELOOM_TAG=<sha>`) starts the previous images; the
   database stays (migrations are backwards-compatible, CLAUDE.md → Database).

## Risks and decisions

- **Image visibility.** The repository is public, so images can be public too: check first
  that no image contains a secret (all secrets come from the server's `.env` at run time;
  the only build-time value is the frontend's `NEXT_PUBLIC_API_URL=/api`). Otherwise
  private images, and the server logs in to `ghcr.io` with a read-only token the user
  creates and enters on the server (never in chat).
- **Reproducible builds.** Unchanged services only keep their image when the build gives the
  same image id; check after the first two deploys which containers were recreated.
- **Actions minutes**: free for a public repository.
- **Still about 30 s down** for each changed service; removing that needs two copies of the
  gateway behind Caddy, not worth it at this size.

## Verification

- A push with a failing test produces no images and `update.sh` refuses to deploy it.
- A frontend-only change recreates only `tradeloom-frontend` (`docker ps` uptimes).
- A deploy takes a few minutes and the server's load stays low meanwhile.
- A rollback to the previous commit's images works and `/api/health` is 200.
- The usual post-deploy checks (health, pages, widget check, migrations, error counts).

Effort: S (about half a day), plus the user creating a registry token if images are private.
