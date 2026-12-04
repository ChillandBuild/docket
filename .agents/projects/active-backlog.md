# Active Roadmap & Technical Debt

## Backlog

| Task | Priority | Status |
|---|---|---|
| Fill in docs/PRIZES.md: copy the Hedera and ENS track text exactly from the prizes page (PRD and TEAM_PLAN filled Dec 4) | High | Done 2026-12-04 (re-fetch at S4) |
| Fill in CLAUDE.md placeholders: one-sentence summary, stack, ownership, rules 1 and 4 | High | Done 2026-12-04 |
| Write hard invariant 1 in .agents/context/stack-and-rules.md | High | Done 2026-12-04 |
| Choose the stack, then record it in CLAUDE.md and stack-and-rules.md | High | Done 2026-12-04 (Scaffold HBAR + Foundry) |
| Replace the pre-push placeholder in lefthook.yml with the real test command | High | Done (forge test + packages/agent tsc and vitest) |
| Add a fast syntax or lint job to pre-commit | Medium | Open (stack chosen 2026-12-04) |
| Make the first commit | Medium | Done 2026-12-04 |
| Decide whether to bring over the rw-checks chain scripts and the submission checklist | Medium | Deferred by owner 2026-12-04 |
| Create the env variable list | Low | Done 2026-12-04 (`env.example` at the root; README and TEAM_PLAN point at it) |
| Add a GitHub remote; the repo must be public by submission | Low | Remote done 2026-12-04 (ChillandBuild/docket, private); make public at S5 |
| Check 5: choose how an objector's ENS name lists their Hedera account (custom `hedera.account` text record vs ENSIP-28), then write `parseHederaAccount` in check5-ensv2.mjs | High | Done 2026-12-05: text record, strict parse (check5-parse.mjs); Check 5 PASS |
| PRD §8.3 `lower_ceiling` carries `newMinAmountOut`: tightening means a HIGHER minimum output, so the name reads backwards. Types are locked: raise with A at a sync point, don't edit | Medium | Open (tell A) |
| B's part of packages/agent: src/brain (tighten-only guard with hostile tests, B2a; then the judge, B2b), then src/ens and src/api. A's S1 merge already created the package (vitest, src/shared/types.ts, src/hedera, src/scenario) | High | Open, waiting for owner's go |

## Known Tech Debt
None logged yet. Code arrived with A's S1 merge (Dec 4): Docket.sol, packages/agent (hedera, scenario, shared) and gate checks 1–4.
