#!/usr/bin/env bash
# Checks an agent's commits before they are pushed: there is at least one, every
# message passes the commit-msg hook, and none touches the factory itself.
# Never checks TIP out: the hook and this script are those of the current branch.
# Usage: check-commits.sh BASE TIP
set -euo pipefail
base="$1"
tip="$2"

count=$(git rev-list --count "$base..$tip")
if (( count == 0 )); then
  echo "::error::The agent made no commits."
  exit 1
fi

# Every commit counts, not only the end result. --no-renames shows a moved file
# under its old name too.
protected=$(git log -m --no-renames --format= --name-only -z "$base..$tip" | tr '\0' '\n' |
  grep -E '^(\.github|\.githooks|\.claude)(/|$)|^\.mcp\.json$' | sort -u || true)
if [[ -n "$protected" ]]; then
  echo "::error::Agents may not change the factory, the git hooks or Claude's settings: ${protected//$'\n'/, }"
  exit 1
fi

msg=$(mktemp)
trap 'rm -f "$msg"' EXIT
for sha in $(git rev-list "$base..$tip"); do
  git log -1 --format=%B "$sha" > "$msg"
  if ! .githooks/commit-msg "$msg"; then
    echo "::error::The commit-msg hook rejects the message of $sha."
    exit 1
  fi
done

echo "$count commit(s) fine:"
git log --oneline "$base..$tip"
