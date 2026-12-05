// A10: move HBAR from the operator (treasury) to one of our accounts in deployments/testnet.json. Testnet only.
//   npm run tx:topup -w @docket/agent -- <account=agent> [hbar=40]     e.g.  -- bot1 6
//   npm run tx:topup-agent -w @docket/agent -- [hbar=40]               (the agent, as before)
// Only accounts named in deployments/testnet.json and in health's FLOORS can receive (agent, bots, guests,
// attackers, issuer...). Refuses if the operator would drop below its health "fail" floor.
import { Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { HASHSCAN, deployments, mirror, sdkClient, treasury } from "../src/hedera/config.js";
import { FLOORS } from "../src/hedera/health.js";

const args = process.argv.slice(2);
const name = args[0] && Number.isNaN(Number(args[0])) ? args.shift()! : "agent";
const amount = Number(args[0] ?? 40);
if (!(amount > 0 && amount <= 200)) throw new Error(`amount must be in (0, 200] HBAR: ${args[0]}`);

const d = deployments();
const to = d.accounts[name]?.id;
if (!to || name === "operator") throw new Error(`unknown account "${name}"; one of: ${Object.keys(d.accounts).join(", ")}`);

const op = treasury();
if (op.id.toString() === to) throw new Error(`${name} is the operator`);
const bal = async (id: string) => (await mirror<{ balance: { balance: number } }>("testnet", `/accounts/${id}`)).balance.balance / 1e8;

const opBefore = await bal(op.id.toString());
if (opBefore - amount < FLOORS.operator!.fail) throw new Error(`operator has ${opBefore} HBAR; sending ${amount} leaves it below ${FLOORS.operator!.fail}`);
const toBefore = await bal(to);

const client = sdkClient(op);
try {
  const resp = await new TransferTransaction()
    .addHbarTransfer(op.id, new Hbar(-amount))
    .addHbarTransfer(to, new Hbar(amount))
    .setTransactionMemo(`Docket: ${name} top-up${name === "agent" ? "" : " (STAGED account)"}`)
    .execute(client);
  const r = await resp.getReceipt(client);
  console.log(`${r.status}: ${amount} HBAR ${op.id} → ${name} ${to}  ${HASHSCAN}/transaction/${resp.transactionId}`);
  console.log(`${name} ${toBefore.toFixed(2)} → ~${(toBefore + amount).toFixed(2)} HBAR, operator ${opBefore.toFixed(2)} → ~${(opBefore - amount).toFixed(2)} HBAR`);
} finally {
  client.close();
}
