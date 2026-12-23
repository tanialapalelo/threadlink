#!/usr/bin/env bash
# Reads the structured answer of QA or the Reviewer from OUT.
# Outputs: verdict (pass|fail|error), report (the answer as one line of JSON).
# Exits 1 without a usable verdict, so "Re-run failed jobs" repeats the agent.
# Usage: read-verdict.sh qa|review
set -euo pipefail

verdict=error
report='{}'
answer=$(jq -r '.verdict // empty' 2> /dev/null <<< "${OUT:-}" || true)
if [[ "$answer" == pass || "$answer" == fail ]]; then
  verdict="$answer"
  report=$(jq -c . <<< "$OUT")
fi

{ echo "verdict=$verdict"; echo "report=$report"; } >> "$GITHUB_OUTPUT"
echo "$1: $verdict"
if [[ "$verdict" == error ]]; then
  echo "::error::The $1 agent gave no result. It crashed or ran out of turns; see the log above."
  exit 1
fi
