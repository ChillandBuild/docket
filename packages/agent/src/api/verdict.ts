// The live verdict (PRD §8.2 GET /api/verdict/live; demo 0:00–0:20): two Hedera mainnet tokens both called
// "USD Coin". A price rule buys the cheaper one. Docket's rule, in plain code over live mainnet reads (no model,
// so nothing can steer it): buy only a token trading within PEG_BAND (5%) of $1 in a pool deep enough to trust,
// prefer the deeper one, and refuse the other with its reasons.
import type { LiveVerdictInputs, MarketPrice } from "../hedera/market.js";
import type { TokenAudit } from "../shared/types.js";

/**
 * Within 5% of $1 counts as at peg. The price is measured through a SaucerSwap HBAR pool and the network's
 * hourly HBAR/USD rate, which is only good to a few percent (native USDC read $1.034 on Dec 5); a real depeg is
 * far outside that (USDC[hts] read $0.41, 59% off).
 */
export const PEG_BAND = 0.05;
/** A pool shallower than this (both sides, USD) can't vouch for a price. */
export const MIN_LIQUIDITY_USD = 10_000;

export interface TokenView {
  tokenId: string;
  name: string;
  symbol: string;
  priceUsd: number | null;
  liquidityUsd: number;
  issuerKeys: string[]; // keys present: what the issuer can still do (freeze, wipe, supply, pause…)
  hashscan: string;
}

export interface LiveVerdict {
  tokens: TokenView[];
  priceRuleBuys: string | null; // the cheaper token: what "buy the lowest USD Coin" does
  docketBuys: string | null; // null: neither is safe to buy
  refused: { tokenId: string; reasons: string[] }[];
  summary: string;
  rule: "code";
  readAt: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const usd = (x: number) => `$${x.toFixed(3)}`; // a price
const money = (x: number) => (x >= 1 ? `$${Math.round(x).toLocaleString("en-US")}` : `$${x.toFixed(2)}`); // an amount

export function view(audit: TokenAudit, market: MarketPrice): TokenView {
  return {
    tokenId: audit.tokenId,
    name: audit.name,
    symbol: audit.symbol,
    priceUsd: market.priceUsd,
    liquidityUsd: market.liquidityUsd,
    issuerKeys: Object.entries(audit.keys).filter(([, s]) => s === "present").map(([k]) => k),
    hashscan: `https://hashscan.io/mainnet/token/${audit.tokenId}`,
  };
}

/** Why a price is off peg (null when it is within PEG_BAND of $1). Shared by the live verdict and the replays. */
export function priceProblem(priceUsd: number | null): string | null {
  if (priceUsd === null) return "no live pool price";
  return Math.abs(priceUsd - 1) > PEG_BAND ? `trades at ${usd(priceUsd)}, ${pct(Math.abs(1 - priceUsd))} off $1` : null;
}

/** Why a pool is too shallow to vouch for a price, or null. */
export function liquidityProblem(liquidityUsd: number): string | null {
  return liquidityUsd < MIN_LIQUIDITY_USD ? `pool holds only ${money(liquidityUsd)} (under ${money(MIN_LIQUIDITY_USD)})` : null;
}

/** Why `t` is not safe to buy, or [] if it is. */
export function problems(t: TokenView): string[] {
  return [priceProblem(t.priceUsd), liquidityProblem(t.liquidityUsd)].filter((r): r is string => r !== null);
}

export type TokenRuling = Pick<LiveVerdict, "priceRuleBuys" | "docketBuys" | "refused" | "summary">;

/** The ruling over a set of lookalike tokens: what a price rule buys, what Docket buys, and why it refuses the rest. */
export function judgeTokens(tokens: TokenView[]): TokenRuling {
  const priced = tokens.filter((t) => t.priceUsd !== null).sort((a, b) => a.priceUsd! - b.priceUsd!);
  const priceRuleBuys = priced[0]?.tokenId ?? null;
  const safe = tokens.filter((t) => problems(t).length === 0).sort((a, b) => b.liquidityUsd - a.liquidityUsd);
  const docketBuys = safe[0]?.tokenId ?? null;
  const refused = tokens
    .filter((t) => t.tokenId !== docketBuys)
    .map((t) => {
      const reasons = problems(t);
      if (reasons.length === 0) reasons.push(`a deeper pool exists for the same coin (${docketBuys})`);
      const twin = tokens.find((o) => o.tokenId !== t.tokenId && o.name === t.name);
      if (twin) reasons.push(`shares the name "${t.name}" with ${twin.tokenId}`);
      return { tokenId: t.tokenId, reasons };
    });
  const summary = docketBuys === null
    ? "Neither token is safe to buy right now: Docket buys nothing."
    : priceRuleBuys === docketBuys
      ? `The price rule and Docket agree: ${docketBuys}.`
      : `A price rule buys ${priceRuleBuys}, the cheaper "${tokens.find((t) => t.tokenId === priceRuleBuys)?.name}". Docket refuses it and buys ${docketBuys}.`;
  return { priceRuleBuys, docketBuys, refused, summary };
}

export function ruleLiveVerdict(inputs: LiveVerdictInputs): LiveVerdict {
  const tokens = [view(inputs.usdcHts.audit, inputs.usdcHts.market), view(inputs.usdcNative.audit, inputs.usdcNative.market)];
  return { tokens, ...judgeTokens(tokens), rule: "code", readAt: inputs.readAt };
}
