// The Hedera module end to end on testnet: open a one-checkpoint plan through hedera.openPlan, wait for Hedera to
// fire it, read it back with hedera.checkpointEvents, and log both steps to the HCS log topic.
//   npm run tx:module-e2e -w @docket/agent
// PASS = the checkpoint passed (USDX bought with a minimum output) and both log entries landed.
import { parseAbi, type Hex } from "viem";
import { hedera } from "../src/hedera/index.js";
import { deployments, publicClient } from "../src/hedera/config.js";
import type { Plan } from "../src/shared/types.js";

const d = deployments();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const AMOUNT_IN = 50_000_000n; // 0.5 HBAR
const frozen = d.accounts.frozenTestAccount?.id;
if (!frozen) throw new Error("no frozenTestAccount in deployments/testnet.json");

const pub = publicClient();
const [, quote] = await pub.readContract({
  address: d.saucerswapV1.router.evm as Hex,
  abi: parseAbi(["function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)"]),
  functionName: "getAmountsOut",
  args: [AMOUNT_IN, [d.saucerswapV1.whbar.evm as Hex, d.usdx.evm as Hex]],
});
const supply = (await hedera.auditToken(d.usdx.id, "testnet")).totalSupply;

const caseId = `e2e-${Date.now()}`;
const plan: Plan = {
  caseId, mode: "everyday", thesis: "module end-to-end test", tokenIn: "HBAR", tokenOut: d.usdx.id, budget: AMOUNT_IN.toString(),
  conditions: { token: d.usdx.id, mustBeFrozen: [frozen], maxTotalSupply: supply, reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: 4 | 8 | 16 },
  checkpoints: [{ fireAt: Math.floor(Date.now() / 1000) + 45, amountIn: AMOUNT_IN.toString(), minAmountOut: ((quote! * 98n) / 100n).toString() }],
  audits: [],
};

const opened = await hedera.openPlan(plan);
console.log("opened:", opened.link, JSON.stringify(opened.scheduled));
const log1 = await hedera.logToHcs({ kind: "PLAN_SCHEDULED", caseId, at: new Date().toISOString(), data: opened });
console.log("logged PLAN_SCHEDULED seq", log1.seq);

const fireAt = opened.scheduled[0]?.fireAt ?? 0;
let outcome;
while (!outcome && Date.now() < (fireAt + 90) * 1000) {
  await sleep(5000);
  outcome = (await hedera.checkpointEvents(caseId)).find((e) => e.kind === "passed" || e.kind === "failed");
  process.stdout.write(".");
}
console.log("\noutcome:", JSON.stringify(outcome));
if (outcome) {
  const log2 = await hedera.logToHcs({ kind: "CHECKPOINT", caseId, at: new Date().toISOString(), data: outcome });
  console.log("logged CHECKPOINT seq", log2.seq, log2.link);
}
const pass = outcome?.kind === "passed";
console.log(pass ? "MODULE E2E PASS" : "MODULE E2E FAIL");
process.exit(pass ? 0 : 1);
