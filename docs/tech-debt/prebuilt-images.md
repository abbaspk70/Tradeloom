# Deploy prebuilt images instead of building on the server

Noted 2026-12-27. Built and live 2026-12-28 (how it works now: [deploy.md](../deploy.md)
→ Updating after a change). Still open: checking a real code change restarts only its
service (Status below). The old locally built images were removed 2026-12-28 (2 GB freed).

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

## Status (2026-12-28)

Built as planned, with these choices:

- **One package**, `ghcr.io/abbaspk70/tradeloom`, with a tag per image and commit
  (`api-gateway-<sha>`), so one visibility setting covers every image (GitHub has no API to
  make a package public; it is done once in the package's settings). Public: the images hold
  only the public repository's source.
- **`docker-bake.hcl`** (repo root) lists every image; the workflow passes `TAG` (the commit)
  and `PUBLISH=true` (push, and a layer cache in the same package, tags `cache-backend`,
  `cache-frontend`, `cache-mcp-server`: one writer per scope).
- **Same image when nothing changed**: the backend and `migrate` images get fixed file times
  (`SOURCE_DATE_EPOCH`, `rewrite-timestamp=true`) and no attestations (the server's
  containerd image store names an image by its manifest, and an attestation carries the
  build's time). The frontend and the connector keep real file times (Next.js makes public
  files' ETags from size and time, so a fixed time could keep a changed `chat-widget.js`
  cached); they are rebuilt only when their own files change, through the layer cache.
  Checked 2026-12-28: `tenant-service` built twice, the second time with `npm ci` and
  `build:all` run again (`--no-cache-filter builder,prod-deps`), gave the same manifest digest.
- **`update.sh`** waits for the run before it changes anything (`git fetch`, then
  `git merge --ff-only` once the images exist), keeps the deployed commit in `.env`
  (`TRADELOOM_TAG`), pulls only Tradeloom's images, and keeps the running and the previous
  deploy's images; `update.sh <sha>` goes back without migrations.
- `migrate` is still the builder stage (the Prisma CLI is a dev dependency): about 1.7 GB,
  pulled in full only when the dependency layer changes (lockfile).

**First deploy, 2026-12-28** (2327d29): the first Images run failed its tests (Jest on Node 22
cannot load the ESM-only NestJS packages; the checks now run on Node 24, the images stay on
Node 22), so no images were made, which is the gate working. The second run took 3 minutes
of checks and 6 of images. `update.sh` took about 1½ minutes from the dump to healthy;
every container was recreated once (from the old local images to the registry's), 0
restarts, 0 errors, browser checks passing; `up -d --dry-run` afterwards recreates
nothing. The package is public.

Still open:

- Going back (`update.sh <sha>`) has no previous deploy until the second one.
- Fixed 2026-12-28 after two docs-only pushes gave every image a new digest and took 6
  minutes each: the `type=gha` cache was never written (no BuildKit entry in the
  repository's Actions caches; why is not visible without the job logs), so it is a
  registry cache now; and the workflow's `push: true` replaced the bake file's outputs,
  dropping `rewrite-timestamp` (layers differed only in times). Checked:
  The first run with it (891a5d0, empty cache): checks 3½ minutes, images 7 (writing the cache).
  The next, docs-only (be7d103): checks 3 minutes, images 3, and all 14 images kept their
  digest. The server still runs 2327d29's images (built before the fix), so the next deploy
  recreated every container once more (deploy of 244cb6f, below); after that only changed
  services restart.
- Deploy of 244cb6f (2026-12-28), started right after the push: checks 3½ minutes, images
  2½, then the server pulled every image anew (all digests had changed with the fix) in about
  2½ minutes and restarted in 15 seconds; about 9 minutes from push to healthy. 0 restarts,
  0 errors, browser checks passing, `up -d --dry-run` afterwards recreates nothing.
- **Checked 2026-12-29 (c6b5796, a chat-service change only): every container still
  restarts.** The unchanged images keep their id (tenant-service and frontend: the same id for
  86fb51c and c6b5796), but Compose recreates a container whenever the image *name* in its
  config changes, and the name carried the commit (`tenant-service-${TRADELOOM_TAG}`).
  **Fixed the same day**: `update.sh` pulls `<image>-<sha>` with `docker pull` and tags each
  `<image>-deployed`, the names `docker-compose.prod.yml` runs, so Compose's config stays the
  same and it recreates only the containers whose image id changed (checked locally with two
  containers on one name: the unchanged one stays `Running`). Going back tags that commit's
  images; `remove_old_images` keeps the `-deployed` names. The first deploy with it ran the
  new script directly (the running `update.sh` is a copy taken before the merge, and the old
  one pulls through Compose, which would ask the registry for the `-deployed` names) and
  recreated every container once.
  **Confirmed on the next deploy (0aa7fce, a chat-service change only):** only
  `tradeloom-chat-service` and the one-off `tradeloom-migrate` were recreated; the other 16
  containers kept running.

## Verification

- A push with a failing test produces no images and `update.sh` refuses to deploy it.
- A frontend-only change recreates only `tradeloom-frontend` (`docker ps` uptimes).
- A deploy takes a few minutes and the server's load stays low meanwhile.
- A rollback to the previous commit's images works and `/api/health` is 200.
- The usual post-deploy checks (health, pages, widget check, migrations, error counts).

Effort: S (about half a day), plus the user creating a registry token if images are private.
