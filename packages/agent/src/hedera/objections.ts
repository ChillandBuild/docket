// Posting to the HIP-991 objection topic (PRD §5.1 step 4). The bots and the demo page's guest accounts use this;
// the agent reads with hedera.readObjections. Testnet only.
import { CustomFeeLimit, CustomFixedFee, Hbar, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { HASHSCAN, sdkClient, type Signer } from "./config.js";

export interface ObjectionBody {
  ensName: string;
  text: string;
  evidence?: string[];
}

export interface SubmitResult {
  ok: boolean;
  status: string;
  txId: string;
  seq: number | null;
  link: string;
}

/**
 * Submits `body` (JSON, or a raw string to test the malformed path) paid by `who`.
 * `maxFeeHbar` caps the topic's custom fee (HIP-991 `setCustomFeeLimits`); null sends no cap, which is only
 * safe for a fee-exempt key: a non-exempt payer with no cap is charged uncapped. Never throws for a network
 * refusal: returns ok false with the status, so a refusal can be shown to the user.
 */
export async function submitObjection(who: Signer, topicId: string, body: ObjectionBody | string, maxFeeHbar: number | null): Promise<SubmitResult> {
  const client = sdkClient(who);
  const tx = new TopicMessageSubmitTransaction()
    .setTopicId(topicId)
    .setMessage(typeof body === "string" ? body : JSON.stringify(body))
    // A message to a topic with custom fees costs ≈ 1.01 HBAR in network fees (CLAUDE.md error log).
    .setMaxTransactionFee(new Hbar(1.5));
  if (maxFeeHbar !== null) {
    tx.setCustomFeeLimits([new CustomFeeLimit({ accountId: who.id, fees: [new CustomFixedFee().setHbarAmount(new Hbar(maxFeeHbar))] })]);
  }
  let txId = "";
  try {
    const resp = await tx.execute(client);
    txId = resp.transactionId.toString();
    const receipt = await resp.getReceipt(client);
    return { ok: true, status: receipt.status.toString(), txId, seq: Number(receipt.topicSequenceNumber), link: `${HASHSCAN}/transaction/${txId}` };
  } catch (e) {
    const err = e as { status?: { toString(): string }; transactionId?: { toString(): string }; message?: string };
    txId ||= err.transactionId?.toString() ?? "";
    return { ok: false, status: err.status?.toString() ?? err.message ?? String(e), txId, seq: null, link: txId ? `${HASHSCAN}/transaction/${txId}` : "" };
  } finally {
    client.close();
  }
}
