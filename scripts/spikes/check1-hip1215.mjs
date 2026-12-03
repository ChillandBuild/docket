// Gate Check 1 runner: deploy Check1.sol to Hedera TESTNET, arm it, and wait for Hedera itself
// to fire the scheduled ping(). Needs `npm run build:check1` (Foundry) first.
//
// PASS means all of:
//   - arm() emitted Armed (scheduleCall returned 22 and a schedule address),
//   - a Fired event appears later WITHOUT us sending any transaction to ping(),
//   - Fired's caller is not our wallet, and it ran at or after the booked second minus the 3 s margin.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { PrivateKey } from "@hiero-ledger/sdk";
import {
  createPublicClient, createWalletClient, http, defineChain, parseEther, decodeEventLog,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const RPC = "https://testnet.hashio.io/api";
const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
const DELAY_SECONDS = Number(process.env.CHECK1_DELAY_SECONDS ?? 60); // TEAM_PLAN A1: 60 s ahead
const FUND_HBAR = "5"; // the contract pays for its own scheduled run
const ARTIFACT = fileURLToPath(new URL("./check1/out/Check1.sol/Check1.json", import.meta.url));

const hederaTestnet = defineChain({
  id: 296, name: "Hedera Testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});

const need = (k) => {
  const v = process.env[k];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${k} in .env (see env.example)`);
  return v;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function mirror(path) {
  const r = await fetch(`${MIRROR}${path}`);
  if (!r.ok) throw new Error(`mirror ${r.status} for ${path}`);
  return r.json();
}

const result = { check: "1-hip1215-self-scheduled-call", network: "testnet", startedAt: new Date().toISOString() };
try {
  if (!existsSync(ARTIFACT)) throw new Error("No compiled contract. Run: npm run build:check1 (needs Foundry)");
  const { abi, bytecode } = JSON.parse(readFileSync(ARTIFACT, "utf8"));

  // Same ECDSA key as the SDK uses; viem needs the raw 32-byte hex form.
  const raw = PrivateKey.fromStringECDSA(need("HEDERA_OPERATOR_KEY")).toStringRaw();
  const account = privateKeyToAccount(`0x${raw}`);
  const pub = createPublicClient({ chain: hederaTestnet, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: hederaTestnet, transport: http(RPC) });
  const gasPrice = await pub.getGasPrice();
  const legacy = { type: "legacy", gasPrice }; // Hedera's template deploys with --legacy
  console.log("wallet (EVM alias of HEDERA_OPERATOR_ID):", account.address);

  // 1. Deploy with 5 HBAR so the contract can pay for its own scheduled run.
  const deployHash = await wallet.deployContract({
    abi, bytecode: bytecode.object, value: parseEther(FUND_HBAR), gas: 1_500_000n, ...legacy,
  });
  const deployRcpt = await pub.waitForTransactionReceipt({ hash: deployHash });
  const addr = deployRcpt.contractAddress;
  if (deployRcpt.status !== "success" || !addr) throw new Error(`deploy failed: ${deployHash}`);
  console.log("Check1 deployed:", addr);

  // 2. arm(): the contract books its own ping(). Explicit gas: estimates for system-contract calls are unverified.
  const armHash = await wallet.writeContract({
    address: addr, abi, functionName: "arm", args: [BigInt(DELAY_SECONDS)], gas: 3_000_000n, ...legacy,
  });
  const armRcpt = await pub.waitForTransactionReceipt({ hash: armHash });
  const armEvents = armRcpt.logs
    .map((l) => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics }); } catch { return null; } })
    .filter(Boolean);
  const armed = armEvents.find((e) => e.eventName === "Armed");
  const armFailed = armEvents.find((e) => e.eventName === "ArmFailed");
  Object.assign(result, {
    contract: addr, deployTx: deployHash, armTx: armHash, armStatus: armRcpt.status,
    armed: armed ? { schedule: armed.args.schedule, expirySecond: Number(armed.args.expirySecond) } : null,
    armFailed: armFailed ? { responseCode: Number(armFailed.args.responseCode), expirySecond: Number(armFailed.args.expirySecond) } : null,
    hashscanContract: `https://hashscan.io/testnet/contract/${addr}`,
    hashscanEvents: `https://hashscan.io/testnet/contract/${addr}/events`,
  });
  if (!armed) throw new Error(`arm() did not schedule: ${JSON.stringify(result.armFailed ?? armRcpt.status)}`);
  console.log("armed: schedule", armed.args.schedule, "for unix second", Number(armed.args.expirySecond));

  // 3. Wait. We send NOTHING now: only Hedera can call ping().
  const deadline = Number(armed.args.expirySecond) * 1000 + 90_000;
  let fired = null;
  while (!fired && Date.now() < deadline) {
    await sleep(5000);
    const { logs = [] } = await mirror(`/contracts/${addr}/results/logs?order=asc&limit=25`);
    for (const l of logs) {
      try {
        const e = decodeEventLog({ abi, data: l.data, topics: l.topics.filter(Boolean) });
        if (e.eventName === "Fired") fired = { ...e.args, txHash: l.transaction_hash, consensus: l.timestamp };
      } catch { /* not ours / undecodable */ }
    }
    process.stdout.write(fired ? "\n" : ".");
  }

  const firedAtSec = fired ? Number(fired.blockTimestamp) : null;
  Object.assign(result, {
    fired: fired ? { blockTimestamp: firedAtSec, caller: fired.caller, txHash: fired.txHash, consensus: fired.consensus } : null,
    firedTxLink: fired ? `https://hashscan.io/testnet/transaction/${fired.consensus}` : null,
    pass: Boolean(fired)
      && fired.caller.toLowerCase() !== account.address.toLowerCase()
      && firedAtSec >= Number(armed.args.expirySecond) - 3,
  });
  if (!fired) result.error = "no Fired event within 90 s after the booked second";
} catch (e) {
  Object.assign(result, { pass: false, error: e.shortMessage ?? e.message ?? String(e) });
}
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}check1.json`, JSON.stringify(result, null, 2));
console.log(result.pass ? "CHECK 1 PASS" : "CHECK 1 FAIL", "→ scripts/spikes/results/check1.json");
if (result.error) console.log("error:", result.error);
process.exit(result.pass ? 0 : 1);
