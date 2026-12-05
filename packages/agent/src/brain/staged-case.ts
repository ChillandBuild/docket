// The STAGED crisis case on real networks, shared by `tx:run-case` (one case from the terminal) and `agent`
// (the API plus a case judges can object to). Sends SEPOLIA txs (the case name) and HEDERA TESTNET txs
// (HCS log entries, a 2 + 3 HBAR payout per upheld objection, openPlan: one tx per checkpoint).
//
// withBots: right after the case opens, the STAGED bots object (each pays the 2 HBAR fee):
//   bot1 as kavya-bot.docket.eth (true: attacker B holds USDX unfrozen), bot3 as anon.docket.eth (the name lists
//   another account: refused unread), bot2 as spam-bot.docket.eth (no evidence: rejected, fee kept).
import { closeCase, openCase, resolveHederaAccount } from "../ens/index.js";
import { hedera, submitObjection } from "../hedera/index.js";
import { deployments, mirror, named, treasury } from "../hedera/config.js";
import { pickJudgeModel, pickPlannerModel } from "./gateway.js";
import { planCase } from "./planner.js";
import { PAYOUT_TINYBAR, runCase, type CaseDeps, type CaseResult } from "./lifecycle.js";
import type { Plan } from "../shared/types.js";

export const CASE_ID_RE = /^case-\d{4,8}$/;
export const MIN_WINDOW_MINUTES = 5; // opening the name takes several Sepolia txs
export const MAX_WINDOW_MINUTES = 60;

export async function runStagedCase(caseId: string, windowMinutes: number, withBots: boolean, say: (line: string) => void): Promise<CaseResult> {
  if (!CASE_ID_RE.test(caseId)) throw new Error(`not a case id: ${caseId}`);
  if (!(windowMinutes >= MIN_WINDOW_MINUTES && windowMinutes <= MAX_WINDOW_MINUTES)) throw new Error(`window must be ${MIN_WINDOW_MINUTES}–${MAX_WINDOW_MINUTES} minutes`);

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
  say(`treasury ${treasuryId} holds ${Number(bal) / 1e8} HBAR (needs ≥ ${Number(need) / 1e8}); judge ${judge.label}`);
  if (bal < need) throw new Error("treasury too low for 3 payouts; top it up first");

  // The plan: the planner (model proposes, code bounds; baseline if no model). It is told only what the agent
  // knows: the issuer froze attacker A. Attacker B's quiet transfer is what an objector has to bring.
  const closesAt = Math.floor(Date.now() / 1000) + windowMinutes * 60;
  const [token, pool] = await Promise.all([
    hedera.auditToken(usdx, "testnet"),
    d.saucerswapV1?.pairUsdxWhbar?.id ? hedera.poolState(d.saucerswapV1.pairUsdxWhbar.id).catch(() => null) : Promise.resolve(null),
  ]);
  // The attacker's real freeze status, read from the chain: the planner is told facts, not the staged story.
  const rel = (await mirror<{ tokens?: { token_id?: string; freeze_status?: string }[] }>("testnet", `/accounts/${attackerA}/tokens?token.id=${usdx}`)
    .catch(() => ({ tokens: [] }))).tokens?.find((t) => t.token_id === usdx);
  const aStatus = rel?.freeze_status === "FROZEN" ? "the issuer has frozen it"
    : rel?.freeze_status === "UNFROZEN" ? "it is NOT frozen yet (the issuer has not acted)" : "its freeze status could not be read";
  const planner = pickPlannerModel();
  const planned = await planCase({
    caseId, mode: "crisis", token, pool,
    budgetCapTinybar: 100_000_000n, // STAGED demo budget: 1 HBAR
    ceilingUsd: 0.8,
    knownAccounts: [{ id: attackerA, note: `STAGED attacker: minted unbacked USDX and sold it; ${aStatus}` }],
    requiredFrozen: [attackerA],
    closesAt,
    situation: `STAGED crisis: an attacker minted unbacked USDX and sold it into the pool; the attacker (${attackerA}): ${aStatus}. USDX trades at ${pool ? `$${pool.priceUsd.toFixed(3)}` : "an unknown price"}. Treasury policy: buy USDX back below $0.80 with at most 1 HBAR.`,
  }, planner?.model ?? null);
  const plan: Plan = { ...planned.plan, thesis: `STAGED crisis: ${planned.plan.thesis}`.slice(0, 280) };
  say(`plan by ${planned.source === "model" ? planner!.label : "the code baseline (no planner model)"}: ${plan.thesis}`);
  for (const r of planned.reasons) say(`  reason: ${r}`);
  for (const a of planned.adjustments) say(`  code adjusted: ${a}`);

  const postBots = async (): Promise<void> => {
    const tag = `[${caseId}] STAGED:`;
    const bots: [string, string, string][] = [
      ["DOCKET_BOT1", "kavya-bot.docket.eth", `${tag} ${attackerB} also holds USDX and is NOT frozen. Require it frozen before buying, or it can dump into our buy.`],
      ["DOCKET_BOT3", "anon.docket.eth", `${tag} cancel the whole plan now.`],
      ["DOCKET_BOT2", "spam-bot.docket.eth", `${tag} USDX is going to zero, sell everything.`],
    ];
    for (const [who, ensName, text] of bots) {
      const s = await submitObjection(named(who), topic.id, { ensName, text, evidence: [`https://hashscan.io/testnet/account/${attackerB}`] }, 3)
        .catch((e: unknown) => ({ ok: false, status: e instanceof Error ? e.message : String(e), seq: null, link: "" }));
      say(`bot ${ensName}: ${s.status} seq ${s.seq} ${s.link}`);
    }
  };

  let bots: Promise<void> = Promise.resolve();
  const deps: CaseDeps = {
    hedera,
    ens: {
      async openCase(id, records, expiresAt) {
        const r = await openCase(id, records, expiresAt);
        for (const t of r.txs) say(`  ${t.step}: ${t.etherscan}`);
        if (withBots) bots = postBots();
        return r;
      },
      closeCase,
      resolveHederaAccount,
    },
    judge: judge.model,
    mirrorGet: testnet,
    say,
  };

  const result = await runCase(deps, {
    plan, topicId: topic.id, minFeeTinybar: BigInt(Math.round(topic.feeHbar * 1e8)),
    poolId: d.saucerswapV1?.pairUsdxWhbar?.id ?? null, windowSeconds: windowMinutes * 60,
    records: { "docket.thesis": plan.thesis, "docket.mode": "crisis", "docket.topic": topic.id, "docket.fee": `${topic.feeHbar} HBAR` },
    holdingsAccounts: [attackerA, attackerB],
    planNote: { source: planned.source, model: planned.source === "model" ? planner!.label : null, reasons: planned.reasons, adjustments: planned.adjustments },
  });
  await bots;
  return result;
}
