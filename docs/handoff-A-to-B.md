# Handoff: A (Hedera) → B (brain, API, page), Fri Dec 4 before S1

Everything below is on `a/scenario`, pushed. It already contains `a/gate-checks`, `a/docket-contract` and `a/agent-hedera`, so **one merge of `a/scenario` into `main` at S1 brings all of A's work**. Until then, branch from `a/scenario` if you want the real module. Proof links for every claim: `docs/refs.md`.

## 1. Status in one table

| Piece | State | Proof |
|---|---|---|
| Gate checks 1–4 (HIP-1215, scheduled swap, USDX pool, HIP-991) | passed | refs.md |
| Docket contract | **0.0.11726732** (`0xad351ef1…6d0e`), verified on Sourcify (HashScan decodes events by name) | refs.md |
| Hedera module (`hedera`, 8 functions) + mock | real, 44 tests incl. live testnet and mainnet | `npm run agent:test` |
| Live verdict reads (A9) | real, mainnet read-only | `liveVerdictInputs()` |
| STAGED crisis scenario (A7) | staged, runs and resets | `npm run tx:scenario` |
| Hero on-chain rehearsal, no brain | **PASS**: refused NOT_FROZEN → cancel → re-plan → 2 buys | refs.md "Hero on-chain rehearsal" |
| Health check + agent top-up (A10) | real | `npm run health` |
| Paid objection topic with 2-of-2 collector | **not yet**: needs your public key (see §5). On the check-4 topic, `tx:objection-e2e` PASS: paid, malformed and low-cap-refused objections all read back correctly; post with `submitObjection()` | refs.md "Paid objection e2e" |

## 2. What changed today that touches your code

1. **New Docket address.** `deployments/testnet.json` → `docket` is the source of truth; read it, don't copy it.
2. **One schedule per transaction.** Hedera allows only one `scheduleCall` per transaction (a second reverts the whole tx). Docket's `openPlan` now books checkpoint 0 and the new agent-only `bookCheckpoint(caseId, i)` books each of the others. **`hedera.openPlan` does this for you** and returns all of them in `scheduled`. Nothing to change on your side, but an N-checkpoint plan is N transactions (a few seconds each) and ≈ 13 agent HBAR per hero run.
3. **Accounts are resolved to their EVM alias automatically.** HTS `isFrozen` given the long-zero address of an ECDSA account returns "invalid account", which counts as NOT frozen. `openPlan` now rewrites `mustBeFrozen` and `reserveAccount` to the alias. Pass `"0.0.x"` IDs as before.
4. **USDX is the STAGED scenario token now**: `usdx` = 0.0.11726428 (6 decimals, `staged: true`), pool `saucerswapV1.pairUsdxWhbar` = 0.0.11726432. The story is in millions; on chain **1M story USDX = 1 USDX** (`SCENARIO_SCALE` 1e-6). Show story numbers in the UI and label them staged.

## 3. What you call

```ts
import { hedera, createMockHedera, liveVerdictInputs, mockLiveVerdictInputs, onchainCaseId } from "../hedera/index.js";
```

| Call | Use it for | Notes |
|---|---|---|
| `hedera.auditToken(id, "testnet"\|"mainnet")` | keys, supply, pause | mirror node |
| `hedera.poolState(pairIdOrEvm)` | price, reserves | V1 pair; `priceUsd` uses the live HBAR rate |
| `hedera.readObjections(topicId, sinceSeq)` | new objections | `payer` and `feePaidTinybar` come from the chain, not the message. Body must be JSON `{"ensName","text","evidence?"}`, else `malformed: true` |
| `hedera.logToHcs({kind, caseId, at, data})` | the case log | free topic `topics.log` |
| `hedera.payout(account, tinybars, memo)` | pay an upheld objector | **you** enforce "pay only the payer" and the ENS check |
| `hedera.openPlan(plan, revision)` | schedule checkpoints | revision 0 first, +1 per re-plan of the same `caseId` |
| `hedera.cancelPlan(caseId, revision)` | before a re-plan | unbooked checkpoints can never fire after this |
| `hedera.checkpointEvents(caseId)` | what happened on chain | `scheduled / passed / failed / cancelled`, each with a HashScan `link`; `codeName` e.g. `NOT_FROZEN` |
| `liveVerdictInputs()` | the live verdict (PRD §5.3) | `{usdcHts, usdcNative}` each `{audit, market}`; `market.priceUsd` may be `null` with a `reason`; weigh `liquidityUsd` (USDC[hts] pool ≈ $350, native ≈ $386k on Dec 4) |
| `mockLiveVerdictInputs()`, `createMockHedera()` | offline dev and tests | same shapes |

`Plan.conditions.requiredKeys` is the HTS key-type bitmask (1 admin, 2 kyc, 4 freeze, 8 wipe, 16 supply, 32 fee, 64 pause); the hero uses 4|8 = "a fix is still possible". Amounts are decimal strings in base units (HBAR in tinybars, USDX 6 decimals).

## 4. Template for `crisis.ts`: copy the shape of `packages/agent/scripts/hero-onchain.ts`

It is the hero with the brain replaced by fixed decisions. Where your brain plugs in:

| Hero step (PRD §5.2) | In hero-onchain.ts | Your version |
|---|---|---|
| 1–2 attack, first freeze (STAGED) | `attack(ctx)`, `freezeA(ctx)` from `src/scenario/steps.ts` | same calls |
| plan rev 0 | `plan(0, {mustBeFrozen:[A,B], …}, [60, 900])` | brain writes thesis + conditions |
| checkpoint refused | `waitFor(...)` on `checkpointEvents` → `failed`, code 1 | show it live on the page |
| B dumps, freeze B, wipe (STAGED) | `bDumps`, `freezeBAndWipe` | same calls |
| true objection changes the plan | (none yet: fixed conditions) | `readObjections` → ruling → tighten-only change |
| cancel + re-plan rev 1 | `cancelPlan(caseId, 0)`, `openPlan(p1, 1)` with `maxTotalSupply` = supply after wipe, $0.80 ceiling as `minAmountOut` | from the ruling |
| buys pass | both checkpoints `passed` | show links |
| reset | `reset(ctx)` in `finally` | keep it in `finally` so every run starts clean |

`context()` needs the staged account keys from `.env` (`DOCKET_ISSUER_*`, `DOCKET_ATTACKER_A_*`, `DOCKET_ATTACKER_B_*`): same `.env` as A's.

Useful commands (from the repo root, Node 22):

```sh
npm run scenario:status -w @docket/agent      # read only: price, supply, attackers
npm run tx:scenario -w @docket/agent -- reset # back to $1.00, supply 10, attackers clean
npm run tx:hero-onchain -w @docket/agent      # the full rehearsal, ~6 min, ≈ 15-20 operator + 13 agent HBAR
npm run health -w @docket/agent [-- --json]   # read only; exit 0 ok / 2 warn / 1 fail
npm run tx:topup-agent -w @docket/agent -- 40 # operator → agent gas
```

`health()` is also exported from `src/hedera/health.ts` if you want a `/health` route for the hosted page.

## 5. Decisions for S1

1. **Merge `a/scenario` → `main`** (brings all four A branches).
2. **B's dump size.** `SCENARIO_B_DUMP` = 2 (default) drops the price to ≈ $0.31; 1 gives ≈ $0.42. The story says $0.41.
3. **Re-plan supply ceiling** = supply after the wipe = **13** (story millions). Rehearsal used exactly that.
4. **Objection message format**: JSON `{"ensName","text","evidence?"}` as above; OK?
5. **Fee collector**: put `FEE_COLLECTOR_PUBLIC_KEYS=<Solai personal pub>,<Prem personal pub>` in `.env` (public keys only, never private). Then A creates the 2-of-2 collector and the real paid topic (≈ 45 HBAR) and tests one paid objection end to end.
6. **CLAUDE.md error log**: add (a) one `scheduleCall` per transaction, (b) `isFrozen` needs the alias, not the long-zero address.
7. **Types to lock**: `Conditions` and `Checkpoint` in `shared/types.ts` (added by A, marked "to agree at S1").

## 6. Budget (testnet HBAR, Dec 4 16:20 IST)

Operator ≈ 135, agent ≈ 62, Docket ≈ 28 → about **4 hero runs**. Run `npm run health` before a demo take; top the operator up from the portal faucet when it warns.

## 7. Update Sat Dec 5, 17:45 IST (branch `a/s3`, ahead of `main`; merge at S3)

Done since your handoff:
- **Scenario staged for your true-objection run**: attacker B holds 2 USDX, unfrozen (refs.md "Scenario staged for B"). Not reset yet: tell A when your UPHELD run is done.
- **bot1 and bot2 topped up** (+6, +3 HBAR). `npm run tx:topup -w @docket/agent -- <account> <hbar>` funds any named account.
- **`hedera.payout` proven on chain** (`tx:payout-e2e`, refs.md "Payout e2e"): pays the payer read from the chain, 2 + 3 HBAR, memo names the objection. Your lifecycle decides *whether* to pay; the transfer itself works.
- **Hosting (A10)**: `npm run monitor` serves `GET /` and `GET /health` and posts health changes to a Discord webhook. `railway.json` deploys it on Railway. It needs no keys. Your API can take over the HTTP side later and import `health()`.
- `objection-e2e` posts as full ENS names (`kavya-bot.docket.eth`).

S3 agenda (A's items):
1. Merge `a/s3` → `main`.
2. **Railway start command**: today `npm run monitor`. When `src/api` exists, which process does Railway run (one server that mounts `/health`, or two services)?
3. **Objection topic switch**: once `FEE_COLLECTOR_PUBLIC_KEYS` is in A's `.env`, `setup:accounts` creates the 2-of-2 collector and the real paid topic, and `topics.objections` in deployments/testnet.json changes. Your scripts read it from there, so nothing to edit; just know the ID changes.
4. **env.example** (shared): add `DISCORD_WEBHOOK_URL=`, `PORT=`, `MONITOR_INTERVAL_MIN=`.
5. CLAUDE.md stack line → judge on gpt-5.2 via Vercel AI Gateway (your item).
6. PRD §8.3 `lower_ceiling` carries `newMinAmountOut` (a tighter ceiling = a higher minimum output): keep the name and document it, or rename at S3? Types are locked, so agree it together.
7. Tick A0–A9 in TEAM_PLAN; A10 partly done (monitor ready; deploy pending).
