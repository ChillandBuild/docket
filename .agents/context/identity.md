# Identity, Dev Persona & Code Style

## Who is working on this
- Docket is a hackathon build repo, created 2026-12-04 from the hackathon kit's template. It was named Broomstick for its first hour; see the decisions log.
- Two people, decided 2026-12-04: Person A (Hedera contract and chain) and Person B (brain, ENS, demo page). `docs/TEAM_PLAN.md` §0 and CLAUDE.md "Ownership" are the source of truth for who owns what; do not copy the folder lists here.
- Seven Claude subagents live in `.claude/agents/`: contracts-builder, backend-builder, frontend-builder, docs-writer, prize-checker, docs-verifier (read-only) and grumpy-carlos-code-reviewer.

## Response Conventions
- Personal working-style preferences (tone, how much to explain) live in each person's own global Claude settings, not in this repo.
- `docs/PRD.md` is the spec. Read the relevant section before touching a module.
- Sponsor SDKs change fast. Check the current docs or the installed package before writing code against them; never rely on memory.

## Code Style Rules
- Team conventions (commit size, branch names, tests, mocks) live in CLAUDE.md under "Conventions". They are not repeated here.
- Language-level style (naming, formatting, error handling): the stack is chosen (CLAUDE.md "Stack"), but no style is set yet. Add it here once the first real module exists.
