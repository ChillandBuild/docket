// Gate Check 3 runner: create USDX (our STAGED test stablecoin) on Hedera TESTNET with freeze, wipe and
// supply keys, open a new SaucerSwap V1 USDX/HBAR pool, and prove the swap's minimum output acts as a
// price ceiling. Decided Dec 4: USDX is paired with HBAR on SaucerSwap V1 (the only version whose pool
// creation is documented).
//
// PASS means all of:
//   - USDX exists with freeze, wipe and supply keys (read back from the mirror node),
//   - factory.getPair(USDX, WHBAR) is a new non-zero pair whose USDX reserve equals what we seeded,
//   - a swap of HBAR → USDX with minOut = quote × 0.99 succeeds and USDX arrives,
//   - the same swap with minOut = quote × 1.05 is REVERTED on-chain (the price ceiling works).
//
// Sources (checked 2026-12-04):
//   - IDs: docs.saucerswap.finance/developers/contracts (testnet): V1 router SaucerSwapV1RouterV3 0.0.19264,
//     V1 factory 0.0.9959, WHBAR token 0.0.15058. Confirmed on-chain: router.factory() = 0.0.9959 and
//     router.whbar() = 0.0.15058.
//   - addLiquidityETHNewPool, pool fee: docs.saucerswap.finance/developers/v1/liquidity/create-a-new-pool
//     and .../pool-creation-fee: factory.pairCreateFee() is in US tinycents; msg.value must exceed it.
//   - swapExactETHForTokens, getAmountsOut: docs.saucerswap.finance/developers/v1/swap/*. Deadline = unix s.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";
import {
  Client, PrivateKey, AccountId, TokenId,
  TokenCreateTransaction, AccountAllowanceApproveTransaction, AccountUpdateTransaction,
} from "@hiero-ledger/sdk";
import { createPublicClient, createWalletClient, http, defineChain, parseAbi, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const RPC = "https://testnet.hashio.io/api";
const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
const ROUTER_ID = "0.0.19264"; // SaucerSwapV1RouterV3 (testnet)
const FACTORY_ID = "0.0.9959"; // SaucerSwapV1Factory (testnet)
const WHBAR_TOKEN_ID = "0.0.15058"; // WHBAR token (testnet); router.whbar() returns it
const SEED_HBAR = Number(process.env.CHECK3_SEED_HBAR ?? 100); // HBAR side of the new pool
const SWAP_HBAR = Number(process.env.CHECK3_SWAP_HBAR ?? 1); // size of each test swap
const USDX_DECIMALS = 6;
const USDX_SUPPLY = 10_000_000; // whole USDX, matches the crisis story's starting supply (PRD 5.2)
const FEE_MARGIN_BPS = 500n; // +5% over the pool fee, in case the exchange rate moves before execution
const TINYBAR_TO_WEIBAR = 10_000_000_000n; // the JSON-RPC relay takes value in 18-decimal weibars

const hederaTestnet = defineChain({
  id: 296, name: "Hedera Testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});

const ROUTER_ABI = parseAbi([
  "function factory() view returns (address)",
  "function whbar() view returns (address)",
  "function addLiquidityETHNewPool(address token, uint256 amountTokenDesired, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity)",
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
  "function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable returns (uint256[] amounts)",
]);
const FACTORY_ABI = parseAbi([
  "function pairCreateFee() view returns (uint256)",
  "function getPair(address tokenA, address tokenB) view returns (address pair)",
]);
const PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
]);
const ERC20_ABI = parseAbi(["function balanceOf(address) view returns (uint256)"]);

const need = (k) => {
  const v = process.env[k];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${k} in .env (see env.example)`);
  return v;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const longZero = (id) => `0x${TokenId.fromString(id).toEvmAddress()}`; // 0.0.x → long-zero EVM address

// Hashio serves eth_call from the mirror node, which lags consensus by a few seconds:
// after a write, poll a read until it shows the change.
async function until(read, ok, tries = 15) {
  let v;
  for (let i = 0; i < tries; i++) {
    v = await read();
    if (ok(v)) return v;
    await sleep(2000);
  }
  return v;
}

async function mirror(path, tries = 15) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(`${MIRROR}${path}`);
    if (r.ok) return r.json();
    await sleep(2000); // mirror lags consensus by a few seconds
  }
  throw new Error(`mirror node never returned ${path}`);
}

const result = { check: "3-usdx-pool-saucerswap-v1", network: "testnet", startedAt: new Date().toISOString() };
let client;
try {
  const opId = AccountId.fromString(need("HEDERA_OPERATOR_ID"));
  const opKey = PrivateKey.fromStringECDSA(need("HEDERA_OPERATOR_KEY"));
  client = Client.forTestnet().setOperator(opId, opKey);
  const account = privateKeyToAccount(`0x${opKey.toStringRaw()}`);
  const pub = createPublicClient({ chain: hederaTestnet, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: hederaTestnet, transport: http(RPC) });
  const legacy = { type: "legacy", gasPrice: await pub.getGasPrice() }; // as in check 1
  console.log("operator:", opId.toString(), "EVM alias:", account.address);

  // Addresses come from the mirror node / ID conversion, never typed by hand.
  const router = (await mirror(`/contracts/${ROUTER_ID}`)).evm_address;
  const factory = (await mirror(`/contracts/${FACTORY_ID}`)).evm_address;
  const whbar = longZero(WHBAR_TOKEN_ID);
  const [routerFactory, routerWhbar] = await Promise.all([
    pub.readContract({ address: router, abi: ROUTER_ABI, functionName: "factory" }),
    pub.readContract({ address: router, abi: ROUTER_ABI, functionName: "whbar" }),
  ]);
  if (!same(routerFactory, factory) || !same(routerWhbar, whbar)) {
    throw new Error(`router wiring mismatch: factory ${routerFactory}, whbar ${routerWhbar}`);
  }

  // 1. USDX, labelled as staged. The operator plays the issuer here, so it holds every key.
  const usdxTx = await new TokenCreateTransaction()
    .setTokenName("USDX (Docket staged test stablecoin)")
    .setTokenSymbol("USDX")
    .setTokenMemo("STAGED by Docket for an ETHGlobal demo. Not a real stablecoin.")
    .setDecimals(USDX_DECIMALS)
    .setInitialSupply(BigInt(USDX_SUPPLY) * 10n ** BigInt(USDX_DECIMALS))
    .setTreasuryAccountId(opId)
    .setAdminKey(opKey.publicKey)
    .setFreezeKey(opKey.publicKey)
    .setWipeKey(opKey.publicKey)
    .setSupplyKey(opKey.publicKey)
    .setFreezeDefault(false)
    .execute(client);
  const usdxId = (await usdxTx.getReceipt(client)).tokenId;
  const usdx = longZero(usdxId.toString());
  console.log("USDX:", usdxId.toString(), usdx);

  // 2. Pool creation fee: tinycents on-chain → tinybars via the network exchange rate.
  const feeTinycents = await pub.readContract({ address: factory, abi: FACTORY_ABI, functionName: "pairCreateFee" });
  const { current_rate: rate } = await mirror("/network/exchangerate");
  const feeTinybar = (feeTinycents * BigInt(rate.hbar_equivalent)) / BigInt(rate.cent_equivalent);
  const usdPerHbar = rate.cent_equivalent / rate.hbar_equivalent / 100;
  console.log(`pool fee: ${Number(feeTinycents) / 1e10} USD = ${Number(feeTinybar) / 1e8} HBAR (HBAR = $${usdPerHbar.toFixed(4)})`);

  // 3. Let the router pull USDX from the operator, and make room for the LP token.
  const usdxSeed = BigInt(Math.floor(SEED_HBAR * usdPerHbar * 10 ** USDX_DECIMALS)); // 1 USDX ≈ $1.00
  await (await new AccountAllowanceApproveTransaction()
    .approveTokenAllowance(usdxId, opId, AccountId.fromString(ROUTER_ID), usdxSeed)
    .execute(client)).getReceipt(client);
  const acct = await mirror(`/accounts/${opId.toString()}`);
  const maxAuto = Number(acct.max_automatic_token_associations);
  if (maxAuto !== -1) { // -1 = unlimited; otherwise add one slot for the LP token, as the docs say
    await (await new AccountUpdateTransaction().setAccountId(opId)
      .setMaxAutomaticTokenAssociations(maxAuto + 1).execute(client)).getReceipt(client);
  }

  // 4. Create the pool and add the first liquidity in one call.
  const seedTinybar = BigInt(Math.round(SEED_HBAR * 1e8));
  const valueTinybar = seedTinybar + feeTinybar + (feeTinybar * FEE_MARGIN_BPS) / 10_000n;
  const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 600);
  const poolHash = await wallet.writeContract({
    address: router, abi: ROUTER_ABI, functionName: "addLiquidityETHNewPool",
    args: [usdx, usdxSeed, usdxSeed, 0n, account.address, deadline()],
    value: valueTinybar * TINYBAR_TO_WEIBAR, ...legacy,
    // The docs' 3.2M gas ran out on testnet (Dec 4): the new pair's HTS association call failed with
    // INSUFFICIENT_GAS after 3.14M used, reverting "Safe multiple associations failed!".
    gas: BigInt(process.env.CHECK3_POOL_GAS ?? 8_000_000),
  });
  const poolRcpt = await pub.waitForTransactionReceipt({ hash: poolHash });
  console.log("addLiquidityETHNewPool:", poolRcpt.status, poolHash);
  if (poolRcpt.status !== "success") throw new Error(`pool creation reverted: ${poolHash}`);

  // 5. Read the pool back.
  const pair = await until(
    () => pub.readContract({ address: factory, abi: FACTORY_ABI, functionName: "getPair", args: [usdx, whbar] }),
    (a) => !same(a, zeroAddress),
  );
  if (same(pair, zeroAddress)) throw new Error("getPair returned zero after pool creation");
  const reserves = async () => {
    const [token0, [r0, r1]] = await Promise.all([
      pub.readContract({ address: pair, abi: PAIR_ABI, functionName: "token0" }),
      pub.readContract({ address: pair, abi: PAIR_ABI, functionName: "getReserves" }),
    ]);
    return same(token0, usdx) ? { usdx: r0, whbar: r1 } : { usdx: r1, whbar: r0 };
  };
  const r = await reserves();
  const priceHbar = (Number(r.whbar) / 1e8) / (Number(r.usdx) / 10 ** USDX_DECIMALS); // HBAR per USDX
  console.log(`pair ${pair}: ${Number(r.usdx) / 1e6} USDX / ${Number(r.whbar) / 1e8} HBAR → 1 USDX = ${priceHbar.toFixed(4)} HBAR = $${(priceHbar * usdPerHbar).toFixed(4)}`);

  // 6. The ceiling: the same swap passes with a fair minimum and reverts with one 5% too high.
  const path = [whbar, usdx];
  const swapTinybar = BigInt(Math.round(SWAP_HBAR * 1e8));
  const quote = async () => (await pub.readContract({
    address: router, abi: ROUTER_ABI, functionName: "getAmountsOut", args: [swapTinybar, path],
  }))[1];
  const balance = () => pub.readContract({ address: usdx, abi: ERC20_ABI, functionName: "balanceOf", args: [account.address] });
  const swap = async (minOut) => {
    const hash = await wallet.writeContract({
      address: router, abi: ROUTER_ABI, functionName: "swapExactETHForTokens",
      args: [minOut, path, account.address, deadline()],
      value: swapTinybar * TINYBAR_TO_WEIBAR, gas: 1_000_000n, ...legacy,
    });
    const rcpt = await pub.waitForTransactionReceipt({ hash });
    return { hash, status: rcpt.status, gasUsed: Number(rcpt.gasUsed) };
  };

  const q1 = await quote();
  const before = await balance();
  const fair = await swap((q1 * 99n) / 100n);
  const received = (await until(balance, (b) => b !== before)) - before;
  console.log(`fair swap (min ${Number((q1 * 99n) / 100n) / 1e6} USDX): ${fair.status}, received ${Number(received) / 1e6} USDX`);

  const q2 = await quote();
  const tight = await swap((q2 * 105n) / 100n);
  console.log(`tight swap (min ${Number((q2 * 105n) / 100n) / 1e6} USDX): ${tight.status} (expected reverted)`);

  // 7. Independent evidence from the mirror node: the token's keys as the network stored them.
  const tok = await mirror(`/tokens/${usdxId.toString()}`);
  const keysOk = Boolean(tok.freeze_key && tok.wipe_key && tok.supply_key);
  const rAfter = await reserves();

  const link = (h) => `https://hashscan.io/testnet/transaction/${h}`;
  Object.assign(result, {
    operator: opId.toString(),
    usdx: { id: usdxId.toString(), evm: usdx, createTx: usdxTx.transactionId.toString(), keysOk,
      freezeKey: Boolean(tok.freeze_key), wipeKey: Boolean(tok.wipe_key), supplyKey: Boolean(tok.supply_key) },
    router: { id: ROUTER_ID, evm: router }, factory: { id: FACTORY_ID, evm: factory }, whbar: { id: WHBAR_TOKEN_ID, evm: whbar },
    poolFee: { tinycents: feeTinycents.toString(), usd: Number(feeTinycents) / 1e10, tinybar: feeTinybar.toString(), hbar: Number(feeTinybar) / 1e8 },
    exchangeRate: { usdPerHbar, rate },
    pool: {
      pair, createTx: poolHash, createGasUsed: Number(poolRcpt.gasUsed),
      seeded: { usdx: usdxSeed.toString(), hbarTinybar: seedTinybar.toString() },
      reservesAfterCreate: { usdx: r.usdx.toString(), whbar: r.whbar.toString() },
      reservesAfterSwaps: { usdx: rAfter.usdx.toString(), whbar: rAfter.whbar.toString() },
      priceHbarPerUsdx: priceHbar, priceUsdPerUsdx: priceHbar * usdPerHbar,
    },
    fairSwap: { ...fair, minOut: ((q1 * 99n) / 100n).toString(), quote: q1.toString(), received: received.toString() },
    tightSwap: { ...tight, minOut: ((q2 * 105n) / 100n).toString(), quote: q2.toString() },
    hashscan: {
      usdx: `https://hashscan.io/testnet/token/${usdxId.toString()}`,
      pair: `https://hashscan.io/testnet/contract/${pair}`,
      poolCreate: link(poolHash), fairSwap: link(fair.hash), tightSwap: link(tight.hash),
    },
    pass: keysOk && r.usdx === usdxSeed && fair.status === "success" && received >= (q1 * 99n) / 100n
      && tight.status === "reverted",
  });
} catch (e) {
  Object.assign(result, { pass: false, error: e.shortMessage ?? e.message ?? String(e) });
}
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}check3.json`, JSON.stringify(result, null, 2));
console.log(result.pass ? "CHECK 3 PASS" : "CHECK 3 FAIL", "→ scripts/spikes/results/check3.json");
if (result.error) console.log("error:", result.error);
client?.close();
process.exit(result.pass ? 0 : 1);
