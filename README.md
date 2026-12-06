# Docket

A treasury agent on Hedera that puts every stablecoin trade on trial before it swaps: the plan is public for a window, anyone can pay to object, and the contract re-checks the facts on-chain at the moment it buys.

**Live demo:** https://docket-ten-liart.vercel.app (agent API: https://docket-agent.onrender.com/api/health; free instance, the first load after a quiet spell takes about a minute) · **Video:** <url> · **Built at:** ETHGlobal, December 2026

## The problem
When a stablecoin breaks (an unbacked mint, a dump into the pool), a treasury bot that buys the dip acts on facts that can change between deciding and swapping. A human reviewer is slow, and an AI deciding alone can be wrong or talked into a bad trade. Nobody outside can see the plan, challenge it, or check it was still true when the money moved.

## What it does
The agent (a planner model, bounded by code) writes a plan: which accounts must be frozen, a price ceiling, a supply cap, 1 to 3 buys. The plan opens as a case: an ENS name `case-NNNN.docket.eth` whose expiry is the trial window. During the window anyone can object by paying 2 HBAR to a HIP-991 topic; an objector is known by an ENS name whose `hedera.account` record lists the paying account, or the objection is refused unread. A judge model rules on each objection, and code lets a ruling only tighten the plan; an upheld objection is paid 5 HBAR. When the window closes, the Docket contract books its own checkpoints with HIP-1215, and at each one it re-reads freeze status, token keys and supply on-chain: if any condition fails it refuses, otherwise it swaps on SaucerSwap with a minimum output. Every step is logged to HCS. The page (`packages/nextjs`) shows the case, its countdown, the objections and rulings, and each checkpoint with its HashScan link.

Two more ways to use it, both read-only:
- **Check any Hedera stablecoin before buying it.** Give a mainnet token id and Docket reads its issuer keys, supply and pause state from the mirror node and its SaucerSwap V1 pool, then answers buy or refuse with the reasons. It is plain code with no model: buy only within 5% of $1, in a pool over $10,000, and not paused ([check.ts:32](packages/agent/src/api/check.ts#L32), route `GET /api/check/:tokenId` at [server.ts:73-77](packages/agent/src/api/server.ts#L73-L77)). It is the first section of the home page.
- **Ask Docket from your own agent (MCP).** `packages/mcp` is an MCP server, so Claude or any MCP client can check a token, read the live verdict, follow a case and file an objection. It holds no keys; the one write goes through the API's guest accounts and limits. Setup and the 8 tools: [docs/MCP.md](docs/MCP.md).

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

## Who it's for, how it would make money, what it puts on Hedera
**Who it's for** ([PRD §2](docs/PRD.md)): treasuries and AI trading agents that hold stablecoins on Hedera. Objectors are on-chain researchers and other agents, paid for facts the treasury missed.

**Business model (proposed, not built).** Production fee levels are a non-goal of this hackathon ([PRD §4](docs/PRD.md)), so no prices are set. Three revenue lines:
- **Pre-trade check, per call.** The token check and the MCP server are free and read-only today. At volume, an agent would pay per check; x402 is the natural rail, and it is not built.
- **A fee per case.** The treasury that opens a case pays for its HCS entries, schedule gas and ENS name. Today we pay it.
- **A share of forfeited objection fees.** A rejected objection's 2 HBAR stays with the fee collector. In production, part of that would fund the protocol.

Not proven, and we say so ([PRD §2](docs/PRD.md)): that strangers will pay to object, and that Hedera has the stablecoin volume today (209 new fungible tokens on mainnet in 2 months, 1 with "USD" in its name, Dec 4).

**Go-to-market, in order:**
1. **Agent builders, through the free check.** One command adds Docket to Claude Code or any MCP client ([docs/MCP.md](docs/MCP.md), the page's [/docs](https://docket-ten-liart.vercel.app/docs)). Each agent that adds it checks a Hedera token before it buys, and it can see that two tokens are both called "USD Coin".
2. **Treasuries already trading on SaucerSwap.** Docket's swap is a SaucerSwap call with a minimum output, so it sits in front of the venue they already use.
3. **Objectors, through ENS.** All an objector needs is a name whose `hedera.account` record lists the account that pays.

**Feedback cycles.** Every objection is public, priced feedback on a plan, and every ruling is on the HCS log, so the product keeps its own record of where it was wrong. The next cycle, not done yet: put the token check in front of Hedera agent builders and log what they ask for.

**What one case puts on Hedera** (case-0003, [refs.md](docs/refs.md), "Whole case run from code"): about 20 testnet transactions:
- 12 HCS log entries (log seq 13–24)
- 3 paid objections on the HIP-991 topic (2 HBAR each)
- `openPlan` and 1 `bookCheckpoint`, then 2 scheduled contract calls that Hedera fired by itself, each reading HTS through 0x167
- 1 payout of 5 HBAR

A case with more objections or checkpoints adds about one HCS entry per ruling, payout and checkpoint. Every objector holds a Hedera account named by an ENS record, and every agent that acts on a check needs one too. Not measured: outside users. So far the objectors are our labelled bots and guest accounts.

## How each sponsor is used
### Hedera (testnet)
Every feature below has its file:line and its row in the [Proof](#proof) table (rows 1-12 and 16 are the Hedera ones). Chain 296, testnet only; IDs are in [`deployments/testnet.json`](deployments/testnet.json).

- **The contract books its own checkpoints (HIP-1215).** `_book` asks `hasScheduleCapacity` (moving one second later, up to 10 tries, if the second is full), then calls `scheduleCall` on itself with `fire(caseId, i)` as the payload ([Docket.sol:219-226](packages/foundry/contracts/Docket.sol#L219-L226)). Success is `rc == 22 && schedule != address(0)` ([:227](packages/foundry/contracts/Docket.sol#L227), `SUCCESS = 22` at [:19](packages/foundry/contracts/Docket.sol#L19)); any other result emits `CheckpointFailed(SCHEDULE_FAILED)` and does not revert ([:230](packages/foundry/contracts/Docket.sol#L230)). Hedera allows one `scheduleCall` per transaction, so `openPlan` books checkpoint 0 and stores the rest ([:137-143](packages/foundry/contracts/Docket.sol#L137-L143)); the agent books each other one in its own transaction with `bookCheckpoint` ([:147-153](packages/foundry/contracts/Docket.sol#L147-L153), loop at [writes.ts:107-111](packages/agent/src/hedera/writes.ts#L107-L111)). `fire` reverts unless `msg.sender == address(this)`, so only a call the contract booked can run it ([:171-172](packages/foundry/contracts/Docket.sol#L171-L172)). Nobody has to be online at fire time. Proof rows 1, 2 and 5 (cancel: `cancelPlan` deletes the unfired schedules, [:156-167](packages/foundry/contracts/Docket.sol#L156-L167)).
- **Facts are re-read on-chain at fire time (HTS through 0x167).** `_check` calls `isFrozen` for every account the plan requires frozen ([:236-238](packages/foundry/contracts/Docket.sol#L236-L238)), `getTokenKey` for every required key ([:240-242](packages/foundry/contracts/Docket.sol#L240-L242), [:250-257](packages/foundry/contracts/Docket.sol#L250-L257)), and `totalSupply` from the token's own ERC-20 address ([:243](packages/foundry/contracts/Docket.sol#L243)). A non-success code from `isFrozen` or `getTokenKey` counts as a failed check. A failed check emits `CheckpointFailed` with a code and buys nothing ([:178-182](packages/foundry/contracts/Docket.sol#L178-L182)). Accounts are passed as their EVM alias, because `isFrozen` on the long-zero form of an aliased account returns rc 15 ([writes.ts:62-82](packages/agent/src/hedera/writes.ts#L62-L82); the symptom is in the error log in [CLAUDE.md](CLAUDE.md)). Proof rows 3 and 4.
- **The swap is SaucerSwap V1 with an on-chain minimum output.** `_swap` calls `swapExactETHForTokens{value}` with the plan's `minOut` inside `try/catch` ([:260-271](packages/foundry/contracts/Docket.sol#L260-L271)). If the router reverts (for example because the output would be under the minimum), the checkpoint emits `CheckpointFailed(MIN_OUT)` and keeps the HBAR ([:184-186](packages/foundry/contracts/Docket.sol#L184-L186)). The swap runs inside `fire`, after the checks pass ([:178-184](packages/foundry/contracts/Docket.sol#L178-L184)). Proof rows 6, 7 and 16 (16 is case-0004 revision 1: the planner's own plan, three checkpoints that passed and swapped).
- **Objections are paid through a HIP-991 topic.** Topic 0.0.11725822 charges 2 HBAR per message to a fee collector, and was created with a fee schedule key, a custom fee and exempt keys ([check4-hip991.mjs:79-83](scripts/spikes/check4-hip991.mjs#L79-L83); ID and fee in [testnet.json:41-46](deployments/testnet.json#L41-L46)). A poster caps the fee with `setCustomFeeLimits` ([objections.ts:33-35](packages/agent/src/hedera/objections.ts#L33-L35)); a cap below 2 HBAR is refused by the network. The agent reads the payer from the chain (`payer_account_id` of the mirror-node message, [reads.ts:117](packages/agent/src/hedera/reads.ts#L117), [:158](packages/agent/src/hedera/reads.ts#L158)), not from the message body, and sums the fee actually paid to the collector ([reads.ts:128-132](packages/agent/src/hedera/reads.ts#L128-L132), [:167](packages/agent/src/hedera/reads.ts#L167)). Proof rows 8 and 9.
- **Every step is logged to a free HCS topic.** Topic 0.0.11726225 accepts messages only from the treasury key ([setup-accounts.ts:73-83](packages/agent/scripts/setup-accounts.ts#L73-L83)), and `logToHcs` writes one JSON entry per event ([writes.ts:143-161](packages/agent/src/hedera/writes.ts#L143-L161)). It is the audit trail the API rebuilds cases from. Proof row 10.
- **Mirror-node reads and the payout.** `auditToken` reads a token's keys, supply and pause state ([reads.ts:31-57](packages/agent/src/hedera/reads.ts#L31-L57)); `poolState` reads a pool's reserves and the HBAR price ([reads.ts:84-110](packages/agent/src/hedera/reads.ts#L84-L110)); an account's freeze status comes from the mirror node's `freeze_status` ([health.ts:99-103](packages/agent/src/hedera/health.ts#L99-L103)). The live verdict and the token check (`GET /api/check/:tokenId`) run the same reads against mainnet, read only ([market.ts:59](packages/agent/src/hedera/market.ts#L59), [:97](packages/agent/src/hedera/market.ts#L97), [check.ts:32](packages/agent/src/api/check.ts#L32); proof row 12). An upheld objection is paid by an HBAR transfer from the treasury to a plain account ID, and `payout` refuses anything else ([writes.ts:122-141](packages/agent/src/hedera/writes.ts#L122-L141); who may be paid is decided by the ENS check above; paid example: proof row 15).

Why it is central: take Hedera away and there is no checkpoint that fires without our server, no check of freeze, keys and supply made by the contract at the moment of the swap, and no priced objection with a payer the chain vouches for.

What is staged: the USDX token, its SaucerSwap pool, the issuer, attackers A and B, the objector bots and the guest accounts are ours ([testnet.json:17-22](deployments/testnet.json#L17-L22), [:36-39](deployments/testnet.json#L36-L39), [:67-111](deployments/testnet.json#L67-L111); CLAUDE.md rule 7). The contract, the schedules, the checks, the swaps, the fees and the payouts are real.

What is not built or not proven:
- The objection topic's fee collector is a single key. The 2-of-2 collector (so the agent's key can never spend it) is written in [setup-accounts.ts:85-108](packages/agent/scripts/setup-accounts.ts#L85-L108) but has not been run: there is no `feeCollector` entry in [testnet.json](deployments/testnet.json), and its objection-topic status says "not yet the 2-of-2" ([:45](deployments/testnet.json#L45)).
- The objection topic exempts check 4's account G (0.0.11725818), not the agent ([refs.md:14](docs/refs.md#L14)). The agent's key is not on that topic's exemption list. The replacement topic that would exempt the agent ([setup-accounts.ts:110-127](packages/agent/scripts/setup-accounts.ts#L110-L127)) has not been created.
- HIP-1215 delay limits, from the docs but not tested by us: the expiry must be after the transaction's consensus time ([`SCHEDULE_EXPIRATION_TIME_MUST_BE_HIGHER_THAN_CONSENSUS_TIME`](https://docs.hedera.com/native/scheduled/response-messages)), a schedule can be at most about two months ahead ([scheduled transactions](https://docs.hedera.com/learn/core-concepts/transactions/scheduled); `SCHEDULE_EXPIRATION_TIME_TOO_FAR_IN_FUTURE` beyond it), and capacity is per second, which `hasScheduleCapacity` checks. The docs state the two-month limit for schedules in general, not for `scheduleCall` in particular. Docket books checkpoints 2 to 60 minutes after a case closes ([planner.ts:19-20](packages/agent/src/brain/planner.ts#L19-L20)), well inside it. A booking that Hedera rejects shows up as `CheckpointFailed(SCHEDULE_FAILED)`, not as a revert.
- The swap from a token (not HBAR) has no proof row; row 16 buys with HBAR ([the token-in branch, Docket.sol:273-285](packages/foundry/contracts/Docket.sol#L273-L285)).

### ENS (Sepolia, official ENSv2 deployment)
Every feature, its file:line and its proof link is in [`docs/ENS_USAGE.md`](docs/ENS_USAGE.md). The short version:

- **A case is an expiring name.** `case-NNNN.docket.eth` is registered with an absolute expiry, the trial window ([`openCase`, index.ts:140-155](packages/agent/src/ens/index.ts#L140-L155), expiry passed at [:151](packages/agent/src/ens/index.ts#L151)). The page counts down from the name's own `docket.window-close` record, read live in the browser, with the agent's copy as a fallback and a label saying which one is shown ([case page.tsx:48-50](packages/nextjs/app/case/%5Bid%5D/page.tsx#L48-L50), [useEns.ts:37-53](packages/nextjs/hooks/docket/useEns.ts#L37-L53)). The agent's own deadline is the same number it set at registration ([lifecycle.ts:107-108](packages/agent/src/brain/lifecycle.ts#L107-L108), late check at [:129](packages/agent/src/brain/lifecycle.ts#L129)); after the window it asks the registry whether the name is `AVAILABLE` ([closeCase, index.ts:180-183](packages/agent/src/ens/index.ts#L180-L183)).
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
| 17 | **A guest objection from the hosted page is signed by the server and judged against live evidence:** on case-0005, a guest objection filed at https://docket-ten-liart.vercel.app/case/case-0005 ("Object as guest") was signed by the API with guest-1.docket.eth's account 0.0.11726222 and posted to the HIP-991 topic (seq 16). It claimed live supply was 13 USDX; the judge's evidence pack read 15,000,000, so it was **rejected** and the 2 HBAR fee kept. Our claim was stale and the judge was right. The same case's bot objection seq 13 was upheld and paid | real signing, fee and ruling, STAGED guest account and token | [objection seq 16](https://hashscan.io/testnet/transaction/0.0.11726222@1796566105.050781884) · [seq 13 payout](https://hashscan.io/testnet/transaction/0.0.11712196@1796566014.192345615) · [log topic](https://hashscan.io/testnet/topic/0.0.11726225) |

How to re-check it yourself (read only, no keys needed):

```sh
npm run health -w @docket/agent           # balances, Docket wiring, the staged scenario, the topics
npm run scenario:status -w @docket/agent  # staged USDX price, supply, attacker accounts
```

## What's real and what's simulated
- Real: the Docket contract and every check it makes at fire time; HIP-1215 scheduling; SaucerSwap swaps; the HIP-991 objection fee; objection payouts (HBAR to the account that paid, read from the chain); the HCS log; mainnet reads for the live verdict and the token check; the hosted health monitor (`npm run monitor`, read-only).
- Testnet HBAR only: every Hedera transaction runs on testnet, ENS on Sepolia. Nothing touches mainnet funds.
- STAGED (created by us to play the crisis): the USDX token and its pool, the issuer, attackers 0.0.A and 0.0.B, the objector bots, and every market move in row 11. Amounts are at demo scale: 1M USDX in the story is 1 USDX on chain.
- Simulated or mocked (brain, ENS, page and Hedera). On the Hedera side the contract, the schedules, the swaps, the topic fees, the payouts and the HCS log are real testnet transactions (proof rows above). What is staged is the crisis: the steps `tx:scenario` runs (attack, freeze, second dump, freeze and wipe; [scenario.ts:1-5](packages/agent/scripts/scenario.ts#L1-L5)), the USDX token and its pool ([testnet.json:17-22](deployments/testnet.json#L17-L22), [:36-39](deployments/testnet.json#L36-L39)). `packages/agent/src/hedera/mock.ts` is an offline stand-in and is test-only (see the mock-module bullet below).
  - STAGED and ours: the USDX crisis, the attackers and the issuer; the objector bots `kavya-bot`, `spam-bot` and `anon` (our funded accounts, posted by [our script](packages/agent/src/brain/staged-case.ts#L63-L75)); the guest accounts and their names `guest-1` to `guest-3`; every name under `docket.eth`.
  - The opening plan: the proven run (case-0003, proof rows 13-15) used a hard-coded STAGED plan. A planner (a model proposes, code clamps every field) has since been wired into the staged case ([planner.ts:1-9](packages/agent/src/brain/planner.ts#L1-L9), [staged-case.ts:41-61](packages/agent/src/brain/staged-case.ts#L41-L61)). Its first run is case-0004 ([refs.md](docs/refs.md), "Planner-made case"): gpt-5.2 wrote the plan, code made no adjustments, and all 3 checkpoints were refused because attacker A was not frozen. After the staged freeze and wipe, its re-booked plan passed all 3 checkpoints and swapped (proof row 16).
  - The situation text the planner is given, the budget (1 HBAR) and the ceiling are written by us; attacker A's freeze status is read from the mirror node, not asserted ([staged-case.ts:49-61](packages/agent/src/brain/staged-case.ts#L49-L61)).
  - The page shows a recorded snapshot from Dec 5, under a banner, when the live agent can't be reached ([useDocket.ts:14](packages/nextjs/hooks/docket/useDocket.ts#L14), [:26-32](packages/nextjs/hooks/docket/useDocket.ts#L26-L32)). ENS reads in the browser are never snapshots.
  - A mock Hedera module ([mock.ts](packages/agent/src/hedera/mock.ts)) exists for offline tests. By grep it is imported only by tests ([lifecycle.test.ts:3](packages/agent/test/lifecycle.test.ts#L3), [mock.test.ts:2](packages/agent/test/mock.test.ts#L2), [market.test.ts:3](packages/agent/test/market.test.ts#L3), [replan.test.ts:3](packages/agent/test/replan.test.ts#L3)) and re-exported at [hedera/index.ts:8](packages/agent/src/hedera/index.ts#L8); no agent code path uses it.
  - The replays (USR, USDC[hts]) are recorded, not live: static inputs with a source per number and a `notVerified` list, ruled by the same plain-code rule as the live verdict ([replays.ts:1-6](packages/agent/src/api/replays.ts#L1-L6), [replays-data.json](packages/agent/src/api/replays-data.json), test [replays.test.ts](packages/agent/test/replays.test.ts)). The page labels them "recorded replay, not live" ([replays/page.tsx:31](packages/nextjs/app/replays/page.tsx#L31)).
  - Not built, so not claimed: everyday mode (a normal trade whose checkpoint passes).
  - Hosted on free tiers: the page on Vercel (https://docket-ten-liart.vercel.app), the agent API on a Render free instance (https://docket-agent.onrender.com/api). The instance sleeps when idle, and the page waits 6 s for it ([api.ts:15](packages/nextjs/utils/docket/api.ts#L15)), so the first load after a quiet spell can show the recorded snapshot until the agent wakes (about a minute). Case windows are capped at 60 minutes ([staged-case.ts:18](packages/agent/src/brain/staged-case.ts#L18)), so no case is open for objections during judging; recorded cases, the live verdict and the token check are live.

## How AI was used
ETHGlobal requires this. Projects built entirely by AI can lose partner-prize and finalist eligibility.
- Tools:
  - Building: Claude Code with Claude Opus 5.5. Our rule is a Co-Authored-By trailer on every commit ([CLAUDE.md](CLAUDE.md), "Working rules").
  - Running, call 1: the **planner** proposes a case's opening plan (accounts to freeze, 1 to 3 checkpoints, amounts, a price ceiling). Code then clamps every field to hard limits, and a code-written baseline plan is used if there is no model ([planner.ts:1-9](packages/agent/src/brain/planner.ts#L1-L9), [gateway.ts:64-69](packages/agent/src/brain/gateway.ts#L64-L69), called at [staged-case.ts:54-61](packages/agent/src/brain/staged-case.ts#L54-L61)). It uses the same gateway model as the judge. First run: case-0004 in [refs.md](docs/refs.md).
  - Running, call 2: the **judge** that reads an objection. It is `openai/gpt-5.2` through Vercel AI Gateway, with a strict JSON schema ([gateway.ts:14](packages/agent/src/brain/gateway.ts#L14), [:44](packages/agent/src/brain/gateway.ts#L44), [:72-79](packages/agent/src/brain/gateway.ts#L72-L79)). If only an Anthropic key is set, it falls back to Claude ([gateway.ts:77](packages/agent/src/brain/gateway.ts#L77)); the demo rulings in the proof table used the gateway. The reason it is not Claude is in [`docs/DECISIONS.md`](docs/DECISIONS.md) (free gateway credit, no Claude on the free tier).
- What AI wrote or helped with: much of the code in `packages/agent/src/brain`, `packages/agent/src/ens`, `packages/agent/src/api`, `packages/nextjs`, the tests next to them, and the docs. On the Hedera side, Claude Code helped write code and tests in `packages/foundry`, `packages/agent/src/hedera` and `packages/agent/scripts`; the team ran the gate checks on testnet and read the results ([refs.md](docs/refs.md), "Gate check runs").
- What the AI does when the product runs: the planner proposes a plan that code then clamps; the judge gives an opinion on one objection, from a sealed evidence pack the code assembled. The judge has no tools and cannot call anything ([DECISIONS.md](docs/DECISIONS.md), "the judge gets evidence, not tools"). It does **not** decide whether the objector may object (plain code: [admit.ts:14-21](packages/agent/src/brain/admit.ts#L14-L21)), whether a change may touch the plan (plain code: the tighten-only guard, [guard.ts:86](packages/agent/src/brain/guard.ts#L86) and [:198](packages/agent/src/brain/guard.ts#L198)), whether it is upheld and paid ([`finalizeRuling`, judge.ts:151](packages/agent/src/brain/judge.ts#L151): no real change, no payout), or whether a trade runs (the Docket contract at fire time). The mainnet live verdict and the token check have no model in them: each is a plain code rule over live reads ([verdict.ts:1-4](packages/agent/src/api/verdict.ts#L1-L4), [check.ts:32](packages/agent/src/api/check.ts#L32)).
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
claude mcp add docket -e DOCKET_API_URL=http://localhost:8787 -- npx tsx packages/mcp/src/index.ts   # optional: Docket as a tool in Claude Code
```
Without a reachable API the page shows a recorded snapshot under a banner. Scripts that send transactions are named `tx:*` (for example `npm run tx:run-case -w @docket/agent -- case-0005 10 --with-bots`); they spend testnet HBAR and Sepolia ETH.

## Tests
```bash
npm test -w @docket/agent            # vitest: 196 pass, 14 skipped (the live ones)
npm test -w @docket/mcp              # vitest: 18 pass (the MCP tools against a stub API)
npm run test:live -w @docket/agent   # adds read-only live tests against testnet and Sepolia
npm run foundry:test                 # forge: 34 pass
```
They cover the failure paths on purpose: the guard refuses every loosening of a plan (hostile tests), `admit` refuses an objection whose ENS name doesn't list the payer, a late or pre-window objection is refused, the 3-payout cap, the planner's output clamped to hard limits, the token check refusing off-peg, shallow, poolless and paused tokens and bad ids, the API's rate limits, body caps and link allowlist, and the contract's refusals (not frozen, supply too high, missing keys, price below minimum output).

## Honest limits
- The swaps the agent's plan made (proof row 16) ran on a staged token after staged freezes: the crisis is played by us, the checks and swaps are real. The re-plan step itself is code (it tightens the supply cap and re-books the same amounts), not a new model call. Proof rows 6-7 are an earlier script-run rehearsal with no AI (`tx:hero-onchain`).
- The fee collector of the objection topic is a single key; the 2-of-2 key (so the agent can never spend it) is not deployed yet.
- Everyday mode (a normal trade whose checkpoint passes) is not built.
- `hedera.account` is a text record written by the name's controller, not a signed consent from the Hedera account (ENSIP-28 not implemented).
- Not built: names on mainnet, x402 data payments, on-chain agent identity (ERC-8004 / HCS-14).
- Next: the 2-of-2 collector; everyday mode; case windows longer than 60 minutes, which needs the case state to survive a restart (today a crash mid-case loses the plan).
