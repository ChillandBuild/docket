// A9: market prices for the live verdict (PRD §5.3). Read-only: SaucerSwap V1 pair reserves over JSON-RPC,
// HBAR→USD from the same network's mirror node. Never throws for a missing pool; returns priceUsd null + reason.
import { createPublicClient, http, parseAbi, zeroAddress, type Hex } from "viem";
import type { TokenAudit } from "../shared/types.js";
import { MIRROR, deployments, mirror, toEvm } from "./config.js";
import { auditToken, hbarUsdFromRate, priceFromReserves } from "./reads.js";
import type { Network } from "./types.js";

/** SaucerSwap V1 per network. Mainnet checked on-chain Dec 4: router 0.0.3045981 → factory() 0x…103780 (0.0.1062784),
 *  whbar() 0x…163b5a (0.0.1456986). Testnet comes from deployments/testnet.json (checked in gate check 3). */
export const SAUCERSWAP_V1: Record<Network, () => { rpc: string; factory: Hex; whbar: Hex }> = {
  mainnet: () => ({
    rpc: process.env.HEDERA_MAINNET_RPC_URL ?? "https://mainnet.hashio.io/api",
    factory: "0x0000000000000000000000000000000000103780",
    whbar: "0x0000000000000000000000000000000000163b5a",
  }),
  testnet: () => {
    const s = deployments().saucerswapV1;
    return { rpc: process.env.HEDERA_RPC_URL ?? "https://testnet.hashio.io/api", factory: s.factory.evm as Hex, whbar: s.whbar.evm as Hex };
  },
};

/** The live verdict's two tokens (PRD §5.3). */
export const LIVE_VERDICT_TOKENS = { usdcHts: "0.0.1055459", usdcNative: "0.0.456858" } as const;

export interface MarketPrice {
  tokenId: string;
  network: Network;
  /** null when there is no V1 HBAR pool or it is empty; `reason` says which. */
  priceUsd: number | null;
  priceHbar: number | null;
  hbarUsd: number;
  pair: Hex | null;
  reserveToken: string;
  reserveHbar: string;
  /** Both sides of the pool, in USD. A thin pool's price means little; the ruling should weigh this. */
  liquidityUsd: number;
  source: "saucerswap-v1";
  reason?: string;
  readAt: string;
}

const FACTORY_ABI = parseAbi(["function getPair(address tokenA, address tokenB) view returns (address)"]);
const PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
]);
const DECIMALS_ABI = parseAbi(["function decimals() view returns (uint8)"]);

/** Pure: reserves (already ordered token/HBAR) → MarketPrice fields. Unit-tested. */
export function marketFromReserves(reserveToken: bigint, reserveHbar: bigint, decimals: number, hbarUsd: number) {
  if (reserveToken === 0n || reserveHbar === 0n) {
    return { priceUsd: null, priceHbar: null, liquidityUsd: 0, reason: "pool is empty" };
  }
  const { priceHbar, priceUsd } = priceFromReserves(reserveToken, reserveHbar, decimals, hbarUsd);
  return { priceUsd, priceHbar, liquidityUsd: 2 * (Number(reserveHbar) / 1e8) * hbarUsd };
}

export async function marketPrice(tokenId: string, network: Network): Promise<MarketPrice> {
  const cfg = SAUCERSWAP_V1[network]();
  const pub = createPublicClient({ transport: http(cfg.rpc) });
  const token = toEvm(tokenId);
  const readAt = new Date().toISOString();
  const [pair, rate] = await Promise.all([
    pub.readContract({ address: cfg.factory, abi: FACTORY_ABI, functionName: "getPair", args: [token, cfg.whbar] }),
    mirror<Parameters<typeof hbarUsdFromRate>[0]>(network, "/network/exchangerate"),
  ]);
  const hbarUsd = hbarUsdFromRate(rate);
  const base = { tokenId, network, hbarUsd, source: "saucerswap-v1" as const, readAt };
  if (pair.toLowerCase() === zeroAddress) {
    return { ...base, priceUsd: null, priceHbar: null, pair: null, reserveToken: "0", reserveHbar: "0", liquidityUsd: 0, reason: "no SaucerSwap V1 HBAR pool" };
  }
  const [t0, [r0, r1], decimals] = await Promise.all([
    pub.readContract({ address: pair, abi: PAIR_ABI, functionName: "token0" }),
    pub.readContract({ address: pair, abi: PAIR_ABI, functionName: "getReserves" }),
    pub.readContract({ address: token, abi: DECIMALS_ABI, functionName: "decimals" }),
  ]);
  const tokenIs0 = t0.toLowerCase() === token.toLowerCase();
  const [reserveToken, reserveHbar] = tokenIs0 ? [r0, r1] : [r1, r0];
  return {
    ...base,
    pair,
    reserveToken: reserveToken.toString(),
    reserveHbar: reserveHbar.toString(),
    ...marketFromReserves(reserveToken, reserveHbar, decimals, hbarUsd),
  };
}

export interface LiveVerdictInputs {
  usdcHts: { audit: TokenAudit; market: MarketPrice };
  usdcNative: { audit: TokenAudit; market: MarketPrice };
  mirror: string;
  readAt: string;
}

/** Everything B's ruling needs for the live verdict, read fresh on every call (mainnet, read-only). */
export async function liveVerdictInputs(): Promise<LiveVerdictInputs> {
  const { usdcHts, usdcNative } = LIVE_VERDICT_TOKENS;
  const [a1, m1, a2, m2] = await Promise.all([
    auditToken(usdcHts, "mainnet"),
    marketPrice(usdcHts, "mainnet"),
    auditToken(usdcNative, "mainnet"),
    marketPrice(usdcNative, "mainnet"),
  ]);
  return { usdcHts: { audit: a1, market: m1 }, usdcNative: { audit: a2, market: m2 }, mirror: MIRROR.mainnet, readAt: new Date().toISOString() };
}
