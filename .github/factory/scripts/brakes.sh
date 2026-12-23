#!/usr/bin/env bash
# Decides whether the Developer may start on a ticket.
# Outputs: go (true|false), reason (one sentence when false), model.
# Needs ISSUE, ACTOR, GH_REPO, GH_TOKEN (issues and pull requests read).
set -euo pipefail

stop() {
  { echo "go=false"; echo "reason=$1"; } >> "$GITHUB_OUTPUT"
  echo "::notice::$1"
  exit 0
}

access=$(gh api "repos/$GH_REPO/collaborators/$ACTOR/permission" | jq -r .permission)
case "$access" in
  admin | maintain | write) ;;
  *) stop "Only people with write access can start the Developer." ;;
esac

ticket=$(gh api "repos/$GH_REPO/issues/$ISSUE")
[[ "$(jq -r .state <<< "$ticket")" == open ]] || stop "This ticket is closed."

case "$(jq -r .author_association <<< "$ticket")" in
  OWNER | MEMBER | COLLABORATOR) ;;
  *) stop "This ticket was written by someone without access to this repository. Write your own ticket with what you want built." ;;
esac

# Not from forks: otherwise anyone could stop the factory with a branch name.
open=$(gh api --paginate "repos/$GH_REPO/pulls?state=open&per_page=100" |
  jq -rs --arg repo "$GH_REPO" 'add // []
    | [.[] | select(.head.repo.full_name == $repo and (.head.ref | startswith("agent/"))) | "#\(.number)"] | join(", ")')
[[ -z "$open" ]] || stop "Agent PR $open is still open, and the factory works on one ticket at a time."

model=sonnet
if jq -e 'any(.labels[]; .name == "hard")' <<< "$ticket" > /dev/null; then
  model=opus
fi
{ echo "go=true"; echo "model=$model"; } >> "$GITHUB_OUTPUT"
