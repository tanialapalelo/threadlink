#!/usr/bin/env bash
# Writes the ticket an agent may read to .factory/issue.json.
# Anyone can write on a public issue, so only text from people with access to
# this repository gets through.
# Usage: fetch-ticket.sh ISSUE. Needs GH_REPO, GH_TOKEN (issues read).
set -euo pipefail
issue="$1"

mkdir -p .factory
# Through files, not arguments: Linux takes at most 128 KB per argument, and
# anyone can write more than that in comments.
raw=$(mktemp -d)
trap 'rm -rf "$raw"' EXIT

gh api "repos/$GH_REPO/issues/$issue" > "$raw/ticket.json"
who=$(jq -r .author_association "$raw/ticket.json")
case "$who" in
  OWNER | MEMBER | COLLABORATOR) ;;
  *)
    echo "::error::Ticket #$issue was written by someone without access to this repository ($who)."
    exit 1
    ;;
esac

gh api --paginate "repos/$GH_REPO/issues/$issue/comments?per_page=100" > "$raw/comments.json"

jq -n --slurpfile t "$raw/ticket.json" --slurpfile pages "$raw/comments.json" '$t[0] | {
  number, title, body,
  labels: [.labels[].name],
  comments: [$pages[][]
    | select(.author_association | IN("OWNER", "MEMBER", "COLLABORATOR"))
    | {author: .user.login, body}]
}' > .factory/issue.json

echo "Ticket #$issue: $(jq '.comments | length' .factory/issue.json) of $(jq -s 'map(length) | add // 0' "$raw/comments.json") comments kept."
