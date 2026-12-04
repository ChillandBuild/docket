// Chain helpers for the staged scenario: SDK transactions paid by the operator and signed by the staged
// account's key, SaucerSwap V1 router calls, and mirror reads. Testnet only.
import {
  AccountAllowanceApproveTransaction, type Client, Hbar, type PrivateKey, type Transaction,
} from "@hiero-ledger/sdk";
import { parseAbi, type Hex } from "viem";
import { HASHSCAN, TINYBAR_TO_WEIBAR, deployments, evmWallet, mirror, publicClient, type Signer } from "../hedera/config.js";

export const ROUTER_ABI = parseAbi([
  "function addLiquidityETHNewPool(address token, uint256 amountTokenDesired, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity)",
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
  "function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable returns (uint256[] amounts)",
  "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[] amounts)",
]);
export const FACTORY_ABI = parseAbi([
  "function pairCreateFee() view returns (uint256)",
  "function getPair(address tokenA, address tokenB) view returns (address pair)",
]);
export const PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
]);
export const ERC20_ABI = parseAbi(["function balanceOf(address) view returns (uint256)", "function totalSupply() view returns (uint256)"]);

/** Every SDK transaction and swap leaves a line here; the CLI prints it at the end. */
export const trail: { step: string; what: string; link: string }[] = [];
let currentStep = "";
export const setStep = (s: string) => (currentStep = s);
const note = (what: string, link: string) => {
  trail.push({ step: currentStep, what, link });
  console.log(`  ${what}: ${link}`);
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Hashio serves eth_call from the mirror node, a few seconds behind: poll until `ok`. */
export async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean, tries = 15): Promise<T> {
  let v = await read();
  for (let i = 0; i < tries && !ok(v); i++) {
    await sleep(2000);
    v = await read();
  }
  return v;
}

/** Freeze with the operator as payer, sign with each staged key, execute, wait for SUCCESS. */
export async function run(client: Client, what: string, tx: Transaction, ...keys: PrivateKey[]) {
  tx.freezeWith(client);
  for (const k of keys) await tx.sign(k);
  const resp = await tx.execute(client);
  const receipt = await resp.getReceipt(client);
  const txId = resp.transactionId.toString();
  note(what, `${HASHSCAN}/transaction/${txId}`);
  return receipt;
}

export const routerEvm = () => deployments().saucerswapV1.router.evm as Hex;
export const whbarEvm = () => deployments().saucerswapV1.whbar.evm as Hex;
const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 600);

export async function approveRouter(client: Client, owner: Signer, tokenId: string, amount: bigint) {
  const tx = new AccountAllowanceApproveTransaction().approveTokenAllowance(tokenId, owner.id, deployments().saucerswapV1.router.id, amount);
  await run(client, `${owner.id} approves router for ${amount} units (STAGED)`, tx, owner.key);
}

async function sendRouter(who: Signer, what: string, functionName: "swapExactETHForTokens" | "swapExactTokensForETH" | "addLiquidityETHNewPool", args: readonly unknown[], valueTinybar: bigint, gas: bigint) {
  const pub = publicClient();
  const hash = await evmWallet(who).writeContract({
    address: routerEvm(), abi: ROUTER_ABI, functionName, args: args as never,
    value: valueTinybar * TINYBAR_TO_WEIBAR, gas, type: "legacy", gasPrice: await pub.getGasPrice(),
  } as never);
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${what} reverted: ${HASHSCAN}/transaction/${hash}`);
  note(what, `${HASHSCAN}/transaction/${hash}`);
  return hash;
}

export async function quote(amountIn: bigint, path: Hex[]): Promise<bigint> {
  const out = await publicClient().readContract({ address: routerEvm(), abi: ROUTER_ABI, functionName: "getAmountsOut", args: [amountIn, path] });
  return out[out.length - 1]!;
}

/** USDX → HBAR, minimum output = quote × (1 − slippage). */
export async function sellUsdx(who: Signer, usdx: Hex, amount: bigint, slippageBps = 100n) {
  const path = [usdx, whbarEvm()];
  const min = ((await quote(amount, path)) * (10_000n - slippageBps)) / 10_000n;
  const to = evmWallet(who).account.address;
  return sendRouter(who, `${who.id} sells ${amount} USDX units (STAGED)`, "swapExactTokensForETH", [amount, min, path, to, deadline()], 0n, 1_500_000n);
}

/** HBAR → USDX, minimum output = quote × (1 − slippage). */
export async function buyUsdx(who: Signer, usdx: Hex, tinybars: bigint, slippageBps = 100n) {
  const path = [whbarEvm(), usdx];
  const min = ((await quote(tinybars, path)) * (10_000n - slippageBps)) / 10_000n;
  const to = evmWallet(who).account.address;
  return sendRouter(who, `${who.id} buys USDX with ${tinybars} tinybar`, "swapExactETHForTokens", [min, path, to, deadline()], tinybars, 1_000_000n);
}

/** Creates the pair and adds the first liquidity in one call. 8M gas: the docs' 3.2M ran out in check 3. */
export async function addLiquidityNewPool(who: Signer, usdx: Hex, usdxAmount: bigint, hbarTinybar: bigint, feeTinybar: bigint) {
  const to = evmWallet(who).account.address;
  return sendRouter(who, `pool created: ${usdxAmount} USDX units + ${hbarTinybar} tinybar`, "addLiquidityETHNewPool",
    [usdx, usdxAmount, usdxAmount, 0n, to, deadline()], hbarTinybar + feeTinybar, 8_000_000n);
}

// ------------------------------------------------------------------ mirror reads

export interface Holding {
  balance: bigint;
  frozen: boolean;
  associated: boolean;
}
export async function holding(accountId: string, tokenId: string): Promise<Holding> {
  const r = await mirror<{ tokens: { balance: number; freeze_status: string }[] }>("testnet", `/accounts/${accountId}/tokens?token.id=${tokenId}`);
  const t = r.tokens[0];
  if (!t) return { balance: 0n, frozen: false, associated: false };
  return { balance: BigInt(t.balance), frozen: t.freeze_status === "FROZEN", associated: true };
}

export async function hbarBalance(accountId: string): Promise<bigint> {
  return BigInt((await mirror<{ balance: { balance: number } }>("testnet", `/accounts/${accountId}`)).balance.balance);
}

export async function totalSupply(tokenId: string): Promise<bigint> {
  return BigInt((await mirror<{ total_supply: string }>("testnet", `/tokens/${tokenId}`)).total_supply);
}

export const toHbar = (tinybar: bigint) => Hbar.fromTinybars(tinybar.toString());
