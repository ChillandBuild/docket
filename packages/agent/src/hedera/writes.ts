// Write side of the Hedera module: every function here sends a real testnet transaction.
import { Hbar, TopicMessageSubmitTransaction, TransferTransaction } from "@hiero-ledger/sdk";
import { decodeEventLog, zeroAddress, encodeAbiParameters, type Hex } from "viem";
import type { LogEntry, Plan } from "../shared/types.js";
import { docketAbi } from "./abi/Docket.js";
import { onchainCaseId } from "./caseId.js";
import { HASHSCAN, agent, deployments, evmWallet, mirror, publicClient, sdkClient, toEvm, treasury } from "./config.js";
import type { OpenPlanResult, TxResult } from "./types.js";

/** Measured on testnet: openPlan ≈ 2.52M gas the first time a token is seen (associate 0.71M + scheduleCall 1.41M +
 *  storage), ≈ 1.8M after. Hedera allows ONE scheduleCall per transaction (a second fails with
 *  NO_SCHEDULING_ALLOWED_AFTER_SCHEDULED_RECURSION, Dec 4), so openPlan books checkpoint 0 and each other checkpoint
 *  is booked by its own bookCheckpoint transaction. Hedera charges at least 80% of the limit, so keep limits close. */
export const OPEN_GAS = 3_500_000n;
export const BOOK_GAS = 2_000_000n;
export const CANCEL_GAS = 400_000n;
const MAX_MEMO_BYTES = 100;

export const isAccountId = (s: string) => /^0\.0\.\d+$/.test(s);

/** Plan (shared types) → the arguments of IDocket.openPlan. Pure, so it is unit-tested. */
export function toOpenPlanArgs(plan: Plan, revision: number, whbar: string) {
  const c = plan.conditions;
  const token = toEvm(c.token);
  const hbarIn = plan.tokenIn.toUpperCase() === "HBAR";
  const tokenIn = hbarIn ? zeroAddress : toEvm(plan.tokenIn);
  const route = encodeAbiParameters([{ type: "address[]" }], [[hbarIn ? (whbar as Hex) : tokenIn, token]]);
  return [
    onchainCaseId(plan.caseId, revision),
    {
      token,
      mustBeFrozen: c.mustBeFrozen.map(toEvm),
      maxTotalSupply: BigInt(c.maxTotalSupply),
      reserveToken: c.reserveToken ? toEvm(c.reserveToken) : zeroAddress,
      reserveAccount: c.reserveAccount ? toEvm(c.reserveAccount) : zeroAddress,
      minReserve: BigInt(c.minReserve),
      requiredKeys: BigInt(c.requiredKeys),
    },
    plan.checkpoints.map((cp) => ({ fireAt: BigInt(cp.fireAt), amountIn: BigInt(cp.amountIn), minAmountOut: BigInt(cp.minAmountOut) })),
    tokenIn,
    route,
  ] as const;
}

async function sendDocket(functionName: "openPlan" | "cancelPlan" | "bookCheckpoint", args: readonly unknown[], gas: bigint) {
  const pub = publicClient();
  const wallet = evmWallet(agent());
  const hash = await wallet.writeContract({
    address: deployments().docket.evm as Hex,
    abi: docketAbi,
    functionName,
    args: args as never,
    gas,
    type: "legacy",
    gasPrice: await pub.getGasPrice(),
  });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Docket.${functionName} reverted: ${HASHSCAN}/transaction/${hash}`);
  return { hash, receipt };
}

/** "0.0.x" → the account's real EVM address from the mirror node. For an account with an ECDSA alias this is the
 *  alias: HTS isFrozen given the long-zero form of an aliased account returns rc 15 INVALID_ACCOUNT_ID (testnet,
 *  Dec 4), which Docket counts as "not frozen". 0x input is returned as is. */
export async function accountEvm(idOrEvm: string): Promise<string> {
  if (idOrEvm.startsWith("0x")) return idOrEvm;
  const a = await mirror<{ evm_address: string | null }>("testnet", `/accounts/${idOrEvm}`);
  return a.evm_address ?? toEvm(idOrEvm);
}

/** Resolves every account in the plan's conditions to its real EVM address (tokens stay long-zero). */
export async function resolveAccounts(plan: Plan): Promise<Plan> {
  const c = plan.conditions;
  return {
    ...plan,
    conditions: {
      ...c,
      mustBeFrozen: await Promise.all(c.mustBeFrozen.map(accountEvm)),
      reserveAccount: c.reserveAccount ? await accountEvm(c.reserveAccount) : null,
    },
  };
}

export async function openPlan(plan: Plan, revision = 0): Promise<OpenPlanResult> {
  const args = toOpenPlanArgs(await resolveAccounts(plan), revision, deployments().saucerswapV1.whbar.evm);
  const onchain = args[0];
  const opened = await sendDocket("openPlan", args, OPEN_GAS);
  const result: OpenPlanResult = {
    caseId: plan.caseId, revision, onchainCaseId: onchain, txHash: opened.hash, scheduled: [], scheduleFailed: [],
    link: `${HASHSCAN}/transaction/${opened.hash}`,
  };
  const collect = (logs: typeof opened.receipt.logs) => {
    for (const l of logs) {
      try {
        const e = decodeEventLog({ abi: docketAbi, data: l.data, topics: l.topics });
        if (e.eventName === "PlanScheduled") {
          result.scheduled.push({ index: e.args.index, scheduleAddress: e.args.scheduleAddress, fireAt: Number(e.args.fireAt) });
        } else if (e.eventName === "CheckpointFailed" && e.args.code === 6) {
          result.scheduleFailed.push(e.args.index);
        }
      } catch {
        /* a log from another contract (HTS association) */
      }
    }
  };
  collect(opened.receipt.logs);
  // One scheduleCall per transaction on Hedera: book the other checkpoints one by one.
  for (let i = 1; i < plan.checkpoints.length; i++) {
    const booked = await sendDocket("bookCheckpoint", [onchain, i], BOOK_GAS);
    collect(booked.receipt.logs);
  }
  return result;
}

export async function cancelPlan(caseId: string, revision = 0): Promise<TxResult> {
  const { hash } = await sendDocket("cancelPlan", [onchainCaseId(caseId, revision)], CANCEL_GAS);
  return { txId: hash, link: `${HASHSCAN}/transaction/${hash}` };
}

/** HBAR from the treasury. PRD §9 rule 3 (pay only the account that paid, and only if its ENS name lists it)
 *  is the caller's check; this function refuses anything that isn't a plain account ID. */
export async function payout(accountId: string, tinybars: string, memo: string): Promise<TxResult> {
  if (!isAccountId(accountId)) throw new Error(`payout: not a Hedera account ID: ${accountId}`);
  const amount = BigInt(tinybars);
  if (amount <= 0n) throw new Error(`payout: amount must be positive: ${tinybars}`);
  if (Buffer.byteLength(memo) > MAX_MEMO_BYTES) throw new Error(`payout: memo over ${MAX_MEMO_BYTES} bytes`);
  const t = treasury();
  const client = sdkClient(t);
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(t.id, Hbar.fromTinybars((-amount).toString()))
      .addHbarTransfer(accountId, Hbar.fromTinybars(amount.toString()))
      .setTransactionMemo(memo)
      .execute(client);
    await tx.getReceipt(client);
    const txId = tx.transactionId.toString();
    return { txId, link: `${HASHSCAN}/transaction/${txId}` };
  } finally {
    client.close();
  }
}

/** One JSON message per entry on the free log topic (never the paid objection topic: ~1 HBAR per message there). */
export async function logToHcs(entry: LogEntry): Promise<TxResult & { seq: number }> {
  const topic = deployments().topics.log;
  if (!topic) throw new Error("logToHcs: no log topic in deployments/testnet.json yet (run setup:accounts)");
  const t = treasury();
  const client = sdkClient(t);
  try {
    const tx = await new TopicMessageSubmitTransaction()
      .setTopicId(topic.id)
      .setMessage(JSON.stringify(entry))
      .setMaxChunks(5)
      .execute(client);
    const receipt = await tx.getReceipt(client);
    const txId = tx.transactionId.toString();
    return { txId, link: `${HASHSCAN}/transaction/${txId}`, seq: Number(receipt.topicSequenceNumber) };
  } finally {
    client.close();
  }
}
