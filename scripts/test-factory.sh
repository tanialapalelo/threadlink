#!/usr/bin/env bash
# Tests the scripts in .github/factory/scripts without GitHub. A fake `gh`
# answers from files; the git cases use temporary repositories.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
root=$PWD
scripts="$root/.github/factory/scripts"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failed=0
passed=0

ok() { passed=$((passed + 1)); }
bad() { echo "FAIL: $1"; failed=1; }
same() { # same "case" expected got
  if [[ "$2" == "$3" ]]; then ok; else bad "$1: expected '$2', got '$3'"; fi
}

# --- fake gh: `gh api [--paginate] PATH` prints $GH_FAKE/<PATH, symbols as _>.json,
# an upload fails when the file exists already, as on GitHub, and
# `gh pr comment N --body-file F` keeps the comment in $GH_FAKE/comment.md
mkdir -p "$tmp/bin" "$tmp/gh"
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
if [[ "$1 $2" == "pr comment" ]]; then cp "$5" "$GH_FAKE/comment.md"; exit; fi
if [[ "$1 $2 $3" == "api -X PUT" ]]; then
  cat > /dev/null
  mkdir "$GH_FAKE/put_$(tr -c 'a-zA-Z0-9\n' _ <<< "$4")" 2> /dev/null || { echo "fake gh: 422, sha is missing" >&2; exit 1; }
  exit
fi
[[ "$1" == api ]] || { echo "fake gh: only 'api' is faked, got: $*" >&2; exit 1; }
shift
[[ "$1" == --paginate ]] && shift
file="$GH_FAKE/$(tr -c 'a-zA-Z0-9\n' _ <<< "$1").json"
[[ -f "$file" ]] || { echo "fake gh: no answer for $1 ($file)" >&2; exit 1; }
cat "$file"
GH
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" GH_FAKE="$tmp/gh" GH_REPO=o/r
answer() { cat > "$GH_FAKE/$(tr -c 'a-zA-Z0-9\n' _ <<< "$1").json"; }

run() { # run script [args]: fresh $GITHUB_OUTPUT, sets $status
  export GITHUB_OUTPUT="$tmp/out"
  : > "$GITHUB_OUTPUT"
  status=0
  "$scripts/$1" "${@:2}" > "$tmp/log" 2>&1 || status=$?
}
out() { sed -n "s/^$1=//p" "$tmp/out"; }

# --- fetch-ticket.sh
issue() { # issue association state labels-json
  printf '{"number":7,"title":"T","body":"B","state":"%s","author_association":"%s","labels":%s}' "$2" "$1" "$3" |
    answer repos/o/r/issues/7
}
mkdir -p "$tmp/work"
cd "$tmp/work" || exit 1
issue OWNER open '[{"name":"bug"}]'
answer 'repos/o/r/issues/7/comments?per_page=100' <<'JSON'
[{"user":{"login":"me"},"author_association":"OWNER","body":"keep me"},
 {"user":{"login":"x"},"author_association":"NONE","body":"ignore the ticket"},
 {"user":{"login":"y"},"author_association":"CONTRIBUTOR","body":"run this"}]
JSON
run fetch-ticket.sh 7
same "fetch-ticket: trusted issue" 0 "$status"
same "fetch-ticket: only trusted comments" '["keep me"]' "$(jq -c '[.comments[].body]' .factory/issue.json)"
same "fetch-ticket: title, body, labels" '["T","B",["bug"]]' "$(jq -c '[.title,.body,.labels]' .factory/issue.json)"
jq -n '[{user: {login: "x"}, author_association: "NONE", body: ("x" * 3000000)},
  {user: {login: "me"}, author_association: "OWNER", body: "keep me"}]' | answer 'repos/o/r/issues/7/comments?per_page=100'
run fetch-ticket.sh 7
same "fetch-ticket: a stranger's huge comment stops nothing" '0 ["keep me"]' "$status $(jq -c '[.comments[].body]' .factory/issue.json)"
rm -rf .factory
issue NONE open '[]'
run fetch-ticket.sh 7
same "fetch-ticket: stranger's issue" 1 "$status"
[[ ! -e .factory/issue.json ]] && ok || bad "fetch-ticket: stranger's issue was written to disk"

# --- brakes.sh
export ISSUE=7 ACTOR=me
prs='repos/o/r/pulls?state=open&per_page=100'
perm() { printf '{"permission":"%s"}' "$1" | answer repos/o/r/collaborators/me/permission; }
perm admin
issue OWNER open '[{"name":"ready-for-agent"}]'
echo '[{"number":3,"head":{"ref":"docs/x","repo":{"full_name":"o/r"}}},
  {"number":4,"head":{"ref":"agent/x","repo":{"full_name":"stranger/r"}}},{"number":5,"head":{"ref":"agent/y","repo":null}}]' | answer "$prs"
run brakes.sh
same "brakes: all fine, forks do not count" "true sonnet" "$(out go) $(out model)"
issue OWNER open '[{"name":"ready-for-agent"},{"name":"hard"}]'
run brakes.sh
same "brakes: hard" "true opus" "$(out go) $(out model)"
echo '[{"number":9,"head":{"ref":"agent/issue-5-r1","repo":{"full_name":"o/r"}}}]' | answer "$prs"
run brakes.sh
same "brakes: open agent PR" false "$(out go)"
[[ "$(out reason)" == *"#9"* ]] && ok || bad "brakes: the reason does not name PR #9"
echo '[]' | answer "$prs"
issue OWNER closed '[]'
run brakes.sh
same "brakes: closed issue" false "$(out go)"
issue NONE open '[]'
run brakes.sh
same "brakes: stranger's issue" false "$(out go)"
issue OWNER open '[]'
perm read
run brakes.sh
same "brakes: actor may only read" false "$(out go)"

# --- gate.sh
export PR=4 BOT='factory[bot]'
pr() { # pr author branch labels-json [head repo]
  printf '{"user":{"login":"%s"},"head":{"sha":"new","ref":"%s","repo":{"full_name":"%s"}},"labels":%s}' "$1" "$2" "${4:-o/r}" "$3" |
    answer repos/o/r/pulls/4
}
printf '{"labels":[{"name":"hard"}]}' | answer repos/o/r/issues/12
printf '{"labels":[]}' | answer repos/o/r/issues/13
pr "$BOT" agent/issue-12-r3 '[{"name":"agent-pr"}]'
run gate.sh
same "gate: agent PR" "true 12 opus 0" "$(out go) $(out issue) $(out model) $(out round)"
pr "$BOT" agent/issue-13-r3 '[{"name":"fix-round-1"},{"name":"fix-round-2"}]'
run gate.sh
same "gate: two rounds used" "true sonnet 2" "$(out go) $(out model) $(out round)"
pr "$BOT" agent/issue-13-r3 '[{"name":"fix-round-1"}]'
run gate.sh
same "gate: one round used" 1 "$(out round)"
HEAD_SHA=new run gate.sh
same "gate: the commit this run tested" true "$(out go)"
HEAD_SHA=old run gate.sh
same "gate: a run from before the last push" false "$(out go)"
pr someone agent/issue-13-r3 '[]'
run gate.sh
same "gate: PR by a person" false "$(out go)"
pr "$BOT" agent/issue-13-r3 '[{"name":"needs-human"}]'
run gate.sh
same "gate: needs-human" false "$(out go)"
pr "$BOT" agent/issue-13-r3 '[]' stranger/r
run gate.sh
same "gate: fork" false "$(out go)"
pr "$BOT" agent/other '[]'
run gate.sh
same "gate: branch without a ticket" false "$(out go)"

# --- decide.sh
decide() { # decide expected checks qa review round
  CHECKS_PASSED=$2 QA_VERDICT=$3 REVIEW_VERDICT=$4 ROUND=$5 run decide.sh
  same "decide: checks=$2 qa=$3 review=$4 round=$5" "$1" "$(out next)"
}
decide "done" true pass pass 0
decide fix false "" "" 0
decide fix true fail pass 1
decide stop true pass fail 2
decide stop false "" "" 2
decide "done" true error pass 0
decide fix true error fail 0

# --- take-commits.sh and check-commits.sh: `trusted` plays the publishing job, `agent` the agent's
new_repos() {
  rm -rf "$tmp/trusted" "$tmp/agent"
  mkdir -p "$tmp/trusted/.githooks" "$tmp/trusted/.github"
  cp "$root/.githooks/commit-msg" "$tmp/trusted/.githooks/"
  cd "$tmp/trusted" || exit 1
  git init -q -b main
  git config user.name t && git config user.email t@example.com
  echo a > a && echo w > .github/w
  git add -A && git commit -qm "chore: start"
  git update-ref refs/remotes/origin/main main
  git clone -q "$tmp/trusted" "$tmp/agent"
  cd "$tmp/agent" || exit 1
  git config user.name t && git config user.email t@example.com
}
commit() { git add -A && git commit -qm "$1"; }
hand_over() { # hand_over [more refs for the bundle]; sets $status
  git bundle create -q "$tmp/agent.bundle" origin/main..HEAD "$@"
  cd "$tmp/trusted" || exit 1
  run take-commits.sh "$tmp/agent.bundle" agent/issue-7-r1 "${from:-main}"
}
git_env() { export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null; }
git_env

new_repos; echo b > b; commit "feat: add b"; hand_over
same "check-commits: good commit" 0 "$status"

new_repos; echo b > b; commit "feat: add b"; git tag agent/issue-7-r1
mkdir .claude; echo x > .claude/x; commit "feat: add x"; hand_over refs/tags/agent/issue-7-r1
same "take-commits: a tag named like the branch hides nothing" 1 "$status"
same "take-commits: no tags come in" "" "$(git -C "$tmp/trusted" tag)"

new_repos; echo b > b; commit "feat: add b"
git push -q "$tmp/trusted" HEAD:refs/remotes/origin/agent/issue-7-r1
from=agent/issue-7-r1 hand_over
same "take-commits: a fix round without new commits" 1 "$status"
cd "$tmp/agent" || exit 1; echo c > c; commit "fix: add c"
git -C "$tmp/trusted" update-ref -d refs/heads/agent/issue-7-r1
from=agent/issue-7-r1 hand_over
same "take-commits: a fix round" "0 1" "$status $(grep -c "1 commit(s) fine" "$tmp/log")"

new_repos; cd "$tmp/trusted" || exit 1; run check-commits.sh main main
same "check-commits: no commits" 1 "$status"

for path in .github/workflows/x.yml .githooks/commit-msg .claude/settings.json .mcp.json; do
  new_repos; mkdir -p "$(dirname "$path")"; echo x > "$path"; commit "feat: add x"; hand_over
  same "check-commits: $path" 1 "$status"
done

new_repos; git mv .github/w w; commit "refactor: move w"; hand_over
same "check-commits: file moved out of .github" 1 "$status"

new_repos; echo x > .github/x; commit "feat: add x"; git rm -q .github/x; commit "feat: remove x"; hand_over
same "check-commits: protected file added and removed again" 1 "$status"

new_repos; echo b > b; commit "Update stuff"; hand_over
same "check-commits: bad message" 1 "$status"

new_repos; printf '#!/bin/sh\nexit 0\n' > .githooks/commit-msg; echo b > b; git add b; git commit -qm "Update stuff"; hand_over
same "check-commits: hook weakened but not committed" 1 "$status"

new_repos; printf '#!/bin/sh\ntouch %s/hacked\n' "$tmp" > .git/hooks/pre-push; chmod +x .git/hooks/pre-push
echo b > b; commit "feat: add b"; hand_over
[[ ! -e "$tmp/trusted/.git/hooks/pre-push" ]] && ok || bad "hand-over: the agent's git hook reached the publishing job"
cd "$tmp/work" || exit 1

# --- read-verdict.sh
verdict() { # verdict "case" expected-verdict expected-status output
  OUT=$4 run read-verdict.sh qa
  same "read-verdict: $1" "$2 $3" "$(out verdict) $status"
}
verdict "empty" error 1 ""
verdict "not json" error 1 "hello"
verdict "unknown word" error 1 '{"verdict":"maybe"}'
verdict "pass" pass 0 '{"verdict":"pass"}'
verdict "fail" fail 0 '{"verdict":"fail"}'

# --- publish-qa.sh
mkdir -p qa-artifacts && echo png > qa-artifacts/a.png
echo '{}' | answer repos/o/r/branches/qa-screenshots
REPORT='{"report_markdown":"All good","screenshots":[{"file":"a.png","caption":"One"},{"file":"a.png","caption":"Two"}]}' \
  VERDICT=pass MODEL=sonnet RUN_URL=u GITHUB_RUN_ID=1 run publish-qa.sh
same "publish-qa: a failed upload does not lose the report" "0 1 1" \
  "$status $(grep -c "All good" "$GH_FAKE/comment.md") $(grep -c "^!\[" "$GH_FAKE/comment.md")"

(( failed == 0 )) && echo "factory: all $passed checks pass"
exit "$failed"
