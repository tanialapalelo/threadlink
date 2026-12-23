#!/usr/bin/env bash
# Posts QA's report on the pull request. Screenshots go to the branch
# qa-screenshots, which is never merged, so that they show in the comment.
# Needs VERDICT, REPORT, PR, MODEL, RUN_URL, GH_REPO, GITHUB_RUN_ID,
# GH_TOKEN (contents and pull requests write); the pictures in qa-artifacts/.
set -euo pipefail

body=$(mktemp)
if [[ "$VERDICT" != pass && "$VERDICT" != fail ]]; then
  printf '### QA: no result\n\nThe QA agent gave no verdict. Open the [run](%s) and choose "Re-run failed jobs".\n' "$RUN_URL" > "$body"
  gh pr comment "$PR" --body-file "$body"
  exit 0
fi

make_branch() {
  if gh api "repos/$GH_REPO/branches/qa-screenshots" > /dev/null 2>&1; then return; fi
  local tree commit
  tree=$(jq -n '{tree: [{path: "README.md", mode: "100644", type: "blob",
      content: "Screenshots from the QA agent. Not code: never merge this branch.\n"}]}' |
    gh api -X POST "repos/$GH_REPO/git/trees" --input - --jq .sha)
  commit=$(jq -n --arg t "$tree" '{message: "chore(qa): start the screenshots branch", tree: $t, parents: []}' |
    gh api -X POST "repos/$GH_REPO/git/commits" --input - --jq .sha)
  gh api -X POST "repos/$GH_REPO/git/refs" -f ref=refs/heads/qa-screenshots -f sha="$commit" > /dev/null
}

{ printf '### QA: %s\n\n' "$VERDICT"; jq -r .report_markdown <<< "$REPORT"; } > "$body"

shots=$(jq -r '.screenshots[:6][] | [.file, (.caption | gsub("[\r\n\\[\\]]+"; " "))] | @tsv' <<< "$REPORT")
if [[ -n "$shots" ]]; then
  make_branch
  while IFS=$'\t' read -r file caption; do
    name=$(basename "$file")
    if ! [[ "$name" =~ ^[A-Za-z0-9._-]+\.(png|jpe?g)$ && -f "qa-artifacts/$name" ]]; then
      echo "::warning::Skipped the screenshot $file"
      continue
    fi
    to="pr-$PR/run-$GITHUB_RUN_ID-${GITHUB_RUN_ATTEMPT:-1}/$name"
    if ! base64 < "qa-artifacts/$name" | tr -d '\n' |
      jq -Rs --arg m "chore(qa): add a screenshot for #$PR" '{message: $m, branch: "qa-screenshots", content: .}' |
      gh api -X PUT "repos/$GH_REPO/contents/$to" --input - > /dev/null; then
      echo "::warning::Could not upload the screenshot $file"
      continue
    fi
    printf '\n**%s**\n\n![%s](https://raw.githubusercontent.com/%s/qa-screenshots/%s)\n' \
      "$caption" "$caption" "$GH_REPO" "$to" >> "$body"
  done <<< "$shots"
fi

printf '\n---\n_QA agent, %s, [run](%s)_\n' "$MODEL" "$RUN_URL" >> "$body"
gh pr comment "$PR" --body-file "$body"
