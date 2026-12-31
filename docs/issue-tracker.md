# Tickets

Tickets are GitHub issues. The build order is in section 10 of the [launch design](superpowers/specs/2026-12-22-launch-design.md); a ticket becomes an issue when it is next, so that it matches the code that exists by then.

## Labels

| Label | Meaning | Who adds it |
|---|---|---|
| `ready-for-agent` | Starts the Developer agent | The maintainer, or a session the maintainer tells to in that conversation |
| `hard` | Agents use Opus instead of Sonnet: sign-in, spaces, safe fetching, account deletion | The maintainer |
| `ready-for-human` | A person builds it | Anyone |
| `agent-pr` | Opened by the Developer agent | The factory |
| `fix-round-1`, `fix-round-2` | Fix rounds used | The factory |
| `needs-human` | Both rounds are used up; the factory has stopped here | The factory |

## What a ticket looks like

An agent sees the ticket and the repo, nothing else. The title is a Conventional Commit subject.

```
## What to build
What is there now, what should be there instead, and where.

## Acceptance criteria
- [ ] 3 to 6 points that a test or QA can check, each saying how

## Blocked by
#N, or none

## Read first
The sections of the specs, and for a screen the part of `context/ui-context.md`
```

One ticket is one pull request that can be reviewed in one sitting. If it is more, split it.

Agents read a ticket only if its author has access to this repository, and only the comments of such people. To use somebody else's report, write a ticket of your own.

Blocking is set with GitHub's own dependencies, using the blocker's database ID, not its number:

    gh api repos/OWNER/REPO/issues/BLOCKER --jq .id
    gh api --method POST repos/OWNER/REPO/issues/N/dependencies/blocked_by -F issue_id=ID

## What happens after the label

Label one ticket at a time. A second one waits, and a third pushes the second out of the queue without a message.

1. The Developer says on the ticket that it started, then opens a pull request.
2. The checks run. When they pass, QA tries the app and the Reviewer reads the code. Both write a comment.
3. If something fails, the Developer gets another round, at most two.
4. The maintainer reviews, merges and deploys. Agents cannot.

| What you see | What to do |
|---|---|
| "did not start" | The comment says why. Remove the label and add it back when that is solved |
| "stopped without opening a pull request" | Open the run. Usually the ticket is unclear: improve it and add the label again |
| "could not build this ticket" | Do what it asks for, then add the label again |
| "QA: no result" or "Review: no result" | Open the run and choose "Re-run failed jobs". If the log says it ran out of turns, raise `--max-turns` in the workflow first |
| "Fix round: nothing pushed" | The factory waits. If the summary says that the findings are wrong, decide who is right. Open the run, repair it by hand, or close the pull request and improve the ticket |
| `needs-human` | The same. The comment says how to let the factory try again |

The instructions of each agent are in `.github/factory/`, and the rules the workflows follow are tested by `scripts/test-factory.sh`.
