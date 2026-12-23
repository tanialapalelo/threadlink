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

# --- fake gh: `gh api [--paginate] PATH` prints $GH_FAKE/<PATH, symbols as _>.json
mkdir -p "$tmp/bin" "$tmp/gh"
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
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
echo '[{"number":3,"head":{"ref":"docs/x"}}]' | answer "$prs"
run brakes.sh
same "brakes: all fine" "true sonnet" "$(out go) $(out model)"
issue OWNER open '[{"name":"ready-for-agent"},{"name":"hard"}]'
run brakes.sh
same "brakes: hard" "true opus" "$(out go) $(out model)"
echo '[{"number":9,"head":{"ref":"agent/issue-5-r1"}}]' | answer "$prs"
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
  printf '{"user":{"login":"%s"},"head":{"ref":"%s","repo":{"full_name":"%s"}},"labels":%s}' "$1" "$2" "${4:-o/r}" "$3" |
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

# --- check-commits.sh: `trusted` plays the publishing job, `agent` the agent's
new_repos() {
  rm -rf "$tmp/trusted" "$tmp/agent"
  mkdir -p "$tmp/trusted/.githooks" "$tmp/trusted/.github"
  cp "$root/.githooks/commit-msg" "$tmp/trusted/.githooks/"
  cd "$tmp/trusted" || exit 1
  git init -q -b main
  git config user.name t && git config user.email t@example.com
  echo a > a && echo w > .github/w
  git add -A && git commit -qm "chore: start"
  git clone -q "$tmp/trusted" "$tmp/agent"
  cd "$tmp/agent" || exit 1
  git config user.name t && git config user.email t@example.com
}
commit() { git add -A && git commit -qm "$1"; }
hand_over() { # the same way the workflows do it; sets $status
  git bundle create -q "$tmp/agent.bundle" origin/main..HEAD
  cd "$tmp/trusted" || exit 1
  git fetch -q "$tmp/agent.bundle" HEAD:refs/heads/agent/issue-7-r1
  run check-commits.sh main agent/issue-7-r1
}
git_env() { export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null; }
git_env

new_repos; echo b > b; commit "feat: add b"; hand_over
same "check-commits: good commit" 0 "$status"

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

(( failed == 0 )) && echo "factory: all $passed checks pass"
exit "$failed"
