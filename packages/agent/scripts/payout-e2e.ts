// End-to-end test of the objection payout (PRD §5.2: an upheld objection is paid 2 + 3 HBAR: the fee back plus
// the reward; docs/DECISIONS.md "no change, no payout"). Sends ONE real testnet transfer from the operator.
//
//   npm run tx:payout-e2e -w @docket/agent -- [objectionTxId]
//
// Picks an objection read back through hedera.readObjections (default: the latest paid, well-formed one from bot1,
// kavya-bot, the STAGED true objector; never spam-bot or anon, whose objections the demo rejects or refuses), pays
// ITS PAYER (from the chain, never from the message) through hedera.payout, then checks on the mirror node that
// exactly that account received exactly the amount. Deciding WHETHER to pay (upheld, ENS lists the payer) is B's
// case lifecycle; this proves only the transfer. STAGED: the objectors are our bots.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hedera } from "../src/hedera/index.js";
import { deployments, mirror, treasury } from "../src/hedera/config.js";

const REWARD_TINYBAR = 3n * 100_000_000n;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const d = deployments();
const topicId = d.topics.objections?.id;
if (!topicId) throw new Error("no topics.objections in deployments/testnet.json");

const wanted = process.argv[2];
const all = await hedera.readObjections(topicId, 0);
const o = wanted
  ? all.find((r) => r.txId === wanted)
  : [...all].reverse().find((r) => !r.malformed && BigInt(r.feePaidTinybar) > 0n && r.payer === d.accounts.bot1?.id);
if (!o) throw new Error(wanted ? `objection ${wanted} not on topic ${topicId}` : `no paid, well-formed objection on ${topicId}`);
if (o.payer === treasury().id.toString()) throw new Error("the objection was paid by the operator: nothing to test");

const amount = BigInt(o.feePaidTinybar) + REWARD_TINYBAR;
const memo = `Docket payout: objection ${o.txId} (STAGED)`;
console.log(`objection seq ${o.seq} ${o.txId}: payer ${o.payer}, fee ${Number(o.feePaidTinybar) / 1e8} HBAR, as "${o.ensName}"`);
console.log(`paying ${Number(amount) / 1e8} HBAR (fee back + 3 reward) → ${o.payer}`);

const paid = await hedera.payout(o.payer, amount.toString(), memo);
console.log(`sent ${paid.link}`);

// Check on the mirror node: the operator → payer leg is exactly `amount`, and nobody else received HBAR
// except network fee accounts (0.0.3..0.0.99 nodes, 0.0.98 fee account, 0.0.800/0.0.801 staking/rewards).
type MirrorTx = { transactions: { result: string; memo_base64: string; transfers: { account: string; amount: number }[] }[] };
const mirrorId = paid.txId.replace("@", "-").replace(/\.(\d+)$/, "-$1");
let tx: MirrorTx["transactions"][number] | undefined;
for (let i = 0; i < 15 && !tx; i++) {
  try {
    tx = (await mirror<MirrorTx>("testnet", `/transactions/${mirrorId}`)).transactions[0];
  } catch {
    /* not indexed yet */
  }
  if (!tx) await sleep(2000);
}
if (!tx) throw new Error(`${paid.txId} not on the mirror node after 30 s`);
const isNetwork = (a: string) => { const n = Number(a.split(".")[2]); return n < 1000; };
const toPayer = tx.transfers.filter((t) => t.account === o.payer).reduce((s, t) => s + t.amount, 0);
const others = tx.transfers.filter((t) => t.amount > 0 && t.account !== o.payer && !isNetwork(t.account));
const memoOnChain = Buffer.from(tx.memo_base64, "base64").toString();
const checks = {
  success: tx.result === "SUCCESS",
  payerGotExactAmount: BigInt(toPayer) === amount,
  nobodyElsePaid: others.length === 0,
  memoNamesObjection: memoOnChain === memo,
};
const pass = Object.values(checks).every(Boolean);
console.log(`\n${pass ? "PASS" : "FAIL"} ${JSON.stringify(checks)}`);

const dir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(dir, { recursive: true });
const file = `${dir}payout-e2e-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify({ topicId, objection: o, amountTinybar: amount.toString(), memo, payout: paid, checks, pass }, null, 2));
console.log(`trail → ${file}`);
if (!pass) process.exit(1);
