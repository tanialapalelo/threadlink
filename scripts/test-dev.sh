#!/usr/bin/env bash
# Checks when scripts/dev.sh installs the web packages. Nothing real is built
# or started: go, npm, the API and Next.js are stand-ins in a temporary folder.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT

mkdir -p "$tmp/scripts" "$tmp/fake" "$tmp/apps/api/bin" "$tmp/apps/web"
cp "$repo/scripts/dev.sh" "$tmp/scripts/dev.sh"
touch "$tmp/apps/web/package-lock.json"

printf '#!/bin/sh\nexit 0\n' > "$tmp/fake/go"
cat > "$tmp/fake/npm" <<'NPM'
#!/bin/sh
echo install >> ../../installs
mkdir -p node_modules/.bin
printf '#!/bin/sh\nexit 0\n' > node_modules/.bin/next
chmod +x node_modules/.bin/next
touch node_modules/.package-lock.json
NPM
cp "$tmp/fake/go" "$tmp/apps/api/bin/api"
chmod +x "$tmp/fake/go" "$tmp/fake/npm" "$tmp/apps/api/bin/api"

failed=0
# expect <number of installs so far> <case>
expect() {
  # The stand-ins stop at once, so dev.sh exits with an error every time.
  PATH="$tmp/fake:$PATH" API_PORT=58231 WEB_PORT=58232 bash "$tmp/scripts/dev.sh" > /dev/null 2>&1 || true
  got=0
  [[ -f "$tmp/installs" ]] && got=$(($(wc -l < "$tmp/installs")))
  if [[ "$got" != "$1" ]]; then
    echo "FAIL: $2: $got installs, want $1"
    failed=1
  fi
}

expect 1 "nothing installed yet"
expect 1 "packages are up to date"
touch -t 200001010000 "$tmp/apps/web/node_modules/.package-lock.json"
expect 2 "package-lock.json changed after the last install"

[[ "$failed" == 0 ]] && echo "dev: all cases pass"
exit "$failed"
