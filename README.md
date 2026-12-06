# Docket

A treasury agent on Hedera that puts every stablecoin trade on trial before it swaps: the plan is public for a window, anyone can pay to object, and the contract re-checks the facts on-chain at the moment it buys.

**Live demo:** <url> · **Video:** <url> · **Built at:** ETHGlobal, December 2026

## The problem
When a stablecoin breaks (an unbacked mint, a dump into the pool), a treasury bot that buys the dip acts on facts that can change between deciding and swapping. A human reviewer is slow, and an AI deciding alone can be wrong or talked into a bad trade. Nobody outside can see the plan, challenge it, or check it was still true when the money moved.

## What it does
The agent (a planner model, bounded by code) writes a plan: which accounts must be frozen, a price ceiling, a supply cap, 1 to 3 buys. The plan opens as a case: an ENS name `case-NNNN.docket.eth` whose expiry is the trial window. During the window anyone can object by paying 2 HBAR to a HIP-991 topic; an objector is known by an ENS name whose `hedera.account` record lists the paying account, or the objection is refused unread. A judge model rules on each objection, and code lets a ruling only tighten the plan; an upheld objection is paid 5 HBAR. When the window closes, the Docket contract books its own checkpoints with HIP-1215, and at each one it re-reads freeze status, token keys and supply on-chain: if any condition fails it refuses, otherwise it swaps on SaucerSwap with a minimum output. Every step is logged to HCS. The page (`packages/nextjs`) shows the case, its countdown, the objections and rulings, and each checkpoint with its HashScan link.

## Architecture
```mermaid
flowchart LR
  P[Planner model<br/>+ code bounds] --> C[Case opens<br/>case-NNNN.docket.eth<br/>expiry = window]
  O[Objector<br/>pays 2 HBAR<br/>HIP-991 topic] --> A{Admit:<br/>ENS name lists payer?}
  A -- no --> R[Refused unread]
  A -- yes --> J[Judge model] --> G[Tighten-only guard<br/>code] --> C
  G -- upheld --> PAY[Pay 5 HBAR to the payer]
  C -- window closes --> D[Docket contract<br/>HIP-1215 checkpoints]
  D -- checks fail --> X[CheckpointFailed]
  D -- checks pass --> S[SaucerSwap swap<br/>with min output]
  C & J & PAY & D --> L[HCS log topic]
  L --> API[Agent API] --> UI[Demo page]
```
- `packages/foundry`: `Docket.sol`, the contract that books its own checkpoints and checks freeze status, keys and supply at fire time before it swaps (Person A).
- `packages/agent/src/hedera`: HTS, HCS, HIP-991 and mirror-node calls, payouts, `openPlan` (Person A).
- `packages/agent/src/brain`: the planner, `admit` (the ENS check before any model sees an objection), the judge, the tighten-only guard and the case lifecycle (Person B).
- `packages/agent/src/ens`: case names, objector lookup and guest names on Sepolia ENSv2 (Person B).
- `packages/agent/src/api`: the HTTP API the page reads; it rebuilds every case from the HCS log, and rate-limits objections (Person B).
- `packages/nextjs`: the demo page (Person B).

## How each sponsor is used
### <Sponsor A> (Hedera)
<!-- TODO(A): Hedera section: HIP-1215 self-scheduled checkpoints, HIP-991 objection topic, HTS reads at fire time, SaucerSwap, HCS log. What we use, why it's central rather than decoration, and links to the exact lines of code. -->

### ENS (Sepolia, official ENSv2 deployment)
Every feature, its file:line and its proof link is in [`docs/ENS_USAGE.md`](docs/ENS_USAGE.md). The short version:

- **A case is an expiring name.** `case-NNNN.docket.eth` is registered with an absolute expiry, the trial window ([`openCase`, index.ts:140-155](packages/agent/src/ens/index.ts#L140-L155), expiry passed at [:151](packages/agent/src/ens/index.ts#L151)). The page counts down from the name's own `docket.window-close` record, read live in the browser, with the agent's copy as a fallback and a label saying which one is shown ([case page.tsx:20-24](packages/nextjs/app/case/%5Bid%5D/page.tsx#L20-L24), [useEns.ts:37-53](packages/nextjs/hooks/docket/useEns.ts#L37-L53)). The agent's own deadline is the same number it set at registration ([lifecycle.ts:107-108](packages/agent/src/brain/lifecycle.ts#L107-L108), late check at [:129](packages/agent/src/brain/lifecycle.ts#L129)); after the window it asks the registry whether the name is `AVAILABLE` ([closeCase, index.ts:180-183](packages/agent/src/ens/index.ts#L180-L183)).
- **`docket.eth` has its own ENSv2 registry** (a `UserRegistry` proxy, attached with `setSubregistry`), and a `PermissionedResolver` where our wallet holds `ROLE_SET_TEXT`. They were created by the Check 5 script ([check5-ensv2.mjs:80-122](scripts/spikes/check5-ensv2.mjs#L80-L122)); the agent finds the registry live and refuses to run if its wallet lacks the roles ([index.ts:99-119](packages/agent/src/ens/index.ts#L99-L119)). Proof: [`docs/refs.md`](docs/refs.md) rows for docket.eth and its registry.
- **Objectors are identified by name.** An objector name such as `kavya-bot.docket.eth` has a text record `hedera.account` = `0.0.<n>`, parsed strictly with no repair ([account.ts:5-13](packages/agent/src/ens/account.ts#L5-L13)). Before any model sees an objection, plain code requires the payer (read from the chain) to equal that record ([admit.ts:14-21](packages/agent/src/brain/admit.ts#L14-L21)). A mismatch is **refused unread**. The record is read again just before a payout, and the payout goes only to the payer ([lifecycle.ts:165-174](packages/agent/src/brain/lifecycle.ts#L165-L174)).
- **Every read goes through the Universal Resolver** (viem's `getEnsText`, which has the Sepolia resolver built in; no address is passed): [index.ts:169](packages/agent/src/ens/index.ts#L169), [:189](packages/agent/src/ens/index.ts#L189), and in the browser [useEns.ts:19-27](packages/nextjs/hooks/docket/useEns.ts#L19-L27). Each objection card on the page shows the live check "name lists X = / ≠ the payer" ([ObjectionCard.tsx:63-81](packages/nextjs/app/case/%5Bid%5D/_components/ObjectionCard.tsx#L63-L81)).

Why it is central: take ENS away and there is no trial clock the public can read, no way to know who an objector is, and no basis to refuse or pay one.

What is ours and staged: `docket.eth` and every name under it (cases, `kavya-bot`, `spam-bot`, `anon`, `guest-1` to `guest-3`) belong to one Sepolia wallet of ours, which also holds every role on the registry and resolver. The agent's process writes with that wallet's key ([index.ts:6](packages/agent/src/ens/index.ts#L6)). Nothing is delegated through ENSv2 roles yet.

What ENS does not prove here: `hedera.account` is a text record that the name's controller writes. It is not a signed consent from the Hedera account (ENSIP-28 is not implemented). For the staged names that controller is us. Not built: names on Mainnet, ENSIP-25/26/31 records.

The ENS table of requirements and evidence is in [`docs/PRIZES.md`](docs/PRIZES.md).

## Prize qualification checklist
The requirement-by-requirement tables, copied from the prize text with evidence for each line and what is not built, are in [`docs/PRIZES.md`](docs/PRIZES.md).

## Proof
Every row is a transaction you can open. Hedera testnet unless it says mainnet. **STAGED** = a token, account or market move we created to play the crisis (CLAUDE.md rule 7); the contract checks against it are real. Full log with gas and findings: [`docs/refs.md`](docs/refs.md).

| # | Claim | Real or staged | Proof |
|---|---|---|---|
| 1 | Docket contract, source verified (Sourcify exact match); HashScan decodes its events by name | real | [contract 0.0.11726732](https://hashscan.io/testnet/contract/0xad351ef140e32f5cb91eddf27945aae2c7516d0e) |
| 2 | The contract books its own future call (HIP-1215) and Hedera fires it with no bot or keeper; at fire time `msg.sender` is the contract | real | [self-fired call](https://hashscan.io/testnet/transaction/1796374189.044022500) |
| 3 | A checkpoint **refuses** on-chain: account 0.0.B not frozen → `CheckpointFailed(NOT_FROZEN)`, nothing bought | real check, STAGED market | [refused checkpoint](https://hashscan.io/testnet/transaction/1796379035.106881208) |
| 4 | A checkpoint refuses when supply is above the plan's ceiling → `SUPPLY_TOO_HIGH` | real check, STAGED token | [refused checkpoint](https://hashscan.io/testnet/transaction/1796375210.106891208) (earlier deployment 0.0.11725987, same check) |
| 5 | Cancelling a plan deletes its remaining schedule; the later checkpoint never fires | real | [cancel](https://hashscan.io/testnet/transaction/0x6731a9fd0e0a06786f7649b0482d79dcbb9daee0802971de831b4db2a5667850) |
| 6 | The tightened re-plan (A and B frozen, supply ≤ post-wipe, freeze + wipe keys present, $0.80 price ceiling) is booked | real (run by a script, no AI: `tx:hero-onchain`) | [re-plan](https://hashscan.io/testnet/transaction/0x4183840d5b261a992c097d79ed7e5d99bd2178f64ec7906b99b1d7079ba69999) |
| 7 | Its checkpoints **pass** and swap on SaucerSwap with an on-chain minimum output | real swap, STAGED token (script-run, no AI) | [checkpoint 0](https://hashscan.io/testnet/transaction/1796379121.208882716) · [checkpoint 1](https://hashscan.io/testnet/transaction/1796379151.029315733) |
| 8 | Objections cost 2 HBAR (HIP-991 topic fee), read back with the payer taken from the chain | real fee, STAGED bot | [paid objection](https://hashscan.io/testnet/transaction/0.0.11726219@1796382960.028343508) |
| 9 | Plain-text spam still pays and is flagged malformed; a fee cap below 2 HBAR is refused by the network | real, STAGED bots | [spam](https://hashscan.io/testnet/transaction/0.0.11726220@1796382962.348273883) · [refused cap](https://hashscan.io/testnet/transaction/0.0.11726221@1796382963.395655085) |
| 10 | Every case, objection, ruling and checkpoint is logged to HCS | real | [log topic 0.0.11726225](https://hashscan.io/testnet/topic/0.0.11726225) |
| 11 | The crisis: unbacked mint, attacker sells ($1.00 → $0.62), freeze, second account dumps ($0.31), freeze + wipe | STAGED | [sale](https://hashscan.io/testnet/transaction/0x41c600b2c4e3f779c92f1168a902f725591b5e45712e592553e5d548ff78ab88) · [freeze A](https://hashscan.io/testnet/transaction/0.0.11712196@1796377149.277979360) · [dump](https://hashscan.io/testnet/transaction/0x63a9e14de3777b1b36a7216c1d6cf5995cdf27a83bc9d743ccf836387096d76e) · [wipe](https://hashscan.io/testnet/transaction/0.0.11712196@1796377171.255032891) |
| 12 | Live verdict reads real mainnet: bridged USDC[hts] vs native USDC, keys and SaucerSwap prices (read only, no mainnet transaction) | real, mainnet | [USDC[hts] pool](https://hashscan.io/mainnet/contract/0x10585CE05ee668023315Db1D41037335415f6EEb) · [USDC pool](https://hashscan.io/mainnet/contract/0xdB34c1Ef944883f0e5A2fC18B6C1978B088bD31d) |
| 13 | ENS: `docket.eth` is registered on Sepolia ENSv2 with its own registry; each case is an expiring name (`case-0003.docket.eth`, 10-minute window) with records; objector names list their Hedera account. After expiry the registry says AVAILABLE and the Universal Resolver returns nothing for the case (Check 5 run) | real ENS, STAGED names (ours) | [docket.eth registered](https://sepolia.etherscan.io/tx/0xa8d31442e69648b22345c7c2867c3b5c6dbc2b3f168c4c46256c8e3e0e12a742) · [setSubregistry](https://sepolia.etherscan.io/tx/0x77caf55a47f2edac7603ce10d3aa41fde9d97708eb9650df7043aa9b2a77c2b2) · [case-0003 registered](https://sepolia.etherscan.io/tx/0x63c7c8b1de815d690d96320007fcc64fb51fe481c93ed511f5238241f3c1d39f) · [its records](https://sepolia.etherscan.io/tx/0x5958202d91496bd21e8d390ef18026031019c2a1f38d5c8f71cb814a8d581c6f) · [kavya-bot hedera.account](https://sepolia.etherscan.io/tx/0x952665a0c951ff4e83e45b421f6eeab472070fe63c0905f52f25c31c8f920f37) · [case-0001 expiry test](https://sepolia.etherscan.io/tx/0x98e3e17a0e2a4930ffd3e76d571b8969f91e8378eb4ccc002d8800dab0f3d36a) |
| 14 | **The ENS refusal:** `anon.docket.eth` lists account 0.0.11725851, but the objection was paid from 0.0.11726221, so it is refused unread: no ruling, no payout. This is agent code plus a `REFUSED` entry on the HCS log, not an on-chain revert. The objection tx proves who paid and what; the two ENS txs prove what the name lists | real check, STAGED bot and name | [objection, payer 0.0.11726221](https://hashscan.io/testnet/transaction/0.0.11726221@1796471998.537652925) · [anon.docket.eth registered](https://sepolia.etherscan.io/tx/0xf9a2b291621a573021e59ba8a506db32714dc2ff87aca08cb4f498b18f518969) · [its hedera.account](https://sepolia.etherscan.io/tx/0xa89a35f0c4eaab7a5aae87e93cb00d34c33f92c45ab76284d23dcd5266f72712) · [log topic](https://hashscan.io/testnet/topic/0.0.11726225) · code [admit.ts:19](packages/agent/src/brain/admit.ts#L19) · test `admit › refuses a name that lists nothing, and a payer the name doesn't list (anon)` ([admit.test.ts:31](packages/agent/test/admit.test.ts#L31)) |
| 15 | **A true objection is upheld and paid:** `kavya-bot.docket.eth` (payer 0.0.11726219 = the account its name lists) says attacker B 0.0.11726218 holds unfrozen USDX. the judge (Vercel AI Gateway; openai/gpt-5.2 is the default and the model refs.md names for seq 6) upholds it, the guard keeps the change (`mustBeFrozen` grows from A to A and B), and the treasury pays 5 HBAR (2 fee back + 3 reward) to the payer | real ruling and payout, STAGED bot and crisis | [objection seq 7](https://hashscan.io/testnet/transaction/0.0.11726219@1796471997.064427990) → [payout 5 HBAR](https://hashscan.io/testnet/transaction/0.0.11712196@1796472018.212811654) · same ruling, first time, no payout yet: [case-0002 seq 6](https://hashscan.io/testnet/transaction/0.0.11726219@1796470859.261901976) |
| 16 | **The agent's own plan swaps:** case-0004's gpt-5.2 plan, tightened by the upheld objection (A and B must be frozen), is re-booked after the issuer freezes both and wipes A; all 3 checkpoints pass and buy USDX on SaucerSwap with the plan's minimum output (0.3/0.3/0.4 HBAR → 0.0467/0.0461/0.0604 USDX) | real swaps, STAGED token and freezes | [re-plan](https://hashscan.io/testnet/transaction/0xa0e3f1f0b6a9e11c65b8f300cf80d3b219996ec40b7b11ad8eec0e21a3972957) · [checkpoint 0](https://hashscan.io/testnet/transaction/1796532264.050401208) · [checkpoint 1](https://hashscan.io/testnet/transaction/1796532324.110230208) · [checkpoint 2](https://hashscan.io/testnet/transaction/1796532384.002927208) |

How to re-check it yourself (read only, no keys needed):

```sh
npm run health -w @docket/agent           # balances, Docket wiring, the staged scenario, the topics
npm run scenario:status -w @docket/agent  # staged USDX price, supply, attacker accounts
```

## What's real and what's simulated
- Real: the Docket contract and every check it makes at fire time; HIP-1215 scheduling; SaucerSwap swaps; the HIP-991 objection fee; objection payouts (HBAR to the account that paid, read from the chain); the HCS log; mainnet reads for the live verdict; the hosted health monitor (`npm run monitor`, read-only).
- Testnet HBAR only: every Hedera transaction runs on testnet, ENS on Sepolia. Nothing touches mainnet funds.
- STAGED (created by us to play the crisis): the USDX token and its pool, the issuer, attackers 0.0.A and 0.0.B, the objector bots, and every market move in row 11. Amounts are at demo scale: 1M USDX in the story is 1 USDX on chain.
- Simulated or mocked (brain, ENS and page; the Hedera side is Person A's to add): <!-- TODO(A): add the Hedera side -->
  - STAGED and ours: the USDX crisis, the attackers and the issuer; the objector bots `kavya-bot`, `spam-bot` and `anon` (our funded accounts, posted by [our script](packages/agent/src/brain/staged-case.ts#L63-L75)); the guest accounts and their names `guest-1` to `guest-3`; every name under `docket.eth`.
  - The opening plan: the proven run (case-0003, proof rows 13-15) used a hard-coded STAGED plan. A planner (a model proposes, code clamps every field) has since been wired into the staged case ([planner.ts:1-9](packages/agent/src/brain/planner.ts#L1-L9), [staged-case.ts:41-61](packages/agent/src/brain/staged-case.ts#L41-L61)). Its first run is case-0004 ([refs.md](docs/refs.md), "Planner-made case"): gpt-5.2 wrote the plan, code made no adjustments, and all 3 checkpoints were refused because attacker A was not frozen. After the staged freeze and wipe, its re-booked plan passed all 3 checkpoints and swapped (proof row 16).
  - The situation text the planner is given, the budget (1 HBAR) and the ceiling are written by us; attacker A's freeze status is read from the mirror node, not asserted ([staged-case.ts:49-61](packages/agent/src/brain/staged-case.ts#L49-L61)).
  - The page shows a recorded snapshot from Dec 5, under a banner, when the live agent can't be reached ([useDocket.ts:14](packages/nextjs/hooks/docket/useDocket.ts#L14), [:26-32](packages/nextjs/hooks/docket/useDocket.ts#L26-L32)). ENS reads in the browser are never snapshots.
  - A mock Hedera module ([mock.ts](packages/agent/src/hedera/mock.ts)) exists for offline tests. By grep it is imported only by tests ([lifecycle.test.ts:3](packages/agent/test/lifecycle.test.ts#L3), [mock.test.ts:2](packages/agent/test/mock.test.ts#L2), [market.test.ts:3](packages/agent/test/market.test.ts#L3), [replan.test.ts:3](packages/agent/test/replan.test.ts#L3)) and re-exported at [hedera/index.ts:8](packages/agent/src/hedera/index.ts#L8); no agent code path uses it.
  - The replays (USR, USDC[hts]) are recorded, not live: static inputs with a source per number and a `notVerified` list, ruled by the same plain-code rule as the live verdict ([replays.ts:1-6](packages/agent/src/api/replays.ts#L1-L6), [replays-data.json](packages/agent/src/api/replays-data.json), test [replays.test.ts](packages/agent/test/replays.test.ts)). The page labels them "recorded replay, not live" ([replays/page.tsx:31](packages/nextjs/app/replays/page.tsx#L31)).
  - Not built, so not claimed: everyday mode (a normal trade whose checkpoint passes), and a hosted URL.

## How AI was used
ETHGlobal requires this. Projects built entirely by AI can lose partner-prize and finalist eligibility.
- Tools:
  - Building: Claude Code with Claude Opus 5.5. Our rule is a Co-Authored-By trailer on every commit ([CLAUDE.md](CLAUDE.md), "Working rules").
  - Running, call 1: the **planner** proposes a case's opening plan (accounts to freeze, 1 to 3 checkpoints, amounts, a price ceiling). Code then clamps every field to hard limits, and a code-written baseline plan is used if there is no model ([planner.ts:1-9](packages/agent/src/brain/planner.ts#L1-L9), [gateway.ts:64-69](packages/agent/src/brain/gateway.ts#L64-L69), called at [staged-case.ts:54-61](packages/agent/src/brain/staged-case.ts#L54-L61)). It uses the same gateway model as the judge. First run: case-0004 in [refs.md](docs/refs.md).
  - Running, call 2: the **judge** that reads an objection. It is `openai/gpt-5.2` through Vercel AI Gateway, with a strict JSON schema ([gateway.ts:14](packages/agent/src/brain/gateway.ts#L14), [:44](packages/agent/src/brain/gateway.ts#L44), [:72-79](packages/agent/src/brain/gateway.ts#L72-L79)). If only an Anthropic key is set, it falls back to Claude ([gateway.ts:77](packages/agent/src/brain/gateway.ts#L77)); the demo rulings in the proof table used the gateway. The reason it is not Claude is in [`docs/DECISIONS.md`](docs/DECISIONS.md) (free gateway credit, no Claude on the free tier).
- What AI wrote or helped with: much of the code in `packages/agent/src/brain`, `packages/agent/src/ens`, `packages/agent/src/api`, `packages/nextjs`, the tests next to them, and the docs. <!-- TODO(A): list what Claude Code wrote on the Hedera side (packages/foundry, packages/agent/src/hedera) -->
- What the AI does when the product runs: the planner proposes a plan that code then clamps; the judge gives an opinion on one objection, from a sealed evidence pack the code assembled. The judge has no tools and cannot call anything ([DECISIONS.md](docs/DECISIONS.md), "the judge gets evidence, not tools"). It does **not** decide whether the objector may object (plain code: [admit.ts:14-21](packages/agent/src/brain/admit.ts#L14-L21)), whether a change may touch the plan (plain code: the tighten-only guard, [guard.ts:86](packages/agent/src/brain/guard.ts#L86) and [:198](packages/agent/src/brain/guard.ts#L198)), whether it is upheld and paid ([`finalizeRuling`, judge.ts:151](packages/agent/src/brain/judge.ts#L151): no real change, no payout), or whether a trade runs (the Docket contract at fire time). The mainnet live verdict has no model in it: it is a plain code rule over live reads ([verdict.ts:1-4](packages/agent/src/api/verdict.ts#L1-L4)).
- What humans designed and decided (each is a dated entry in [`docs/DECISIONS.md`](docs/DECISIONS.md) or [`.agents/decisions/log.md`](.agents/decisions/log.md)):
  - A trial window, paid objections, payouts only to the account that paid.
  - Objections can only tighten a plan, enforced by code, never by the model ([`docs/PRD.md`](docs/PRD.md) §9).
  - The judge sees evidence, not tools; no change means no payout; the guard refuses and never repairs.
  - ENS: the case name's expiry is the clock; the objector's account is the text record `hedera.account`, parsed strictly (decided at Check 5, [refs.md](docs/refs.md), "Gate check runs").
  - Which sponsors to target, which model judges, and what is labelled STAGED.
  - The five hands-on gate checks were run and their results read by us ([refs.md](docs/refs.md)). Transaction-sending scripts are named `tx:<name>`, and a permission rule makes the tool ask before each one runs ([CLAUDE.md](CLAUDE.md), "Working rules").
- Not claimed: we did not measure what share of the code the AI wrote.
- Specs, prompts and plans are committed: `CLAUDE.md`, `.claude/`, `docs/`, `.agents/`

## Run it locally
Node 22 (`.nvmrc`), npm workspaces, and Foundry for the contract.
```bash
npm install
cp env.example .env   # fill in testnet/Sepolia keys only; the variable names and what each is for are in env.example
npm run agent -w @docket/agent          # the agent API on PORT (default 8787)
npm run next:dev                         # the page on http://localhost:3000; set NEXT_PUBLIC_DOCKET_API_URL to the API
```
Without a reachable API the page shows a recorded snapshot under a banner. Scripts that send transactions are named `tx:*` (for example `npm run tx:run-case -w @docket/agent -- case-0005 10 --with-bots`); they spend testnet HBAR and Sepolia ETH.

## Tests
```bash
npm test -w @docket/agent            # vitest: 187 pass, 14 skipped (the live ones)
npm run test:live -w @docket/agent   # adds read-only live tests against testnet and Sepolia
npm run foundry:test                 # forge: 34 pass
```
They cover the failure paths on purpose: the guard refuses every loosening of a plan (hostile tests), `admit` refuses an objection whose ENS name doesn't list the payer, a late or pre-window objection is refused, the 3-payout cap, the planner's output clamped to hard limits, the API's rate limits, body caps and link allowlist, and the contract's refusals (not frozen, supply too high, missing keys, price below minimum output).

## Honest limits
- The swaps the agent's plan made (proof row 16) ran on a staged token after staged freezes: the crisis is played by us, the checks and swaps are real. The re-plan step itself is code (it tightens the supply cap and re-books the same amounts), not a new model call. Proof rows 6-7 are an earlier script-run rehearsal with no AI (`tx:hero-onchain`).
- The fee collector of the objection topic is a single key; the 2-of-2 key (so the agent can never spend it) is not deployed yet.
- Everyday mode (a normal trade whose checkpoint passes) is not built.
- `hedera.account` is a text record written by the name's controller, not a signed consent from the Hedera account (ENSIP-28 not implemented).
- Not built: names on mainnet, x402 data payments, on-chain agent identity (ERC-8004 / HCS-14).
- Next: the 2-of-2 collector; everyday mode; a live case judges can object to on the hosted page.
