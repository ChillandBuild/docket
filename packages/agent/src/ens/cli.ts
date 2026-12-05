// ENS module from the command line (B5). Sends SEPOLIA transactions; run through the npm scripts:
//   npm run tx:ens-open-case -w @docket/agent -- [case-NNNN] [minutes]   open a case (default 10 min)
//   npm run tx:ens-bots -w @docket/agent                                  kavya-bot, spam-bot, anon
//   npm run tx:ens-guests -w @docket/agent                                guest-1..3 → guest1..3 (page objections)
//   npm run ens:read -w @docket/agent -- <case-NNNN | name.docket.eth>    read only
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CASE_LABEL_RE, closeCase, openCase, readCase, registerObjector, resolveHederaAccount } from "./index.js";

type Deployments = { accounts: Record<string, { id: string }>; topics: { objections: { id: string; feeHbar: number } } };
const deployments: Deployments = JSON.parse(readFileSync(fileURLToPath(new URL("../../../../deployments/testnet.json", import.meta.url)), "utf8"));
const acct = (k: string) => {
  const a = deployments.accounts[k];
  if (!a) throw new Error(`deployments/testnet.json has no account ${k}`);
  return a.id;
};

const [cmd, arg1, arg2] = process.argv.slice(2);

async function main() {
  if (cmd === "open") {
    const caseId = arg1 ?? `case-${String(Math.floor(Date.now() / 1000)).slice(-4)}`;
    const minutes = Number(arg2 ?? 10);
    const expiresAt = Math.floor(Date.now() / 1000) + Math.round(minutes * 60);
    const topic = deployments.topics.objections;
    const opened = await openCase(caseId, {
      "docket.thesis": "STAGED crisis: buy back USDX below $0.80 once both attackers are frozen",
      "docket.mode": "crisis",
      "docket.topic": topic.id,
      "docket.fee": `${topic.feeHbar} HBAR`,
    }, expiresAt);
    for (const t of opened.txs) console.log(`${t.step}: ${t.etherscan}`);
    console.log(JSON.stringify(await readCase(caseId), null, 2));
  } else if (cmd === "bots") {
    // STAGED objector names. anon lists a different account than bot3 pays from, to show the refusal.
    for (const [label, key] of [["kavya-bot", "bot1"], ["spam-bot", "bot2"], ["anon", "frozenTestAccount"]] as const) {
      const r = await registerObjector(label, acct(key));
      for (const t of r.txs) console.log(`${t.step}: ${t.etherscan}`);
      console.log(`${r.name} → hedera.account ${await resolveHederaAccount(r.name)}`);
    }
  } else if (cmd === "guests") {
    // STAGED guest names the API signs page objections with: guest-N lists guestN, so "unlisted" (guest N
    // claiming guest-(N+1)) is refused. Fixed pairs, not registerGuest's first-free pick, so the API's mapping holds.
    for (const n of [1, 2, 3]) {
      const r = await registerObjector(`guest-${n}`, acct(`guest${n}`));
      for (const t of r.txs) console.log(`${t.step}: ${t.etherscan}`);
      console.log(`${r.name} → hedera.account ${await resolveHederaAccount(r.name)}`);
    }
  } else if (cmd === "read" && arg1) {
    if (CASE_LABEL_RE.test(arg1)) console.log(JSON.stringify({ ...(await readCase(arg1)), close: await closeCase(arg1) }, null, 2));
    else console.log(`${arg1} → hedera.account ${await resolveHederaAccount(arg1)}`);
  } else {
    console.log("usage: cli.ts open [case-NNNN] [minutes] | bots | guests | read <case-NNNN | name>");
    process.exitCode = 2;
  }
}

main().catch((e) => {
  console.error("error:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
