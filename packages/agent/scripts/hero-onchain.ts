// On-chain rehearsal of the crisis hero (PRD §5.2 steps 1, 2, 7–10) without the brain: the STAGED scenario
// steps drive the market, and the real Docket contract (through the Hedera module) refuses, then passes.
//
//   npm run tx:hero-onchain -w @docket/agent
//
//   1. attack, freeze-a                       (A frozen, B holds 2 and is not)
//   2. openPlan rev 0: A and B must be frozen; checkpoint 1 at +60 s, checkpoint 2 at +15 min
//   3. checkpoint 1 fires → CheckpointFailed(NOT_FROZEN) on HashScan, nothing bought
//   4. b-dumps, freeze-b-and-wipe
//   5. cancelPlan rev 0 (checkpoint 2's schedule deleted), openPlan rev 1: A and B frozen, supply ≤ post-wipe
//      supply, freeze+wipe keys present, two checkpoints with the $0.80 ceiling as the minimum output
//   6. both checkpoints pass and buy USDX; reset
// PASS = rev 0 checkpoint 1 failed with code 1, rev 0 cancelled, rev 1 checkpoints 0 and 1 passed.
// Every step goes to the HCS log topic. The trail goes to scripts/results/hero-onchain-<time>.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hedera } from "../src/hedera/index.js";
import { deployments, mirror } from "../src/hedera/config.js";
import { hbarUsdFromRate } from "../src/hedera/reads.js";
import type { CheckpointEvent } from "../src/hedera/types.js";
import type { LogKind, Plan } from "../src/shared/types.js";
import { setStep, totalSupply, trail } from "../src/scenario/chain.js";
import { USDX_DECIMALS } from "../src/scenario/config.js";
import { attack, bDumps, context, freezeA, freezeBAndWipe, price, reset, status } from "../src/scenario/steps.js";

const CEILING_USD = 0.8; // PRD §5.2 step 3: never pay more than $0.80 per USDX
const CP_HBAR = 50_000_000n; // 0.5 HBAR per checkpoint (demo scale)
const REQUIRED_KEYS = 4 | 8; // freeze + wipe: a fix is still possible
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);

const d = deployments();
const ctx = context();
const caseId = `hero-${Date.now()}`;
const A = ctx.attackerA.id.toString();
const B = ctx.attackerB.id.toString();
const results: Record<string, unknown> = { caseId, startedAt: new Date().toISOString() };

async function log(kind: LogKind, data: unknown) {
  const r = await hedera.logToHcs({ kind, caseId, at: new Date().toISOString(), data });
  console.log(`  HCS ${kind} seq ${r.seq}`);
}

/** Minimum output for `tinybars` at the ceiling: anything priced above $0.80 per USDX reverts the swap. */
async function minOutAtCeiling(tinybars: bigint) {
  const hbarUsd = hbarUsdFromRate(await mirror("testnet", "/network/exchangerate"));
  return BigInt(Math.floor((Number(tinybars) / 1e8) * hbarUsd / CEILING_USD * 10 ** USDX_DECIMALS));
}

async function plan(revision: number, conditions: Plan["conditions"], fireIn: number[]): Promise<Plan> {
  const minOut = (await minOutAtCeiling(CP_HBAR)).toString();
  return {
    caseId, mode: "crisis", thesis: `STAGED crisis rehearsal, revision ${revision}`, tokenIn: "HBAR", tokenOut: d.usdx.id,
    budget: (CP_HBAR * BigInt(fireIn.length)).toString(), conditions,
    checkpoints: fireIn.map((s) => ({ fireAt: now() + s, amountIn: CP_HBAR.toString(), minAmountOut: minOut })),
    audits: [],
  };
}

/** Polls checkpointEvents until `match` finds an event, or gives up `graceS` seconds after `fireAt`. */
async function waitFor(what: string, fireAt: number, match: (e: CheckpointEvent) => boolean, graceS = 120) {
  process.stdout.write(`  waiting for ${what} (fires ~${new Date(fireAt * 1000).toISOString().slice(11, 19)} UTC)`);
  while (now() < fireAt + graceS) {
    await sleep(5000);
    const e = (await hedera.checkpointEvents(caseId)).find(match);
    if (e) {
      console.log(`\n  ${what}: ${e.kind}${e.kind === "failed" ? ` code ${e.code} ${e.codeName}` : ""} ${e.link}`);
      return e;
    }
    process.stdout.write(".");
  }
  console.log(`\n  ${what}: nothing after ${graceS} s`);
  return undefined;
}

let pass = false;
try {
  console.log(`case ${caseId}`);
  // 1. The attack and the first freeze.
  console.log("\n== attack + freeze-a");
  await attack(ctx);
  await freezeA(ctx);

  // 2. Rev 0: the plan made before the true objection was known. A and B must be frozen.
  setStep("open rev 0");
  console.log("\n== openPlan rev 0 (A and B must be frozen)");
  const p0 = await plan(0, {
    token: d.usdx.id, mustBeFrozen: [A, B], maxTotalSupply: "0", reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: REQUIRED_KEYS,
  }, [60, 900]);
  const o0 = await hedera.openPlan(p0, 0);
  console.log(`  opened rev 0: ${o0.link}  scheduled ${JSON.stringify(o0.scheduled)}`);
  trail.push({ step: "open rev 0", what: "openPlan rev 0", link: o0.link });
  await log("PLAN_SCHEDULED", o0);

  // 3. Checkpoint 1 fires and is refused: 0.0.B is not frozen.
  const f0 = await waitFor("rev 0 checkpoint 0", o0.scheduled[0]!.fireAt, (e) => e.revision === 0 && e.index === 0 && (e.kind === "failed" || e.kind === "passed"));
  results.rev0cp0 = f0;
  if (f0) await log("CHECKPOINT", f0);

  // 4. B dumps; the issuer freezes B and wipes both.
  console.log("\n== b-dumps + freeze-b-and-wipe");
  await bDumps(ctx);
  await freezeBAndWipe(ctx);
  await sleep(4000); // let the mirror node catch up with the refreeze before the next plan reads state
  const supplyAfterWipe = await totalSupply(d.usdx.id);
  console.log(`  supply after wipe: ${Number(supplyAfterWipe) / 10 ** USDX_DECIMALS} USDX`);
  await price("before re-plan");

  // 5. Cancel what is left of rev 0, re-plan as rev 1.
  setStep("cancel rev 0");
  console.log("\n== cancelPlan rev 0, openPlan rev 1");
  const c0 = await hedera.cancelPlan(caseId, 0);
  console.log(`  cancelled rev 0: ${c0.link}`);
  trail.push({ step: "cancel rev 0", what: "cancelPlan rev 0", link: c0.link });
  setStep("open rev 1");
  const p1 = await plan(1, {
    token: d.usdx.id, mustBeFrozen: [A, B], maxTotalSupply: supplyAfterWipe.toString(), reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: REQUIRED_KEYS,
  }, [45, 75]);
  const o1 = await hedera.openPlan(p1, 1);
  console.log(`  opened rev 1: ${o1.link}  scheduled ${JSON.stringify(o1.scheduled)}  minOut ${p1.checkpoints[0]!.minAmountOut}`);
  trail.push({ step: "open rev 1", what: "openPlan rev 1", link: o1.link });
  await log("PLAN_SCHEDULED", { ...o1, cancelledRevision0: c0 });

  // 6. Both checkpoints pass.
  const outs: (CheckpointEvent | undefined)[] = [];
  for (const s of o1.scheduled) {
    const e = await waitFor(`rev 1 checkpoint ${s.index}`, s.fireAt, (x) => x.revision === 1 && x.index === s.index && (x.kind === "failed" || x.kind === "passed"));
    outs.push(e);
    if (e) await log("CHECKPOINT", e);
  }
  results.rev1 = outs;
  await price("after the buys");

  const events = await hedera.checkpointEvents(caseId);
  results.events = events;
  const cancelled = events.some((e) => e.revision === 0 && e.kind === "cancelled");
  const neverFired = !events.some((e) => e.revision === 0 && e.index === 1 && (e.kind === "passed" || e.kind === "failed"));
  pass = f0?.kind === "failed" && f0.code === 1 && cancelled && neverFired && outs.length === 2 && outs.every((e) => e?.kind === "passed");
  results.checks = { rev0cp0RefusedNotFrozen: f0?.kind === "failed" && f0.code === 1, rev0Cancelled: cancelled, rev0cp1NeverFired: neverFired, rev1AllPassed: outs.every((e) => e?.kind === "passed") };
  console.log(`\nchecks: ${JSON.stringify(results.checks)}`);
} finally {
  // 7. Back to the start for the next run (also after a failure).
  console.log("\n== reset");
  try {
    await reset(ctx);
    await sleep(5000);
    results.statusAfterReset = await status(ctx);
  } finally {
    ctx.client.close();
    const dir = fileURLToPath(new URL("./results/", import.meta.url));
    mkdirSync(dir, { recursive: true });
    const file = `${dir}hero-onchain-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(file, JSON.stringify({ ...results, pass, trail }, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
    console.log(`\n${pass ? "HERO ON-CHAIN PASS" : "HERO ON-CHAIN FAIL"}  → ${file}`);
  }
}
process.exit(pass ? 0 : 1);
