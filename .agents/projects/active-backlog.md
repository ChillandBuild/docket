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
| B's part of packages/agent: src/brain (tighten-only guard with hostile tests, B2a; then the judge, B2b), then src/ens and src/api. A's S1 merge already created the package (vitest, src/shared/types.ts, src/hedera, src/scenario) | High | Guard, judge (gpt-5.2 via gateway) and src/ens done 2026-12-05; case-0002 opened and one objection ruled (S2, refs.md). src/api next |
| Case lifecycle (B4) must cap what the guard can't see: total delay vs the case's ENS expiry and HIP-1215 max delay, max 3 upheld rulings per case, and HTML-escape ruling/refusal reasons on the page and truncate them for HCS (~1 KB) | High | Open |
| Planner (B3) must never emit reserveToken set with reserveAccount null and minReserve > 0 (Docket.sol would read balanceOf(0x0): unfillable) | Medium | Open |
| True objection that changes the plan: rerun `tx:rule-one-objection` after A runs `tx:scenario attack` (docs/handoff-B-to-A.md); expect UPHELD, mustBeFrozen [A] → [A, B] | High | Waiting on A |
| Tick B5 in TEAM_PLAN (openCase, closeCase, resolveHederaAccount, registerGuest built); B2's "Live Claude test" note is now "live on gpt-5.2" | Medium | Done 2026-12-06 (B0, B3-B8 ticked; B2 note updated) |
| CLAUDE.md stack line still says the agent uses the Anthropic SDK: now gpt-5.2 via Vercel by default | Medium | Done 2026-12-06 (S3 agenda item 5; also Prem's Node path) |
| B4: fold readHoldings into gatherEvidence with a code-chosen account list (plan's mustBeFrozen + the token's top holders from the mirror node); drop the "account freeze status" unavailable placeholder | Medium | Open |
| Run `tx:ens-bots` (spam-bot, anon) and the guest names live | Medium | Done 2026-12-05 (refs.md: objector names, guest-1..3 via tx:ens-guests) |

## Known Tech Debt
None logged yet. Code arrived with A's S1 merge (Dec 4): Docket.sol, packages/agent (hedera, scenario, shared) and gate checks 1–4.
| B4 review follow-up: a crash mid-case loses the tightened plan (in memory only) and the case can't be re-run (name still open). Rebuild the plan from the case's RULING entries on the HCS log and book it | Medium | Open 2026-12-05 (review of lifecycle.ts) |
| B4 review follow-up: resolveHederaAccount on an attacker-chosen ENS name may follow a CCIP-read gateway URL (SSRF-ish, 10 s timeout). Check whether ENSv2 resolution needs CCIP before setting ccipRead: false | Low | Open 2026-12-05 |
| B4 review follow-up: no timeouts on mirror fetch and the judge call inside runCase's loops; a stall delays the watch deadline | Low | Open 2026-12-05 |
| B7 page: render every API string (objection text, ensName, ruling reason) as text, never HTML or an href; links come pre-filtered to hashscan.io/testnet and sepolia.etherscan.io (store.ts safeLink) | High | Open 2026-12-05 (B6 security review) |
| Guest accounts fund only ~6 page objections (8 HBAR each, ~3.1 per objection): top them up before judging (Dec 7) or the API answers 503; /api/health shows their balances | High | Done 2026-12-06: +12 HBAR each from the operator (tx:topup), now 20 each = ~18 objections; operator 73 HBAR |
| A: cap HCS objections at one chunk with .setMaxChunks(1) in hedera/objections.ts (each chunk pays the fee); B's API already refuses bodies over 900 bytes | Low | Open 2026-12-05 (for A) |

| Run the planner live once (`plan:preview`) and a case with it, then flip VIDEO_SCRIPT beats 3 and 7 | High | Done 2026-12-06: preview + case-0004 (refs.md); VIDEO_SCRIPT beat 3 can say READY |
| Before recording the video, freeze attacker A too (case-0003 refused with A and B both unfrozen, so 'refused because B isn't frozen' needs A frozen) | High | Open 2026-12-06 (docs review) |