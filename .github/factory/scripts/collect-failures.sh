#!/usr/bin/env bash
# Writes everything that failed to .factory/failures.md, for a fix round.
# Needs PR, GH_REPO, GITHUB_RUN_ID, CHECKS_PASSED, QA_VERDICT, QA_REPORT,
# REVIEW_VERDICT, REVIEW_REPORT, GH_TOKEN (actions read).
set -euo pipefail
mkdir -p .factory

{
  echo "# What failed on PR #$PR"

  if [[ "$CHECKS_PASSED" != true ]]; then
    printf '\n## Checks\n\nRun `make check` to see the same failures here.\n'
    gh api --paginate "repos/$GH_REPO/actions/runs/$GITHUB_RUN_ID/jobs?per_page=100" |
      jq -r '.jobs[] | select(.conclusion == "failure") | "\(.id)\t\(.name)"' |
      while IFS=$'\t' read -r id name; do
        printf '\n### %s (last 150 lines)\n\n```\n' "$name"
        { gh api "repos/$GH_REPO/actions/jobs/$id/logs" || echo "(no log)"; } |
          tail -n 150 | sed -E 's/^[0-9T:.-]+Z //'
        printf '```\n'
      done
  fi

  if [[ "$QA_VERDICT" == fail ]]; then
    printf '\n## QA\n\n'
    jq -r .report_markdown <<< "$QA_REPORT"
  fi

  if [[ "$REVIEW_VERDICT" == fail ]]; then
    printf '\n## Review\n\n'
    jq -r '.summary, "", "### Standards", "", .standards_markdown, "", "### Ticket", "", .spec_markdown' <<< "$REVIEW_REPORT"
  fi
} > .factory/failures.md

wc -l .factory/failures.md
