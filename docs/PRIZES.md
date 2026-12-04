# Prize requirements → evidence

Source: https://ethglobal.com/events/agenticmarkets/prizes (fetched 2026-12-04 11:30 IST). Requirement text is copied exactly; re-fetch at S4 in case a sponsor edits it.
How we meet each one is argued in `docs/PRD.md` §7.1 (Hedera) and §7.2 (ENS); this file tracks **evidence**.

- Targeted: **Hedera: Smartest DeFi Agent** and **ENS: Best Integration of AI Agents with ENSv2** (decided Dec 4, see CLAUDE.md). The page shows no partner-count limit; we use 2.
- Not targeted: Hedera Most Profitable Agent and Built on Hedera (Continuity only), Uniswap Foundation, Tachi, ParticleCS.
- Event video rules (TEAM_PLAN §7): 2–4 min, ≥720p, own voices. Hedera allows ≤5 min, so 2–4 satisfies both.
- Run `/prize-check` at each sync point. Status: ☐ not started · ◐ built, no proof yet · ☑ proven (evidence filled).

---

## Hedera: 🧠 Smartest DeFi Agent ($7,000: $4,000 / $2,000 / $1,000)
Link: https://ethglobal.com/events/agenticmarkets/prizes/hedera
Judged on: how smart and useful the agent is, not how much it makes.

| # | Qualification requirement (copied exactly) | How we meet it | Demo step (TEAM_PLAN §7) | Evidence (file:line, address, tx hash) | Status |
|---|---|---|---|---|---|
| H1 | An AI agent that decides on and executes at least one DeFi action on Hedera testnet or mainnet, such as a trade, order, deposit, repayment or vote. | SaucerSwap swap the agent decided, run by `Docket.fire` from its own HIP-1215 scheduled call (PRD §7.1). Open question for Hedera: does a scheduled swap count as "executes"? | 0:20–0:40, 2:20–2:45 | | ☐ |
| H2 | Public GitHub repo with a README covering setup, architecture and how the agent makes its decisions. | README + `docs/DECISIONS.md` (what the AI decides vs. what the contract checks). Repo goes public at S5 | README | | ☐ |
| H3 | Demo video of five minutes or less showing the agent making a decision and acting on it. | 3:30 video, TEAM_PLAN §7 | whole video | | ☐ |

**Extra points they list:**
- [ ] Reacts to live data such as oracle prices, news or onchain events → mirror-node keys/freezes/mints, pool reserves, live mainnet verdict (0:00–0:20)
- [ ] Guardrails like spending limits or human approval for large moves → trial window, tighten-only guard, checkpoints, min output, size cap
- [ ] Useful decision audit trail on HCS → log topic: every case, objection, ruling, payout, schedule ID
- [ ] Multiple agents coordinating or competing → objector bots vs. our agent (labelled)
- [ ] Pays for its own data via x402 → stretch 6 (PRD §11)
- [ ] On-chain agent identity using ERC-8004 or HCS-14 → stretch 5 (PRD §11)

**Submission asks:** public repo, README (setup, architecture, decisions), video ≤5 min.

---

## ENS: 🤖 Best Integration of AI Agents with ENSv2 ($5,000: $2,000 / $1,500 / $1,000 / $500)
Link: https://ethglobal.com/events/agenticmarkets/prizes/ens

| # | Qualification requirement (copied exactly) | How we meet it | Demo step (TEAM_PLAN §7) | Evidence | Status |
|---|---|---|---|---|---|
| E1 | It should be obvious how ENS improves your agent's identity or discoverability, not just a cosmetic add-on. | Cases are expiring names (expiry = trial clock); objectors identified, checked and paid by name; unlisted payer refused by name (PRD §7.2) | 0:40–1:50 | | ☐ |
| E2 | Your agents' names must be registered on Sepolia or Mainnet and resolve, with bonus points for Mainnet. | `docket.eth`, `case-NNNN.docket.eth`, bot and guest names on Sepolia ENSv2. Mainnet = stretch 7 | 3:10–3:30 | | ☐ |
| E3 | Demo must be functional (no hard-coded values). | Every record read live through the Universal Resolver (Rule 6) | demo page | | ☐ |
| E4 | Submit with a link to a working live demo, as a video alone won't qualify. | Hosted page; a judge files an objection with a guest name | 1:00–1:30 | | ☐ |

**Ideas the track description lists (none required), and where Docket stands:**
- [ ] Manage the agent fleet as a subtree of your namespace (spawn under it, prune the weak) → our case, bot and guest names are a subtree of `docket.eth`
- [ ] Enhanced Access Control: delegate rights to edit specific records → stretch 4 (verdict records through a role limited to one key)
- [ ] Publish what an agent does and how to reach it over MCP or A2A (ENSIP-26 agent text records) → stretch 3
- [ ] Link the name to an onchain agent registry entry (ENSIP-25) → not planned
- [ ] List the accounts an agent operates, with each account's signed consent (ENSIP-28) → **read before the Check 5 decision**: it may be the standard way to list an objector's Hedera account, instead of our own `hedera.account` text record
- [ ] Declare which assets and chains it prefers to be paid in (ENSIP-31) → stretch 4
- Bonus: names on Mainnet → stretch 7

**Submission asks:** live demo link (required), names resolving on Sepolia or Mainnet.

Reference links from the page: https://docs.ens.domains/ensip/25 · /ensip/26 · /ensip/28 · /ensip/31 · https://docs.ens.domains/ensv2/overview · https://github.com/ensdomains/ens-cli
