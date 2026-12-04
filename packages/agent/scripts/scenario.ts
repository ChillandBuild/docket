// A7: run one step of the STAGED crisis scenario (PRD §5.2) on Hedera testnet.
//
//   npm run tx:scenario -w @docket/agent -- <step> [<step> ...]
//   steps: stage-pool | attack | freeze-a | b-dumps | freeze-b-and-wipe | reset | status | all
//   "all" = attack freeze-a b-dumps freeze-b-and-wipe status (the hero's staged half, without the agent).
//
// Amounts: src/scenario/config.ts (SCENARIO_SCALE, SCENARIO_B_DUMP). Every step prints HashScan links and
// writes them to scripts/results/scenario-<time>.json (git-ignored).
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { trail } from "../src/scenario/chain.js";
import { scenarioAmounts } from "../src/scenario/config.js";
import { attack, bDumps, context, freezeA, freezeBAndWipe, reset, stagePool, status, type Ctx } from "../src/scenario/steps.js";

const STEPS: Record<string, (c: Ctx) => Promise<unknown>> = {
  "stage-pool": stagePool, attack, "freeze-a": freezeA, "b-dumps": bDumps, "freeze-b-and-wipe": freezeBAndWipe, reset, status,
};
const args = process.argv.slice(2).flatMap((s) => (s === "all" ? ["attack", "freeze-a", "b-dumps", "freeze-b-and-wipe", "status"] : [s]));
const bad = args.filter((s) => !STEPS[s]);
if (args.length === 0 || bad.length) {
  console.error(`usage: scenario <${Object.keys(STEPS).join("|")}|all> ...${bad.length ? `\nunknown: ${bad.join(", ")}` : ""}`);
  process.exit(2);
}

const a = scenarioAmounts();
console.log(`scale ${a.scale}: supply ${a.supply}, mint ${a.mint}, sell ${a.sell}, A→B ${a.moveToB}, B dumps ${a.bDump}, pool ${a.poolUsdx} (base units, 6 dp)`);
const ctx = context();
try {
  for (const s of args) {
    console.log(`\n== ${s}`);
    await STEPS[s]!(ctx);
  }
} finally {
  ctx.client.close();
  if (trail.length) {
    const dir = fileURLToPath(new URL("./results/", import.meta.url));
    mkdirSync(dir, { recursive: true });
    const file = `${dir}scenario-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(file, JSON.stringify({ steps: args, scale: a.scale, trail }, null, 2) + "\n");
    console.log(`\ntrail → ${file}`);
  }
}
