#!/usr/bin/env bash
# Starts one version of ThreadLink: backs up, downloads the images, starts them
# and checks that this version answers. Also the way back to an older version.
#
#   deploy/deploy.sh <commit>
#
# <commit> is the full hash of a commit whose images are on ghcr.io, see
# docs/deploy.md. SETTINGS is the file with the settings.
set -euo pipefail

usage="usage: deploy/deploy.sh <full commit hash>"
version=${1:?$usage}
[[ $version =~ ^[0-9a-f]{40}$ ]] || { echo "$usage" >&2; exit 2; }

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
settings=${SETTINGS:-$(dirname "$(dirname "$here")")/stack.env}
[[ -f $settings ]] || { echo "no settings file at $settings" >&2; exit 2; }

export VERSION=$version
compose() { docker compose --env-file "$settings" -f "$here/compose.yml" "$@"; }

# Before anything changes: a missing setting or image stops here.
compose config --quiet
[[ -n ${SKIP_PULL:-} ]] || compose pull --quiet

before=$(compose ps --format '{{.Image}}' api)
before=${before##*:}
database=$(compose ps --quiet db)
# There is data, but the database is stopped: the backup needs it running.
if [[ -z $database ]] && docker volume inspect "${PROJECT:-threadlink-live}_db-data" >/dev/null 2>&1; then
	compose up -d --wait db
	database=$(compose ps --quiet db)
fi
if [[ -n $database ]]; then
	DB_CONTAINER=$database "$here/backup.sh"
fi

failed() {
	echo "$version did not start. The logs:" >&2
	compose logs --tail 30 api web >&2
	[[ -z $before || $before == "$version" ]] || echo "back to the version before: deploy/deploy.sh $before" >&2
	exit 1
}
compose up -d --wait --wait-timeout 180 || failed

address=$(compose port api 8080)
health=$(curl -fsS --max-time 10 "http://$address/health") || failed
[[ $health == *"\"version\":\"$version\""* ]] || { echo "$health" >&2; failed; }

echo "running $version"
if [[ -n $before && $before != "$version" ]]; then
	echo "back to the version before: deploy/deploy.sh $before"
fi
