#!/bin/sh
# Proves that a backup works: restores it into a separate database, counts what
# is in it and removes that database again. The live one is never touched.
#
#   deploy/restore-check.sh /var/backups/threadlink/threadlink-20270101T020000Z.dump
set -eu

file=${1:?give the backup to check}
CONTAINER=${DB_CONTAINER:-threadlink-live-db-1}
check=threadlink_restore_check

run() { docker exec -i "$CONTAINER" "$@"; }
count() {
	run psql -U postgres -d "$1" -At -v ON_ERROR_STOP=1 -c \
		"SELECT (SELECT count(*) FROM users) || ' people, ' || (SELECT count(*) FROM spaces) || ' spaces, ' || (SELECT count(*) FROM links) || ' links, ' || (SELECT count(*) FROM notes) || ' notes'"
}
trap 'run dropdb -U postgres --if-exists "$check" >/dev/null 2>&1' EXIT

run dropdb -U postgres --if-exists "$check" 2>/dev/null
run createdb -U postgres "$check"
run pg_restore -U postgres -d "$check" --exit-on-error <"$file"
saved=$(count "$check")
live=$(count threadlink)
echo "in the backup: $saved"
echo "live now:      $live"
