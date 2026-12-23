#!/usr/bin/env bash
# Posts the Reviewer's report on the pull request.
# Needs VERDICT, REPORT, PR, ISSUE, MODEL, RUN_URL, GH_REPO,
# GH_TOKEN (pull requests write).
set -euo pipefail

body=$(mktemp)
case "$VERDICT" in
  pass) title="### Review: pass" ;;
  fail) title="### Review: changes needed" ;;
  *)
    printf '### Review: no result\n\nThe Reviewer agent gave no verdict. Open the [run](%s) and choose "Re-run failed jobs".\n' "$RUN_URL" > "$body"
    gh pr comment "$PR" --body-file "$body"
    exit 0
    ;;
esac

{
  printf '%s\n\n' "$title"
  jq -r '.summary, "", "#### Standards", "", .standards_markdown' <<< "$REPORT"
  printf '\n#### Ticket #%s\n\n' "$ISSUE"
  jq -r .spec_markdown <<< "$REPORT"
  printf '\n---\n_Reviewer agent, %s, [run](%s)_\n' "$MODEL" "$RUN_URL"
} > "$body"
gh pr comment "$PR" --body-file "$body"
