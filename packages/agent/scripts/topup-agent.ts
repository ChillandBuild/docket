// A10: move HBAR from the operator (treasury) to the agent, which pays openPlan + bookCheckpoint gas. Testnet only.
//   npm run tx:topup-agent -w @docket/agent -- [hbar=40]
// Refuses if the operator would drop below its health "fail" floor.
import { Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { HASHSCAN, agent, mirror, sdkClient, treasury } from "../src/hedera/config.js";
import { FLOORS } from "../src/hedera/health.js";

const amount = Number(process.argv[2] ?? 40);
if (!(amount > 0 && amount <= 200)) throw new Error(`amount must be in (0, 200] HBAR: ${process.argv[2]}`);

const op = treasury();
const ag = agent();
if (op.id.toString() === ag.id.toString()) throw new Error("DOCKET_AGENT_ID is not set: the agent is the operator");
const bal = async (id: string) => (await mirror<{ balance: { balance: number } }>("testnet", `/accounts/${id}`)).balance.balance / 1e8;

const opBefore = await bal(op.id.toString());
if (opBefore - amount < FLOORS.operator!.fail) throw new Error(`operator has ${opBefore} HBAR; sending ${amount} leaves it below ${FLOORS.operator!.fail}`);
const agBefore = await bal(ag.id.toString());

const client = sdkClient(op);
try {
  const resp = await new TransferTransaction()
    .addHbarTransfer(op.id, new Hbar(-amount))
    .addHbarTransfer(ag.id, new Hbar(amount))
    .setTransactionMemo("Docket: agent gas top-up")
    .execute(client);
  const r = await resp.getReceipt(client);
  console.log(`${r.status}: ${amount} HBAR ${op.id} → agent ${ag.id}  ${HASHSCAN}/transaction/${resp.transactionId}`);
  console.log(`agent ${agBefore.toFixed(2)} → ~${(agBefore + amount).toFixed(2)} HBAR, operator ${opBefore.toFixed(2)} → ~${(opBefore - amount).toFixed(2)} HBAR`);
} finally {
  client.close();
}
