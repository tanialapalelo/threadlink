#!/usr/bin/env bash
# Checks .githooks/commit-msg against messages it must accept and reject.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

msg=$(mktemp)
trap 'rm -f "$msg"' EXIT
failed=0

check() { # check accept|reject "message"
  printf '%s\n' "$2" > "$msg"
  local got=accept
  .githooks/commit-msg "$msg" > /dev/null 2>&1 || got=reject
  if [[ "$got" != "$1" ]]; then
    echo "FAIL: expected $1, got $got: ${2%%$'\n'*}"
    failed=1
  fi
}

[[ -x .githooks/commit-msg ]] || { echo "FAIL: .githooks/commit-msg is missing or not executable"; exit 1; }

check accept "feat(api): add version to health"
check accept "chore: update next"
check accept "Merge branch 'main'"
check accept $'# a comment from the template\nfix(web): keep the draft'
check reject "Add version"
check reject "feat: Add version"
check reject "feat: add version."
check reject "feat: $(printf 'a%.0s' {1..80})"
check reject $'feat: add version\n\nCo-Authored-By: X <x@example.com>'
check reject ""

(( failed == 0 )) && echo "commit-msg: all cases pass"
exit "$failed"
