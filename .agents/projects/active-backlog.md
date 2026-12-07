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
| True objection that changes the plan: rerun `tx:rule-one-objection` after A runs `tx:scenario attack` (docs/handoff-B-to-A.md); expect UPHELD, mustBeFrozen [A] → [A, B] | High | Done (case-0002/0003/0004 upheld rows in refs.md) |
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
| Before recording the video, freeze attacker A too (case-0003 refused with A and B both unfrozen, so 'refused because B isn't frozen' needs A frozen) | High | Done 2026-12-06: A and B frozen, A wiped; case-0004 rev 1 passed 3 checkpoints. For the refusal beat, use case-0003/0004's recorded refusals |
| Host the agent (never-sleeping instance; Render paid, Railway or Fly with auto-stop off), then Vercel with NEXT_PUBLIC_DOCKET_API_URL, then live case-0005 to Dec 10 and one guest objection (FINISH_PLAN Phase 2) | High | API hosted 2026-12-06: https://docket-agent.onrender.com (Render srv-dcalcg5g1s2s73bheks0, FREE plan by Prem's choice: sleeps after 15 min idle, ~1 min cold start; auto-deploys main). All GET routes 200; objection POST 409 on closed case-0004. Keys pasted by Prem (signing not yet exercised: no open case). Page on Vercel 2026-12-06: https://docket-ten-liart.vercel.app (project premkannan/docket; since 2026-12-06 21:25 IST it is connected to GitHub ChillandBuild/docket and AUTO-DEPLOYS on every push to main with Root Directory = packages/nextjs and Node 22.x (project settings; before that, git builds ran at the repo root and failed with "Couldn't find any pages or app directory"); NEXT_PUBLIC_DOCKET_API_URL = https://docket-agent.onrender.com WITHOUT /api: the page adds /api itself; next.config.ts only sets outputFileTracingRoot when the monorepo root exists, else Vercel's path doubles). Render DOCKET_PAGE_ORIGIN = that URL (the alias docket-premkannan.vercel.app is NOT allowed by CORS). Redeploy the page: push to main (the old CLI deploy from packages/nextjs no longer works with the root directory set). Every push to main also redeploys the agent on Render (a restart): don't push during a live demo. Left: case-0005 needs tx:run-case running somewhere for its whole window (the API process does not run cases) |
| Keep the free Render agent awake during judging (it sleeps after 15 min idle) | Medium | Done 2026-12-07: GitHub Actions .github/workflows/keep-agent-awake.yml, a LOOPING job: each run pings /api/health every 4 min for ~5h45m; hourly cron (17 * * * *) starts a new run that replaces the old one (concurrency, so cancelled runs in the Actions tab are expected). A plain */5 schedule was tried first (commit 0eca638) and GitHub started it only twice in 21 h; the loop (commit 2898469) logged 4/4 pings 200 in ~2 s, 12:15–12:28 UTC Dec 7. A running job's log is readable only after it ends. Stops itself after 2026-12-20; delete the workflow after judging. Render free has no request log, so check pings on the GitHub side |
| Health on the host says fail: bot3 0.75 HBAR (staged bot, local only) and scenario not reset (price $0.33, A/B frozen, supply 13) after the Dec 6 attack run. Run tx:scenario reset only if the hero is re-run | Low | Open 2026-12-06 |
| 2-of-2 fee collector: needs Solai's public key; Prem to decide skip / two Prem keys / wait (README already says single key) | Medium | Open 2026-12-06 |
| Video (one voice if Solai is busy), /prize-check + validate-submission, repo public, submit by 21:30 IST Dec 6 | High | Open 2026-12-06 |
| mock.ts and hedera/index.ts comments say "removed at S3" but mock.ts stays (test-only import); fix the comment or delete with its tests | Low | Open 2026-12-06 |
