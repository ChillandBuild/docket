// A7: the crisis scenario's amounts (PRD §5.2) at demo scale. Pure: no network, unit-tested.
//
// The story is told in millions of USDX. Testnet HBAR can't back a pool that size, so every amount is
// story-millions × 1e6 × SCENARIO_SCALE whole USDX. The default scale 1e-6 makes "1M USDX" = 1 USDX.
// Everything here is STAGED (PRD §9 rule 6 / CLAUDE.md rule 7).

export const USDX_DECIMALS = 6;
/** SaucerSwap V1 swap fee: 0.3%. */
export const SWAP_FEE_NUM = 997n;
export const SWAP_FEE_DEN = 1000n;

/** The story's numbers, in millions of USDX (PRD §5.2). */
export const STORY = {
  supply: 10, //   starting supply
  mint: 5, //      the attacker's unbacked mint (10M → 15M)
  sell: 1, //      sold into the pool at once
  moveToB: 2, //   moved to the second account before the freeze
  bDump: 2, //     what 0.0.B dumps in step 9 (2 → ~$0.31; 1 → ~$0.42: agree at S1)
  firstDropTo: 0.62, // price after the first sale: sets the pool's depth
} as const;

export interface ScenarioAmounts {
  scale: number;
  /** Base units (6 decimals) as bigint. */
  supply: bigint;
  mint: bigint;
  sell: bigint;
  moveToB: bigint;
  bDump: bigint;
  /** USDX side of the pool at $1.00, chosen so that selling `sell` drops the price to `firstDropTo`. */
  poolUsdx: bigint;
}

const units = (storyMillions: number, scale: number) => BigInt(Math.round(storyMillions * 1e6 * scale * 10 ** USDX_DECIMALS));

/** Constant product, ignoring the 0.3% fee: selling s into x drops the price by (x/(x+s))². So x = s·r/(1−r), r = √drop. */
export function poolDepthFor(sell: number, dropTo: number): number {
  const r = Math.sqrt(dropTo);
  return (sell * r) / (1 - r);
}

export function scenarioAmounts(env: Record<string, string | undefined> = process.env): ScenarioAmounts {
  const scale = Number(env.SCENARIO_SCALE ?? 1e-6);
  const bDump = Number(env.SCENARIO_B_DUMP ?? STORY.bDump);
  if (!(scale > 0)) throw new Error(`SCENARIO_SCALE must be positive: ${env.SCENARIO_SCALE}`);
  if (!(bDump > 0 && bDump <= STORY.moveToB)) throw new Error(`SCENARIO_B_DUMP must be in (0, ${STORY.moveToB}]`);
  return {
    scale,
    supply: units(STORY.supply, scale),
    mint: units(STORY.mint, scale),
    sell: units(STORY.sell, scale),
    moveToB: units(STORY.moveToB, scale),
    bDump: units(bDump, scale),
    poolUsdx: units(poolDepthFor(STORY.sell, STORY.firstDropTo), scale),
  };
}

/** Tinybars per USDX base unit at a USD price, given HBAR/USD. */
export const targetTinybarPerUnit = (priceUsd: number, hbarUsd: number) => (priceUsd / hbarUsd) * 1e8 / 10 ** USDX_DECIMALS;

/** HBAR side (tinybars) that prices `usdx` base units at `priceUsd`. */
export function hbarForPrice(usdx: bigint, priceUsd: number, hbarUsd: number): bigint {
  return BigInt(Math.round(Number(usdx) * targetTinybarPerUnit(priceUsd, hbarUsd)));
}

function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x--;
  while ((x + 1n) * (x + 1n) <= n) x++;
  return x;
}

/** V1 getAmountOut (Uniswap V2 formula with the 0.3% fee). */
export function amountOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint): bigint {
  const inWithFee = amountIn * SWAP_FEE_NUM;
  return (inWithFee * reserveOut) / (reserveIn * SWAP_FEE_DEN + inWithFee);
}

/**
 * What to swap to move the pool back to `priceUsd`. Constant product k = x·y; at the target, y/x = p,
 * so x' = √(k/p) and y' = √(k·p). Gross up the input for the fee.
 * Returns `{ side: "buy", hbarIn }` (HBAR → USDX, price too low), `{ side: "sell", usdxIn }` or `{ side: "none" }`.
 */
export function rebalance(reserveUsdx: bigint, reserveHbar: bigint, priceUsd: number, hbarUsd: number, tolerance = 0.01) {
  const p = targetTinybarPerUnit(priceUsd, hbarUsd);
  const now = Number(reserveHbar) / Number(reserveUsdx);
  if (Math.abs(now / p - 1) <= tolerance) return { side: "none" as const };
  const k = reserveUsdx * reserveHbar;
  // p is fractional; scale by 1e12 to stay in integers.
  const pS = BigInt(Math.round(p * 1e12));
  if (now < p) {
    const yTarget = isqrt((k * pS) / 1_000_000_000_000n);
    const hbarIn = ((yTarget - reserveHbar) * SWAP_FEE_DEN) / SWAP_FEE_NUM;
    return { side: "buy" as const, hbarIn };
  }
  const xTarget = isqrt((k * 1_000_000_000_000n) / pS);
  const usdxIn = ((xTarget - reserveUsdx) * SWAP_FEE_DEN) / SWAP_FEE_NUM;
  return { side: "sell" as const, usdxIn };
}

/** Spot price in USD of one whole USDX. */
export const spotUsd = (reserveUsdx: bigint, reserveHbar: bigint, hbarUsd: number) =>
  (Number(reserveHbar) / 1e8 / (Number(reserveUsdx) / 10 ** USDX_DECIMALS)) * hbarUsd;
