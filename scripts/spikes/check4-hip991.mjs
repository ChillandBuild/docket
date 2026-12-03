// Gate Check 4: a paid HCS topic (HIP-991) charges a second account, on Hedera TESTNET.
// Ported from rw-checks/check2-paid-topic.mjs (SDK calls confirmed in @hiero-ledger/sdk 2.91.0 types).
// Changed for Docket: fee is 2 HBAR (IDEA.md), and it goes to a SEPARATE fee-collector account C,
// not to the treasury A (CLAUDE.md sponsor facts; IDEA.md step 3).
//
// PASS means all of:
//   - a message whose fee cap (1 HBAR) is below the fee (2 HBAR) is refused by the network,
//   - a message with a 3 HBAR cap succeeds,
//   - the mirror node shows exactly 2 HBAR paid by objector B to collector C for that message.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";
import {
  Client, PrivateKey, AccountId, Hbar,
  AccountCreateTransaction, TopicCreateTransaction, TopicMessageSubmitTransaction,
  CustomFixedFee, CustomFeeLimit,
} from "@hiero-ledger/sdk";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
const FEE_HBAR = 2;
const FEE_TINYBAR = FEE_HBAR * 100_000_000;

const need = (k) => {
  const v = process.env[k];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${k} in .env (see env.example)`);
  return v;
};
const aId = AccountId.fromString(need("HEDERA_OPERATOR_ID")); // treasury, pays for setup
const aKey = PrivateKey.fromStringECDSA(need("HEDERA_OPERATOR_KEY"));
const clientA = Client.forTestnet().setOperator(aId, aKey);

const capOf = (hbar) => new CustomFixedFee().setHbarAmount(new Hbar(hbar));
const mirrorTxId = (txId) => { const [acct, ts] = txId.toString().split("@"); return `${acct}-${ts.replace(".", "-")}`; };

async function mirror(path, tries = 15) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(`${MIRROR}${path}`);
    if (r.ok) return r.json();
    await new Promise((s) => setTimeout(s, 2000)); // mirror lags consensus by a few seconds
  }
  throw new Error(`mirror node never returned ${path}`);
}

async function newAccount(hbar) {
  const key = PrivateKey.generateECDSA();
  const tx = await new AccountCreateTransaction()
    .setKeyWithoutAlias(key.publicKey).setInitialBalance(new Hbar(hbar)).execute(clientA);
  const receipt = await tx.getReceipt(clientA);
  return { id: receipt.accountId, key, txId: tx.transactionId.toString() };
}

const result = { check: "4-hip991-paid-topic", network: "testnet", startedAt: new Date().toISOString() };
let clientB;
try {
  // 1. Fee collector C. Its key is generated here and never saved, so the treasury can't spend
  //    from it. (Spike only: "provably unspendable" is still an open design question.)
  const c = await newAccount(0);
  console.log("fee collector C:", c.id.toString());

  // 2. Objector B, funded by A.
  const b = await newAccount(5);
  clientB = Client.forTestnet().setOperator(b.id, b.key);
  console.log("objector B:", b.id.toString());

  // 3. Topic owned by A that charges 2 HBAR per message, paid to C. Fee schedule key must be set now.
  const fee = new CustomFixedFee().setHbarAmount(new Hbar(FEE_HBAR)).setFeeCollectorAccountId(c.id);
  const topicTx = await new TopicCreateTransaction()
    .setTopicMemo("docket-check4 objections")
    .setFeeScheduleKey(aKey.publicKey)
    .setCustomFees([fee])
    .execute(clientA);
  const topicId = (await topicTx.getReceipt(clientA)).topicId;
  console.log("paid topic:", topicId.toString());

  // 4. Refusal path: B caps its fee at 1 HBAR, below the 2 HBAR fee, so the network must refuse.
  let lowCap;
  try {
    await (await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage("objection with too-low cap")
      .setCustomFeeLimits([new CustomFeeLimit({ accountId: b.id, fees: [capOf(1)] })])
      .execute(clientB)).getReceipt(clientB);
    lowCap = "NOT refused";
  } catch (e) { lowCap = e.status?.toString() ?? e.message; }
  console.log("low-cap message:", lowCap);

  // 5. Paying path: B allows up to 3 HBAR and submits.
  const sub = await new TopicMessageSubmitTransaction().setTopicId(topicId)
    .setMessage("objection: 400 HBAR moves pool 91 about 5%, split it")
    .setCustomFeeLimits([new CustomFeeLimit({ accountId: b.id, fees: [capOf(3)] })])
    .execute(clientB);
  const subReceipt = await sub.getReceipt(clientB);
  console.log("paid message status:", subReceipt.status.toString(), "tx:", sub.transactionId.toString());

  // 6. Independent evidence from the mirror node.
  const tx = (await mirror(`/transactions/${mirrorTxId(sub.transactionId)}`)).transactions?.[0] ?? {};
  const fees = tx.assessed_custom_fees ?? [];
  const paid = fees.find((f) => f.collector_account_id === c.id.toString() && Number(f.amount) === FEE_TINYBAR
    && (f.effective_payer_account_ids ?? []).includes(b.id.toString()));

  Object.assign(result, {
    treasuryA: aId.toString(), objectorB: b.id.toString(), collectorC: c.id.toString(),
    topic: topicId.toString(), topicCreateTx: topicTx.transactionId.toString(),
    lowCapResult: lowCap, paidTx: sub.transactionId.toString(), mirrorResult: tx.result,
    assessedCustomFees: fees,
    hashscanTopic: `https://hashscan.io/testnet/topic/${topicId.toString()}`,
    hashscanPaidTx: `https://hashscan.io/testnet/transaction/${tx.consensus_timestamp ?? ""}`,
    pass: Boolean(paid) && lowCap !== "NOT refused" && tx.result === "SUCCESS",
  });
} catch (e) {
  Object.assign(result, { pass: false, error: e.message ?? String(e) });
}
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}check4.json`, JSON.stringify(result, null, 2));
console.log(result.pass ? "CHECK 4 PASS" : "CHECK 4 FAIL", "→ scripts/spikes/results/check4.json");
if (result.error) console.log("error:", result.error);
clientB?.close();
clientA.close();
process.exit(result.pass ? 0 : 1);
