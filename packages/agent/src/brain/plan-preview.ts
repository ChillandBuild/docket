// Preview the planner on live testnet reads. Sends NO transactions and opens no case.
//
//   npm run plan:preview -w @docket/agent -- [--no-model]
//
// With AI_GATEWAY_API_KEY set (and no --no-model) it calls the planner model once (about $0.03); otherwise it
// shows the code-written baseline. Prints the plan exactly as a case would book it, with reasons and adjustments.
import { hedera } from "../hedera/index.js";
import { deployments, mirror } from "../hedera/config.js";
import { pickPlannerModel } from "./gateway.js";
import { planCase } from "./planner.js";

const noModel = process.argv.includes("--no-model");
const d = deployments();
const usdx = d.usdx?.id;
const attackerA = d.accounts.attackerA?.id;
if (!usdx || !attackerA) throw new Error("deployments/testnet.json is missing usdx or attackerA");
const pairId = d.saucerswapV1?.pairUsdxWhbar?.id;

const [token, pool] = await Promise.all([
  hedera.auditToken(usdx, "testnet"),
  pairId ? hedera.poolState(pairId).catch(() => null) : Promise.resolve(null),
]);
// The attacker's real freeze status, read from the chain: the planner is told facts, not the staged story.
const rel = (await mirror<{ tokens?: { token_id?: string; freeze_status?: string }[] }>("testnet", `/accounts/${attackerA}/tokens?token.id=${usdx}`)
  .catch(() => ({ tokens: [] }))).tokens?.find((t) => t.token_id === usdx);
const aStatus = rel?.freeze_status === "FROZEN" ? "the issuer has frozen it"
  : rel?.freeze_status === "UNFROZEN" ? "it is NOT frozen yet (the issuer has not acted)" : "its freeze status could not be read";
const planner = noModel ? null : pickPlannerModel();
const r = await planCase({
  caseId: "case-9999", mode: "crisis", token, pool,
  budgetCapTinybar: 100_000_000n, ceilingUsd: 0.8,
  knownAccounts: [{ id: attackerA, note: `STAGED attacker: minted unbacked USDX and sold it; ${aStatus}` }],
  requiredFrozen: [attackerA],
  closesAt: Math.floor(Date.now() / 1000) + 600,
  situation: `STAGED crisis: an attacker minted unbacked USDX and sold it into the pool; the attacker (${attackerA}): ${aStatus}. USDX trades at ${pool ? `$${pool.priceUsd.toFixed(3)}` : "an unknown price"}. Treasury policy: buy USDX back below $0.80 with at most 1 HBAR.`,
}, planner?.model ?? null);

console.log(`source: ${r.source === "model" ? planner!.label : "code baseline"}`);
console.log(`pool: ${pool ? `USDX $${pool.priceUsd.toFixed(3)} (HBAR $${pool.hbarUsd})` : "unreadable"}; supply ${token.totalSupply}`);
console.log(JSON.stringify(r.plan, (k, v) => (k === "audits" ? undefined : v), 2));
for (const x of r.reasons) console.log(`reason: ${x}`);
for (const x of r.adjustments) console.log(`code adjusted: ${x}`);
process.exit(0);
