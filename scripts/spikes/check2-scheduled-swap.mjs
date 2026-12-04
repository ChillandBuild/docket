// Gate Check 2 runner: inside a call Hedera fires on its own (HIP-1215), Check2.sol reads isFrozen and
// getTokenKey through 0x167 and totalSupply from USDX's ERC-20 address, then swaps HBAR → USDX on
// SaucerSwap V1 with a minimum output. Needs check 3 first (USDX + pool, read from results/check3.json)
// and `npm run build:check2` (Foundry).
//
// PASS means all of:
//   - job 1 (watched account NOT frozen) fires on its own and emits Failed(code 1 = NOT_FROZEN), no swap,
//   - after we freeze the watched account, job 2 fires on its own and emits Passed with amountOut >= minOut,
//   - the contract's USDX balance grew by that amount (read back, not taken from the event),
//   - neither fired call was sent by our wallet.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import {
  Client, PrivateKey, AccountId, Hbar,
  AccountCreateTransaction, TokenAssociateTransaction, TransferTransaction, TokenFreezeTransaction,
} from "@hiero-ledger/sdk";
import { createPublicClient, createWalletClient, http, defineChain, parseAbi, decodeEventLog } from "viem";
import { privateKeyToAccount } from "viem/accounts";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const RPC = "https://testnet.hashio.io/api";
const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
const DELAY_SECONDS = Number(process.env.CHECK2_DELAY_SECONDS ?? 60);
const FUND_HBAR = 20n; // pays for 2 scheduled runs (3M gas each) plus the 1 HBAR swap
const SWAP_TINYBAR = BigInt(Math.round(Number(process.env.CHECK2_SWAP_HBAR ?? 1) * 1e8));
const WATCHED_USDX = 100n * 10n ** 6n; // the watched account holds some USDX, like 0.0.B in the crisis story
const TINYBAR_TO_WEIBAR = 10_000_000_000n;
const ARTIFACT = fileURLToPath(new URL("./check2/out/Check2.sol/Check2.json", import.meta.url));
const CHECK3 = fileURLToPath(new URL("./results/check3.json", import.meta.url));

const hederaTestnet = defineChain({
  id: 296, name: "Hedera Testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const ROUTER_ABI = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
]);
const ERC20_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
]);

const need = (k) => {
  const v = process.env[k];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${k} in .env (see env.example)`);
  return v;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const receipt = async (tx, client) => tx.getReceipt(client);

async function mirror(path, tries = 15) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(`${MIRROR}${path}`);
    if (r.ok) return r.json();
    await sleep(2000);
  }
  throw new Error(`mirror node never returned ${path}`);
}

const result = { check: "2-hts-reads-and-swap-in-scheduled-call", network: "testnet", startedAt: new Date().toISOString() };
let client;
try {
  if (!existsSync(ARTIFACT)) throw new Error("No compiled contract. Run: npm run build:check2 (needs Foundry)");
  if (!existsSync(CHECK3)) throw new Error("No results/check3.json. Run check 3 first: npm run tx:check3");
  const c3 = JSON.parse(readFileSync(CHECK3, "utf8"));
  if (!c3.pass) throw new Error("check 3 did not pass, so there is no USDX pool to swap against");
  const { abi, bytecode } = JSON.parse(readFileSync(ARTIFACT, "utf8"));

  const opId = AccountId.fromString(need("HEDERA_OPERATOR_ID"));
  const opKey = PrivateKey.fromStringECDSA(need("HEDERA_OPERATOR_KEY"));
  client = Client.forTestnet().setOperator(opId, opKey);
  const account = privateKeyToAccount(`0x${opKey.toStringRaw()}`);
  const pub = createPublicClient({ chain: hederaTestnet, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: hederaTestnet, transport: http(RPC) });
  const legacy = { type: "legacy", gasPrice: await pub.getGasPrice() };
  const usdx = c3.usdx.evm, router = c3.router.evm, whbar = c3.whbar.evm;
  const decode = (l) => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics.filter(Boolean) }); } catch { return null; } };

  // 1. The watched account: holds USDX, and starts NOT frozen. Labelled in the story as 0.0.B.
  const wKey = PrivateKey.generateECDSA();
  const wTx = await new AccountCreateTransaction().setKeyWithoutAlias(wKey.publicKey).setInitialBalance(new Hbar(1)).execute(client);
  const wId = (await receipt(wTx, client)).accountId;
  await receipt(await (await new TokenAssociateTransaction().setAccountId(wId).setTokenIds([c3.usdx.id])
    .freezeWith(client).sign(wKey)).execute(client), client);
  await receipt(await new TransferTransaction()
    .addTokenTransfer(c3.usdx.id, opId, -WATCHED_USDX).addTokenTransfer(c3.usdx.id, wId, WATCHED_USDX)
    .execute(client), client);
  const watched = `0x${wId.toEvmAddress()}`;
  console.log("watched account (stands in for 0.0.B):", wId.toString(), watched);

  // 2. Deploy Check2 with HBAR, then associate it with USDX.
  const deployHash = await wallet.deployContract({
    abi, bytecode: bytecode.object, args: [router, whbar, usdx],
    value: FUND_HBAR * 100_000_000n * TINYBAR_TO_WEIBAR, gas: 3_000_000n, ...legacy,
  });
  const deployRcpt = await pub.waitForTransactionReceipt({ hash: deployHash });
  const addr = deployRcpt.contractAddress;
  if (deployRcpt.status !== "success" || !addr) throw new Error(`deploy failed: ${deployHash}`);
  console.log("Check2 deployed:", addr);
  const setupHash = await wallet.writeContract({ address: addr, abi, functionName: "setup", gas: 1_000_000n, ...legacy });
  const setupRcpt = await pub.waitForTransactionReceipt({ hash: setupHash });
  const assoc = setupRcpt.logs.map(decode).find((e) => e?.eventName === "Associated");
  const assocRc = assoc ? Number(assoc.args.responseCode) : null;
  console.log("associate USDX: rc", assocRc);
  if (assocRc !== 22 && assocRc !== 194) throw new Error(`association failed (rc ${assocRc}, tx ${setupHash})`); // 194 = already associated

  // 3. One job = arm, then wait (sending nothing) until Hedera fires run(id).
  const seen = new Set();
  async function job(label) {
    const [, quote] = await pub.readContract({
      address: router, abi: ROUTER_ABI, functionName: "getAmountsOut", args: [SWAP_TINYBAR, [whbar, usdx]],
    });
    const minOut = (quote * 98n) / 100n; // 2% room for drift between now and fire time
    const maxSupply = await pub.readContract({ address: usdx, abi: ERC20_ABI, functionName: "totalSupply" });
    const armHash = await wallet.writeContract({
      address: addr, abi, functionName: "arm",
      args: [watched, SWAP_TINYBAR, minOut, maxSupply, BigInt(DELAY_SECONDS)], gas: 3_000_000n, ...legacy,
    });
    const armRcpt = await pub.waitForTransactionReceipt({ hash: armHash });
    const evs = armRcpt.logs.map(decode).filter(Boolean);
    const armed = evs.find((e) => e.eventName === "Armed");
    const armFailed = evs.find((e) => e.eventName === "ArmFailed");
    if (!armed) throw new Error(`${label}: arm() did not schedule: ${JSON.stringify(armFailed?.args ?? armRcpt.status, (_, v) => typeof v === "bigint" ? v.toString() : v)}`);
    const id = armed.args.id, expiry = Number(armed.args.expirySecond);
    console.log(`${label}: job ${id} armed, schedule ${armed.args.schedule}, fires at ${expiry}`);

    const deadline = expiry * 1000 + 90_000;
    let outcome = null, checked = null;
    while (!outcome && Date.now() < deadline) {
      await sleep(5000);
      const { logs = [] } = await mirror(`/contracts/${addr}/results/logs?order=asc&limit=100`);
      for (const l of logs) {
        const e = decode(l);
        if (!e || e.args?.id !== id) continue;
        const key = `${l.transaction_hash}:${l.index}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (e.eventName === "Checked") checked = e.args;
        if (e.eventName === "Passed" || e.eventName === "Failed") outcome = { event: e.eventName, args: e.args, txHash: l.transaction_hash, consensus: l.timestamp };
      }
      process.stdout.write(outcome ? "\n" : ".");
    }
    if (!outcome) return { id: Number(id), label, armTx: armHash, expiry, error: "no Passed/Failed within 90 s after the booked second" };
    const run = await mirror(`/contracts/results/${outcome.txHash}`);
    const toStr = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => isNaN(Number(k))).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v]));
    return {
      id: Number(id), label, armTx: armHash, armGasUsed: Number(armRcpt.gasUsed), schedule: armed.args.schedule, expiry,
      minOut: minOut.toString(), quote: quote.toString(), maxSupply: maxSupply.toString(),
      checked: checked ? toStr(checked) : null, outcome: outcome.event, outcomeArgs: toStr(outcome.args),
      firedTx: outcome.txHash, firedGasUsed: run.gas_used, firedGasLimit: run.gas_limit, firedFrom: run.from,
      firedLink: `https://hashscan.io/testnet/transaction/${outcome.consensus}`,
    };
  }

  // Job 1: watched account is NOT frozen → must refuse with code 1 and not swap.
  const job1 = await job("job 1 (not frozen)");
  console.log("job 1:", job1.outcome, job1.outcomeArgs ?? job1.error);

  // Freeze the watched account with USDX's freeze key (the operator plays the issuer).
  const freezeTx = await new TokenFreezeTransaction().setTokenId(c3.usdx.id).setAccountId(wId).execute(client);
  await receipt(freezeTx, client);
  console.log("froze", wId.toString());

  // Job 2: now frozen → must pass and swap with the minimum output.
  const before = await pub.readContract({ address: usdx, abi: ERC20_ABI, functionName: "balanceOf", args: [addr] });
  const job2 = await job("job 2 (frozen)");
  console.log("job 2:", job2.outcome, job2.outcomeArgs ?? job2.error);
  let after = before;
  for (let i = 0; i < 15 && after === before; i++) {
    after = await pub.readContract({ address: usdx, abi: ERC20_ABI, functionName: "balanceOf", args: [addr] });
    if (after === before) await sleep(2000);
  }
  const received = after - before;

  const notUs = (j) => j.outcomeArgs && !same(j.outcomeArgs.caller, account.address);
  Object.assign(result, {
    operator: opId.toString(), contract: addr, deployTx: deployHash, setupTx: setupHash, associateRc: assocRc,
    watched: { id: wId.toString(), evm: watched }, freezeTx: freezeTx.transactionId.toString(),
    job1, job2, contractUsdxReceived: received.toString(),
    hashscanContract: `https://hashscan.io/testnet/contract/${addr}`,
    hashscanEvents: `https://hashscan.io/testnet/contract/${addr}/events`,
    pass: job1.outcome === "Failed" && Number(job1.outcomeArgs?.code) === 1
      && job2.outcome === "Passed" && BigInt(job2.outcomeArgs?.amountOut ?? 0) >= BigInt(job2.minOut)
      && received === BigInt(job2.outcomeArgs?.amountOut ?? -1)
      && notUs(job1) && notUs(job2),
  });
} catch (e) {
  Object.assign(result, { pass: false, error: e.shortMessage ?? e.message ?? String(e) });
}
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}check2.json`, JSON.stringify(result, null, 2));
console.log(result.pass ? "CHECK 2 PASS" : "CHECK 2 FAIL", "→ scripts/spikes/results/check2.json");
if (result.error) console.log("error:", result.error);
client?.close();
process.exit(result.pass ? 0 : 1);
