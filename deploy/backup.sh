#!/bin/sh
# Saves the whole database into one file, which only this user can read, and
# removes files older than KEEP_DAYS.
#
#   deploy/backup.sh
set -eu
umask 077

DIR=${BACKUP_DIR:-/var/backups/threadlink}
CONTAINER=${DB_CONTAINER:-threadlink-live-db-1}
KEEP_DAYS=${KEEP_DAYS:-14}

mkdir -p "$DIR"
file="$DIR/threadlink-$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "$file.part"' EXIT

docker exec "$CONTAINER" pg_dump -U postgres -d threadlink -Fc >"$file.part"
# A copy that cannot be read is no copy.
docker exec -i "$CONTAINER" pg_restore --list <"$file.part" >/dev/null
mv "$file.part" "$file"

# Only after a new one was saved, so a failure never removes the last good one.
find "$DIR" -maxdepth 1 -name 'threadlink-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "saved $file"
