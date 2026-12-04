---
description: Show the 5 gate checks, their latest results and the time left to S1
---

Report the state of the S1 gate (CLAUDE.md "Gate"; TEAM_PLAN §5). Do not edit any file and do not run any transaction script.

1. Time: run `TZ=Asia/Kolkata date`. Print the time left to S1 (Fri 17:00 IST). If S1 has passed, say so.
2. For each check 1–5, collect:
   - the row in CLAUDE.md's Gate table (owner, script, status, fallback);
   - the latest local result, if any: `scripts/spikes/results/check1.json`, `check4.json`, `check5*.json`, and so on. Read `pass`, `error`, and the HashScan or Etherscan links. These files are git-ignored, so they only exist on the machine that ran the check;
   - proof links recorded in `docs/refs.md`.
3. Print one table: `# | check | owner | script exists? | last result (pass/fail/none + time) | proof link | status in CLAUDE.md | fallback`.
4. Flag every mismatch: a result says pass but CLAUDE.md says "not run", a script the table names does not exist, a pass with no proof link, or a `TODO(human)` left in a check script (`grep -n "TODO(human)" scripts/spikes/*.mjs`).
5. If less than 2 hours remain to S1, list each check that has not passed with its fallback and its owner, and say: "take the fallback at 17:00 unless it passes".
6. End with the exact commands to run next for the user's own checks (for example `npm run tx:check5-parent`). Never run them yourself: they send testnet or Sepolia transactions.

Keep the report short. The user updates the status column, or asks you to, once the proof is in `docs/refs.md`.
