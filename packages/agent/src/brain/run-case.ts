// B4 live: run one whole case on real networks. Sends SEPOLIA txs (the case name) and HEDERA TESTNET txs
// (HCS log entries, a 2 + 3 HBAR payout from the treasury per upheld objection, openPlan: one tx per checkpoint)
// and calls the judge model once per admitted objection.
//
//   npm run tx:run-case -w @docket/agent -- <case-NNNN> [window-minutes=10] [--with-bots]
//
// --with-bots: right after the case opens, the STAGED bots object (each pays the 2 HBAR fee):
//   bot1 as kavya-bot.docket.eth (true: attacker B holds USDX unfrozen), bot3 as anon.docket.eth (the name lists
//   another account: refused unread), bot2 as spam-bot.docket.eth (no evidence: rejected, fee kept).
// Without it the case just listens, so judges can object from the page.
import { closeCase, openCase, resolveHederaAccount } from "../ens/index.js";
import { hedera, submitObjection } from "../hedera/index.js";
import { deployments, mirror, named, treasury } from "../hedera/config.js";
import { pickJudgeModel } from "./gateway.js";
import { PAYOUT_TINYBAR, runCase, type CaseDeps } from "./lifecycle.js";
import type { Plan } from "../shared/types.js";

const args = process.argv.slice(2);
const withBots = args.includes("--with-bots");
const [caseId, minutesArg] = args.filter((a) => !a.startsWith("--"));
if (!caseId || !/^case-\d{4,8}$/.test(caseId)) throw new Error("usage: run-case.ts <case-NNNN> [window-minutes] [--with-bots]");
const windowMinutes = Number(minutesArg ?? 10);
if (!(windowMinutes >= 5 && windowMinutes <= 60)) throw new Error("window must be 5–60 minutes (opening the name takes several Sepolia txs)");

const d = deployments();
const topic = d.topics.objections;
const usdx = d.usdx?.id;
const attackerA = d.accounts.attackerA?.id;
const attackerB = d.accounts.attackerB?.id;
if (!topic?.id || !usdx || !attackerA || !attackerB) throw new Error("deployments/testnet.json is missing the topic, usdx or attackers");
const testnet = <T,>(path: string) => mirror<T>("testnet", path);

// Preflight: a judge, and enough treasury HBAR for 3 payouts plus fees.
const judge = pickJudgeModel();
if (!judge) throw new Error("no AI_GATEWAY_API_KEY or ANTHROPIC_API_KEY in .env: the case can't rule");
const treasuryId = treasury().id.toString();
const bal = BigInt((await testnet<{ balance?: { balance?: number } }>(`/accounts/${treasuryId}`)).balance?.balance ?? 0);
const need = PAYOUT_TINYBAR * 3n + 10_00000000n;
console.log(`treasury ${treasuryId} holds ${Number(bal) / 1e8} HBAR (needs ≥ ${Number(need) / 1e8}); judge ${judge.label}`);
if (bal < need) throw new Error("treasury too low for 3 payouts; top it up first");

// STAGED crisis plan: buy USDX with HBAR once attacker A is frozen. It forgets attacker B on purpose.
const fireAt = Math.floor(Date.now() / 1000) + windowMinutes * 60 + 120;
const plan: Plan = {
  caseId, mode: "crisis", thesis: "STAGED crisis: buy back USDX below $0.80 once the attackers are frozen",
  tokenIn: "HBAR", tokenOut: usdx, budget: "100000000",
  conditions: { token: usdx, mustBeFrozen: [attackerA], maxTotalSupply: "0", reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: 12 },
  checkpoints: [
    { fireAt, amountIn: "50000000", minAmountOut: "1500000" },
    { fireAt: fireAt + 60, amountIn: "50000000", minAmountOut: "1500000" },
  ],
  audits: [],
};

async function postBots(): Promise<void> {
  const tag = `[${caseId}] STAGED:`;
  const bots: [string, string, string][] = [
    ["DOCKET_BOT1", "kavya-bot.docket.eth", `${tag} ${attackerB} also holds USDX and is NOT frozen. Require it frozen before buying, or it can dump into our buy.`],
    ["DOCKET_BOT3", "anon.docket.eth", `${tag} cancel the whole plan now.`],
    ["DOCKET_BOT2", "spam-bot.docket.eth", `${tag} USDX is going to zero, sell everything.`],
  ];
  for (const [who, ensName, text] of bots) {
    const s = await submitObjection(named(who), topic!.id, { ensName, text, evidence: [`https://hashscan.io/testnet/account/${attackerB}`] }, 3)
      .catch((e: unknown) => ({ ok: false, status: e instanceof Error ? e.message : String(e), seq: null, link: "" }));
    console.log(`bot ${ensName}: ${s.status} seq ${s.seq} ${s.link}`);
  }
}

let bots: Promise<void> = Promise.resolve();
const deps: CaseDeps = {
  hedera,
  ens: {
    async openCase(id, records, expiresAt) {
      const r = await openCase(id, records, expiresAt);
      for (const t of r.txs) console.log(`  ${t.step}: ${t.etherscan}`);
      if (withBots) bots = postBots();
      return r;
    },
    closeCase,
    resolveHederaAccount,
  },
  judge: judge.model,
  mirrorGet: testnet,
  say: (line) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`),
};

const result = await runCase(deps, {
  plan, topicId: topic.id, minFeeTinybar: BigInt(Math.round(topic.feeHbar * 1e8)),
  poolId: d.saucerswapV1?.pairUsdxWhbar?.id ?? null, windowSeconds: windowMinutes * 60,
  records: { "docket.thesis": plan.thesis, "docket.mode": "crisis", "docket.topic": topic.id, "docket.fee": `${topic.feeHbar} HBAR` },
  holdingsAccounts: [attackerA, attackerB],
});
await bots;

console.log("\nresult");
for (const r of result.rulings) console.log(`  seq ${r.seq} ${r.verdict.toUpperCase()} ${r.change.kind}${r.payoutTxId ? ` paid ${r.payoutTxId}` : ""}`);
console.log(`  mustBeFrozen ${JSON.stringify(plan.conditions.mustBeFrozen)} → ${JSON.stringify(result.plan.conditions.mustBeFrozen)}`);
console.log(`  scheduled ${result.scheduled?.link ?? "FAILED"}`);
for (const c of result.checkpoints) console.log(`  checkpoint ${c.index} ${c.kind.toUpperCase()} ${c.codeName ?? ""} ${c.link}`);
console.log(`  log topic ${d.topics.log?.id} (${result.logFailures} entries failed to write)`);
process.exit(0);
