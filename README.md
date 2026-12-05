# Docket

<One line: what it does and for whom.>

**Live demo:** <url> · **Video:** <url> · **Built at:** ETHGlobal <event name, year>

## The problem
<Two or three sentences.>

## What it does
<One paragraph, plus a screenshot.>

## Architecture
<Diagram (mermaid or image) and a short description of each component.>

## How each sponsor is used
### <Sponsor A>
What we use, why it's central rather than decoration, and links to the exact lines of code.
### <Sponsor B>

## Prize qualification checklist
One table per track, copied line by line from the prize text. Include anything not built.

| Requirement | Status | Evidence |
|---|---|---|
| | ✅ / ⚠️ partial / ❌ not built | file:line, address, tx link |

## Proof
Every row is a transaction you can open. Hedera testnet unless it says mainnet. **STAGED** = a token, account or market move we created to play the crisis (CLAUDE.md rule 7); the contract checks against it are real. Full log with gas and findings: [`docs/refs.md`](docs/refs.md).

| # | Claim | Real or staged | Proof |
|---|---|---|---|
| 1 | Docket contract, source verified (Sourcify exact match); HashScan decodes its events by name | real | [contract 0.0.11726732](https://hashscan.io/testnet/contract/0xad351ef140e32f5cb91eddf27945aae2c7516d0e) |
| 2 | The contract books its own future call (HIP-1215) and Hedera fires it with no bot or keeper; at fire time `msg.sender` is the contract | real | [self-fired call](https://hashscan.io/testnet/transaction/1796374189.044022500) |
| 3 | A checkpoint **refuses** on-chain: account 0.0.B not frozen → `CheckpointFailed(NOT_FROZEN)`, nothing bought | real check, STAGED market | [refused checkpoint](https://hashscan.io/testnet/transaction/1796379035.106881208) |
| 4 | A checkpoint refuses when supply is above the plan's ceiling → `SUPPLY_TOO_HIGH` | real check, STAGED token | [refused checkpoint](https://hashscan.io/testnet/transaction/1796375210.106891208) (earlier deployment 0.0.11725987, same check) |
| 5 | Cancelling a plan deletes its remaining schedule; the later checkpoint never fires | real | [cancel](https://hashscan.io/testnet/transaction/0x6731a9fd0e0a06786f7649b0482d79dcbb9daee0802971de831b4db2a5667850) |
| 6 | The tightened re-plan (A and B frozen, supply ≤ post-wipe, freeze + wipe keys present, $0.80 price ceiling) is booked | real | [re-plan](https://hashscan.io/testnet/transaction/0x4183840d5b261a992c097d79ed7e5d99bd2178f64ec7906b99b1d7079ba69999) |
| 7 | Its checkpoints **pass** and swap on SaucerSwap with an on-chain minimum output | real swap, STAGED token | [checkpoint 0](https://hashscan.io/testnet/transaction/1796379121.208882716) · [checkpoint 1](https://hashscan.io/testnet/transaction/1796379151.029315733) |
| 8 | Objections cost 2 HBAR (HIP-991 topic fee), read back with the payer taken from the chain | real fee, STAGED bot | [paid objection](https://hashscan.io/testnet/transaction/0.0.11726219@1796382960.028343508) |
| 9 | Plain-text spam still pays and is flagged malformed; a fee cap below 2 HBAR is refused by the network | real, STAGED bots | [spam](https://hashscan.io/testnet/transaction/0.0.11726220@1796382962.348273883) · [refused cap](https://hashscan.io/testnet/transaction/0.0.11726221@1796382963.395655085) |
| 10 | Every case, objection, ruling and checkpoint is logged to HCS | real | [log topic 0.0.11726225](https://hashscan.io/testnet/topic/0.0.11726225) |
| 11 | The crisis: unbacked mint, attacker sells ($1.00 → $0.62), freeze, second account dumps ($0.31), freeze + wipe | STAGED | [sale](https://hashscan.io/testnet/transaction/0x41c600b2c4e3f779c92f1168a902f725591b5e45712e592553e5d548ff78ab88) · [freeze A](https://hashscan.io/testnet/transaction/0.0.11712196@1796377149.277979360) · [dump](https://hashscan.io/testnet/transaction/0x63a9e14de3777b1b36a7216c1d6cf5995cdf27a83bc9d743ccf836387096d76e) · [wipe](https://hashscan.io/testnet/transaction/0.0.11712196@1796377171.255032891) |
| 12 | Live verdict reads real mainnet: bridged USDC[hts] vs native USDC, keys and SaucerSwap prices (read only, no mainnet transaction) | real, mainnet | [USDC[hts] pool](https://hashscan.io/mainnet/contract/0x10585CE05ee668023315Db1D41037335415f6EEb) · [USDC pool](https://hashscan.io/mainnet/contract/0xdB34c1Ef944883f0e5A2fC18B6C1978B088bD31d) |
| — | ENS case names, objector names and the ENS refusal | not yet | TODO (B) |
| — | An objection the agent upholds that changes the plan and gets paid out | not yet | TODO after S2 |

How to re-check it yourself (read only, no keys needed):

```sh
npm run health -w @docket/agent           # balances, Docket wiring, the staged scenario, the topics
npm run scenario:status -w @docket/agent  # staged USDX price, supply, attacker accounts
```

## What's real and what's simulated
- Real: the Docket contract and every check it makes at fire time; HIP-1215 scheduling; SaucerSwap swaps; the HIP-991 objection fee; objection payouts (HBAR to the account that paid, read from the chain); the HCS log; mainnet reads for the live verdict; the hosted health monitor (`npm run monitor`, read-only).
- Testnet HBAR only: every Hedera transaction runs on testnet, ENS on Sepolia. Nothing touches mainnet funds.
- STAGED (created by us to play the crisis): the USDX token and its pool, the issuer, attackers 0.0.A and 0.0.B, the objector bots, and every market move in row 11. Amounts are at demo scale: 1M USDX in the story is 1 USDX on chain.
- Simulated or mocked: TODO (B: brain and page).

## How AI was used
ETHGlobal requires this. Projects built entirely by AI can lose partner-prize and finalist eligibility.
- Tools: <e.g. Claude Code, model name>
- What AI wrote or helped with: <files / folders / assets>
- What humans designed and decided: <architecture, key logic, decisions>
- Specs, prompts and plans are committed: `CLAUDE.md`, `.claude/`, `docs/`

## Run it locally
```bash
# install
# environment (variable names only, see env.example)
# run
```

## Tests
<How to run them, and what they cover, including the failure paths.>

## Honest limits
<What doesn't work yet, and what you'd do next.>
