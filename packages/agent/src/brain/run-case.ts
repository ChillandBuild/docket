// B4 live: run one whole STAGED case on real networks from the terminal (see staged-case.ts for what it sends).
//
//   npm run tx:run-case -w @docket/agent -- <case-NNNN> [window-minutes=10] [--with-bots]
//
// Without --with-bots the case just listens, so judges can object from the page.
import { deployments } from "../hedera/config.js";
import { runStagedCase } from "./staged-case.js";

const args = process.argv.slice(2);
const [caseId, minutesArg] = args.filter((a) => !a.startsWith("--"));
if (!caseId) throw new Error("usage: run-case.ts <case-NNNN> [window-minutes] [--with-bots]");

const result = await runStagedCase(caseId, Number(minutesArg ?? 10), args.includes("--with-bots"),
  (line) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`));

console.log("\nresult");
for (const r of result.rulings) console.log(`  seq ${r.seq} ${r.verdict.toUpperCase()} ${r.change.kind}${r.payoutTxId ? ` paid ${r.payoutTxId}` : ""}`);
console.log(`  mustBeFrozen → ${JSON.stringify(result.plan.conditions.mustBeFrozen)}`);
console.log(`  scheduled ${result.scheduled?.link ?? "FAILED"}`);
for (const c of result.checkpoints) console.log(`  checkpoint ${c.index} ${c.kind.toUpperCase()} ${c.codeName ?? ""} ${c.link}`);
console.log(`  log topic ${deployments().topics.log?.id} (${result.logFailures} entries failed to write)`);
process.exit(0);
