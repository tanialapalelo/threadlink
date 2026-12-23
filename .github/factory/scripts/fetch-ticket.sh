#!/usr/bin/env bash
# Writes the ticket an agent may read to .factory/issue.json.
# Anyone can write on a public issue, so only text from people with access to
# this repository gets through.
# Usage: fetch-ticket.sh ISSUE. Needs GH_REPO, GH_TOKEN (issues read).
set -euo pipefail
issue="$1"

ticket=$(gh api "repos/$GH_REPO/issues/$issue")
who=$(jq -r .author_association <<< "$ticket")
case "$who" in
  OWNER | MEMBER | COLLABORATOR) ;;
  *)
    echo "::error::Ticket #$issue was written by someone without access to this repository ($who)."
    exit 1
    ;;
esac

comments=$(gh api --paginate "repos/$GH_REPO/issues/$issue/comments?per_page=100" | jq -s 'add // []')

mkdir -p .factory
jq -n --argjson t "$ticket" --argjson c "$comments" '{
  number: $t.number, title: $t.title, body: $t.body,
  labels: [$t.labels[].name],
  comments: [$c[]
    | select(.author_association | IN("OWNER", "MEMBER", "COLLABORATOR"))
    | {author: .user.login, body}]
}' > .factory/issue.json

echo "Ticket #$issue: $(jq '.comments | length' .factory/issue.json) of $(jq length <<< "$comments") comments kept."
