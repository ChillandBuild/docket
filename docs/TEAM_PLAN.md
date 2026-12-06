# Docket: Team Split and Development Plan

> Deadline: **Sun Dec 6, 22:30 IST** (no late submissions). Target submission: **Sun 21:30 IST**.
> Hacking started Thu Dec 3, 22:30 IST (T0). This plan was written Fri Dec 4, 03:00 IST (T0+4.5h).

## 0. The team at a glance

| | **Person A: Hedera (contract + chain)** | **Person B: Brain + ENS + demo page** |
|---|---|---|
| Who | Solai | Prem |
| Owns folders | `packages/foundry/`, `packages/agent/src/hedera/`, `packages/agent/scripts/`, `deployments/` | `packages/agent/src/brain/`, `packages/agent/src/ens/`, `packages/agent/src/api/`, `packages/nextjs/`, `docs/DECISIONS.md` |
| Sponsor track | Hedera Smartest DeFi Agent | ENS Best Integration of AI Agents with ENSv2 |
| Hands-on checks (`docs/IDEA.md`) | 1, 2, 3, 4 | 5 |
| Claude subagents | `contracts-builder`, `backend-builder` | `backend-builder`, `frontend-builder`, `docs-writer` |
| Docs owned | README: Hedera, proof table, "real vs simulated" · `docs/PRIZES.md` Hedera half | README: ENS, "how AI was used" · `docs/DECISIONS.md` · `docs/PRIZES.md` ENS half · video script |
| Sessions | ETHGlobal project feedback, **Fri 23:30 IST** (both) | Same |

Solai is A. Checks 1, 2 and 4 are the riskiest work in the project, so A starts on them first.

**Rule of thumb:** nobody edits the other person's files. Shared files change only at a sync point, with both agreeing.

**Shared files (edit only at sync points):**
- `packages/foundry/contracts/interfaces/IDocket.sol` and `packages/agent/src/shared/types.ts`: the interfaces in PRD §8. This is the line between A and B.
- `deployments/testnet.json`: contract, token, topic, pool and account IDs. A writes it and B reads it.
- `CLAUDE.md`, `docs/PRD.md`, this file

The layout follows Scaffold HBAR, set up on Dec 4:
- `packages/foundry`: the contracts.
- `packages/nextjs`: the demo page.
- `packages/agent`: our Node/TypeScript agent, not created yet.

The scaffold's own commands are in `AGENTS.md`.

## 1. What we're building (one paragraph both of us know by heart)

Docket is a treasury agent on Hedera that puts every stablecoin decision on trial before it acts.
- **The case:** each pending trade becomes a public case under an ENS name that expires in 10 minutes.
- **Objections:** anyone whose ENS name lists their Hedera account can pay 2 HBAR to object. The AI checks each objection against live data. A true one changes the plan and earns 2 + 3 HBAR; a wrong one loses its fee.
- **The checkpoints:** when the name expires, our contract schedules its own checkpoints on Hedera. Each one re-checks the facts on-chain and either swaps on SaucerSwap or refuses, visibly on HashScan.

The hero: a stranger's objection stops the agent from buying a crashed stablecoin at $0.64, and it buys at about $0.43 once the facts are fixed.

**Decisions already made (don't re-debate; reasons in PRD §10):**
- The sponsors are Hedera Smartest DeFi and ENS: 2 partner slots, nothing else.
- Trading runs on Hedera testnet and names on Sepolia ENSv2. Mainnet is read-only, for the live verdict.
- Objections can only tighten a plan, and code enforces that, not the model.
- The price ceiling is a minimum output on the swap, not an oracle.
- The video leads with the crisis hero; everyday mode gets about 20 s.
- Bounce or Bust's second coin (USDY) is dropped.

## 2. Locked interfaces (agree at S0, then code against them)

These are copied from PRD §8. Paste them into the files below at Step 0. After S0, change them only at a sync point.

| File | What | Who implements | Who calls |
|---|---|---|---|
| `packages/foundry/contracts/interfaces/IDocket.sol` | `openPlan`, `cancelPlan`, `fire`, the 4 events, failure codes 1–6 | A | A's Hedera module |
| `packages/agent/src/shared/types.ts` | `TokenAudit`, `Plan`, `Objection`, `Ruling`, `PlanChange` (tighten-only), `LogEntry` | Both | Both |
| `packages/agent/src/hedera/index.ts` | `auditToken`, `poolState`, `readObjections`, `logToHcs`, `payout`, `openPlan`, `cancelPlan`, `checkpointEvents` | A | B's brain |
| `packages/agent/src/ens/index.ts` | `openCase`, `closeCase`, `resolveHederaAccount`, `registerGuest` | B | B's brain |

Until S2, B codes against a mock of A's Hedera module with exactly these signatures, and `packages/nextjs/` builds against JSON fixtures of the API shapes. Every mock is removed at S3.

### Agent API (B serves, `packages/nextjs/` consumes)

| Method | Path | Returns |
|---|---|---|
| GET | `/api/cases` | `CaseSummary[]` |
| GET | `/api/cases/:id` | `CaseDetail`: plan, audits, objections with rulings, schedules, checkpoint events, links |
| POST | `/api/cases/:id/objections` | `{ text, as: "guest" \| "unlisted" }` → `{ seq, txId }`. Rate-limited |
| GET | `/api/replays` | `Replay[]` |
| GET | `/api/verdict/live` | Live mainnet USDC[hts] vs native USDC audit and ruling |
| GET | `/api/health` | Agent, mirror node, ENS, treasury balance |

## 3. Person A: Hedera (contract + chain)

**Goal:** the crisis scenario runs from scripts, end to end on testnet. HashScan shows one `CheckpointFailed(NOT_FROZEN)` and then the checkpoints passing with real SaucerSwap swaps.

### Tasks (riskiest first; each check has a time limit)
- [ ] **A0. Step 0 (both, about 1 h):** Accounts done Dec 4 (refs.md "Demo accounts", IDs in deployments/testnet.json); **left: the 2-of-2 fee collector** (FINISH_PLAN Phase 1b).
  - Create testnet accounts and fund them from portal.hedera.com: agent, treasury, issuer, attacker (0.0.A), attacker's second account (0.0.B), 3 bots, 3 guests, and the fee collector.
  - The fee collector's key is a 2-of-2 of our two personal keys, so the agent can't spend from it. HashScan shows this.
  - Write every ID to `deployments/testnet.json`; keys go in `.env` only.
- [x] **A1. Check 1 (≤ 3 h):** a minimal contract schedules its own call 60 s ahead with HIP-1215, and it fires on its own. Passed Dec 4 (refs.md gate row 1): msg.sender at fire = the contract; CLAUDE.md "Verified SDK patterns".
  - Record who `msg.sender` is at fire time, the gas used, and how HashScan shows a scheduled call (issue #2269 was open).
  - Write the result in `CLAUDE.md` under "Verified SDK patterns".
- [x] **A2. Check 4 (≤ 2 h):** Passed Dec 4 (refs.md gate row 4, "Paid objection e2e"); log topic 0.0.11726225. Note: the topic exempts check 4's account G 0.0.11725818, not the agent; fixed with the 2-of-2 topic (Phase 1b).
  - Create the objection topic with a HIP-991 fixed fee of 2 HBAR, paid to the fee collector, with the agent's key fee-exempt.
  - A bot account posts, and the fee shows up in the fee collector.
  - Also create the free log topic.
- [x] **A3. Check 3 (≤ 3 h):** create USDX with freeze, wipe and supply keys, and seed a SaucerSwap testnet pool (USDX/USDC or USDX/HBAR). Find out whether creating a pool costs a fee. Passed Dec 4 (refs.md gate row 3): V1 pool fee $2 on testnet.
- [x] **A4. Check 2 (≤ 4 h, after A1 and A3):** inside the scheduled call, the contract: Passed Dec 4 (refs.md gate row 2).
  - reads `isFrozen` and `getTokenKey` through 0x167, and `totalSupply` from the token's own ERC-20 address (it is not on 0x167);
  - swaps through the SaucerSwap router with a minimum output.
  - It needs token association, router approval, and HBAR in the contract for gas.
- [x] **A5. `Docket.sol` in full:** Done Dec 4 (Docket.sol v2, refs.md "Docket.sol end-to-end"); forge 34 pass.
  - `openPlan`, `cancelPlan` and `fire`, with every condition in `Conditions`.
  - The swap runs inside try/catch so a low output emits `MIN_OUT`.
  - An agent-only guard.
  - Tests for each failure code.
- [x] **A6. Hedera module** (`packages/agent/src/hedera/`): the 8 functions in §2, with tests against recorded mirror-node responses. `auditToken` must work on mainnet too (live verdict). Done Dec 4 (refs.md "Hedera module end-to-end").
- [x] **A7. Scenario scripts:** crisis steps 1, 2 and 9 from PRD §5.2 (mint and sell, freeze 0.0.A, 0.0.B dumps, freeze 0.0.B and wipe). Also `reset-scenario`, so the demo can run again for every judge and for every video take. Done Dec 4–6 (refs.md "A7 crisis scenario"; `tx:scenario`, incl. reset). The hero runs as `tx:hero-onchain` + `tx:scenario` (no separate crisis.ts).
- [x] **A8. Deploy and verify** `Docket.sol` on HashScan (Sourcify), and update `deployments/testnet.json`. Done Dec 4: 0.0.11726732, Sourcify exact_match (checked again Dec 6 on Sourcify API v2).
- [x] **A9. Live verdict:** `auditToken` on mainnet for 0.0.1055459 and 0.0.456858, plus prices, fed to B's ruling. Done Dec 4 (refs.md "A9 live verdict inputs"), served at /api/verdict/live.
- [ ] **A10. Host the agent** on an always-on server. Judging runs Dec 7–10, so it has to stay up. Add a low-balance alert on the treasury and guest accounts. Alert loop built into `npm run agent` (src/api/main.ts) and railway.json now starts it; **left: deploy it** (FINISH_PLAN Phase 2).
- [x] **A11. Proof:** Done Dec 6: README proof table rows 1–16 and the Hedera half of docs/PRIZES.md.
  - The README proof table: HashScan links for every scheduled call, pass, fail, swap, payout and HCS topic.
  - The Hedera half of `docs/PRIZES.md`.

### Done when
`packages/agent/scripts/crisis.ts` runs the whole hero on testnet. HashScan links for every step are in the README. `forge test` passes, and so does the testnet-fork run (`npm run foundry:test:testnet`).

### Fallbacks (decide at S1)
- **Check 1 fails:** fire each checkpoint with an SDK scheduled transaction (HIP-423) that calls `fire`. The contract still checks every condition itself.
- **Check 2 fails:** the contract checks the conditions and emits "passed", and the agent swaps right after. This is weaker, so the README says so.
- **Check 3 fails** (the pool can't be created): a minimal constant-product pool contract of our own, labelled, behind the same swap call.
- **Check 4 fails:** a plain HCS topic plus a separate 2 HBAR transfer whose memo names the message. The agent matches them, and spam filtering moves off-chain.

## 4. Person B: Brain + ENS + demo page

**Goal:** a judge opens the hosted page, files an objection on the open case, and watches it get ruled and paid, with no terminal and nothing hard-coded.

### Tasks
- [x] **B0. Step 0 (both, about 1 h):** done Dec 4–5: Sepolia wallet funded, model key in `.env` (Vercel AI Gateway, Dec 5), `docket.eth` registered (refs.md).
  - A Sepolia wallet with Sepolia ETH.
  - The Claude API key in `.env`.
  - Find out whether `docket.eth` is free on Sepolia ENSv2; if not, pick a close name today and use it everywhere.
- [x] **B1. Check 5 (≤ 3 h):** passed Dec 5 (refs.md); objector account = text record `hedera.account`. from code, on the **official** ENSv2 Sepolia deployment:
  - Give `docket.eth` its own registry.
  - Register a 10-minute subname with text records, and read it back through the Universal Resolver.
  - Set an objector name's Hedera account and read it back. Decide: an address record with coin type 3030 (Hedera's SLIP-44 number), or a text record `hedera.account`.
- [x] **B2. Judge and tighten-only guard:** built Dec 5 (`src/brain/guard.ts`, `src/brain/judge.ts`). Changed: the judge gets a sealed evidence pack instead of lookup tools (docs/DECISIONS.md). Live test done Dec 5 on openai/gpt-5.2: REJECTED (seq 5), UPHELD (seq 6), case-0003 (refs.md).
  - The judge is Claude with read-only tools (mirror-node lookups through A's module) and returns a fixed-shape `Ruling`.
  - The guard is plain code that drops any `PlanChange` that raises the size, changes the token or changes the recipient.
  - Test it with hostile objections (prompt injection, "send 1000 HBAR to…", fake evidence).
- [x] **B3. Planner:** built Dec 6 (`src/brain/planner.ts`): the model proposes, code bounds it (budget cap, known accounts, 1–3 checkpoints, price ceiling → minimum output), code baseline if no model. `plan:preview` shows it on live reads. Everyday swaps that pass still need a pool route (A).
  - Everyday plan: size, route, and a key audit of every token.
  - Crisis checklist: cause, checkpoints, ceiling, who gets repaid.
  - Output is a `Plan` that maps directly to `IDocket.Conditions`.
- [x] **B4. Case lifecycle:** done Dec 5–6 (`src/brain/lifecycle.ts`): case-0003 ran end to end (refs.md). Re-plan after the wipe: `tx:replan-case` (Dec 6, not run live yet). plan → open the case name → poll objections → check that the payer equals the account the name lists (refused unread otherwise) → rule → pay → close at expiry → `openPlan` → watch the checkpoints. Every step goes to `logToHcs`.
- [x] **B5. ENS module:** done Dec 5 (`src/ens/`): case-0002/0003, kavya-bot, spam-bot, anon, guest-1..3 registered and read back live (refs.md). `openCase`, `closeCase`, `resolveHederaAccount` and `registerGuest`.
  - Bot names: `kavya-bot`, `spam-bot`, and `anon` (which lists a different account, to show the refusal).
  - Guest names for judges.
- [x] **B6. API** (§2): done Dec 5–6 (`src/api/`, `npm run agent`), security-reviewed. Rate limits: 3/IP/10 min, 4/case, 6/hour; payouts capped at 3 in the lifecycle., with a rate limit and at most 3 upheld payouts per case.
- [x] **B7. Demo page** (`packages/nextjs/`): done Dec 6, checked in the browser on live data; not hosted yet. Built against fixtures from the start:
  - Case timeline and a countdown read from the ENS expiry.
  - Objection form: "as guest" or "from an unlisted account".
  - Rulings with reasons, and links to HashScan, Sepolia Etherscan and the HCS log.
  - The replays and the live verdict.
- [x] **B8. Replays:** USR and USDC[hts] from recorded public inputs, each showing "price rule says X, Docket says Y". Done Dec 6 (`src/api/replays.ts`, page `/replays`): Docket's side is the live verdict's code rule plus a supply check, not the model; every number sourced.
- [x] **B9. Write-ups:** done Dec 6: README ENS + AI-use sections and B's proof rows, `docs/ENS_USAGE.md`, the ENS half of `docs/PRIZES.md`; the live ENS refusal is case-0003 seq 8 (refs.md). DECISIONS.md done Dec 5.
  - `docs/DECISIONS.md`: what the AI decides vs. what the contract checks. This is a Hedera requirement.
  - The ENS usage table: feature → file:line.
  - A live Sepolia test that shows the ENS refusal.
  - The README's ENS and AI-use sections.
  - The ENS half of `docs/PRIZES.md`.
- [x] **B10. Video script** (§7): written Dec 6 (`docs/VIDEO_SCRIPT.md`, beat status marked). Rehearse it with A playing the judge (S5).

### Done when
The whole demo script (§7) can be clicked through on the hosted URL in a private window, with no terminal. Every ENS read is live.

### Fallbacks (decide at S1)
- **Check 5 fails:** the window's clock becomes the Hedera schedule's expiry, and the agent removes the case records from its own name at close. ENS still carries every identity, refusal and payout address. Say so in the README.
- **The judge's rulings are weak on messy objections:** switch to `claude-opus-5-5` for rulings, and give the judge a fixed list of evidence it may cite.

## 5. Timeline and sync points

T0 = Thu Dec 3, 22:30 IST. **Sleep is planned, not stolen**: both of us sleep in the same blocks so sync points have both people.

Past teams ran late: Surety was about 5 hours behind at its deploy checkpoint and still shipped. S3 is set 27 hours before the deadline for that reason.

| Sync | Clock (IST) | T0+ | Gate |
|---|---|---|---|
| Step 0 | Fri 03:00 → 04:30 | 4.5h | Repo scaffolded with Scaffold HBAR, Hedera Skills and Docs MCP (done Dec 4); interfaces pasted from PRD §8; accounts created and funded; `env.example` written |
| **S0** | **Fri 04:30** | 6h | **Interfaces locked.** Sleep Fri 04:30 → 10:30 |
| **S1** | **Fri 17:00** | 18.5h | **Go/no-go on checks 1–5.** Any check not passed takes its fallback now |
| Feedback | Fri 23:30 → Sat 01:30 | 25h | ETHGlobal project feedback session: pitch the one line, ask the 3 questions in §9 |
| **S2** | **Sat 03:00** | 28.5h | `Docket.sol` deployed and verified; USDX, pool and topics live; a case opens on Sepolia from code; one real objection ruled. Real IDs in `deployments/testnet.json`. Sleep Sat 03:00 → 09:00 |
| **S3** | **Sat 19:00** | 44.5h | **The hero runs end to end on testnet + Sepolia, hosted.** Mocks removed. After this, fix only blockers |
| **S4** | **Sun 03:00** | 52.5h | **Feature freeze.** README, `docs/DECISIONS.md` and `docs/PRIZES.md` drafted. Sleep Sun 03:00 → 09:00 |
| **S5** | **Sun 16:00** | 65.5h | Demo rehearsed 3 times, video recorded, `/prize-check` all green, repo made public |
| **Submit** | **Sun 21:30** | 71h | Submitted, with a 1-hour buffer |

| Block (IST) | Person A | Person B |
|---|---|---|
| Fri 10:30 → 17:00 | A1, A2, A3, then start A4 | B1, then B2 against mocks |
| Fri 17:00 → Sat 03:00 | A4, A5, A6 | B3, B4, B5; B7 page against fixtures |
| Sat 09:00 → 19:00 | A7, A8, A9, A10 | B6, B7 wired to the real agent, B8 |
| Sat 19:00 → Sun 03:00 | Stretch only if S3 passed; otherwise blockers | Same |
| Sun 09:00 → 16:00 | A11, the README proof table | B9, B10; record the video together |
| Sun 16:00 → 21:30 | Buffer, check links in a private window, submit | Buffer, submission form, AI-attribution note |

**If S3 slips,** cut in this order:
1. Stretch items, in reverse priority order (PRD §11).
2. Everyday mode, so the demo is crisis only.
3. Replays, keeping the live verdict.
4. Checkpoints 2–3 become one passing checkpoint.

**Never cut:**
- The trial window.
- One true objection that changes the plan and gets paid.
- One checkpoint refusing on HashScan.
- The ENS refusal.
- The hosted demo page (ENS requires a live demo).
- The HCS log.

## 6. Lessons from past winners, and where they show up here

From the kit: `research/past-winners.md`, `research/surety-process.md`, `research/mumbai-2026/*`, `research/agentic-markets-hedera-workshop.md`.

| Lesson | Where in this plan |
|---|---|
| Spike the riskiest sponsor integration first, with the fallback written down (Surety) | A1–A4 and B1 come first, each with a time limit; fallbacks in §3–4; go/no-go at S1 |
| Lock interfaces, build against mocks, remove the mocks at a set time (Surety) | §2; mocks removed at S3 |
| Every Mumbai ENS winner showed something refused; places rose with how central ENS was | ENS refusal is in "never cut"; ENS is the clock, the identity and the payout address |
| ENS requires a live demo link, and judging is async | A10 keeps the agent hosted through Dec 10; B7 is the hosted page |
| Hedera's judges want novelty, not a port or a reskin | The hero (paid objection → on-chain refusal) matches no winner in the kit's files; Faultline's challenge window is the closest (`docs/IDEA.md`) |
| A README table mirroring the prize text line by line, including "not built" rows (AutoVoyage, zk-seal) | A11 and B9; `docs/PRIZES.md`; `/prize-check` at every sync |
| HashScan links for every claim; "real vs simulated" stated (Carpool, Faultline) | A11; rule 6 in PRD §9 |
| Talk to sponsor judges during the event and change the project after (ENS Drive pitched 3 times) | The Fri 23:30 feedback session, plus Hedera and ENS Discord |
| Small commits; judges check history; 2-person teams worked in two lanes (Baton, zk-seal) | §8; `/commit-small` |
| Verified SDK patterns and an error → fix log in `CLAUDE.md` (Alpha Dawg, ENS Drive) | Every check's result goes into `CLAUDE.md` the same hour |

## 7. Demo script (target 3:30): the acceptance test

**Event rules for the video:**
- 2–4 minutes, at least 720p, in our own voices.
- No speed-up, no AI voiceover, and no music with captions instead of talking.
- Hedera allows up to 5 min, so 2–4 satisfies both.

| Time | What the judge sees | Sponsor | Requirement it proves (`docs/PRIZES.md`) |
|---|---|---|---|
| 0:00–0:20 | Problem in one line: two Hedera tokens both called "USD Coin", at $0.999 and $0.467, live from mainnet. A price rule buys the wrong one | Hedera | Reacts to live data |
| 0:20–0:40 | Everyday: `case-0041.docket.eth` opens; "400 HBAR moves pool 91 about 5%" is upheld; the trade is cut to 150; the swap fires on HashScan | Hedera, ENS | DeFi action executed; names resolve |
| 0:40–1:00 | Crisis: USDX unbacked mint, attacker frozen; the agent's 3-checkpoint plan; `case-0042.docket.eth` opens with a 10-min expiry | Hedera, ENS | Decision with reasons; ENS as the clock |
| 1:00–1:30 | From the hosted page, a guest files "0.0.B isn't frozen". The agent checks the mirror node, upholds it, rewrites checkpoint 1, and pays 2 + 3 HBAR | ENS, Hedera | Identity and payment by name; live demo; smart decision |
| 1:30–1:50 | Refusals: `spam-bot.eth` is rejected and its fee kept; `anon.eth`'s unlisted account is refused unread | ENS, Hedera | Denied path |
| 1:50–2:20 | Checkpoint 1 fires: `CheckpointFailed(NOT_FROZEN)` on HashScan. "The old plan would have bought here at $0.64" | Hedera | Guardrails; on-chain enforcement |
| 2:20–2:45 | The issuer wipes; the rescheduled checkpoints pass and buy at about $0.43 with a minimum output | Hedera | DeFi action executed |
| 2:45–3:10 | Replays: USR and USDC[hts], price rule vs. Docket | Hedera | How smart the decisions are |
| 3:10–3:30 | Proof: HCS log, HashScan, Sepolia names, "file one yourself" link, what's staged and labelled, who it's for | Both | Evidence; real vs. simulated |

## 8. Working agreements
- **Git:** branches `a/<area>` and `b/<area>`, small commits, merge to `main` at every sync point. Judges check history and large single commits can be disqualified, so use `/commit-small`. The repo must be **public** by submission (it's private now).
- **Ownership:** touch only your own folders (§0). Shared files change only at sync points.
- **Tests:** nothing is done until its tests pass, and `main` stays green. A tests every failure code; B tests the tighten-only guard and the ENS refusal.
- **Secrets:** only in `.env` (git-ignored); `env.example` (repo root) lists variable names only. Share testnet keys directly with each other, never in git. The gitleaks pre-commit hook is on.
- **Staged things are labelled** in code, in the UI and in the README: USDX, attacker, issuer, bots and guests.
- **Blocked for more than 30 minutes?** Say so in the team chat and take the fallback.
- **Claude Code:** each of us runs our own session with our subagents, from the same `CLAUDE.md` on `main`. Keep the Co-Authored-By trailers; the event requires AI attribution, and specs, prompts and plans stay committed.
- **Sync points:** run `/sync`, then `/prize-check`.

## 9. Open items to confirm at S0
- [x] Who is A and who is B? Solai is A; Prem is B.
- [ ] Track confirmed as From Scratch on the Hacker Dashboard?
- [ ] Testnet HBAR in every account (about 12), and Sepolia ETH in the ENS wallet?
- [x] Is `docket.eth` free on Sepolia ENSv2? Yes, AVAILABLE on Dec 4 (registrar `isAvailable`). Mainnet is unchecked; registering there is stretch 7.
- [ ] Claude API key with enough credit for the whole event plus judging week?
- [ ] Hosting: Vercel for `packages/nextjs/`, and an always-on host for `packages/agent/`?
- [x] Scaffold HBAR layout vs. the folder names in §0? Done Dec 4; §0 uses the `packages/` layout.
- [ ] **Ask Hedera** (Discord, and at the Fri 23:30 session): does a swap run by a HIP-1215 call the agent scheduled count as "the agent executes a DeFi action"?
- [ ] **Ask ENS** (same session): is ENS central enough here, given an HCS message could also announce a case? Does Sepolia vs. mainnet change placing?
- [ ] **Ask both:** can a judge reviewing async use the guest objection, or do they prefer a recorded walkthrough plus the live page?
