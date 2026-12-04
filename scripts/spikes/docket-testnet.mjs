// Docket.sol on real testnet: deploy it, then open three one-checkpoint plans and let Hedera fire them (HIP-1215).
// Needs `forge build` in packages/foundry, plus check 3 (USDX + pool) and check 2 (a USDX account that is frozen).
//
// PASS means all of:
//   - plan "pass": every condition holds → CheckpointPassed, and the contract's USDX balance grew by amountOut,
//   - plan "supply": maxTotalSupply is 1 below the real supply → CheckpointFailed(code 2), nothing bought,
//   - plan "cancel": cancelled right after opening → PlanCancelled, its schedule is deleted, it never fires,
//   - no fired call was sent by our wallet.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { PrivateKey, AccountId } from "@hiero-ledger/sdk";
import {
  createPublicClient, createWalletClient, http, defineChain, parseAbi, decodeEventLog,
  encodeAbiParameters, keccak256, toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const RPC = "https://testnet.hashio.io/api";
const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
const FUND_HBAR = 10n; // pays 3 scheduled runs (600k gas limit each) and the 1 HBAR checkpoint
const SWAP_TINYBAR = 100_000_000n; // 1 HBAR per checkpoint (inside the EVM, HBAR values are tinybars)
const TINYBAR_TO_WEIBAR = 10_000_000_000n;
const OPEN_GAS = 3_500_000n; // measured on testnet: associate 0.71M + one scheduleCall 1.41M + storage; Hedera charges >= 80% of the limit
const ARTIFACT = fileURLToPath(new URL("../../packages/foundry/out/Docket.sol/Docket.json", import.meta.url));
const CHECK2 = fileURLToPath(new URL("./results/check2.json", import.meta.url));
const CHECK3 = fileURLToPath(new URL("./results/check3.json", import.meta.url));
const KEYS = 4n | 8n | 16n; // freeze, wipe, supply

const hederaTestnet = defineChain({
  id: 296, name: "Hedera Testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const ROUTER_ABI = parseAbi(["function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)"]);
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
const big = (_, v) => (typeof v === "bigint" ? v.toString() : v);
const plain = (o) => JSON.parse(JSON.stringify(o, big));
const longZeroToId = (a) => `0.0.${BigInt(a)}`;

async function mirror(path, tries = 15) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(`${MIRROR}${path}`);
    if (r.ok) return r.json();
    await sleep(2000);
  }
  throw new Error(`mirror node never returned ${path}`);
}

const result = { run: "docket-testnet", network: "testnet", startedAt: new Date().toISOString() };
try {
  for (const [f, how] of [[ARTIFACT, "cd packages/foundry && forge build"], [CHECK3, "npm run tx:check3"], [CHECK2, "npm run tx:check2"]]) {
    if (!existsSync(f)) throw new Error(`Missing ${f}. Run: ${how}`);
  }
  const c3 = JSON.parse(readFileSync(CHECK3, "utf8"));
  const c2 = JSON.parse(readFileSync(CHECK2, "utf8"));
  if (!c3.pass || !c2.pass) throw new Error("checks 2 and 3 must have passed first");
  const { abi, bytecode } = JSON.parse(readFileSync(ARTIFACT, "utf8"));

  const opId = AccountId.fromString(need("HEDERA_OPERATOR_ID"));
  const opKey = PrivateKey.fromStringECDSA(need("HEDERA_OPERATOR_KEY"));
  const account = privateKeyToAccount(`0x${opKey.toStringRaw()}`);
  const pub = createPublicClient({ chain: hederaTestnet, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: hederaTestnet, transport: http(RPC) });
  const legacy = { type: "legacy", gasPrice: await pub.getGasPrice() };
  const usdx = c3.usdx.evm, router = c3.router.evm, whbar = c3.whbar.evm;
  const watched = c2.watched.evm; // frozen by check 2 (stands in for the attacker 0.0.B)
  const decode = (l) => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics.filter(Boolean) }); } catch { return null; } };

  // 1. Deploy (or reuse DOCKET_ADDRESS from an earlier run). The operator is the agent for this run.
  let addr = process.env.DOCKET_ADDRESS;
  if (addr) {
    console.log("reusing Docket:", addr);
    Object.assign(result, { operator: opId.toString(), contract: addr, reused: true });
  } else {
    const deployHash = await wallet.deployContract({
      abi, bytecode: bytecode.object, args: [account.address, router, whbar],
      value: FUND_HBAR * 100_000_000n * TINYBAR_TO_WEIBAR, gas: 4_000_000n, ...legacy,
    });
    const deployRcpt = await pub.waitForTransactionReceipt({ hash: deployHash });
    addr = deployRcpt.contractAddress;
    if (deployRcpt.status !== "success" || !addr) throw new Error(`deploy failed: ${deployHash}`);
    console.log("Docket deployed:", addr, `(gas ${deployRcpt.gasUsed})`);
    Object.assign(result, { operator: opId.toString(), contract: addr, deployTx: deployHash, deployGasUsed: Number(deployRcpt.gasUsed) });
  }

  const [, quote] = await pub.readContract({ address: router, abi: ROUTER_ABI, functionName: "getAmountsOut", args: [SWAP_TINYBAR, [whbar, usdx]] });
  const supply = await pub.readContract({ address: usdx, abi: ERC20_ABI, functionName: "totalSupply" });
  const route = encodeAbiParameters([{ type: "address[]" }], [[whbar, usdx]]);
  const conditions = (maxTotalSupply) => ({
    token: usdx, mustBeFrozen: [watched], maxTotalSupply,
    reserveToken: usdx, reserveAccount: account.address, minReserve: 1n, // the operator (issuer stand-in) holds USDX
    requiredKeys: KEYS,
  });

  // 2. Open the plans. Each books one fire() about `delay` seconds out.
  async function open(label, maxTotalSupply, delay) {
    const caseId = keccak256(toHex(`docket-testnet-${label}-${Date.now()}`));
    const now = Math.floor(Date.now() / 1000);
    const cps = [{ fireAt: BigInt(now + delay), amountIn: SWAP_TINYBAR, minAmountOut: (quote * 98n) / 100n }];
    const hash = await wallet.writeContract({
      address: addr, abi, functionName: "openPlan",
      args: [caseId, conditions(maxTotalSupply), cps, "0x0000000000000000000000000000000000000000", route],
      gas: OPEN_GAS, ...legacy,
    });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${label}: openPlan reverted (${hash})`);
    const evs = r.logs.map(decode).filter(Boolean);
    const sch = evs.find((e) => e.eventName === "PlanScheduled");
    if (!sch) throw new Error(`${label}: not scheduled: ${JSON.stringify(evs, big)}`);
    console.log(`${label}: case ${caseId.slice(0, 10)}…, schedule ${sch.args.scheduleAddress}, fires at ${sch.args.fireAt}`);
    return { label, caseId, openTx: hash, openGasUsed: Number(r.gasUsed), schedule: sch.args.scheduleAddress, fireAt: Number(sch.args.fireAt), minOut: cps[0].minAmountOut.toString() };
  }
  const before = await pub.readContract({ address: usdx, abi: ERC20_ABI, functionName: "balanceOf", args: [addr] });
  const pass = await open("pass", supply, 60);
  const supplyPlan = await open("supply", supply - 1n, 60);
  const cancel = await open("cancel", supply, 90);

  const cHash = await wallet.writeContract({ address: addr, abi, functionName: "cancelPlan", args: [cancel.caseId], gas: 300_000n, ...legacy });
  const cRcpt = await pub.waitForTransactionReceipt({ hash: cHash });
  cancel.cancelTx = cHash;
  cancel.cancelGasUsed = Number(cRcpt.gasUsed);
  cancel.cancelledEvent = cRcpt.logs.map(decode).some((e) => e?.eventName === "PlanCancelled");
  console.log("cancel: PlanCancelled", cancel.cancelledEvent);

  // 3. Wait (sending nothing) until the fire-time events appear, and past the cancelled plan's second.
  const outcomes = {};
  const deadline = (Math.max(pass.fireAt, supplyPlan.fireAt, cancel.fireAt) + 60) * 1000;
  while (Date.now() < deadline) {
    await sleep(5000);
    const { logs = [] } = await mirror(`/contracts/${addr}/results/logs?order=asc&limit=100`);
    for (const l of logs) {
      const e = decode(l);
      if (e && (e.eventName === "CheckpointPassed" || e.eventName === "CheckpointFailed")) {
        outcomes[e.args.caseId] = { event: e.eventName, args: plain(e.args), txHash: l.transaction_hash, consensus: l.timestamp };
      }
    }
    process.stdout.write(".");
    if (outcomes[pass.caseId] && outcomes[supplyPlan.caseId] && Date.now() > (cancel.fireAt + 20) * 1000) break;
  }
  console.log();

  for (const p of [pass, supplyPlan, cancel]) {
    const o = outcomes[p.caseId];
    if (!o) continue;
    const run = await mirror(`/contracts/results/${o.txHash}`);
    Object.assign(p, {
      outcome: o.event, outcomeArgs: o.args, firedTx: o.txHash, firedGasUsed: run.gas_used, firedGasLimit: run.gas_limit,
      firedFrom: run.from, firedLink: `https://hashscan.io/testnet/transaction/${o.consensus}`,
    });
    console.log(`${p.label}:`, o.event, JSON.stringify(o.args), `gas ${run.gas_used}`);
  }
  const sched = await mirror(`/schedules/${longZeroToId(cancel.schedule)}`);
  cancel.scheduleDeleted = sched.deleted === true;
  console.log("cancel: schedule", longZeroToId(cancel.schedule), "deleted", cancel.scheduleDeleted);

  let after = before;
  for (let i = 0; i < 15 && after === before; i++) {
    after = await pub.readContract({ address: usdx, abi: ERC20_ABI, functionName: "balanceOf", args: [addr] });
    if (after === before) await sleep(2000);
  }
  const received = after - before;
  const notUs = (p) => p.firedFrom && !same(p.firedFrom, account.address);

  Object.assign(result, {
    usdx, router, whbar, watched, quote: quote.toString(), supply: supply.toString(),
    plans: { pass, supply: supplyPlan, cancel }, contractUsdxReceived: received.toString(),
    hashscanContract: `https://hashscan.io/testnet/contract/${addr}`,
    pass: pass.outcome === "CheckpointPassed" && BigInt(pass.outcomeArgs.amountOut) >= BigInt(pass.minOut)
      && received === BigInt(pass.outcomeArgs.amountOut)
      && supplyPlan.outcome === "CheckpointFailed" && Number(supplyPlan.outcomeArgs.code) === 2
      && cancel.cancelledEvent && cancel.scheduleDeleted && !cancel.outcome
      && notUs(pass) && notUs(supplyPlan),
  });
} catch (e) {
  Object.assign(result, { pass: false, error: e.shortMessage ?? e.message ?? String(e) });
}
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}docket.json`, JSON.stringify(result, big, 2));
console.log(result.pass ? "DOCKET TESTNET PASS" : "DOCKET TESTNET FAIL", "→ scripts/spikes/results/docket.json");
if (result.error) console.log("error:", result.error);
process.exit(result.pass ? 0 : 1);
