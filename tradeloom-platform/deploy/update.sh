#!/bin/sh
# Update the server (docs/deploy.md → Updating after a change). Nothing is built here:
# GitHub Actions builds and tests every push to main (.github/workflows/images.yml) and
# this script deploys that commit's images. Stops at the first failing step and says which.
#
#   deploy/update.sh          the latest main: a database dump, wait for the commit's images,
#                             git merge, pull the images, restart what changed, health
#   deploy/update.sh <sha>    go back (or forward) to the images of that commit: no git
#                             change and no migrations (the database stays as it is)
set -eu

# git merge may replace this file while it runs; sh reads scripts as it goes, so run a copy
if [ -z "${TRADELOOM_UPDATE_PLATFORM:-}" ]; then
  TRADELOOM_UPDATE_PLATFORM=$(cd "$(dirname "$0")/.." && pwd)
  export TRADELOOM_UPDATE_PLATFORM
  COPY=$(mktemp)
  cp "$0" "$COPY"
  exec sh -c 'copy=$1; shift; trap "rm -f \"$copy\"" EXIT; sh "$copy" "$@"' sh "$COPY" "$@"
fi

PLATFORM=$TRADELOOM_UPDATE_PLATFORM
REPO=$(cd "$PLATFORM/.." && pwd)
HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:4000/api/health}
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
REGISTRY=ghcr.io/abbaspk70/tradeloom
# The services whose images come from the registry (docker-bake.hcl), each image named as
# its service; migrate runs first
APPS="tenant-service auth-service entity-service node-service image-service service-service integration-service notification-service chat-service billing-service api-gateway frontend mcp-server website"

step() { echo; echo "== $*"; }

# One update at a time: a second one while this runs left every container `Created`
# on 2026-12-24 (docs/deploy.md → Updating)
exec 9>/tmp/tradeloom-update.lock
flock -n 9 || { echo "UPDATE FAILED: another update is running; nothing was changed" >&2; exit 1; }

# `up -d`, and once more if it fails: a failed start can leave the old containers stopped
# and a half-made one named <id>_tradeloom-… in the way (the site down, not on the old
# version). That one never ran: it is removed before the second try.
start() {
  $COMPOSE up -d "$@" && return 0
  echo "start failed: removing half-made containers and trying once more in 10 s"
  docker ps -a --filter status=created --format '{{.ID}} {{.Names}}' |
    grep -E ' [0-9a-f]{12}_tradeloom-' | cut -d' ' -f1 | xargs -r docker rm || true
  sleep 10
  $COMPOSE up -d "$@"
}
fail() { echo; echo "UPDATE FAILED: $*" >&2; exit 1; }

# The deployed commit lives in .env (TRADELOOM_TAG): the images to keep and to go back to
current_tag() { sed -n 's/^TRADELOOM_TAG=//p' "$PLATFORM/.env" | tail -1; }
save_tag() {
  python3 - "$PLATFORM/.env" "$1" <<'EOF'
import os, sys
path, tag = sys.argv[1], sys.argv[2]
lines = [line for line in open(path).read().splitlines() if not line.startswith('TRADELOOM_TAG=')]
lines.append(f'TRADELOOM_TAG={tag}')
temp = path + '.tmp'
with open(temp, 'w') as file:
    file.write('\n'.join(lines) + '\n')
os.chmod(temp, os.stat(path).st_mode)
os.replace(temp, path)
EOF
}

# Pull a commit's images (<image>-<sha>); nothing running changes
pull_images() {
  for image in "$@"; do
    docker pull --quiet "$REGISTRY:$image-$TAG" > /dev/null || return 1
  done
}

# Name them <image>-deployed, the names docker-compose.prod.yml runs: the names stay the
# same, so `up -d` recreates only the containers whose image changed
tag_deployed() {
  for image in "$@"; do
    docker tag "$REGISTRY:$image-$TAG" "$REGISTRY:$image-deployed" || return 1
  done
}

wait_healthy() {
  tries=0
  until curl -fsS --max-time 5 "$HEALTH_URL" > /dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -ge 36 ] && fail "not healthy after 3 minutes: $(curl -s --max-time 5 "$HEALTH_URL" || echo 'no answer') (logs: $COMPOSE logs --tail 50; back to the previous images: deploy/update.sh $PREVIOUS)"
    sleep 5
  done
  echo "healthy"
}

# Keep the running images (-deployed and this commit's) and the previous ones (for going
# back); remove older ones (an image also named otherwise only loses that name)
remove_old_images() {
  docker image ls "$REGISTRY" --format '{{.Tag}}' | while read -r image_tag; do
    case "$image_tag" in
      *-deployed | *-"$TAG" | *-"$PREVIOUS") ;;
      *) docker image rm "$REGISTRY:$image_tag" > /dev/null 2>&1 || true ;;
    esac
  done
  echo "kept the images of $(echo "$TAG" | cut -c1-7) and of the previous deploy ($(echo "$PREVIOUS" | cut -c1-7))"
}

cd "$PLATFORM"
PREVIOUS=$(current_tag)

if [ $# -gt 0 ]; then
  TAG=$1
  echo "$TAG" | grep -Eq '^[0-9a-f]{40}$' || fail "give the full 40-character commit sha"

  step "1/4 Database dump"
  "$PLATFORM/deploy/backup.sh" || fail "the backup did not complete; nothing was changed"

  step "2/4 Pull the images of $TAG"
  # shellcheck disable=SC2086
  pull_images $APPS || fail "no images for $TAG (was its Images run successful?); nothing was changed"

  step "3/4 Restart on them (no migrations; the code stays at $(git -C "$REPO" rev-parse --short HEAD))"
  # shellcheck disable=SC2086
  tag_deployed $APPS || fail "naming the images; back: deploy/update.sh $PREVIOUS"
  save_tag "$TAG"
  # shellcheck disable=SC2086
  start --no-deps $APPS || fail "start; back: deploy/update.sh $PREVIOUS"

  step "4/4 Health"
  wait_healthy
  remove_old_images
  echo
  echo "RUNNING the images of $TAG (were $PREVIOUS)"
  exit 0
fi

step "1/6 Database dump before the update"
"$PLATFORM/deploy/backup.sh" || fail "the backup did not complete; nothing was changed"

step "2/6 Fetch main"
cd "$REPO"
BEFORE=$(git rev-parse --short HEAD)
git fetch --quiet origin main || fail "git fetch; nothing was changed"
TAG=$(git rev-parse origin/main)
AFTER=$(git rev-parse --short "$TAG")
if [ "$BEFORE" = "$AFTER" ]; then
  echo "Already at $AFTER; starting its images anyway"
else
  echo "$BEFORE -> $AFTER"
  git log --oneline "$BEFORE..$AFTER"
fi

step "3/6 Wait for the images of $AFTER (tests, then the build in GitHub Actions)"
python3 "$PLATFORM/deploy/wait-for-images.py" "$TAG" || fail "no images for $AFTER; nothing was changed"
git merge --quiet --ff-only "$TAG" || fail "git merge (local changes on the server?); nothing was changed"

step "4/6 Pull the images"
cd "$PLATFORM"
# shellcheck disable=SC2086
pull_images migrate $APPS || fail "image pull; the code is at $AFTER, the old images still run (go back: git checkout $BEFORE)"

step "5/6 Migrations, then restart the services whose image changed"
# shellcheck disable=SC2086
tag_deployed migrate $APPS || fail "naming the images; the code is at $AFTER (back to the previous images: deploy/update.sh $PREVIOUS)"
save_tag "$TAG"
start || fail "start; the code is at $AFTER (back to the previous images: deploy/update.sh $PREVIOUS)"
# The Caddyfile is a bind-mounted file: a merge replaces it, and the running proxy keeps
# the old one until its container is recreated (a second's pause for the site)
if [ "$BEFORE" != "$AFTER" ] && git -C "$REPO" diff --name-only "$BEFORE" "$AFTER" | grep -q '^tradeloom-platform/deploy/Caddyfile$'; then
  echo "Caddyfile changed: recreating the proxy"
  $COMPOSE up -d --force-recreate --no-deps proxy || fail "proxy restart; the code is at $AFTER"
fi

step "6/6 Health"
wait_healthy
remove_old_images

echo
echo "UPDATED to $AFTER (was $BEFORE)"
