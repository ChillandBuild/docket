// A0: create the demo's testnet accounts and topics. Sends real testnet transactions from the operator.
// Idempotent: anything already in deployments/testnet.json is skipped, so it can be re-run after a failure.
//
//   npm run setup:accounts -w @docket/agent
//
// Writes IDs to deployments/testnet.json (shared) and appends new private keys to the root .env (never committed,
// never read by Claude). Share the guest and bot keys with Prem out of band.
//
// The fee collector needs both people's PUBLIC keys (no private key is involved): set
//   FEE_COLLECTOR_PUBLIC_KEYS=<Solai's personal public key>,<Prem's public key>
// in .env. Without it, the collector and the real objection topic are skipped and the script says so.
import { appendFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  AccountCreateTransaction, CustomFixedFee, Hbar, KeyList, PrivateKey, PublicKey, TopicCreateTransaction,
} from "@hiero-ledger/sdk";
import { DEPLOYMENTS_PATH, agent, deployments, sdkClient, treasury, type Deployments } from "../src/hedera/config.js";

const ENV_PATH = fileURLToPath(new URL("../../../.env", import.meta.url));
const OBJECTION_FEE_HBAR = 2;

/** name → [env prefix, HBAR to fund, role]. Everything staged is labelled (PRD §9 rule 6). */
const ACCOUNTS: Record<string, [string, number, string]> = {
  agent: ["DOCKET_AGENT", 40, "agent: the only account that opens and cancels Docket plans; pays openPlan gas"],
  issuer: ["DOCKET_ISSUER", 10, "STAGED: USDX issuer (freeze, wipe, supply keys move here)"],
  attackerA: ["DOCKET_ATTACKER_A", 5, "STAGED: attacker 0.0.A (mints and sells)"],
  attackerB: ["DOCKET_ATTACKER_B", 5, "STAGED: attacker's second account 0.0.B"],
  bot1: ["DOCKET_BOT1", 8, "STAGED: objector bot (kavya-bot)"],
  bot2: ["DOCKET_BOT2", 8, "STAGED: objector bot (spam-bot)"],
  bot3: ["DOCKET_BOT3", 8, "STAGED: objector bot (anon, unlisted payer)"],
  guest1: ["DOCKET_GUEST1", 8, "guest account a judge objects with from the demo page"],
  guest2: ["DOCKET_GUEST2", 8, "guest account a judge objects with from the demo page"],
  guest3: ["DOCKET_GUEST3", 8, "guest account a judge objects with from the demo page"],
};

const d: Deployments & { feeCollector?: { id: string; threshold: string } } = deployments();
const save = () => writeFileSync(DEPLOYMENTS_PATH, JSON.stringify({ ...d, updated: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
const t = treasury();
const client = sdkClient(t);
const created: string[] = [];
const newKeys: Record<string, PrivateKey> = {};
/** The agent's public key: from this run if it was just created, else from .env. Never the treasury's by accident. */
function agentPublicKey(): PublicKey {
  if (newKeys.agent) return newKeys.agent.publicKey;
  if (!process.env.DOCKET_AGENT_KEY) throw new Error("agent account exists but DOCKET_AGENT_KEY is not in .env");
  return agent().key.publicKey;
}

try {
  // 1. Accounts. ECDSA with an EVM alias, so the JSON-RPC relay accepts their EVM transactions (the agent needs this).
  for (const [name, [prefix, hbar, role]] of Object.entries(ACCOUNTS)) {
    if (d.accounts[name]) {
      console.log(`skip ${name}: ${d.accounts[name]!.id}`);
      continue;
    }
    const key = PrivateKey.generateECDSA();
    const tx = await new AccountCreateTransaction()
      .setECDSAKeyWithAlias(key)
      .setInitialBalance(new Hbar(hbar))
      .setMaxAutomaticTokenAssociations(10) // USDX arrives without a separate associate step
      .setAccountMemo(`docket ${name}`)
      .execute(client);
    const id = (await tx.getReceipt(client)).accountId!.toString();
    const evm = `0x${key.publicKey.toEvmAddress()}`;
    appendFileSync(ENV_PATH, `\n# ${name}, added by setup-accounts ${new Date().toISOString()}\n${prefix}_ID=${id}\n${prefix}_KEY=${key.toStringRaw()}\n`);
    newKeys[name] = key;
    d.accounts[name] = { id, evm, role };
    save();
    created.push(name);
    console.log(`created ${name}: ${id} (${evm}), ${hbar} HBAR`);
  }

  // 2. The free log topic. Only the treasury can write to it, so the decision trail can't be spoofed.
  if (!d.topics.log) {
    const tx = await new TopicCreateTransaction()
      .setTopicMemo("docket decision log (every case, objection, ruling, payout and schedule)")
      .setSubmitKey(t.key.publicKey)
      .execute(client);
    const id = (await tx.getReceipt(client)).topicId!.toString();
    d.topics.log = { id };
    save();
    console.log(`created log topic: ${id}`);
  } else console.log(`skip log topic: ${d.topics.log.id}`);

  // 3. The fee collector: 2-of-2 of our two personal public keys. The agent's key is not in it (PRD §9 rule 3).
  const pubs = (process.env.FEE_COLLECTOR_PUBLIC_KEYS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!d.feeCollector) {
    if (pubs.length !== 2) {
      // Say what was found without printing any key: whether the variable is set, how many entries, which parse.
      const raw = process.env.FEE_COLLECTOR_PUBLIC_KEYS;
      const parses = pubs.map((p) => { try { PublicKey.fromString(p); return "ok"; } catch { return "not a public key"; } });
      console.log(`SKIP fee collector and objection topic: need exactly 2 keys in FEE_COLLECTOR_PUBLIC_KEYS=<Solai pub>,<Prem pub> (root .env). ` +
        `Found: ${raw === undefined ? "variable not set" : `${pubs.length} entr${pubs.length === 1 ? "y" : "ies"} [${parses.join(", ")}]`}`);
    } else {
      const agentPub = agentPublicKey().toStringRaw();
      const keys = pubs.map((p) => PublicKey.fromString(p));
      if (keys.some((k) => k.toStringRaw() === agentPub)) throw new Error("the agent's key must not be in the fee collector's key list");
      const tx = await new AccountCreateTransaction()
        .setKeyWithoutAlias(new KeyList(keys, 2))
        .setInitialBalance(new Hbar(1))
        .setAccountMemo("docket objection fee collector (2-of-2, agent can't spend)")
        .execute(client);
      const id = (await tx.getReceipt(client)).accountId!.toString();
      d.feeCollector = { id, threshold: "2-of-2" };
      save();
      console.log(`created fee collector: ${id} (2-of-2)`);
    }
  } else console.log(`skip fee collector: ${d.feeCollector.id}`);

  // 4. The real objection topic: HIP-991, 2 HBAR per message to the fee collector, the agent fee-exempt.
  const objectionsIsCheck4 = !d.topics.objections || d.topics.objections.id === "0.0.11725822";
  if (d.feeCollector && objectionsIsCheck4) {
    const agentAcct = d.accounts.agent;
    if (!agentAcct) throw new Error("no agent account");
    const fee = new CustomFixedFee().setHbarAmount(new Hbar(OBJECTION_FEE_HBAR)).setFeeCollectorAccountId(d.feeCollector.id);
    const tx = await new TopicCreateTransaction()
      .setTopicMemo("docket objections: 2 HBAR per message; JSON {ensName, text, evidence?}")
      .setFeeScheduleKey(t.key.publicKey)
      .setCustomFees([fee])
      .setFeeExemptKeys([agentPublicKey()])
      .setMaxTransactionFee(new Hbar(60)) // a topic with custom fees costs ~$2 to create (check 4)
      .execute(client);
    const id = (await tx.getReceipt(client)).topicId!.toString();
    d.topics.objections = { id, feeHbar: OBJECTION_FEE_HBAR };
    save();
    console.log(`created objection topic: ${id} (fee → ${d.feeCollector.id})`);
  }

  console.log(`\ndone. created: ${created.join(", ") || "no new accounts"}. IDs → deployments/testnet.json; keys → .env`);
} finally {
  client.close();
}
