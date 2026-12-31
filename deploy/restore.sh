#!/bin/sh
# Goes back to a backup. It is restored next to the live database first, so a
# bad file changes nothing. The state before is saved with backup.sh.
#
#   deploy/restore.sh /var/backups/threadlink/threadlink-20270101T020000Z.dump
#
# The API is stopped and stays stopped: start it with deploy/deploy.sh.
set -eu

file=${1:?give the backup to go back to}
DB_CONTAINER=${DB_CONTAINER:-threadlink-live-db-1}
API_CONTAINER=${API_CONTAINER:-threadlink-live-api-1}
export DB_CONTAINER
new=threadlink_restored

run() { docker exec -i "$DB_CONTAINER" "$@"; }

trap 'run dropdb -U postgres --if-exists "$new" >/dev/null 2>&1' EXIT
run dropdb -U postgres --if-exists "$new" 2>/dev/null
run createdb -U postgres -O threadlink "$new"
run pg_restore -U postgres -d "$new" --exit-on-error <"$file"

docker stop "$API_CONTAINER" >/dev/null
# Keeps every file, also the old one that is being restored.
KEEP_DAYS=36500 "$(dirname "$0")/backup.sh"
run dropdb -U postgres --force threadlink
run psql -U postgres -d postgres -q -v ON_ERROR_STOP=1 -c "ALTER DATABASE $new RENAME TO threadlink"
echo "restored $file"
echo "now start the version that belongs to it: deploy/deploy.sh <commit>"
