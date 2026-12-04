# Subsystem Notes & Load-Bearing Gotchas

One section per subsystem. Only the why and the traps that reading the code will not show you.

## Git hooks (lefthook.yml)
- Hooks do nothing until `lefthook install` has been run once in that clone. A fresh clone has no hooks.
- Never copy the hackathon kit's own hook file into this repo. It has a "no-project-code" check that rejects every new .sol, .ts, .js or .py file, and two checks that call the kit's new-project script. Only its secret-scan check was carried over. See [[decisions/log]].
- The pre-push job runs `forge build && forge test` in packages/foundry, so a push fails if forge is not on PATH or the submodules are not initialised (`git submodule update --init --recursive`). It also typechecks and runs packages/agent's vitest suite (fixtures only; live tests need LIVE=1). See [[projects/active-backlog]].

## Session-end health check (scripts/second_brain_close.py)
- It only reads and reports. It never changes a file.
- It exits with code 1 when it finds any issue, so `make second-brain-close` printing an error line is the normal way it says "look at the report".
- It scans only recently changed files for secrets, not the whole repo.
- Its stale-path check skips any file with "backlog" in its name, because backlog items describe things not built yet.
- The `/second-brain-close` command is a thin wrapper. Put new checks in the script, not in the command file.

## Template leftovers
- The variable list is `env.example` at the repo root, not `.env.example`: our deny rule `Read(**/.env.*)` would block agents from reading a dotfile name. `packages/foundry/.env.example` is the scaffold's own file and stays.
- README.md's proof table is filled (A's S1 merge). One placeholder is left: the "What AI wrote or helped with" line; fill it before submission.

## Hedera docs MCP
- Tool names are snake_case: `search_hedera`, `query_docs_filesystem_hedera` (confirmed via tools/list Dec 4). `SearchHedera` does not exist.
- A newly enabled MCP server connects only in a new Claude Code session.
