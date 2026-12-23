#!/usr/bin/env bash
# Decides whether the factory works on a pull request: only its own, and not
# once a person has taken over.
# Outputs: go (true|false), issue, model, round (fix rounds used, 0 to 2).
# With HEAD_SHA, the commit this run tested, it also stops when a newer one is
# on the pull request: that one has a run of its own.
# Needs PR, BOT (the App's login), GH_REPO, GH_TOKEN (pull requests, issues read).
set -euo pipefail

stop() {
  echo "go=false" >> "$GITHUB_OUTPUT"
  echo "::notice::$1"
  exit 0
}

pr=$(gh api "repos/$GH_REPO/pulls/$PR")
has_label() { jq -e --arg l "$1" 'any(.labels[]; .name == $l)' <<< "$2" > /dev/null; }

author=$(jq -r .user.login <<< "$pr")
[[ "$author" == "$BOT" ]] || stop "Opened by $author, not by $BOT."
[[ "$(jq -r .head.repo.full_name <<< "$pr")" == "$GH_REPO" ]] || stop "Comes from a fork."
! has_label needs-human "$pr" || stop "Has the label needs-human."

[[ -z "${HEAD_SHA:-}" || "$(jq -r .head.sha <<< "$pr")" == "$HEAD_SHA" ]] || stop "There are newer commits than the ones this run tested."

branch=$(jq -r .head.ref <<< "$pr")
[[ "$branch" =~ ^agent/issue-([0-9]+)-r[0-9]+$ ]] || stop "The branch $branch names no ticket."
issue="${BASH_REMATCH[1]}"

round=0
if has_label fix-round-1 "$pr"; then round=1; fi
if has_label fix-round-2 "$pr"; then round=2; fi

model=sonnet
if has_label hard "$(gh api "repos/$GH_REPO/issues/$issue")"; then model=opus; fi

{ echo "go=true"; echo "issue=$issue"; echo "model=$model"; echo "round=$round"; } >> "$GITHUB_OUTPUT"
echo "Ticket #$issue, $model, $round fix round(s) used."
