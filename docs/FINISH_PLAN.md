# Finish plan: Sun 6 Dec, submit by 21:30 IST

Written 10:15 IST by Prem's session. Prem's session does Solai's (A) items too, so **Solai, don't touch the files in Phase 3 until 16:00 (S5)**: we split it this way so two people never edit the same file.
Every step that sends a transaction (marked **tx**) runs only after Prem says yes to that step.

Checked live at 10:05 IST: attacker A 0.0.11726217 and B 0.0.11726218 UNFROZEN; operator 0.0.11712196 73.1 HBAR; agent 0.0.11726214 47.2 HBAR; guests 20 HBAR each; fee collector 0.0.11725816 has a single key; objection topic 0.0.11725822 exempts account G 0.0.11725818, not the agent; Docket 0xad35…6d0e Sourcify exact_match; no hosted URL anywhere.

## Phase 0: unblock (10:15–10:45). Prem, by hand
| # | Step | Why |
|---|---|---|
| 0.1 | Tell Solai: Prem's session does A-1, A-3 to A-7; Solai does Railway (or hands it over) and the Discord question | No double edits, no double transactions |
| 0.2 | Get Solai's personal **public** key (safe to paste anywhere); put `FEE_COLLECTOR_PUBLIC_KEYS=<Solai's>,<Prem's>` in .env | setup:accounts needs both to build the 2-of-2 |
| 0.3 | Refill the operator at portal.hedera.com (testnet faucet) | Budget below: Phases 1–2 spend ~65 HBAR, and the operator has 73 with a 25 floor |
| 0.4 | Check this Mac's .env has the issuer and attacker keys (DOCKET_ISSUER_*, DOCKET_ATTACKER_A_*, DOCKET_ATTACKER_B_*): Claude runs a check that prints only yes/no per name, never a value | The freeze steps sign with the issuer key |

## Phase 1: the AI-booked swap (10:45–12:00). Claude, each **tx** on Prem's yes
| # | Step | Command | Done when |
|---|---|---|---|
| 1.1 **tx** | Freeze A, B dumps, freeze B and wipe | `npm run tx:scenario -w @docket/agent -- freeze-a b-dumps freeze-b-and-wipe status` | Mirror node: A and B FROZEN, B's USDX wiped |
| 1.2 **tx** | Re-plan case-0004 (the gpt-5.2 plan, tightened by the upheld objection: A and B frozen, supply ≤ live supply) | `npm run tx:replan-case -w @docket/agent -- case-0004` | A checkpoint emits a pass and a SaucerSwap swap on HashScan: **the first AI-booked swap** |
| 1.3 | Record it: refs.md row, README proof row, VIDEO_SCRIPT re-plan beat READY, PRIZES H1 evidence | (docs) | Links open on HashScan |

## Phase 2: hosting (11:00–13:00)
| # | Step | Who | Done when |
|---|---|---|---|
| 2.1 | railway.json: `startCommand` → `npm run agent -w @docket/agent` (today it runs the monitor only, which has no API) | Claude | Committed |
| 2.2 | Host the agent: Railway (Solai's project) **or** Render (the Render connector is live in this session: Claude creates the web service; Prem pastes the secret env vars into the dashboard, Claude never sees them). Set PORT, DOCKET_PAGE_ORIGIN = the Vercel URL, TRUST_PROXY=1 | Solai or Prem + Claude | `GET <host>/api/health` answers |
| 2.3 | Vercel: import ChillandBuild/docket, root `packages/nextjs`, env NEXT_PUBLIC_DOCKET_API_URL = `<host>/api` | Prem (dashboard) | The page loads live cases, no snapshot banner |
| 2.4 **tx** | Open the live case for judges (Dec 7–10) on the hosted agent: case-0005, window to Dec 10. Risk: a restart mid-case loses the case (backlog row): if that happens, open case-0006 | Claude on Prem's yes | case-0005 counts down on the hosted page |
| 2.5 **tx** | One guest objection through the hosted page, ruled and paid | Prem in the browser | PRIZES E4 evidence: the link and the payout tx |

## Phase 1b: the 2-of-2 fee collector (12:00–13:00). Claude, **tx** on Prem's yes
| # | Step | Done when |
|---|---|---|
| 1b.1 | Before running: check that old cases keep reading their objections from the old topic (each case logs its objectionTopicId) and that the API, the page and the bots read the topic from deployments | Code read, a test if missing |
| 1b.2 **tx** | `npm run setup:accounts -w @docket/agent`: creates the 2-of-2 collector and a new objection topic (2 HBAR fee → the collector, agent key fee-exempt); about 40 HBAR from the operator | Mirror node: collector key is a 2-of-2 KeyList; the topic's exempt key = the agent's |
| 1b.3 | deployments/testnet.json gets the new IDs (the script writes them); fix CLAUDE.md's fee-exempt line; refs.md row | Tests pass, pushed **before** 2.4 so the live case uses the new topic |

If 1b slips past 15:00, skip it and say in README "Honest limits" that the collector is a single key.

## Phase 3: A's docs (in parallel with Phases 1–2; no transactions). Claude
| # | Step |
|---|---|
| 3.1 | README Hedera section (HIP-1215 checkpoints, HIP-991 topic, HTS reads at fire time, SaucerSwap with min output, HCS log), each with file:line links into Docket.sol and src/hedera; remove the 3 TODO(A) notes |
| 3.2 | PRIZES.md Hedera half: H1–H3 evidence and status, the extras ticked with evidence; ENS E1–E3 set to ☑ |
| 3.3 | TEAM_PLAN: tick A0–A11, each with its refs.md row; note that `hero-onchain.ts` + `scenario.ts` do what "Done when" calls crisis.ts |
| 3.4 | deployments/testnet.json: the Sourcify note → verified (exact_match, Dec 4) |
| 3.5 | Everyday mode: **cut** (cut list #2 in CLAUDE.md); README already says not built |
| 3.6 | README: Live demo link after 2.3 |

## Phase 4: finish (16:00–21:30). Both
| # | Step | Who |
|---|---|---|
| 4.1 | S5 at 16:00: `/prize-check`, then Hedera `validate-submission` | Claude |
| 4.2 | Rehearse 3× (docs/VIDEO_SCRIPT.md), record 2–4 min ≥720p, own voices; add the link to README | Prem + Solai |
| 4.3 | Make the repo public (`gh repo edit --visibility public`) | Claude on Prem's yes, ~20:00 |
| 4.4 | Submit on ETHGlobal (repo, video, live demo link) by 21:00, 30 min buffer | Prem |
| — | Ask Hedera on Discord now: does a swap made by a contract's HIP-1215 call count as "the agent executes"? | Solai or Prem |

## Operator HBAR budget (0.3 matters)
| Spend | HBAR (est.) |
|---|---|
| 1.1 scenario steps | ~5 |
| 1.2 re-plan (hero run cost in health.ts: operator 20) | ~20 |
| 1b.2 fee topic (~$2) + collector | ~45 |
| 2.4 live case | ~20 |
| **Total** | **~90 vs 73 today: refill first** |

## Order
```
0.1-0.4 ──► 1.1 freeze ──► 1.2 replan ──► 1.3 record ──────────────┐
            2.1-2.3 host ──► 1b collector ──► 2.4 live case ──► 2.5 ├─► 4.1 check ─► 4.2 video ─► 4.3 public ─► 4.4 submit
            3.1-3.6 docs (in parallel) ────────────────────────────┘
```
