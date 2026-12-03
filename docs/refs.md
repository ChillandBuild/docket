# Refs: proof links and unverified candidates

The IDs themselves live in `deployments/testnet.json` (A writes, B reads; TEAM_PLAN §0). This file holds the proof link for each one and the addresses still waiting for verification.

One row per thing. Status is one of: verified (link to source), UNVERIFIED (do not use in code), ours (we created it; link the creating tx).
Addresses other people deployed and that are verified also appear in CLAUDE.md "Pinned addresses".

## Things we created (testnet / Sepolia)
| What | Network | ID / address | Created by (script or person) | Proof (HashScan / Etherscan link) | Date |
|---|---|---|---|---|---|
| | | | | | |

## Gate check runs
| Check | Run date | Result | Proof link | Notes |
|---|---|---|---|---|
| 4 paid topic | | not run | | |
| 5 ENSv2 subname | | not run | | |
| 1 HIP-1215 self-scheduled call | | not run | | |
| 3 USDX + pool | | not run | | |
| 2 HTS read + swap in scheduled call | | not run | | |

## Candidate addresses waiting for verification (DO NOT USE until verified)
Verified rows move to CLAUDE.md "Pinned addresses" and leave this list. The ENSv2 Sepolia set was verified 2026-12-04 and moved.
| What | Network | Value | Status |
|---|---|---|---|
| SaucerSwap V1 RouterV3 | Hedera testnet | 0.0.19264 | UNVERIFIED (from another agent's prompt, no source) |
| SAUCE token | Hedera testnet | 0.0.1183558 | UNVERIFIED (from rw-checks script) |
| WHBAR | Hedera testnet | 0.0.15058 | UNVERIFIED (from rw-checks script) |
| SaucerSwap QuoterV2 | Hedera testnet | 0.0.1390002 | UNVERIFIED (from rw-checks script) |
| ENS test USDC for parent-name payment | Sepolia | MockUSDC 0x240b0316df57887dbbe58b586508b19e633a14aa vs 0x16f95d91dba7da3aca778ec053df0ff6c6a8aa8e | CONFLICT between two ENS doc pages: call isPaymentToken first |
