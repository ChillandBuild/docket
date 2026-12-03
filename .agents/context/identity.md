# Identity, Dev Persona & Code Style

## Who is working on this
- Docket is a hackathon build repo, created 2026-12-04 from the hackathon kit's template. It was named Broomstick for its first hour; see the decisions log.
- Team size and who owns what: not decided yet. `docs/TEAM_PLAN.md` is laid out for three people (A, B, C) and is still a blank form. Once it is filled in, that file is the source of truth for ownership; do not copy names here.
- Five Claude subagents ship with the repo in `.claude/agents/`: backend-builder, contracts-builder, frontend-builder, docs-writer, prize-checker.

## Response Conventions
- Personal working-style preferences (tone, how much to explain) live in each person's own global Claude settings, not in this repo.
- `docs/PRD.md` is the spec. Read the relevant section before touching a module.
- Sponsor SDKs change fast. Check the current docs or the installed package before writing code against them; never rely on memory.

## Code Style Rules
- Team conventions (commit size, branch names, tests, mocks) live in CLAUDE.md under "Conventions". They are not repeated here.
- Language-level style (naming, formatting, error handling): not set yet, because the stack is not chosen. Add it here once the first real module exists.
