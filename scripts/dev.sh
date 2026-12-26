#!/usr/bin/env bash
# Runs the API and the web app together. Ctrl+C stops both, and so does
# either one failing. Use it through `make dev`.
set -euo pipefail
cd "$(dirname "$0")/.."

for port in "$API_PORT" "$WEB_PORT"; do
  if (exec 3<> "/dev/tcp/127.0.0.1/$port") 2> /dev/null; then
    echo "Port $port is already in use. Stop that program, or choose others:"
    echo "  make dev API_PORT=8081 WEB_PORT=3001"
    exit 1
  fi
done

(cd apps/api && go build -o bin/api ./cmd/api)
# Also after a pull that added a package: the lock file is then newer than the
# copy npm writes when it installs.
if [[ apps/web/package-lock.json -nt apps/web/node_modules/.package-lock.json ]]; then
  (cd apps/web && npm ci --no-audit --no-fund)
fi

pids=()
stop() {
  trap - EXIT INT TERM
  kill "${pids[@]}" 2> /dev/null || true
  wait 2> /dev/null || true
}
trap stop EXIT
trap 'exit 0' INT TERM

# Fake and public, for this computer only.
signing_key="${JWT_SIGNING_KEY:-local-only-fake-signing-key-not-secret}" # gitleaks:allow
push_key="$(printf %s local-only-fake-push-key-notreal | base64)"
# Test sign-in is on in both, so /signin works without Google. Google sign-in
# works too when GOOGLE_CLIENT_ID is set in the shell.
google_client_id="${GOOGLE_CLIENT_ID:-}"
APP_ENV=development PORT="$API_PORT" JWT_SIGNING_KEY="$signing_key" TEST_LOGIN=true GOOGLE_CLIENT_ID="$google_client_id" \
  VAPID_PRIVATE_KEY="$push_key" VAPID_SUBJECT=https://localhost apps/api/bin/api &
pids+=($!)
(cd apps/web && TEST_LOGIN=true GOOGLE_CLIENT_ID="$google_client_id" API_INTERNAL_URL="http://localhost:$API_PORT" exec node_modules/.bin/next dev --port "$WEB_PORT") &
pids+=($!)

# bash 3 on macOS has no `wait -n`.
while kill -0 "${pids[0]}" 2> /dev/null && kill -0 "${pids[1]}" 2> /dev/null; do
  sleep 1
done
echo "The API or the web app stopped, stopping the other."
exit 1
