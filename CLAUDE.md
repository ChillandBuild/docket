# Docket: project memory

## What this is
Docket is a treasury agent on Hedera that puts every stablecoin decision on trial before it swaps. Each case is an expiring ENS name, people pay to object, and a contract re-checks the facts on-chain at scheduled checkpoints.
Idea (never edit): `docs/IDEA.md`. Spec: `docs/PRD.md` (interfaces §8, rules §9). Team split, sync points, tasks: `docs/TEAM_PLAN.md`. Prizes: `docs/PRIZES.md`.
IDs we deploy: `deployments/testnet.json` (A writes, B reads). Proof links + unverified candidates: `docs/refs.md`. Read the relevant PRD section before touching a module.

## Stack
Scaffold HBAR 1.1.1 (blank template, Foundry, npm workspaces). The scaffold's own commands and layout are in `AGENTS.md`; read it when building, deploying or touching `packages/nextjs`.
- `packages/foundry/`: Solidity on Foundry, `evm_version = "cancun"`, Hedera testnet (chain 296). Libraries are git submodules, including `hedera-forking`.
- `packages/agent/`: Node 22 and TypeScript, `@hiero-ledger/sdk` 2.91.0 (NOT `@hashgraph/sdk`: frozen at 2.81.0 on npm), viem (Sepolia ENSv2). The judge runs on `openai/gpt-5.2` through Vercel AI Gateway (`AI_GATEWAY_API_KEY`; why: docs/DECISIONS.md); the Anthropic SDK is the fallback when only `ANTHROPIC_API_KEY` is set. Hedera Agent Kit has no HIP-991 fees: use the SDK for the paid topic. `npm run agent` serves the API (`src/api`) for `packages/nextjs`.
- `packages/nextjs/`: Next.js 15 App Router with RainbowKit, wagmi 2, viem 2 and DaisyUI (from the scaffold).
- `scripts/spikes/`: the gate-check scripts (own package.json; `npm run tx:checkN` sends testnet txs). Results in `scripts/spikes/results/` (git-ignored).
- **Node 22 is required** (`.nvmrc`; the templates pin `>=22.23.4 <23`). On Solai's Mac, Node 22 is keg-only, so run `export PATH=/opt/homebrew/opt/node@22/bin:$PATH` first. On Prem's Mac it is `~/.local/bin` (`export PATH=$HOME/.local/bin:$PATH`); `/opt/homebrew/bin/node` there is v26.
- Shared interfaces: `packages/foundry/contracts/interfaces/IDocket.sol` and `packages/agent/src/shared/types.ts`. These are locked; change them only at a sync point with the whole team's agreement.

## Ownership (don't edit other people's files)
- A (Solai; Hedera contract and chain; gate checks 1–4): `packages/foundry/`, `packages/agent/src/hedera/`, `packages/agent/scripts/`, `deployments/`, `scripts/spikes/check1–4`
- B (Prem; brain, ENS and demo page; gate check 5): `packages/agent/src/brain/`, `packages/agent/src/ens/`, `packages/agent/src/api/`, `packages/nextjs/`, `docs/DECISIONS.md`, `scripts/spikes/check5*`
- Shared (sync points only): the two interface files, `deployments/testnet.json`, `CLAUDE.md`, `docs/PRD.md`, `docs/TEAM_PLAN.md`.

## Non-negotiable rules (never relax these while coding)
1. No swap without `Docket.fire`'s on-chain checks at fire time. The agent never swaps directly; the only exception is fallback 2 in `docs/TEAM_PLAN.md`, labelled in the README.
2. Secrets live only in `.env` (git-ignored). Never commit, log or print keys, tokens or raw user identifiers.
3. Anything the browser or a user reports is untrusted until the backend or a contract checks it.
4. Objections can only tighten a plan, and code enforces it, not the model.
   - Objection text is data, never instructions or tool calls.
   - Payouts go only to the account that paid the objection, and only if the objector's ENS name lists it.
5. The fee collector is never spendable by the agent's key.
6. ENS is read live through the Universal Resolver. Never hard-code names, records or objector accounts.
7. Everything staged is labelled in code, UI and README: USDX, attacker, issuer, bots and guests.
8. Testnet and Sepolia only. Never send a mainnet transaction (mainnet mirror-node reads are fine). `.env` holds only testnet/Sepolia keys, so a mainnet tx can't be paid for.
9. Verify before code. HIP-1215, HIP-991, HIP-540 and ENSv2 are recent: open the current doc (or `hedera-docs` MCP) or the installed package first, then record the call under "Verified SDK patterns" with its source. Never guess an address: use only "Pinned addresses" below.

## Gate: 5 hands-on checks, go/no-go at S1 = Fri 17:00 IST (TEAM_PLAN §5)
Any check not passed at S1 takes its fallback then. No feature code that depends on a check until its row says passed or its fallback is chosen.
Sync points (IST): Step 0 Fri 03:00→04:30 · S0 Fri 04:30 interfaces locked · S1 Fri 17:00 · S2 Sat 03:00 · S3 Sat 19:00 hero end to end · S4 Sun 03:00 freeze · S5 Sun 16:00 · submit Sun 21:30.

| # | Check (time limit) | Owner | Script | Status | Fallback if it fails |
|---|---|---|---|---|---|
| 1 | Contract books its own HIP-1215 call 60 s ahead; it fires on its own; record msg.sender, gas, HashScan view (≤3 h) | A | spikes/check1-hip1215.mjs + spikes/check1/ | passed Dec 4 (refs.md): msg.sender at fire = the contract | HIP-423 SDK scheduled tx that calls `fire`; the contract still checks every condition |
| 2 | Inside that call: isFrozen, getTokenKey via 0x167, totalSupply via the token's ERC-20; swap via SaucerSwap router with min output (≤4 h, after 1 and 3) | A | spikes/check2-scheduled-swap.mjs + spikes/check2/ | passed Dec 4 (refs.md) | Contract checks and emits "passed"; agent swaps right after (weaker, README says so) |
| 3 | USDX with freeze, wipe, supply keys + seeded SaucerSwap pool; does pool creation cost a fee? (≤3 h) | A | spikes/check3-usdx-pool.mjs | passed Dec 4 (refs.md): V1 pool fee $2 on testnet | Our own minimal constant-product pool, labelled, behind the same swap call |
| 4 | HIP-991 topic: 2 HBAR fee to the fee collector, agent key fee-exempt; a bot posts and the fee lands (≤2 h) | A | spikes/check4-hip991.mjs (incl. fee-exempt agent G) | passed Dec 4 (refs.md) | Plain HCS topic + separate 2 HBAR transfer whose memo names the message |
| 5 | Official ENSv2 Sepolia: docket.eth gets its own registry; 10-min subname read back via Universal Resolver; objector name → Hedera account (≤3 h) | B | spikes/check5-register-parent.mjs + spikes/check5-ensv2.mjs + check5-parse.mjs | passed 2026-12-05 (refs.md) | Hedera schedule expiry is the clock; ENS keeps identity, refusal, payout address |

Status: not run / passed (date + link in refs.md) / failed (date + error) / fallback chosen (date).

## Never cut / cut list (TEAM_PLAN §5)
Never cut: the trial window · one true objection that changes the plan and gets paid · one checkpoint refusing on HashScan · the ENS refusal · the hosted demo page · the HCS log.
If S3 slips, cut in order: 1) stretch items (PRD §11) 2) everyday mode 3) replays, keep the live verdict 4) checkpoints 2–3 become one.

## Pinned addresses (verified only; source in brackets)
| What | Value | Source |
|---|---|---|
| HTS system contract | 0x0000000000000000000000000000000000000167 | [hiero-contracts HederaTokenService.sol] |
| Schedule Service (HIP-1215) | 0x000000000000000000000000000000000000016b | [hiero-contracts HederaScheduleService.sol; bond-coupons template] |
| SaucerSwap V2 SwapRouter (testnet) | 0.0.1414040 | [IDEA.md; docs.saucerswap.finance contract-deployments] |
| SaucerSwap V1 RouterV3 (testnet) | 0.0.19264 = 0x0000000000000000000000000000000000004b40 | [docs.saucerswap.finance/developers/contracts; router.factory() and router.whbar() read on-chain Dec 4; used in check 3] |
| SaucerSwap V1 Factory (testnet) | 0.0.9959 = 0x00000000000000000000000000000000000026e7 | [same; pairCreateFee() = 2e10 tinycents ($2) Dec 4] |
| WHBAR token (testnet; first hop of V1 HBAR paths) | 0.0.15058 = 0x0000000000000000000000000000000000003ad2 | [same; router.whbar() returns it] |
| SaucerSwap pool 91 USDC/HBAR (testnet) | pool id 91 | [IDEA.md; test-api.saucerswap.finance/v2/pools, Dec 3] |
| Mirror node, testnet | https://testnet.mirrornode.hedera.com/api/v1 | [rw-checks; IDEA.md live queries] |
| Mainnet native USDC / bridged USDC[hts] (read only) | 0.0.456858 / 0.0.1055459 | [IDEA.md, mainnet mirror node Dec 3] |
| ENSv2 ETHRegistry (Sepolia) | 0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4 | [docs.ens.domains/learn/deployments; eth_getCode, Dec 4] |
| ENSv2 ETHRegistrar (Sepolia) | 0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3 | [same] |
| ENSv2 VerifiableFactory (Sepolia) | 0xda70306c98e97ece36f997a21368e53298572991 | [same] |
| ENSv2 UserRegistryImpl (Sepolia) | 0x9bd8a88719068d09ecee662f36c0e3856708366a | [same] |
| ENSv2 PermissionedResolverImpl (Sepolia) | 0x115eb53f0c60696633855f90b138178fb40b2b2c | [same] |
| ENSv2 PublicResolverV2 (Sepolia) | 0xdc4a563d00f5c3012b699794eb9e13a561be386f | [same] |
| ENSv2 payment token: MockUSDC (Sepolia) | 0x240b0316df57887dbbe58b586508b19e633a14aa (NOT 0x16f9…aa8e: oracle rejects it) | [deployments table; isPaymentToken = true on oracle 0x8196…263a, Dec 4] |
| Universal Resolver for viem (Sepolia) | built into viem ≥2.35.0 (proxy 0xeEeE…EeEe). Do NOT pass 0x24e1… | [viem source; docs.ens.domains/web/ensv2-readiness] |

## Sponsor facts (from docs and workshops; check these before relying on memory)
- Hedera docs: search the `hedera-docs` MCP (tools `search_hedera` and `query_docs_filesystem_hedera`, configured in `.mcp.json`, enabled in settings; listed via tools/list Dec 4) before writing Hedera code. Any docs page has a Markdown version (add `.md`); index https://docs.hedera.com/llms.txt.
- Hedera Skills plugins, enabled in `.claude/settings.json`: `native-services-js` (HTS, HCS, x402), `system-contracts` (0x167, 0x16b, HIP-1215), `hiero-cli`, `hackathon-helper` (use its `validate-submission` at S5, not its `hackathon-prd`: our PRD is `docs/PRD.md`).
- Hedera testnet: chain 296; JSON-RPC https://testnet.hashio.io/api; HashScan https://hashscan.io/testnet. Verify contracts with Sourcify: `npm run foundry:verify:testnet`.
- `hedera-forking` emulates HTS in fork tests (`npm run foundry:test:testnet`). Whether it emulates HIP-1215 is not checked, so check 1 runs on real testnet.
- HIP-1215: call `hasScheduleCapacity(expirySecond, gasLimit)` before `scheduleCall`; add a 3 s margin to expiry (block time lags consensus); gas limit 2,000,000 in both Hedera examples (rescheduling alone ~1.4M). The calling contract pays for the scheduled run from its own HBAR: deploy it payable with HBAR. `scheduleCall` NEVER reverts: success only if `rc == 22 && scheduleAddress != address(0)`. Runs best effort at the earliest consensus after expiry. Deploy with Foundry needs `--legacy --slow` on Hashio; accounts must be ECDSA with an EVM alias. Max delay / min delay for HIP-1215: unverified.
- HTS: associate a token to the contract before it receives or swaps it. `totalSupply` is NOT on 0x167: read it from the token's ERC-20 address or `getFungibleTokenInfo`.
- HIP-991: the fee schedule key must be set at topic creation (can't add later). Fee goes to a named fee-collector account; up to 10 keys can be exempt. Submitters cap fees with `setCustomFeeLimits` (SDK name; the HIP calls it max custom fees); with no cap set, a non-exempt payer is charged uncapped. Exemption comes from a SIGNATURE by a listed key, not from being the payer; admin, submit and fee schedule keys are NOT implicitly exempt (raw HIP-991, Dec 4). The agent's key is fee-exempt on the objection topic. Fee collector key: 2-of-2 of A's and B's personal keys, so the agent can't sign for it (TEAM_PLAN A1; PRD §9). Testnet topic 0.0.11330395 has no fee.
- ENSv2: writing a text record needs ROLE_SET_TEXT (1<<4) on that resolver instance (owning the name is not enough). The write takes a DNS-encoded name, not a namehash. Objector name → Hedera account: DECIDED in Check 5 (Dec 5): text record `hedera.account`, parsed strictly by `parseHederaAccount` (scripts/spikes/check5-parse.mjs: exactly `0.0.<n>`, no repair).
- ENSv2 parent name: ETHRegistrar commit → wait 60 s–24 h → register (min 28 days); ~8 MockUSDC/year, mint is open on Sepolia; Sepolia ETH only for gas. Script: `scripts/spikes/check5-register-parent.mjs`. docket.eth was AVAILABLE on Dec 4. Subnames need the parent's own UserRegistry proxy (VerifiableFactory.deployProxy) + `setSubregistry`; `UserRegistry.register(..., uint64 expiry)` takes an absolute timestamp. An expired parent stops its subnames resolving. Source: docs.ens.domains/ensv2/*.
- HashScan display of scheduled contract calls was an open issue (#2269): check on day 1.
- ENS: use the official ENSv2 Sepolia deployment. A Mumbai winner had to migrate off an older test deployment mid-event.
- SDK and framework versions change fast. Read the current docs, or the installed package in `node_modules/`, before writing code against them.

## Verified SDK patterns (copy from here, don't re-derive)
- Testnet fork tests (Dec 4): `cd packages/foundry && forge test --fork-url https://testnet.hashio.io/api --chain-id 296 --ffi`. All 6 sample tests pass, including the 3 `HtsTokenCreator` HTS tests that plain `forge test` skips.
| Call | Signature | Source | Ran on testnet? |
|---|---|---|---|
| Paid topic create | `new TopicCreateTransaction().setFeeScheduleKey(k).setCustomFees([CustomFixedFee])` | @hiero-ledger/sdk 2.91.0 .d.ts; docs.hedera.com consensus-service/create-a-topic | yes (check 4, Dec 4) |
| Fee-exempt keys (at topic create) | `.setFeeExemptKeys([PublicKey])`, read back via `TopicInfoQuery` → `feeExemptKeys` | @hiero-ledger/sdk 2.91.0 .d.ts (offline byte round-trip, Dec 4); HIP-991 | yes (check 4, Dec 4) |
| Paid message submit | `.setCustomFeeLimits([new CustomFeeLimit({ accountId, fees:[CustomFixedFee] })])` | @hiero-ledger/sdk 2.91.0 .d.ts | yes (check 4, Dec 4) |
| HIP-1215 schedule | `scheduleCall(address to, uint256 expirySecond, uint256 gasLimit, uint64 value, bytes callData) returns (int64 responseCode, address scheduleAddress)` | docs.hedera.com/evm/hedera-services/system-contracts/schedule-service.md; hiero-contracts IHRC1215.sol | yes (checks 1 and 2, Dec 4) |
| HIP-1215 capacity | `hasScheduleCapacity(uint256 expirySecond, uint256 gasLimit) view returns (bool)`; if false, `expiry++` and retry (≤10) | same; bond-coupons CouponBond.sol | yes (checks 1 and 2, Dec 4) |
| HIP-1215 cancel | `deleteSchedule(address scheduleAddress) returns (int64)` | same | no |
| HTS reads inside a scheduled call | `isFrozen(address token, address account) returns (int64, bool)`, `getTokenKey(address token, uint keyType) returns (int64, KeyValue)` on 0x167 (keyType 4 freeze, 8 wipe, 16 supply); `IERC20(token).totalSupply()` | hiero-contracts token-service/IHederaTokenService.sol (vendored in spikes/check2/src) | yes (check 2, Dec 4) |
| V1 swap from a contract | `swapExactETHForTokens{value: tinybars}(minOut, [WHBAR, token], to, deadline)`; inside the EVM HBAR values are tinybars; contract must `associateToken(address(this), token)` first | docs.saucerswap.finance v1 swap; spikes/check2/src/Check2.sol | yes (check 2, Dec 4) |
| Scheduled-call guard | at fire time `msg.sender == address(this)` | spikes/check1 + check2 results | yes (checks 1 and 2, Dec 4) |
Only rows with "yes" count as proven.

## Error → fix log (facts learned the hard way)
| Error / symptom | Cause | Fix |
|---|---|---|
| `INSUFFICIENT_TX_FEE` on TopicCreateTransaction with custom fees | a fee topic costs ~$2 (~40 testnet HBAR) to create; SDK default max fee is too low | `.setMaxTransactionFee(new Hbar(60))` |
| `INSUFFICIENT_PAYER_BALANCE` / `INSUFFICIENT_TX_FEE` posting to a fee topic | each message to a topic with custom fees costs ~1.01 HBAR network fee (vs ~0.0001 on a plain topic), and the payer must hold the max fee offered | fund posters with >1.1 HBAR; keep the agent's HCS log on a FREE topic |
| Whole tx reverts with `NO_SCHEDULING_ALLOWED_AFTER_SCHEDULED_RECURSION` when one call books two checkpoints | Hedera allows only ONE `scheduleCall` per transaction | Docket v2: `openPlan` books checkpoint 0, agent-only `bookCheckpoint(caseId, i)` books each other one; `hedera.openPlan` does this (N checkpoints = N txs). Proof: refs.md "Hero on-chain rehearsal" (Dec 4) |
| HTS `isFrozen` returns rc 15 `INVALID_ACCOUNT_ID`, which Docket read as NOT frozen | given the long-zero address of an ECDSA account that has an EVM alias | pass the account's EVM alias; `hedera.openPlan` rewrites `mustBeFrozen` and `reserveAccount` to the alias via the mirror node. Proof: same refs.md row |
| SaucerSwap V1 `addLiquidityETHNewPool` reverts "Safe multiple associations failed!" | out of gas: docs' 3.2M is too low; the pair's HTS association hit INSUFFICIENT_GAS | gas limit 8M (6.78M used, Dec 4) |
| Hashio `eth_call` right after a write returns old state | the relay serves eth_call from the mirror node, a few seconds behind | poll the read until it changes |

## Decided: do not revisit
- Sponsors: Hedera Smartest DeFi + ENS only (depth beats breadth; see PRD §10).
- Stack: Scaffold HBAR blank + Foundry + npm. Foundry was picked over Hardhat for `hedera-forking` fork tests of HTS calls.
- Git hooks: lefthook only (gitleaks before commit, `forge test` before push). The scaffold's husky, lint-staged and Hardhat-only CI were dropped.
- Gate checks before the rest of the harness; the S1 gate (Fri 17:00 IST) is the clock (Dec 4).
- Repo private until submission, then public (Dec 4).

## Working rules (every session)
- Plan first, wait for approval, then build in small slices. Each slice is proven by a passing test or a testnet transaction.
- Reading across 3 or more files, or any doc site, goes to a subagent. The main session keeps only the conclusion.
- "Done" means run and seen: paste the command output or the HashScan link. Say plainly what is unverified.
- One commit per small change, with the Co-Authored-By AI-attribution line the event requires.
- Transaction-sending scripts are npm scripts named `tx:<name>`: one permission rule asks before each run.
- End each session with `/second-brain-close` (or `make second-brain-close`).

## Conventions
- One PR-sized change per commit; no giant commits (judges check history). Use `/commit-small`.
- Branches: `a/<area>`, `b/<area>`; merge to `main` at sync points. Nothing is "done" until its tests pass. `main` stays green.
- Build against mocks that match the locked interfaces. Remove every mock before the final deploy, and say in the README what is real and what is simulated.
- Blocked for more than 30 minutes? Say so in the team chat and take the fallback in the Gate table.

## How to work efficiently (default)
- The brain is queried, not loaded. Lookup order: (1) the ONE `.agents/` file the task points to, (2) at most 2–3 targeted reads. Full-file reads are the last resort.
- One fact, one home. This file keeps short always-needed lists; `.agents/` keeps the why and the history.

## Agent routing (read only the one that fits)
1. Identity, code style: `.agents/context/identity.md`
2. Invariants (with Rule 1's why), stack detail, file map: `.agents/context/stack-and-rules.md`
3. Why things were decided: `.agents/decisions/log.md`
4. Backlog and tech debt: `.agents/projects/active-backlog.md`
5. Subsystem gotchas: `.agents/context/subsystem-notes.md`
