# ThreadLink

## Read before implementing or making any architectural decision
1. `context/project-overview.md`: product definition, goals, features, scope
2. `context/architecture.md`: stack, system boundaries, storage model, invariants
3. `context/ui-context.md`: visual language and component conventions (decided 2026-07-08; being revisited in a design session as of 2026-12-05, mobile-first, shared tokens for web and mobile)
4. `context/code-standards.md`: implementation conventions (placeholder until first code unit)
5. `context/progress-tracker.md`: current phase and what's next

## Process
Use the superpowers skill set for how work gets done in this repo:
- superpowers:brainstorming before designing any new feature
- superpowers:writing-plans plus superpowers:executing-plans (or subagent-driven-development) to implement
- superpowers:test-driven-development for any code with test coverage
- superpowers:systematic-debugging when something breaks
- superpowers:verification-before-completion before declaring a unit done

Do not write ad hoc workflow rules elsewhere. These skills are the source of truth for process.

### Delivery mode (changed 2026-12-05)
The goal is now to finish web + API quickly with AI doing the implementation and deploy to a VPS. The earlier "coach mode" (user writes all feature code, Claude only explains) is retired: Claude writes code, using subagent-driven-development for the foundation work. Still check in before hard-to-reverse or outward-facing actions. The hybrid workflow (design first, sequential foundation, early deploy, software factory for independent feature slices, one unslop pass) is described in `context/architecture.md` under "Delivery workflow". The factory is not installed yet; install it only when the foundation and `factory/checks.sh` exist.

## After each unit of work
Update `context/progress-tracker.md`'s four fields (Current Phase, Active Plan, Last Completed Unit, Next Up). If implementation changes the architecture, scope, or standards documented in the context files, update the relevant file before continuing.

## Commands
None yet. No project has been scaffolded.
