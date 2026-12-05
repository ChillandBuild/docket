// S2 "one real objection ruled": one objection, end to end, on real networks. Sends HEDERA TESTNET transactions
// (bot1 pays the 2 HBAR objection fee, ≈ 3.1 HBAR in all) and calls Claude once. Nothing is paid out (that is B4).
//
//   npm run tx:rule-one-objection -w @docket/agent -- [case-NNNN]
//
// Steps: bot1 posts an objection as kavya-bot.docket.eth → read back through hedera.readObjections →
// admit only if the payer is the account the ENS name lists → read evidence → Claude rules → guard decides.
// Judge: AI_GATEWAY_API_KEY (openai/gpt-5.2 via Vercel) or ANTHROPIC_API_KEY; with neither it stops after step 4.
import { hedera, submitObjection, type ObjectionRead } from "../hedera/index.js";
import { deployments, mirror, named } from "../hedera/config.js";
import { resolveHederaAccount } from "../ens/index.js";
import { gatherEvidence, judgeObjection, type JudgeEvidence } from "./judge.js";
import { pickJudgeModel } from "./gateway.js";
import type { Plan } from "../shared/types.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const d = deployments();
const caseId = process.argv[2] ?? "case-0002";
const topicId = d.topics.objections?.id;
const usdx = d.usdx?.id;
const attackerA = d.accounts.attackerA?.id;
const attackerB = d.accounts.attackerB?.id;
if (!topicId || !usdx || !attackerA || !attackerB) throw new Error("deployments/testnet.json is missing the topic, usdx or attackers");

// STAGED crisis plan: buy USDX with HBAR, but only once attackerA is frozen. It forgets attackerB on purpose.
const now = Math.floor(Date.now() / 1000);
const plan: Plan = {
  caseId, mode: "crisis", thesis: "STAGED crisis: buy back USDX below $0.80 once the attackers are frozen",
  tokenIn: "HBAR", tokenOut: usdx, budget: "100000000",
  conditions: { token: usdx, mustBeFrozen: [attackerA], maxTotalSupply: "0", reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: 12 },
  checkpoints: [
    { fireAt: now + 3600, amountIn: "50000000", minAmountOut: "1500000" },
    { fireAt: now + 3660, amountIn: "50000000", minAmountOut: "1500000" },
  ],
  audits: [],
};

/** Freeze status of each account for the plan's token, from the mirror node. A failed read is left out. */
async function readFreeze(accounts: string[], token: string): Promise<JudgeEvidence["accountFreeze"]> {
  const out: JudgeEvidence["accountFreeze"] = [];
  for (const account of accounts) {
    try {
      const r = await mirror<{ tokens: { token_id: string; freeze_status: string }[] }>("testnet", `/accounts/${account}/tokens?token.id=${token}`);
      const rel = r.tokens.find((t) => t.token_id === token);
      if (rel && (rel.freeze_status === "FROZEN" || rel.freeze_status === "UNFROZEN")) out.push({ account, token, frozen: rel.freeze_status === "FROZEN" });
    } catch { /* not listed → the judge sees it as unavailable */ }
  }
  return out;
}

/**
 * Admission (PRD §9 rule 3, CLAUDE.md rule 4): may this objection be judged at all?
 * Returns null to admit it, or the reason it is refused unread.
 */
async function admit(o: ObjectionRead): Promise<string | null> {
  if (o.malformed) return "not the agreed JSON body";
  const listed = await resolveHederaAccount(o.ensName); // live, through the Universal Resolver; null on any error
  if (listed === null) return "the objector's ENS name lists no valid hedera.account";
  if (listed !== o.payer) return "the payer is not the account the objector's ENS name lists";
  return null;
}

// 1. bot1 posts one objection as kavya-bot.docket.eth
const bot1 = named("DOCKET_BOT1");
const last = await mirror<{ messages: { sequence_number: number }[] }>("testnet", `/topics/${topicId}/messages?order=desc&limit=1`);
const startSeq = last.messages[0]?.sequence_number ?? 0;
const runId = `s2-${Date.now()}`;
const sent = await submitObjection(bot1, topicId, {
  ensName: "kavya-bot.docket.eth",
  text: `[${runId}] STAGED: ${attackerB} also holds USDX and is NOT frozen. Require it frozen before buying, or it can dump into our buy.`,
  evidence: [`https://hashscan.io/testnet/account/${attackerB}`],
}, 3);
console.log(`1 posted   ${sent.status} seq ${sent.seq} ${sent.link}`);
if (!sent.ok || sent.seq === null) throw new Error("objection did not land");

// 2. read it back the way the agent will
let o: ObjectionRead | undefined;
for (let i = 0; i < 15 && !o; i++) {
  o = (await hedera.readObjections(topicId, startSeq)).find((r) => r.seq === sent.seq && r.txId);
  if (!o) await sleep(2000);
}
if (!o) throw new Error(`seq ${sent.seq} not on the mirror node after 30 s`);
console.log(`2 read     payer ${o.payer} fee ${Number(o.feePaidTinybar) / 1e8} HBAR as "${o.ensName}"`);

// 3. admission
const refused = await admit(o);
console.log(`3 admit    ${refused ? `REFUSED: ${refused}` : "admitted"}`);
if (refused) process.exit(0);

// 4. evidence, then Claude
const evidence = await gatherEvidence(hedera, plan, d.saucerswapV1?.pairUsdxWhbar?.id ?? null);
evidence.accountFreeze = await readFreeze([attackerA, attackerB], usdx);
evidence.unavailable = evidence.unavailable.filter((u) => !u.startsWith("account freeze"));
console.log(`4 evidence freeze ${JSON.stringify(evidence.accountFreeze)}; unavailable ${JSON.stringify(evidence.unavailable)}`);
const judge = pickJudgeModel();
if (!judge) {
  console.log("5 judge    SKIPPED: no AI_GATEWAY_API_KEY or ANTHROPIC_API_KEY in .env");
  process.exit(0);
}
console.log(`5 judge    ${judge.label}`);
const j = await judgeObjection({ plan, objection: o, evidence }, judge.model);
console.log(`6 ruling   ${j.ruling.verdict.toUpperCase()}: ${j.ruling.reason}`);
console.log(`           change ${JSON.stringify(j.ruling.change)}`);
console.log(`           mustBeFrozen before ${JSON.stringify(plan.conditions.mustBeFrozen)} → after ${JSON.stringify(j.plan.conditions.mustBeFrozen)}`);
