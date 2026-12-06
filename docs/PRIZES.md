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
| H1 | An AI agent that decides on and executes at least one DeFi action on Hedera testnet or mainnet, such as a trade, order, deposit, repayment or vote. | SaucerSwap swap the agent decided, run by `Docket.fire` from its own HIP-1215 scheduled call (PRD §7.1). Open question for Hedera: does a scheduled swap count as "executes"? | 0:20–0:40, 2:20–2:45 | case-0004 revision 1: gpt-5.2's plan (tightened by an upheld objection), 3 checkpoints PASSED and swapped: [cp 0](https://hashscan.io/testnet/transaction/1796532264.050401208) · [cp 1](https://hashscan.io/testnet/transaction/1796532324.110230208) · [cp 2](https://hashscan.io/testnet/transaction/1796532384.002927208); refs.md "AI-booked checkpoints PASS"; README proof row 16 | ☑ |
| H2 | Public GitHub repo with a README covering setup, architecture and how the agent makes its decisions. | README + `docs/DECISIONS.md` (what the AI decides vs. what the contract checks). Repo is public | README | README: [setup](../README.md#run-it-locally), [architecture](../README.md#architecture), decisions in [How AI was used](../README.md#how-ai-was-used) and [DECISIONS.md](DECISIONS.md). Repo public: https://github.com/ChillandBuild/docket | ☑ |
| H3 | Demo video of five minutes or less showing the agent making a decision and acting on it. | 3:54 video, TEAM_PLAN §7 | whole video | Recorded Dec 6: 3:54, 1080p, our own voices; the whole case-0005 trial live in one run (README proof row 18). Script: [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md). Video: https://ethglobal.com/showcase/docket-iqdcc | ☑ |

**Extra points they list:**
- [x] Reacts to live data such as oracle prices, news or onchain events → proof: refs.md "A9 live verdict inputs" (mainnet, read-only), freeze status read live into the planner ([staged-case.ts:49-61](../packages/agent/src/brain/staged-case.ts#L49-L61)) · mirror-node keys/freezes/mints, pool reserves, live mainnet verdict (0:00–0:20) · **token check of any mainnet stablecoin**, live: `GET /api/check/:tokenId` ([check.ts:32](../packages/agent/src/api/check.ts#L32), tests [check.test.ts](../packages/agent/test/check.test.ts)); read on 2026-12-06: USDC 0.0.456858 buy at $0.995, USDC[hts] 0.0.1055459 refuse at $0.451 in a $346 pool
- [x] Guardrails like spending limits or human approval for large moves → proof: tighten-only guard ([guard.ts:86](../packages/agent/src/brain/guard.ts#L86)), 3-payout cap, checkpoints refusing NOT_FROZEN (README proof rows 3-4) · trial window, tighten-only guard, checkpoints, min output, size cap
- [x] Useful decision audit trail on HCS → proof: [log topic 0.0.11726225](https://hashscan.io/testnet/topic/0.0.11726225), rebuilt into each case by the API (README proof row 10) · log topic: every case, objection, ruling, payout, schedule ID
- [x] Multiple agents coordinating or competing → proof: case-0004's three bot objections, one upheld and paid (refs.md "Planner-made case") · objector bots vs. our agent (labelled)
- [x] (not on their list) Usable by other agents → MCP server `packages/mcp`, 8 tools incl. `docket_check_token`, no keys held ([docs/MCP.md](MCP.md), 18 tests)
- [ ] Pays for its own data via x402 → stretch 6 (PRD §11): **not built**
- [ ] On-chain agent identity using ERC-8004 or HCS-14 → stretch 5 (PRD §11): **not built**

**Submission asks:** public repo, README (setup, architecture, decisions), video ≤5 min.

---

## ENS: 🤖 Best Integration of AI Agents with ENSv2 ($5,000: $2,000 / $1,500 / $1,000 / $500)
Link: https://ethglobal.com/events/agenticmarkets/prizes/ens

| # | Qualification requirement (copied exactly) | How we meet it | Demo step (TEAM_PLAN §7) | Evidence | Status |
|---|---|---|---|---|---|
| E1 | It should be obvious how ENS improves your agent's identity or discoverability, not just a cosmetic add-on. | Cases are expiring names (expiry = trial clock); objectors identified, checked and paid by name; unlisted payer refused by name (PRD §7.2) | 0:40–1:50 | Case name with an absolute expiry: [ENS_USAGE rows 5-7](ENS_USAGE.md), [case-0003 registered](https://sepolia.etherscan.io/tx/0x63c7c8b1de815d690d96320007fcc64fb51fe481c93ed511f5238241f3c1d39f), [index.ts:140-155](../packages/agent/src/ens/index.ts#L140-L155). Objector identified by the `hedera.account` record: [account.ts:5-13](../packages/agent/src/ens/account.ts#L5-L13), [anon's record](https://sepolia.etherscan.io/tx/0xa89a35f0c4eaab7a5aae87e93cb00d34c33f92c45ab76284d23dcd5266f72712). **Refusal by name** (agent code + HCS entry, not an on-chain revert): [admit.ts:19](../packages/agent/src/brain/admit.ts#L19), [anon's objection, payer ≠ listed account](https://hashscan.io/testnet/transaction/0.0.11726221@1796471998.537652925), test [admit.test.ts:31](../packages/agent/test/admit.test.ts#L31). **Paid by name** (name re-read before payout): [lifecycle.ts:165-174](../packages/agent/src/brain/lifecycle.ts#L165-L174), [objection seq 7](https://hashscan.io/testnet/transaction/0.0.11726219@1796471997.064427990) → [5 HBAR payout](https://hashscan.io/testnet/transaction/0.0.11712196@1796472018.212811654). Limits: staged bots, our own names, `hedera.account` is our record and not signed consent (ENSIP-28 not built) | ☑ |
| E2 | Your agents' names must be registered on Sepolia or Mainnet and resolve, with bonus points for Mainnet. | `docket.eth`, `case-NNNN.docket.eth`, bot and guest names on Sepolia ENSv2. Mainnet = stretch 7 | 3:10–3:30 | Sepolia: [docket.eth registered](https://sepolia.etherscan.io/tx/0xa8d31442e69648b22345c7c2867c3b5c6dbc2b3f168c4c46256c8e3e0e12a742) (1 year, refs.md); [its own registry](https://sepolia.etherscan.io/address/0x29D4e67aA880fE493b80Ae450c789Ac4C019518F); bot names [kavya-bot](https://sepolia.etherscan.io/tx/0xe2960a1ac18a2b303f6451cfd8064b579224c93df6793c26bb9089fdf9f77a44), [spam-bot](https://sepolia.etherscan.io/tx/0xa5c4e991b485cc2ccd959647f0cb616e542eb86d9a74cc73504e55831abbd71f), [anon](https://sepolia.etherscan.io/tx/0xf9a2b291621a573021e59ba8a506db32714dc2ff87aca08cb4f498b18f518969); [guest-1](https://sepolia.etherscan.io/tx/0x4753791b054d4082bdcffa0717c55dfa6a7f9321fba7e6ac8e090cd51970d9fb) (guest-2, guest-3: refs.md). Resolving: read back through the Universal Resolver on 2026-12-05 (refs.md "Check 5" row and the bot and guest name rows). Case names stop resolving after their window by design, so a judge will see a case name resolve only while it is open. Not re-checked since Dec 5. **Mainnet: not done** | ☑ |
| E3 | Demo must be functional (no hard-coded values). | Every record read live through the Universal Resolver (Rule 6) | demo page | Scoped to ENS: every case record and objector account is read live through viem `getEnsText`, with no resolver address passed: [ENS_USAGE rows 3, 8, 14](ENS_USAGE.md), [index.ts:169](../packages/agent/src/ens/index.ts#L169), [:189](../packages/agent/src/ens/index.ts#L189), [useEns.ts:19-27](../packages/nextjs/hooks/docket/useEns.ts#L19-L27). Live tests (read-only, `LIVE=1`): [ens.test.ts:46-58](../packages/agent/test/ens.test.ts#L46-L58). Not everything on the page is live: Hedera contract and topic IDs have defaults in [config.ts:12-15](../packages/nextjs/utils/docket/config.ts#L12-L15), the case countdown falls back to the agent's copy if ENS can't be read ([case page.tsx:49-50](../packages/nextjs/app/case/%5Bid%5D/page.tsx#L49-L50)), and the page shows a recorded Dec 5 snapshot if the agent is down ([useDocket.ts:14](../packages/nextjs/hooks/docket/useDocket.ts#L14)); each is labelled on the page | ☑ |
| E4 | Submit with a link to a working live demo, as a video alone won't qualify. | Hosted page; a judge files an objection with a guest name | 1:00–1:30 | **Hosted:** https://docket-ten-liart.vercel.app (page, Vercel) reading https://docket-agent.onrender.com/api (agent API, Render free instance; the first load after a quiet spell can show the recorded snapshot for about a minute). Built: the page and the guest objection form ([ObjectionForm.tsx](../packages/nextjs/app/case/%5Bid%5D/_components/ObjectionForm.tsx), [objections.ts:98-101](../packages/agent/src/api/objections.ts#L98-L101)), guest names ([refs.md](refs.md)). Shown on case-0005: a guest objection filed from the hosted page, signed by the server with guest1's key ([seq 16](https://hashscan.io/testnet/transaction/0.0.11726222@1796566105.050781884)), and ruled by the judge against live evidence: REJECTED, because its supply claim was stale (refs.md, "Guest objection from the HOSTED page"). Not shown: a guest objection that was upheld and paid. The ruled-and-paid run so far came from our bots ([README proof rows 14-15](../README.md)) | ☐ |

**Ideas the track description lists (none required), and where Docket stands:**
- [x] Manage the agent fleet as a subtree of your namespace (spawn under it, prune the weak) → our case, bot and guest names are a subtree of `docket.eth`
- [ ] Enhanced Access Control: delegate rights to edit specific records → stretch 4 (verdict records through a role limited to one key)
- [ ] Publish what an agent does and how to reach it over MCP or A2A (ENSIP-26 agent text records) → stretch 3, **half built**: the MCP server exists ([docs/MCP.md](MCP.md)) and its `docket_discover` tool reads the ENSIP-26 keys through the Universal Resolver ([tools.ts:88-91](../packages/mcp/src/tools.ts#L88-L91)), but the records are **not set** on `docket.eth` yet (a Sepolia tx), and there is no hosted MCP endpoint
- [ ] Link the name to an onchain agent registry entry (ENSIP-25) → not planned
- [ ] List the accounts an agent operates, with each account's signed consent (ENSIP-28) → **read before the Check 5 decision**: it may be the standard way to list an objector's Hedera account, instead of our own `hedera.account` text record
- [ ] Declare which assets and chains it prefers to be paid in (ENSIP-31) → stretch 4
- Bonus: names on Mainnet → stretch 7

**Submission asks:** live demo link (required), names resolving on Sepolia or Mainnet.

Reference links from the page: https://docs.ens.domains/ensip/25 · /ensip/26 · /ensip/28 · /ensip/31 · https://docs.ens.domains/ensv2/overview · https://github.com/ensdomains/ens-cli
