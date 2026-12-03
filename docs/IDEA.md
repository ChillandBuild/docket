# Docket: Bounce or Bust + Rebuttal Window, combined

Agentic Markets · Dec 3–6, 2026 · Hedera Smartest DeFi + ENS · prepared Dec 4, 2026 for an independent roast

## The pick, in one paragraph

Docket is a treasury agent on Hedera that puts every stablecoin decision on trial before it acts. It publishes its case under an ENS name that expires when the trial ends. Anyone can pay a small fee to prove the case wrong. The final decision is enforced by a contract that Hedera itself calls at scheduled times. It combines two earlier ideas, Bounce or Bust and Rebuttal Window, so each one covers the other's biggest weakness. The name: a docket is a court's list of cases waiting to be heard, and here every trade goes on it.

**Target prizes:** Hedera Smartest DeFi Agent, $7k (1st $4k, 2nd $2k, 3rd $1k), and ENS Best Integration of AI Agents with ENSv2, $5k (1st $2k, 2nd $1.5k, 3rd $1k, 4th $500). That uses 2 of the 3 partner slots, and neither prize needs other teams to pay us.

**The bar to roast it against** (the same one both parent ideas used):

1. Every written requirement is mapped to evidence.
2. It has a hero moment no past winner has shown (core originality 8+).
3. Every risky dependency is verified.

**The hero moment:** a stranger pays 2 HBAR to object to the agent's plan to buy a crashed stablecoin. The objection is true, so the agent changes its checklist and pays the stranger a reward. Minutes later, Hedera's scheduled checkpoint refuses the buy the old plan would have made, and HashScan shows it. A judge can file that objection themselves from the demo page.

## Where it comes from

Docket keeps the strongest part of each parent idea and uses it to fix the other's weakest part.

| | Bounce or Bust | Rebuttal Window |
| --- | --- | --- |
| What it was | An agent that decides whether a crashed stablecoin will recover, and buys only as on-chain checks pass | An agent that announces each trade and lets anyone pay to object before it acts |
| What Docket keeps | The token-key audit (HIP-540), the depeg checklist, on-chain checkpoints (HIP-1215), the real depeg cases | The public case, paid objections (HIP-991), the expiring ENS name as the clock, rewards paid to ENS names |
| Its biggest weakness | Crashes are rare, and the demo is staged | Nobody has shown people want to object, and the agent judges objections to its own trade |
| How the other idea fixes it | Every trade gets a case, so it runs all the time, not only in a crash. A judge can file an objection live. | Objections are about facts that lose real money. The contract re-checks them on-chain, so the agent's opinion isn't the last word. |

**Dropped in the merge:** Bounce or Bust's second staged coin (USDY). The hero is now "with the objection vs. without it", not two coins. Bounce or Bust's ENS payment guard becomes a stretch.

## The idea, like you're five

You want to buy a ₹100 voucher that's selling for ₹60. Before you pay, you stand in the market and say: "I'm buying this in 10 minutes, and here's why. If you know something I don't, tell me. A true tip gets your ₹2 back plus ₹3 extra; a wrong tip loses its ₹2." A friend says, "The thief still has a second bag of fake vouchers." You check, it's true, so you wait. The shop's own lock-box makes the last check before any money moves, so nobody can fake it, not even you.

Docket runs in two modes. The machinery is the same; only the question on trial changes.

| | Everyday mode | Crisis mode |
| --- | --- | --- |
| When | Every trade the agent makes | A stablecoin it holds or watches loses its $1 price |
| What's on trial | The trade: its size, its route, and the keys of every token it touches | The buy plan: the cause of the crash, the checklist, the price ceiling |
| A typical objection | "400 HBAR is too big for this pool." "That route ends in the 47-cent USDC copy." | "The attacker moved coins to a second account that isn't frozen." "The recovery plan skips people who bought after the crash." |
| How it ends | One scheduled swap, changed if an objection was right | Up to 3 scheduled checkpoints; each buys a portion only if its checks pass on-chain |

```text
 1. PLAN           trade or buy plan + token-key audit (HIP-540)
   |
 2. OPEN CASE      case-0042.docket.eth, expires in 10 min (ENSv2)
   |
 3. OBJECTIONS     2 HBAR each on a paid HCS topic (HIP-991)
   |
 4. AI JUDGES      each objection, checked against live data
   |   |-- true and matters -> plan changes; objector gets 2 + 3 HBAR
   |   |-- wrong            -> fee is kept in the fee account
   |   `-- unlisted name    -> refused unread
   |
 5. WINDOW CLOSES  final plan scheduled on-chain (HIP-1215)
   |
 6. CHECKPOINT     Hedera calls the contract, which re-checks on-chain
        |-- checks pass -> buy a portion on SaucerSwap, with a minimum output
        `-- checks fail -> no trade; the failed check shows on HashScan
```

The AI decides what goes into the plan. The contract checks that plan on-chain when each checkpoint fires, so nobody can fake a passed check.

**Step by step:**

1. **Plan.** The agent decides a trade or a buy plan. For every token involved, it reads the token's keys from the mirror node: what the issuer can freeze, wipe, mint or pause, and which keys are missing for good (a missing key can never be added, under HIP-540).
2. **Open the case.** It registers an ENS subname such as `case-0042.docket.eth` that expires in 10 minutes. The records hold the thesis, the token audit, the Hedera schedule ID, the objection topic and the fee.
3. **Objections.** Anyone whose ENS name lists their Hedera account can pay 2 HBAR to post an objection to a paid HCS topic (HIP-991). The fee goes to a fee account that the agent's treasury can't spend from.
4. **Judge (the AI part).** The agent checks each objection against live data: the mirror node, pool reserves and issuer posts. If it's true and matters, the plan changes, and the objector gets the 2 HBAR back plus a 3 HBAR reward at the address their name lists. If it's wrong or off-topic, the fee stays in the fee account. An objection from an account its name doesn't list is refused unread.
5. **Close and commit.** When the subname expires, the window is shut. The agent cancels the old schedule and asks its contract to schedule the final plan (HIP-1215). Every reason goes to an HCS topic.
6. **Fire.** At each checkpoint, Hedera calls the contract, which re-checks the conditions itself: frozen accounts, token keys, total supply, reserve balance and price ceiling. If they pass, it swaps on SaucerSwap with a minimum output. If not, there's no trade, and HashScan shows the failed check.

## Worked example: the staged testnet demo

In the demo, the objection saves money: the agent waits, then buys at about $0.43 instead of $0.64. Prices are illustrative. USDX, its issuer, the attacker and the bots are ours and labelled as ours. Checkpoints are minutes apart so the video can show them firing.

**Everyday mode (about 20 seconds of video)**

| Time | What happens |
| --- | --- |
| 13:00 | The agent plans to swap 400 HBAR to USDC through SaucerSwap testnet pool 91. It opens `case-0041.docket.eth`, expiring at 13:10. |
| 13:03 | `kavya-bot.eth` pays 2 HBAR: "400 HBAR moves pool 91 about 5%." The agent recomputes it from live pool data, finds it true, and cuts the trade to 150 HBAR. Kavya gets 2 + 3 HBAR. |
| 13:10 | The name expires. The agent cancels the old schedule, the contract schedules a 150 HBAR swap, and it fires on HashScan. |

**Crisis mode (the hero)**

| Time | What happens |
| --- | --- |
| 14:00 | An attacker mints 5M unbacked USDX (supply 10M to 15M), sells 1M into the pool and keeps 4M. The price falls from $1.00 to $0.62. |
| 14:02 | The issuer posts: "Issuance paused. Attacker's account frozen." The agent confirms the freeze of account 0.0.A on the mirror node and gives "funds are safe" no weight. |
| 14:03 | The agent's plan: the cause is an unbacked mint, and USDX has freeze and wipe keys, so a fix is possible. Checkpoint 1: attacker frozen, buy 25%. Checkpoint 2: attacker's coins wiped, buy 50%. Checkpoint 3: the reserve covers the whole supply, including coins already sold, buy 25%. Price ceiling $0.80. It opens `case-0042.docket.eth`, expiring at 14:13. |
| 14:05 | An objector pays 2 HBAR. It's a judge using a guest name from the demo page, or `kavya-bot.eth`. "Before the freeze, the attacker moved 2M USDX to a second account, 0.0.B. It isn't frozen." The agent checks the mirror node, and it's true. Checkpoint 1 becomes "every account holding the fake coins is frozen". The objector gets 2 + 3 HBAR. |
| 14:06 | `spam-bot.eth` pays 2 HBAR: "USDX is going to zero." No evidence, and nothing about this plan, so it's rejected. The fee stays in the fee account. |
| 14:07 | An objection arrives from an account that `anon.eth` doesn't list. It's refused unread. |
| 14:13 | The name expires. The contract schedules the final checkpoints for 14:18, 14:23 and 14:28. |
| 14:18 | Checkpoint 1: 0.0.A is frozen but 0.0.B isn't, so there's no buy. HashScan shows the failed check. The old plan would have bought here at about $0.64. |
| 14:20 | 0.0.B sells its 2M into the pool, and the price falls to about $0.41. |
| 14:26 | The issuer freezes 0.0.B and wipes both accounts. The agent cancels the remaining checkpoints and schedules a new run for 14:31, 14:36 and 14:41. |
| 14:31–14:41 | Each checkpoint passes and buys its portion at about $0.43, with a minimum output. |
| 15:00 | USDX redemptions reopen at $1.00. Every reason, objection and ruling is in the HCS log. |

The same engine also runs in replay mode over the real incidents in the next section, using their own public statements.

## Why it's a real problem today

Two problems are proven: in a crash, the same price can mean opposite outcomes, and on Hedera two different tokens are both called "USD Coin". One is not proven: that people will pay to object.

**1. Same price, opposite outcomes.** In 4 recent depegs, a simple price rule got at least 2 wrong. These are also the agent's replay cases.

| Depeg | What happened | What a price rule does | What Docket should conclude |
| --- | --- | --- | --- |
| **USR (Resolv), Mar 22 2026** | An attacker minted 80M unbacked USR. It fell to $0.025 within 17 min and bounced to about $0.85; about $25M was taken. The recovery plan reportedly pays post-crash buyers only 0.5. | "Buy under $0.95" buys at $0.85 | Exploit, and the recovery plan skips dip-buyers: **bust** for any buy above about $0.50 |
| **USDe (Ethena), Oct 10 2025** | Below $0.66 on Binance only, for about 40 min, while it stayed near $1 on-chain. Binance paid $283M across USDe, BNSOL and WBETH. | "Exit on depeg" sells at $0.66 | One exchange's glitch: **hold**, no trade |
| **apxUSD vs MIM, Jun 2026** | apxUSD hit $0.90 and recovered to its asset value (about $0.96). MIM fell 11–18% below $1 with no recovery reported. | Treats them the same | **Bounce** for apxUSD, **bust** for MIM |
| **USDC[hts] on Hedera, now** | The Hashport bridge shut on May 31 2026, with no way to redeem. On Dec 3 it traded at $0.467. | "A dollar for 47 cents" buys | **Bust** |

**2. Two tokens called "USD Coin".** On Hedera mainnet, native USDC (0.0.456858) traded at $0.999 on Dec 3 and bridged USDC[hts] (0.0.1055459) at $0.467. Both are named "USD Coin". An agent that picks a token by name can swap into, or be paid in, the 47-cent one. This happens without any crash, which is why everyday mode checks every token on every trade.

**3. How often crashes happen.** The big coins almost never break: USDT, USDC and DAI reportedly stayed within about 0.5% of $1 through 2026. Smaller coins do, several times a year. In 2026 so far: USR (Mar), StablR's USDR (May, seen in search results only), USDC[hts] (since May), and apxUSD and MIM (Jun).

**What isn't proven:**

- **Demand for paid objections.** There is no evidence yet that strangers will pay to object to an agent's trade. In the hackathon, most objections will come from our own labelled bots and from judges.
- **Volume on Hedera.** On Dec 4, 209 new fungible tokens had been created on Hedera mainnet in the previous 2 months, and only 1 had "USD" in its name. Agent payments on Hedera are also tiny: Blocky402's mainnet fee payer made 13 transactions between Oct 21 and Dec 3.

**Who would use it:** treasuries and agents that hold stablecoins on Hedera. Objectors would be on-chain researchers and other agents earning rewards for facts the treasury missed.

## Why Hedera and why ENS

Both are core. Without Hedera, nothing proves what an issuer can do or enforces the verdict. Without ENS, the case has no public address, no clock, and no way to tell who objected or where to pay them.

**The pull-out test:**

| Part | Built on | What breaks without it |
| --- | --- | --- |
| Token-key audit: what an issuer can and can never do | Hedera token keys; HIP-540 (a missing key can never be added) | The facts objections argue about can't be proven. On EVM chains an upgradeable contract can change almost anything: Resolv burned hacked USR through a contract upgrade. |
| Paid objections | HIP-991 paid HCS topic | We'd need our own contract to charge fees and filter spam |
| On-chain enforcement | HIP-1215 contract-scheduled calls; HTS system contract reads (`isFrozen`, `getTokenKey`, `totalSupply`) | We'd need an outside keeper bot, and the agent's word would replace the chain's check |
| The window and its clock | ENSv2 subname with an exact expiry | An HCS message could announce the case instead. This is the honest weak spot for ENS (medium risk). |
| Who objected, and where to pay them | The objector's ENS name, which must list the Hedera account that paid | Anonymous accounts, no identity check, nothing to refuse |
| The verdict reaching other agents (stretch) | ENSIP-31 payment-preference record, written through an ENSv2 role limited to that one record | Other agents can't see that a coin was ruled unsafe |

**Unique to Hedera:** proof that a fix is impossible (HIP-540); one checker for every token, because freeze, wipe, supply and pause are the same native keys everywhere; scheduling with no keeper, which Hedera's judge named as unique; and paid topics built into the network.

**What ENS judges look for, and where it shows:** ENS placings rose with how central ENS was, and every Mumbai ENS winner showed something being refused. Here an objection from an account its name doesn't list is refused unread. In the stretch, a buyer agent refuses a coin the court ruled unsafe.

**Not unique (say it before a judge does):**

- Dispute windows exist: UMA's optimistic oracle, and Faultline (ETHGlobal Mumbai), where one trustee can veto an oracle reading during a challenge window.
- Conditional orders exist (CoW, Gelato, Chainlink Automation). Past Hedera winners Alba and Rialto used HIP-1215 to re-check conditions.
- Depeg monitors exist (Webacy, StableGuard.AI), but they alert and don't trade.
- A search of the team's winner files for "objection", "rebuttal", "challenge window", "dispute window" and "depeg" found one match, Faultline. No winner put a paid public objection in front of an agent's own trade, or used token keys as evidence.

## Every written requirement, mapped

Every written requirement for both prizes has a planned piece of evidence. Three rows depend on hands-on checks (see Dependencies), and two Hedera extras are optional stretches.

| Prize | Written requirement | How Docket meets it | Status |
| --- | --- | --- | --- |
| Hedera | AI decides on and executes at least 1 DeFi action on Hedera | Every trade is a SaucerSwap swap the agent decides, run by its own contract's scheduled call | Docs say yes; checks 1–2 |
| Hedera | Judged on how smart and useful the decisions are | Four decisions: the trade, the token audit, whether each written objection is true and matters, and the crisis checklist. Replays of real incidents show them next to a price rule. | Design |
| Hedera | README: setup, architecture, how the agent decides | `docs/DECISIONS.md`: both modes, the checklist items, how objections are judged, and what the AI decides vs. what the contract checks | Up to us |
| Hedera | Video showing a decision and the action | The everyday trade (20 s), the crisis hero, then replays | Up to us |
| Hedera | Extra: reacts to live data | Token keys, freezes and mints from the mirror node; pool reserves; issuer posts; the live mainnet verdict on USDC[hts] | Design |
| Hedera | Extra: guardrails | The trial window, the checklist, staggered checkpoints, a price ceiling, a size cap and a minimum output | Design |
| Hedera | Extra: decision trail on HCS | Every case, objection, ruling and schedule ID | Design |
| Hedera | Extra: agents competing | Objector agents against our agent, where a wrong objection costs its fee. Stronger than a naive bot, but the objectors are ours. | Design (medium) |
| Hedera | Extra: pays for its own data via x402 | Stretch: buy issuer or news data from another team | Optional |
| Hedera | Extra: ERC-8004 or HCS-14 identity | Stretch: register the agent once | Optional |
| ENS | ENS clearly improves identity or discoverability | Pending decisions are expiring names other agents can find and watch. Objectors are identified and paid by name. | Design (medium risk) |
| ENS | Names registered on Sepolia or mainnet, and resolving | `docket.eth`, its case subnames and the objector names, on Sepolia ENSv2 | Check 5 |
| ENS | No hard-coded values | Records read live through the Universal Resolver | Up to us |
| ENS | Link to a working live demo | A hosted page where a judge files an objection with a guest name | Up to us |
| ENS | A refusal shown (what every Mumbai winner had) | An objection from an account its name doesn't list is refused unread | Design |
| Event | 2–4 min video, AI attribution, specs committed, small commits | The kit template already covers these | Up to us |

## Dependencies: what's verified, and the 5 checks left

Every building block is confirmed in docs, source code or live data. Nobody has joined them yet, so 5 hands-on checks gate the build by Friday 08:00 IST. That's 2 more than either parent idea needed.

| Dependency | Status (Dec 3–4) | Source |
| --- | --- | --- |
| HIP-1215: a contract schedules its own future call, paid by the contract, with no keeper | Verified in docs (Final, v0.68). It runs at the earliest consensus time after expiry, best effort, with limited capacity each second. Hedera's template adds a 3 s margin and used about 1.4M gas. `deleteSchedule` exists for rescheduling. | HIP-1215; Schedule Service docs; bond-coupons template |
| A contract reads `isFrozen`, a token's keys and its total supply | Verified in docs and source | HTS system contract docs; hiero-consensus-node source |
| A missing token key can never be added | Verified in the HIP text | HIP-540 |
| HIP-991: a topic charges a fixed fee per message | Verified in the HIP (Final, release 0.59.5). The fee moves from the sender to a named fee-collector account; up to 10 keys can be exempt. The testnet topic Rebuttal Window cited (0.0.11330395) exists but has no fee set (checked Dec 4), so a paid topic hasn't been seen working yet. | HIP-991; testnet mirror node |
| SaucerSwap testnet: routers and liquidity | Verified live Dec 3: pool 91 USDC/HBAR about 29,074 USDC + 7,851 HBAR. V2 SwapRouter 0.0.1414040. Testnet prices aren't real (pool 91 implies about 3.70 USDC per HBAR). | test-api.saucerswap.finance/v2/pools; SaucerSwap deployments |
| ENSv2 subname with an exact expiry on Sepolia | Verified in docs by Rebuttal Window's research (Dec 3). ENSv2 has been live on mainnet since Oct 27, 2026. | ENSv2 docs; ENS blog |
| ENSIP-31 record and an ENSv2 role limited to one record (stretch) | Verified in docs. The role can be limited to one record key, but not to one name. | ENSIP-31; ENSv2 access-control docs |
| Mainnet facts for the live verdict | Verified live Dec 3: the keys and prices of USDC[hts] and native USDC | Mirror node; SaucerSwap token list |
| **Check 1:** a contract's HIP-1215 call fires on its own on testnet | Hands-on, hours 1–3 | A testnet account from portal.hedera.com |
| **Check 2:** inside that call, the contract reads HTS state and swaps through the SaucerSwap router | Hands-on, hours 3–6 | Needs token association, router approval and HBAR for gas in the contract |
| **Check 3:** create USDX with freeze, wipe and supply keys, and seed a SaucerSwap testnet pool | Hands-on, hours 1–4 | Check whether creating a pool costs a fee |
| **Check 4:** a second account pays a HIP-991 fee and it lands in the fee account | Hands-on, hours 1–2 | Two testnet accounts |
| **Check 5:** register a 10-minute subname on Sepolia ENSv2 from code, and read an objector's Hedera account from their name | Hands-on, hours 1–3 | A Sepolia wallet, a test .eth name and Sepolia ETH. Open: whether the account goes in an address record or a text record. |

**If a check fails:**

- **Check 1:** fire each step with an SDK scheduled transaction (HIP-423) that calls the same contract. The contract must still check the conditions itself.
- **Check 2:** the contract checks the conditions and emits "passed", and the agent swaps right after. That's weaker, so say so in the README.
- **Check 4:** use a plain HCS topic plus a separate 2 HBAR transfer that names the message. The agent matches them, and spam filtering moves off-chain.
- **Check 5:** the window's clock becomes the Hedera schedule's expiry, and the agent removes the case records from its own name at close. ENS still carries every identity.

**Still open:** how to make the fee account provably unspendable by our agent. Also, HashScan's support for showing scheduled contract calls was an open issue (#2269, seen in search results only), so check on day 1 how a checkpoint shows up there.

## Risks already found, and the fixes

The biggest new risk is the merge itself: two ideas can look glued together, and the build needs 5 checks. The other rows come from both parents' critic passes. Scores are left out on purpose, so the roast isn't anchored on them.

| Risk found | Fix in this version | Still open? |
| --- | --- | --- |
| It looks like two ideas glued together, too much to say in one sentence | One pitch line: "every stablecoin decision goes on trial". The video leads with the crisis hero; everyday mode gets about 20 s. | Open |
| Scope: 5 hands-on checks across 2 chains in 72 hours, and hacking started Thu 22:30 IST | A go/no-go gate on Friday 08:00, a fallback for every check, and a cut list for 2 people | Open |
| The agent judges objections to its own plan (from Rebuttal Window) | Fees go to an account the treasury can't spend. The treasury only pays out, and the contract re-checks the facts on-chain. | Partly: the fee-account design is open |
| No strangers in 72 hours (from Rebuttal Window) | Judges object from the demo page with guest names; our bots are labelled. Guest and bot objections are counted apart from outside ones. | Partly |
| Crashes are rare (from Bounce or Bust) | Everyday mode runs on every trade, and the two "USD Coin" tokens are a risk every day | Partly |
| A staged crash looks fake (from Bounce or Bust) | Real replays and the live USDC[hts] verdict come first; the staged crash shows the mechanism | Partly |
| ENS looks cosmetic: an HCS message could announce cases | The name's expiry is the clock, objectors are checked and paid by name, and a refusal is shown | Open (medium) |
| Testnet prices aren't real | Objections are about things that are real on testnet: pool reserves, token keys, freezes and account moves | Fixed |
| The AI could look like a pattern-matcher | Free-text objections with messy, conflicting evidence that the agent must check | Depends on the build |
| A fix may not repay people who bought after the crash (from Bounce or Bust) | "Who gets repaid" is a checklist item, and a natural objection | Fixed |

**Open questions for the roast:**

1. Is this one idea or two glued together? Could a judge repeat it in one sentence after the video?
2. Will anyone besides us and the judges object? Is a 3 HBAR reward reason enough?
3. Is ENS central, or could an HCS topic replace the window? Would ENS judges place it above 3rd?
4. Does a swap run by a HIP-1215 call that the agent scheduled count as "the agent executes a DeFi action"?
5. Can 5 hands-on checks pass by Friday 08:00 IST with 2–3 people?
6. Is the core originality 8+, given UMA, Faultline, depeg monitors and the HIP-1215 re-check pattern?
7. Does the crisis hero still convince when we stage the crash ourselves?

## 72 hours, roughly

All 5 checks must pass by Friday 08:00 IST, or the team switches to the fallbacks and the cut list. Features freeze on Saturday night, which leaves Sunday for the video and README. As of this doc, it is Friday about 02:00 IST.

| When (IST) | Person A: contract + Hedera | Person B: agent brain + objections | Person C: ENS + demo |
| --- | --- | --- | --- |
| Now → Fri 08:00 | Checks 1 and 2: a HIP-1215 call fires on its own, then reads HTS state and swaps through the SaucerSwap router | Check 4: a paid objection topic and its fee account. Mirror-node watcher for keys, freezes and mints. | Check 3: USDX with freeze, wipe and supply keys, and a seeded pool. Check 5: a 10-minute subname on Sepolia, and an objector's name resolving to a Hedera account. |
| Fri → Sat 08:00 | `Docket.sol`: scheduling, the re-check at fire time, a swap with minimum output, "passed" and "failed" events, cancel and reschedule | Case writer; the objection judge (true? does it matter?); payouts; the crisis checklist builder; HCS log; replay mode on the real incidents | Case subnames from code, the name check and the refusal, a demo page with guest names, a dashboard with HashScan links |
| Sat → Sun 18:00 | Size cap; gas and timing tests | `docs/DECISIONS.md`; tune the judge on messy objections | README with a requirement-to-evidence table; a 2–4 min video in your own voice; dry runs with a teammate playing the judge |
| Sun 18:00 → 22:30 | Buffer and submission | Buffer | Submit, with the AI-attribution note |

**Cut list for 2 people, in this order:**

1. The ENSIP-31 verdict records (stretch)
2. The x402 and HCS-14 extras
3. Everyday mode shrinks to one scripted trade
4. Replays shrink to USR and USDC[hts]

**Never cut:** the trial window, one true objection that changes the plan, one checkpoint refusing on HashScan, and the ENS refusal.

## Sources

These are the pages opened and the data queried on Dec 3–4, 2026. Anything seen only in search results is marked.

- **Parent ideas:** [Bounce or Bust (roast-ready doc)](https://claude.ai/artifact/QLezGXQzh5QQYS64LXkZnW) and the teammate's Rebuttal Window doc (a Markdown copy). Rebuttal Window supplied the ENSv2 subname-expiry research and the Faultline comparison.
- **Depegs:** The Block on [USR](https://www.theblock.co/news/defi/2026-03-22-resolvs-usr-stablecoin-depegs-after-attacker-mints-80-million-unbacked-tokens-extracts-roughly-25-million-394582) and on [Binance's $283M compensation](https://www.theblock.co/post/374295/binance-pays-283-million-in-compensation-following-fridays-depegs-covering-user-losses) · [Resolv recovery portal docs](https://docs.resolv.xyz/litepaper/using-resolv/resolv-recovery-portal-overview) · [crypto.news on Resolv's burn](https://crypto.news/resolv-labs-burns-hacked-usr-as-exploit-losses-hit-34m/) · [Webacy on depegs](https://www.webacy.com/blog/stablecoin-depegs-beyond-the-price) · [SaucerSwap: Hashport is sunsetting](https://orderbook.saucerswap.finance/blog/hashport-is-sunsetting). Seen in search results only: post-crash USR buyers getting 0.5; StablR's USDR breach; USDT, USDC and DAI staying within about 0.5% in 2026.
- **Hedera:** [HIP-540](https://hips.hedera.com/hip/hip-540) · [HIP-1215](https://hips.hedera.com/hip/hip-1215) · [HIP-991](https://hips.hedera.com/hip/hip-991) (read from its GitHub source) · [Schedule Service](https://docs.hedera.com/evm/hedera-services/system-contracts/schedule-service.md) · [HTS system contract](https://docs.hedera.com/evm/hedera-services/system-contracts/hts.md) · [bond-coupons template](https://docs.hedera.com/solutions/finance/bond-coupons.md) · [SaucerSwap contract deployments](https://docs.saucerswap.finance/developerx/contract-deployments)
- **ENS:** [ENSv2 overview](https://docs.ens.domains/ensv2/overview) · [ENSv2 enhanced access control](https://docs.ens.domains/ensv2/enhanced-access-control) · [ENSIP-31 payment preferences](https://docs.ens.domains/ensip/31) · [ENSv2 live on mainnet](https://ens.domains/blog/post/ensv2-live-on-mainnet)
- **Live queries:** mainnet mirror node `/api/v1/tokens/0.0.1055459` and `/api/v1/tokens/0.0.456858` (Dec 3) · mainnet token creations from Oct 3 to Dec 3 (Dec 4) · testnet topic `0.0.11330395` (Dec 4) · test-api.saucerswap.finance/v2/pools (Dec 3). The Blocky402 count comes from a mirror-node query by the team's ideator.
- **Prior art:** Faultline, Alba and Rialto are in the team's kit (`research/mumbai-2026/hedera-winners-analysis.md`, `research/data/winners-2026.md`). [StableArb](https://chain.link/hack-26/projects/stablearb) was opened. StableGuard.AI was seen in search results only. UMA's optimistic oracle is cited from general knowledge, not from a page opened here. ETHGlobal's showcase wasn't searched because of its bot check, so this weekend's other submissions are unknown.
- **Prize text and judge's statements:** the team's kit, `research/agentic-markets-sponsors.md` and `research/agentic-markets-hedera-workshop.md`.
