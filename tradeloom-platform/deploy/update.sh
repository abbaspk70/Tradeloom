#!/bin/sh
# Update the server to the latest main (docs/deploy.md → Updating after a change):
# a database dump first, then pull, build, restart, clear the build cache, and
# wait for /api/health. Stops at the first failing step and says which one.
#
#   /opt/tradeloom/tradeloom-platform/deploy/update.sh
set -eu

# git pull may replace this file while it runs; sh reads scripts as it goes, so run a copy
if [ -z "${TRADELOOM_UPDATE_PLATFORM:-}" ]; then
  TRADELOOM_UPDATE_PLATFORM=$(cd "$(dirname "$0")/.." && pwd)
  export TRADELOOM_UPDATE_PLATFORM
  COPY=$(mktemp)
  cp "$0" "$COPY"
  exec sh -c 'trap "rm -f \"$1\"" EXIT; sh "$1"' sh "$COPY"
fi

PLATFORM=$TRADELOOM_UPDATE_PLATFORM
REPO=$(cd "$PLATFORM/.." && pwd)
HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:4000/api/health}
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"

step() { echo; echo "== $*"; }
fail() { echo; echo "UPDATE FAILED: $*" >&2; exit 1; }

step "1/5 Database dump before the update"
"$PLATFORM/deploy/backup.sh" || fail "the backup did not complete; nothing was changed"

step "2/5 Pull main"
cd "$REPO"
BEFORE=$(git rev-parse --short HEAD)
git pull --ff-only || fail "git pull (local changes on the server?); nothing was changed"
AFTER=$(git rev-parse --short HEAD)
if [ "$BEFORE" = "$AFTER" ]; then
  echo "Already at $AFTER; rebuilding anyway"
else
  echo "$BEFORE -> $AFTER"
  git log --oneline "$BEFORE..$AFTER"
fi

step "3/5 Build and restart (the running version serves until its container is replaced)"
cd "$PLATFORM"
$COMPOSE up -d --build || fail "build or start; the code is at $AFTER (go back: git checkout $BEFORE, then run this again)"
# The Caddyfile is a bind-mounted file: a pull replaces it, and the running proxy keeps
# the old one until its container is recreated (a second's pause for the site)
if [ "$BEFORE" != "$AFTER" ] && git -C "$REPO" diff --name-only "$BEFORE" "$AFTER" | grep -q '^tradeloom-platform/deploy/Caddyfile$'; then
  echo "Caddyfile changed: recreating the proxy"
  $COMPOSE up -d --force-recreate --no-deps proxy || fail "proxy restart; the code is at $AFTER"
fi

step "4/5 Clear the build cache"
docker builder prune -af > /dev/null && echo "done"

step "5/5 Health"
tries=0
until curl -fsS --max-time 5 "$HEALTH_URL" > /dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -ge 36 ] && fail "not healthy after 3 minutes: $(curl -s --max-time 5 "$HEALTH_URL" || echo 'no answer') (logs: $COMPOSE logs --tail 50)"
  sleep 5
done
echo "healthy"

echo
echo "UPDATED to $AFTER (was $BEFORE)"
