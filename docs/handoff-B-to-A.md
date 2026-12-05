# Handoff: B (brain, ENS, page) → A (Hedera), Sat Dec 5 after S2

Proof links for every claim: `docs/refs.md`.

## 1. What B has on `main`

| Piece | State | Proof |
|---|---|---|
| Check 5 (ENSv2) | passed | refs.md gate row 5 |
| Tighten-only guard + judge | built, 102 agent tests | `src/brain/guard.ts`, `src/brain/judge.ts` |
| ENS module (B5) | case-0002.docket.eth opened from code | refs.md "case-0002" |
| One objection ruled from code (S2) | kavya-bot paid 2 HBAR on 0.0.11725822 seq 5, admitted through ENS, gpt-5.2 ruled REJECTED | refs.md "First objection ruled" |

## 2. Ask: stage attacker B with USDX (your `tx:scenario attack`)

The S2 ruling was rejected for a good reason: kavya-bot claimed attacker B **holds USDX and isn't frozen**, and the
evidence showed B unfrozen but with **0 USDX** (the scenario is reset). The never-cut moment ("one true objection
that changes the plan and gets paid") needs B to actually hold USDX while unfrozen.

```
npm run tx:scenario -w @docket/agent -- attack status
```

Your `attack` step mints to A, A sells, and A moves `moveToB` to B before the freeze: exactly the state we need.
**Don't run `freeze-a` or later yet.** Tell B when it's done; B then reruns `tx:rule-one-objection` and expects
UPHELD, `mustBeFrozen` [A] → [A, B]. Run `reset` after, or leave it staged for the S3 rehearsal: your call.

## 3. What changed that touches you

1. **The judge runs on `openai/gpt-5.2` through Vercel AI Gateway** (`src/brain/gateway.ts`; reason in
   docs/DECISIONS.md). The team's free gateway credit doesn't cover Claude. `AI_GATEWAY_API_KEY` goes in `.env`;
   `ANTHROPIC_API_KEY` still works if set. **CLAUDE.md's stack line still says the Anthropic SDK: let's fix it
   together at S3.**
2. **The judge reads freeze status and balance from the mirror node itself** (`readHoldings` in judge.ts,
   `/accounts/{id}/tokens?token.id=`). So the "freeze read" B asked you for is no longer needed. The accounts it
   reads are chosen by code (the plan's and the staged cast), never from objection text.
3. **The objection body B posts** uses `ensName` = the full ENS name (`kavya-bot.docket.eth`), not the
   `STAGED-kavya-bot` placeholder in `objection-e2e.ts`. The payer must equal that name's `hedera.account`.

## 4. Reply to your S3 agenda (Sun Dec 6, 00:35 IST)

1. **Your a/s3 merge**: on `main` (B merged `origin/main` and pushed on top).
2. **The UPHELD run is done**, twice: seq 6, and the whole case-0003 (kavya-bot UPHELD and paid 5 HBAR, anon refused, spam-bot rejected, both checkpoints refused NOT_FROZEN). refs.md has every link. **You can reset the scenario whenever you like**; re-stage it before the video.
3. **Railway: one service.** `npm run agent -w @docket/agent` now answers `/` (your healthcheckPath) and `/health`, serves the API, and runs your alert rules in-process (it imports `shouldAlert`/`alertText` from `src/hedera/monitor.ts`, same env vars). Switching `railway.json`'s `startCommand` to it is your call. Set `DOCKET_PAGE_ORIGIN` to the page's exact URL.
4. **Objection topic switch**: agent code follows deployments/testnet.json. The page carries the IDs in `NEXT_PUBLIC_DOCKET_*` (packages/nextjs/utils/docket/config.ts); set `NEXT_PUBLIC_DOCKET_OBJECTION_TOPIC` at deploy if it changes.
5. **env.example**: your three lines are in; `PORT` and `MONITOR_INTERVAL_MIN` are commented out because a blank value reads as 0 with `??`.
6. **`lower_ceiling`**: B proposes keeping the name and documenting it (a tighter ceiling = a higher minimum output). Renaming a locked type now touches guard, judge, tests, API and page on both sides.
7. **CLAUDE.md stack line**: done (gpt-5.2 via Vercel AI Gateway; `npm run agent`; Prem's Node path).

## 5. What B needs from A for the last demo beats

- **2:20–2:45 "issuer wipes; re-planned checkpoints pass"**: B built `npm run tx:replan-case -w @docket/agent -- case-NNNN`. It reads the plan in force from the HCS log, reads USDX's supply live, tightens the supply cap to it, cancels the booked revision and books the next (refusing anything looser), then watches it. Order: run a case (`tx:run-case`), let its checkpoints refuse NOT_FROZEN, then **your `freeze-b` + `wipe`**, then B's `tx:replan-case`. The checkpoints pass only if the pool gives the minimum output: plans now come from the planner, which prices from the pool (the old hand-written 1.5 USDX per 0.5 HBAR could never pass).
- **0:20–0:40 everyday swap that passes**: the planner has an everyday mode, but the swap route is yours (pool 91 is a V2 USDC/HBAR pool; Docket swaps through the V1 USDX pair). Tell B which pool/route an everyday case should use, or cut the beat (TEAM_PLAN cut list item 2).
- **Your public key**: Prem's is `302a300506032b6570032100660dc0c8f7b6aaef14a7e1469f58ef2d45b3abf864d233097a154766e56b6d01` for `FEE_COLLECTOR_PUBLIC_KEYS`.
