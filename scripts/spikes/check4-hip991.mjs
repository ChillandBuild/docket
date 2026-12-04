// Gate Check 4: a paid HCS topic (HIP-991) charges a second account, on Hedera TESTNET.
// Ported from rw-checks/check2-paid-topic.mjs (SDK calls confirmed in @hiero-ledger/sdk 2.91.0 types).
// Changed for Docket: fee is 2 HBAR (IDEA.md), and it goes to a SEPARATE fee-collector account C,
// not to the treasury A (CLAUDE.md sponsor facts; IDEA.md step 3).
//
// PASS means all of:
//   - a message whose fee cap (1 HBAR) is below the fee (2 HBAR) is refused by the network,
//   - a message with a 3 HBAR cap succeeds,
//   - the mirror node shows exactly 2 HBAR paid by objector B to collector C for that message,
//   - the topic lists agent G's key as fee-exempt, and a message SIGNED by G with NO fee cap succeeds
//     with no fee assessed and nothing credited to C (TEAM_PLAN A2: the agent's key is fee-exempt).
// HIP-991 rules this relies on (raw HIP-991 text, checked 2026-12-04): exemption comes from a SIGNATURE
// by a listed key, not from being the payer; admin/submit/fee-schedule keys are NOT implicitly exempt,
// so G is a separate account and A (fee schedule key holder) is not on the list; max 10 exempt keys.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";
import {
  Client, PrivateKey, AccountId, Hbar,
  AccountCreateTransaction, TopicCreateTransaction, TopicMessageSubmitTransaction,
  CustomFixedFee, CustomFeeLimit, TopicInfoQuery,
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

  // 2b. Agent G: stands in for the Docket agent. Funded only for network fees, never for the 2 HBAR fee.
  const g = await newAccount(2.5); // > ~1.01 HBAR network fee, < network fee + 2 HBAR topic fee
  const clientG = Client.forTestnet().setOperator(g.id, g.key);
  console.log("agent G (fee-exempt):", g.id.toString());

  // 3. Topic owned by A that charges 2 HBAR per message, paid to C. Fee schedule key must be set now.
  const fee = new CustomFixedFee().setHbarAmount(new Hbar(FEE_HBAR)).setFeeCollectorAccountId(c.id);
  const topicTx = await new TopicCreateTransaction()
    .setTopicMemo("docket-check4 objections")
    .setFeeScheduleKey(aKey.publicKey)
    .setCustomFees([fee])
    .setFeeExemptKeys([g.key.publicKey])
    // A topic with custom fees costs about $2 to create (~40 testnet HBAR at Dec 4 rates), far above
    // the SDK's default fee cap, which failed with INSUFFICIENT_TX_FEE on the first run (Dec 4).
    .setMaxTransactionFee(new Hbar(60))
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

  // 6. Exempt path: G submits with NO fee cap. If exemption failed, the uncapped 2 HBAR fee would be charged.
  let exemptSub = null, exemptStatus;
  try {
    exemptSub = await new TopicMessageSubmitTransaction().setTopicId(topicId)
      .setMessage("agent G: ruling posted, no fee expected")
      // A message to a topic with custom fees costs ~1.01 HBAR in NETWORK fees (mirror, Dec 4), vs
      // ~0.0001 on a plain topic. G holds 2.5 HBAR: enough for that, not for it plus the 2 HBAR topic
      // fee, so the message only succeeds if G is truly exempt (the mirror check confirms no fee).
      .setMaxTransactionFee(new Hbar(1.5))
      .execute(clientG);
    exemptStatus = (await exemptSub.getReceipt(clientG)).status.toString();
  } catch (e) { exemptStatus = e.status?.toString() ?? e.message; }
  clientG.close();
  console.log("exempt message status:", exemptStatus);

  // 7. The topic itself must list G's key (read back from the network, not from our own request).
  const info = await new TopicInfoQuery().setTopicId(topicId).execute(clientA);
  const exemptListed = (info.feeExemptKeys ?? []).some((k) => k.toString() === g.key.publicKey.toString());

  // 8. Independent evidence from the mirror node.
  const tx = (await mirror(`/transactions/${mirrorTxId(sub.transactionId)}`)).transactions?.[0] ?? {};
  const fees = tx.assessed_custom_fees ?? [];
  const paid = fees.find((f) => f.collector_account_id === c.id.toString() && Number(f.amount) === FEE_TINYBAR
    && (f.effective_payer_account_ids ?? []).includes(b.id.toString()));
  const gTx = exemptSub
    ? (await mirror(`/transactions/${mirrorTxId(exemptSub.transactionId)}`)).transactions?.[0] ?? {} : {};
  const gFees = (gTx.assessed_custom_fees ?? []).filter((f) => f.collector_account_id === c.id.toString());
  const gCreditToC = (gTx.transfers ?? []).filter((t) => t.account === c.id.toString() && Number(t.amount) > 0);
  const exemptOk = gTx.result === "SUCCESS" && exemptListed && gFees.length === 0 && gCreditToC.length === 0;

  Object.assign(result, {
    treasuryA: aId.toString(), objectorB: b.id.toString(), collectorC: c.id.toString(),
    topic: topicId.toString(), topicCreateTx: topicTx.transactionId.toString(),
    lowCapResult: lowCap, paidTx: sub.transactionId.toString(), mirrorResult: tx.result,
    assessedCustomFees: fees,
    agentG: g.id.toString(), exemptKeyListed: exemptListed, exemptStatus,
    exemptTx: exemptSub?.transactionId.toString() ?? null, exemptMirrorResult: gTx.result ?? null,
    exemptAssessedFeesToC: gFees, exemptCreditsToC: gCreditToC, exemptPass: exemptOk,
    hashscanExemptTx: gTx.consensus_timestamp ? `https://hashscan.io/testnet/transaction/${gTx.consensus_timestamp}` : null,
    hashscanTopic: `https://hashscan.io/testnet/topic/${topicId.toString()}`,
    hashscanPaidTx: `https://hashscan.io/testnet/transaction/${tx.consensus_timestamp ?? ""}`,
    pass: Boolean(paid) && lowCap !== "NOT refused" && tx.result === "SUCCESS" && exemptOk,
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
