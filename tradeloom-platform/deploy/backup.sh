#!/bin/sh
# Nightly database dump on the server (cron, see docs/deploy.md).
# Writes a compressed pg_dump (custom format) of the running tradeloom-postgres
# container to BACKUP_DIR, keeps it only if pg_restore can read it back, and
# deletes dumps older than BACKUP_KEEP_DAYS. The container's local socket needs
# no password, so no secret is used here.
set -eu

DIR=${BACKUP_DIR:-/var/backups/tradeloom}
KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}
STAMP=$(date -u +%Y%m%d-%H%M%S)
NAME="tradeloom-$STAMP.dump"
PARTIAL="$DIR/.$NAME.partial"

umask 077
mkdir -p "$DIR"
trap 'rm -f "$PARTIAL"' EXIT

docker exec tradeloom-postgres pg_dump -U postgres -d tradeloom -Fc -Z 9 > "$PARTIAL"
# A dump pg_restore cannot list would not restore either: fail instead of keeping it
docker exec -i tradeloom-postgres pg_restore --list < "$PARTIAL" > /dev/null
mv "$PARTIAL" "$DIR/$NAME"

find "$DIR" -name 'tradeloom-*.dump' -mtime +"$KEEP_DAYS" -delete

echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) backup ok $NAME $(du -h "$DIR/$NAME" | cut -f1)"
