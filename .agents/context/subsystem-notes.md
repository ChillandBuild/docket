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

## Pushing
- The pre-push hook runs forge tests: put Foundry on the PATH or the push fails with "forge: command not found": `export PATH=$HOME/.foundry/bin:/opt/homebrew/opt/node@22/bin:$PATH` on Solai's Mac, `export PATH=$HOME/.foundry/bin:$HOME/.local/bin:$PATH` on Prem's (Node 22 lives in ~/.local/bin there; /opt/homebrew/bin/node is v26).

## ENS module (src/ens)
- `openCase` = 2 Sepolia txs: UserRegistry.register (expiry = trial clock), then ONE resolver multicall writing every record plus docket.status=open and docket.window-close (= the expiry). `closeCase` writes nothing: a case is closed when the registry says AVAILABLE.
- Status reads need no key (`ens:read`). Scripts: `tx:ens-open-case`, `tx:ens-bots` (not run yet), `ens:read`, `tx:rule-one-objection`.

## Judge model via Vercel AI Gateway
- `GET https://ai-gateway.vercel.sh/v1/models` is public (no key) but has no free-tier flag; the free list is the page vercel.com/ai-gateway/models?freeTier=true (no anthropic/* on it, Dec 5).
- Gateway model IDs use dots (`anthropic/claude-sonnet-5.5`); Anthropic's own API uses dashes (`claude-sonnet-5-5`).
- Chat Completions: `response_format: {type: "json_schema", json_schema: {name, strict: true, schema}}`; `reasoning_effort` is the alias for `reasoning.effort`. Our RULING_SCHEMA is strict-compatible as is.

## Mirror node
- `/accounts/{id}/tokens?token.id={token}` returns `freeze_status` (FROZEN / UNFROZEN / NOT_APPLICABLE) and `balance` in one read.
- A scheduled CONTRACTCALL's token moves (the SaucerSwap USDX into Docket) are NOT in the parent's `token_transfers`: read `/transactions/{transaction_id}`, which lists the child records with their transfers.
- Balances read right after a transfer can be a few seconds stale (tx:topup's "before" line showed the old operator balance): re-read before reporting.

## Sourcify
- API v1 (`/server/check-by-addresses`) is removed. Use `GET https://sourcify.dev/server/v2/contract/296/<evm address>` (send a descriptive User-Agent); Docket 0xad35…6d0e = exact_match since Dec 4.

## Funding and scenario state
- `tx:topup` always pays from the OPERATOR (treasury), never the agent; the agent needs ≥13 HBAR per hero run (health.ts HERO_COST), the operator ≥20 and has a 25 fail floor.
- `tx:scenario reset` unfreezes attackers A and B. Never run it while a case needs them frozen (every checkpoint would refuse NOT_FROZEN).
- Re-plan proof: after freeze-a, b-dumps, freeze-b-and-wipe, `tx:replan-case case-0004` passed all 3 checkpoints (refs.md "AI-booked checkpoints PASS").

## Hosting the agent
- The agent process IS the live case (it watches objections, rules, pays). The host must never sleep: Render's free web services spin down after 15 min idle (render.com/docs/free); Fly.io stops idle machines unless `auto_stop_machines` is off and `min_machines_running = 1`.
- railway.json started `npm run monitor` (no API) until Dec 6; it now starts `npm run agent`, which also runs the alert loop.
