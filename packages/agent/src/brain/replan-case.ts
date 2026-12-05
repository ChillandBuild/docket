// Crisis step 9, live (demo 2:20–2:45): after the issuer froze the last holder and wiped the attacker, re-plan
// the case so its buys can finally pass. Sends HEDERA TESTNET txs (cancelPlan + openPlan: one per checkpoint) and
// HCS log entries. No ENS, no model.
//
//   npm run tx:replan-case -w @docket/agent -- <case-NNNN>
//
// Reads the plan in force from the public HCS log (as the API does), reads USDX's supply live, and books the
// next revision with the supply cap tightened to today's supply and fresh checkpoint times (same amounts, same
// minimum outputs). replanCase refuses anything looser than the plan in force.
import { CaseStore } from "../api/store.js";
import { hedera } from "../hedera/index.js";
import { deployments, mirror } from "../hedera/config.js";
import { replanCase } from "./lifecycle.js";
import type { Plan } from "../shared/types.js";

const caseId = process.argv[2];
if (!caseId || !/^case-\d{4,8}$/.test(caseId)) throw new Error("usage: replan-case.ts <case-NNNN>");
const say = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
const d = deployments();
const logTopic = d.topics.log?.id;
if (!logTopic) throw new Error("deployments/testnet.json has no log topic");

const c = await new CaseStore(<T,>(p: string) => mirror<T>("testnet", p), logTopic, 0).get(caseId);
if (!c) throw new Error(`no ${caseId} on the HCS log`);
if (!c.plan || !c.schedule) throw new Error(`${caseId} has no logged plan or booking to re-plan (cases before Dec 6 lack them)`);
const inForce: Plan = { ...c.plan, conditions: c.schedule.conditions ?? c.finalConditions ?? c.plan.conditions };

const supply = (await hedera.auditToken(inForce.conditions.token, "testnet")).totalSupply;
const oldCap = BigInt(inForce.conditions.maxTotalSupply);
const cap = oldCap > 0n && oldCap < BigInt(supply) ? oldCap.toString() : supply; // only ever tighter
const start = Math.floor(Date.now() / 1000) + 120;
const next: Plan = {
  ...inForce,
  conditions: { ...inForce.conditions, maxTotalSupply: cap },
  checkpoints: inForce.checkpoints.map((k, i) => ({ ...k, fireAt: start + 60 * i })),
};
say(`${caseId}: revision ${c.schedule.revision} → ${c.schedule.revision + 1}; supply now ${supply}, cap ${inForce.conditions.maxTotalSupply} → ${cap}; must be frozen ${JSON.stringify(next.conditions.mustBeFrozen)}`);

const r = await replanCase({ hedera, say }, { old: inForce, next, fromRevision: c.schedule.revision });
if (r.refused) say(`REFUSED: ${r.refused}`);
for (const e of r.checkpoints) say(`  checkpoint ${e.index}: ${e.kind.toUpperCase()} ${e.codeName ?? ""} ${e.link}`);
say(`log topic ${logTopic} (${r.logFailures} entries failed to write)`);
process.exit(0);
