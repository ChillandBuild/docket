# Refs: proof links and unverified candidates

The IDs themselves live in `deployments/testnet.json` (A writes, B reads; TEAM_PLAN §0). This file holds the proof link for each one and the addresses still waiting for verification.

One row per thing. Status is one of: verified (link to source), UNVERIFIED (do not use in code), ours (we created it; link the creating tx).
Addresses other people deployed and that are verified also appear in CLAUDE.md "Pinned addresses".

## Things we created (testnet / Sepolia)
| What | Network | ID / address | Created by (script or person) | Proof (HashScan / Etherscan link) | Date |
|---|---|---|---|---|---|
| Operator / treasury (Solai, A) | Hedera testnet | 0.0.11712196 (EVM alias 0x10cBB88E3eFBafaB3C147FeE3C964F71c92d6960) | Solai, portal.hedera.com | https://hashscan.io/testnet/account/0.0.11712196 | 2026-12-04 |
| USDX (STAGED test stablecoin; freeze, wipe, supply keys) | Hedera testnet | 0.0.11725840 (0x…b2ec10) | spikes/check3 | https://hashscan.io/testnet/token/0.0.11725840 | 2026-12-04 |
| SaucerSwap V1 pair USDX/WHBAR (check 3 pool, ~5 USDX / 102 HBAR) | Hedera testnet | 0xC743c34e2F8B941B18D049ae756bf050dE2B178c | spikes/check3 | https://hashscan.io/testnet/contract/0xC743c34e2F8B941B18D049ae756bf050dE2B178c | 2026-12-04 |
| Paid objection topic (check 4; 2 HBAR → collector 0.0.11725816; agent G 0.0.11725818 exempt) | Hedera testnet | 0.0.11725822 | spikes/check4 | https://hashscan.io/testnet/topic/0.0.11725822 | 2026-12-04 |
| Check1 contract | Hedera testnet | 0x02cc300d81e40805a3e91f34c75f552ecece092a | spikes/check1 | https://hashscan.io/testnet/contract/0x02cc300d81e40805a3e91f34c75f552ecece092a | 2026-12-04 |
| Check2 contract | Hedera testnet | 0x0534618728315c6fc2d107565613b87f768ab366 | spikes/check2 | https://hashscan.io/testnet/contract/0x0534618728315c6fc2d107565613b87f768ab366 | 2026-12-04 |
| Docket.sol (DEV deployment, agent = operator, not yet Sourcify-verified) | Hedera testnet | 0.0.11725987 (0xdbde34dcfd0d0a5eb67503dbd93ca8df3fe37bc5) | spikes/docket-testnet.mjs | https://hashscan.io/testnet/contract/0xdbde34dcfd0d0a5eb67503dbd93ca8df3fe37bc5 | 2026-12-04 |
| Docket.sol (agent = agent account 0.0.11726214; not yet Sourcify-verified) | Hedera testnet | 0.0.11726227 (0xf2d761ed7137aadc897beaa864f933095120a282) | packages/agent/scripts/deploy-docket.ts | https://hashscan.io/testnet/contract/0xf2d761ed7137aadc897beaa864f933095120a282 | 2026-12-04 |
| Demo accounts: agent 0.0.11726214, issuer 0.0.11726216, attacker A 0.0.11726217, attacker B 0.0.11726218, bots 0.0.11726219–21, guests 0.0.11726222–24 (all STAGED except agent) | Hedera testnet | see deployments/testnet.json | packages/agent/scripts/setup-accounts.ts | https://hashscan.io/testnet/account/0.0.11726214 | 2026-12-04 |
| HCS log topic (free; only the treasury can submit) | Hedera testnet | 0.0.11726225 | packages/agent/scripts/setup-accounts.ts | https://hashscan.io/testnet/topic/0.0.11726225 | 2026-12-04 |

## Gate check runs
| Check | Run date | Result | Proof link | Notes |
|---|---|---|---|---|
| 4 paid topic | 2026-12-04 | PASS | paid msg https://hashscan.io/testnet/transaction/1796374282.869152104 · exempt msg https://hashscan.io/testnet/transaction/1796374284.367307104 | Low cap refused (MAX_CUSTOM_FEE_LIMIT_EXCEEDED); exactly 2 HBAR B → C; G's signed message charged no topic fee. Topic create costs ~$2 (needs max tx fee ~60 HBAR); each message to a fee topic costs ~1.01 HBAR network fee |
| 5 ENSv2 subname | | not run | | |
| 1 HIP-1215 self-scheduled call | 2026-12-04 | PASS | fired https://hashscan.io/testnet/transaction/1796374189.044022500 | msg.sender at fire = the contract itself. Fired call used 44,912 gas (limit 2M); arm() with scheduleCall ~1.5M gas. HashScan shows the fired call as a normal contract call |
| 3 USDX + pool | 2026-12-04 | PASS | pool https://hashscan.io/testnet/transaction/0x01a1605e1616a828dd26a646c3635a4abb66717da079f2bc436675db4d478e41 · fair swap https://hashscan.io/testnet/transaction/0xcaf88e034b8c71df3c4c99bcd6fc5c713cc6eeadaaaab109886e539ab748897d · min-out revert https://hashscan.io/testnet/transaction/0x43c4dd10541b5e9aa00e1d5fa6a0326ebf2e1b2ab8a378101a8218f238a3a899 | V1 pool fee on testnet = $2.00 (pairCreateFee 2e10 tinycents ≈ 40.4 HBAR). Pool creation used 6.78M gas (docs say 3.2M: out of gas) |
| 2 HTS read + swap in scheduled call | 2026-12-04 | PASS | refused (NOT_FROZEN) https://hashscan.io/testnet/transaction/1796374442.058575749 · passed + swap https://hashscan.io/testnet/transaction/1796374515.078894104 | isFrozen/getTokenKey via 0x167 and ERC-20 totalSupply work inside the scheduled call. Refusal used 75,918 gas, check + swap 211,126 gas (limit 3M). msg.sender = the contract |
| Docket.sol end-to-end | 2026-12-04 | PASS | passed + swap https://hashscan.io/testnet/transaction/1796375206.029037381 · refused SUPPLY_TOO_HIGH https://hashscan.io/testnet/transaction/1796375210.106891208 · cancel https://hashscan.io/testnet/transaction/0xa1bb9f502dff3b93431f0a9f137b09b082876c94779df8578b3064e5aaeed40c | Three one-checkpoint plans fired by Hedera. Pass: 1 HBAR → 0.046099 USDX, 219,974 gas (limit 600k). Code 2: 68,832 gas. Cancelled plan: schedule 0.0.11726000 deleted, never fired. openPlan ≈ 2.52M gas (associate 0.71M + scheduleCall 1.41M); 2.5M limit ran out, 3.5M used |
| Hedera module end-to-end (hedera.openPlan → fire → checkpointEvents → logToHcs) | 2026-12-04 | PASS | open https://hashscan.io/testnet/transaction/0x3ea9757421f5c8759f29efeb467a218d6a762e02f4c9093937cd3585cd268cdb · passed https://hashscan.io/testnet/transaction/1796376302.109057644 · log https://hashscan.io/testnet/topic/0.0.11726225 | Signed by the agent account. 0.5 HBAR → 0.022722 USDX. openPlan 2.49M gas (first plan, includes association), fire 213,611 gas |

## Candidate addresses waiting for verification (DO NOT USE until verified)
Verified rows move to CLAUDE.md "Pinned addresses" and leave this list. The ENSv2 Sepolia set was verified 2026-12-04 and moved.
| What | Network | Value | Status |
|---|---|---|---|
| SAUCE token | Hedera testnet | 0.0.1183558 | UNVERIFIED (from rw-checks script) |
