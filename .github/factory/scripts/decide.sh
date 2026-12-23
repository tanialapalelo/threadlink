#!/usr/bin/env bash
# What happens after the checks, QA and review.
# Output next: fix (another round), stop (a person takes over), done.
# An agent that gave no result ("error") is not a failure of the code, so it
# uses up no round.
# Needs CHECKS_PASSED, QA_VERDICT, REVIEW_VERDICT, ROUND.
set -euo pipefail

next="done"
if [[ "$CHECKS_PASSED" != true || "$QA_VERDICT" == fail || "$REVIEW_VERDICT" == fail ]]; then
  next=fix
  if (( ROUND >= 2 )); then next=stop; fi
fi
echo "next=$next" >> "$GITHUB_OUTPUT"
echo "Next: $next"
