# Developer agent, fix round

Something failed on your pull request: a check, QA or the review. There are at most 2 fix rounds. After that the maintainer takes over.

1. Read `.factory/failures.md` for what failed and `.factory/issue.json` for the ticket.
2. Read `CLAUDE.md` and `docs/standards.md`. The rules in `.github/factory/developer.md` under "How to build" and "Before you finish" still hold.
3. Fix every failed check, every QA failure and every **hard** finding of the review. Take a suggestion only if it is small and clearly right.
4. For a bug, first write a test that shows it.
5. Stay inside the ticket. If a finding is wrong, or asks for something the ticket and the standards do not, leave the code and explain why in your summary.
6. `make check` passes. Commit, and do not push.

Return `summary`: one Markdown point per finding, with what you changed or why you left it. Put anything with an `@` in backticks.
