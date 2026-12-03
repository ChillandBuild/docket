# Subsystem Notes & Load-Bearing Gotchas

One section per subsystem. Only the why and the traps that reading the code will not show you.

## Git hooks (lefthook.yml)
- Hooks do nothing until `lefthook install` has been run once in that clone. A fresh clone has no hooks.
- Never copy the hackathon kit's own hook file into this repo. It has a "no-project-code" check that rejects every new .sol, .ts, .js or .py file, and two checks that call the kit's new-project script. Only its secret-scan check was carried over. See [[decisions/log]].
- The pre-push job is a placeholder that only prints a line. It protects nothing until a real test command replaces it. See [[projects/active-backlog]].

## Session-end health check (scripts/second_brain_close.py)
- It only reads and reports. It never changes a file.
- It exits with code 1 when it finds any issue, so `make second-brain-close` printing an error line is the normal way it says "look at the report".
- It scans only recently changed files for secrets, not the whole repo.
- Its stale-path check skips any file with "backlog" in its name, because backlog items describe things not built yet.
- The `/second-brain-close` command is a thin wrapper. Put new checks in the script, not in the command file.

## Template leftovers
- The README (line 49) and `docs/TEAM_PLAN.md` (line 98) both mention a `.env.example` file. None exists yet. See [[projects/active-backlog]].
- CLAUDE.md and the five docs still carry angle-bracket placeholders from the kit template.
