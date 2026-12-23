#!/usr/bin/env bash
# Takes the commits an agent handed over and checks them. The bundle was made on
# the agent's machine, so nothing it says about itself counts: tags stay out, the
# starting point comes from GitHub, and refs are named in full, because a tag
# wins over a branch with the same name.
# Usage: take-commits.sh BUNDLE BRANCH FROM. FROM is the branch on GitHub that
# the agent started from: main, or BRANCH itself in a fix round.
set -euo pipefail
bundle="$1"
branch="refs/heads/$2"
from="refs/remotes/origin/$3"

git fetch -q --no-tags "$bundle" "HEAD:$branch"
"$(dirname "$0")/check-commits.sh" "$from" "$branch"
