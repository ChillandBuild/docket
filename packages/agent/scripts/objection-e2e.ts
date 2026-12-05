// End-to-end test of a paid objection on the HIP-991 objection topic (PRD §5.1 step 4, "one true objection
// that gets paid" is never-cut). Sends real testnet transactions from the STAGED bots (≈ 3.1 HBAR each).
//
//   npm run tx:objection-e2e -w @docket/agent
//
// Cases, each checked through hedera.readObjections (what the agent will see), not through our own request:
//   1. paid:      bot1 posts the agreed JSON with a 3 HBAR cap → read back with payer bot1, fee 2 HBAR, not malformed
//   2. malformed: bot2 posts plain text → still pays the fee, read back as malformed (spam costs money too)
//   3. low cap:   bot3 caps the fee at 1 HBAR, below the 2 HBAR fee → the network refuses, nothing lands
//   4. exempt:    the agent posts with NO cap → 0 fee. Only when the topic lists the agent's key (the real
//                 topic from setup:accounts); on the check-4 topic it is skipped and says so.
// Runs against whatever topics.objections is in deployments/testnet.json, reading its fee and exempt keys
// from the mirror node. The trail goes to scripts/results/objection-e2e-<time>.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hedera, type ObjectionRead } from "../src/hedera/index.js";
import { agent, deployments, mirror, named } from "../src/hedera/config.js";
import { submitObjection, type SubmitResult } from "../src/hedera/objections.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const d = deployments();
const topicId = d.topics.objections?.id;
if (!topicId) throw new Error("no topics.objections in deployments/testnet.json (run setup:accounts)");

interface MirrorTopicInfo {
  custom_fees?: { fixed_fees?: { amount: number; collector_account_id: string; denominating_token_id: string | null }[] };
  fee_exempt_key_list?: { key: string }[];
}
const info = await mirror<MirrorTopicInfo>("testnet", `/topics/${topicId}`);
const hbarFee = (info.custom_fees?.fixed_fees ?? []).find((f) => f.denominating_token_id === null);
if (!hbarFee) throw new Error(`topic ${topicId} has no HBAR custom fee`);
const feeTinybar = String(hbarFee.amount);
const feeHbar = hbarFee.amount / 1e8;
const ag = agent();
const agentExempt = (info.fee_exempt_key_list ?? []).some((k) => k.key.toLowerCase() === ag.key.publicKey.toStringRaw().toLowerCase());
const isCheck4 = /check-4/.test((d.topics.objections as { status?: string }).status ?? "");

const bot1 = named("DOCKET_BOT1");
const bot2 = named("DOCKET_BOT2");
const bot3 = named("DOCKET_BOT3");
const runId = `e2e-${Date.now()}`;

console.log(`objection topic ${topicId}${isCheck4 ? " (check-4 topic, single-key collector)" : ""}: fee ${feeHbar} HBAR → ${hbarFee.collector_account_id}; agent exempt: ${agentExempt}`);
const last = await mirror<{ messages: { sequence_number: number }[] }>("testnet", `/topics/${topicId}/messages?order=desc&limit=1`);
const startSeq = last.messages[0]?.sequence_number ?? 0;
console.log(`last seq before the run: ${startSeq}\n`);

const sent: Record<string, SubmitResult> = {};
// 1. paid, the agreed body
sent.paid = await submitObjection(bot1, topicId, {
  ensName: "kavya-bot.docket.eth",
  text: `[${runId}] STAGED: 0.0.B still holds 2M USDX and is not frozen; require it frozen before buying.`,
  evidence: [`https://hashscan.io/testnet/account/${d.accounts.attackerB!.id}`],
}, feeHbar + 1);
console.log(`1 paid       ${sent.paid.status} seq ${sent.paid.seq} ${sent.paid.link}`);
// 2. malformed, plain text
sent.malformed = await submitObjection(bot2, topicId, `[${runId}] STAGED spam: buy now!!!`, feeHbar + 1);
console.log(`2 malformed  ${sent.malformed.status} seq ${sent.malformed.seq} ${sent.malformed.link}`);
// 3. cap below the fee
sent.lowCap = await submitObjection(bot3, topicId, { ensName: "anon.docket.eth", text: `[${runId}] low cap` }, feeHbar / 2);
console.log(`3 low cap    ${sent.lowCap.ok ? "NOT refused" : "refused"}: ${sent.lowCap.status} ${sent.lowCap.link}`);
// 4. fee-exempt agent, no cap
if (agentExempt) {
  sent.exempt = await submitObjection(ag, topicId, { ensName: "docket.eth", text: `[${runId}] agent note, no fee expected` }, null);
  console.log(`4 exempt     ${sent.exempt.status} seq ${sent.exempt.seq} ${sent.exempt.link}`);
} else {
  console.log(`4 exempt     SKIPPED: topic ${topicId} does not list the agent's key (expected on the check-4 topic)`);
}

// Read back the way the agent will, polling until the mirror node has every landed message.
const want = Object.values(sent).filter((s) => s.ok && s.seq !== null).map((s) => s.seq!);
let reads: ObjectionRead[] = [];
for (let i = 0; i < 15; i++) {
  reads = await hedera.readObjections(topicId, startSeq);
  if (want.every((q) => reads.some((r) => r.seq === q && r.txId))) break;
  await sleep(2000);
}
const bySeq = (s?: SubmitResult) => (s?.seq != null ? reads.find((r) => r.seq === s.seq) : undefined);
const r1 = bySeq(sent.paid);
const r2 = bySeq(sent.malformed);
const r4 = bySeq(sent.exempt);

const checks: Record<string, boolean | "skipped"> = {
  paidLanded: sent.paid.ok,
  paidPayerIsBot1: r1?.payer === bot1.id.toString(),
  paidFeeCharged: r1?.feePaidTinybar === feeTinybar,
  paidParsed: r1?.malformed === false && r1.ensName === "kavya-bot.docket.eth" && (r1.evidence?.length ?? 0) === 1,
  malformedLandedAndPaid: sent.malformed.ok && r2?.feePaidTinybar === feeTinybar,
  malformedFlagged: r2?.malformed === true,
  lowCapRefused: !sent.lowCap.ok,
  lowCapNothingLanded: !reads.some((r) => r.text.includes(`[${runId}] low cap`)),
  exemptPaidNothing: agentExempt ? sent.exempt?.ok === true && r4?.feePaidTinybar === "0" : "skipped",
};
const pass = Object.values(checks).every((v) => v === true || v === "skipped");
console.log("\nread back:");
for (const r of reads.filter((x) => x.text.includes(runId))) {
  console.log(`  seq ${r.seq} payer ${r.payer} fee ${Number(r.feePaidTinybar) / 1e8} HBAR malformed ${r.malformed} ensName "${r.ensName}"`);
}
console.log(`\nchecks: ${JSON.stringify(checks, null, 1)}`);

const dir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(dir, { recursive: true });
const file = `${dir}objection-e2e-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify({ runId, topicId, isCheck4, feeTinybar, collector: hbarFee.collector_account_id, agentExempt, sent, reads, checks, pass }, null, 2) + "\n");
console.log(`\n${pass ? "OBJECTION E2E PASS" : "OBJECTION E2E FAIL"}${isCheck4 ? " (on the check-4 topic: rerun after setup:accounts makes the real one)" : ""}  → ${file}`);
process.exit(pass ? 0 : 1);
