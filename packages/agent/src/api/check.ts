// "Is this stablecoin safe to buy right now?" for ANY Hedera mainnet token (GET /api/check/:tokenId).
// The same plain-code rule as the live verdict (verdict.ts: within 5% of $1, a pool over $10k), plus a paused
// check, over live mainnet reads. No model, read-only, no transaction. Issuer powers (keys still present) are
// reported, not refused: most real stablecoins keep supply and freeze keys.
import type { MarketPrice } from "../hedera/market.js";
import type { TokenAudit } from "../shared/types.js";
import { problems, view, type TokenView } from "./verdict.js";

export const TOKEN_ID = /^0\.0\.\d{1,10}$/;

export interface TokenCheck {
  token: TokenView;
  verdict: "buy" | "refuse";
  reasons: string[];
  /** What the issuer can still do to holders (keys present), in plain words. Shown, not refused. */
  issuerPowers: string[];
  totalSupply: string;
  rule: "code";
  readAt: string;
}

const POWER: Record<string, string> = {
  supply: "can mint or burn supply",
  freeze: "can freeze holders",
  wipe: "can wipe holders' balances",
  pause: "can pause all transfers",
  admin: "can change the token's keys",
  kyc: "can require KYC to hold",
  fee_schedule: "can change custom fees",
};

export function ruleTokenCheck(audit: TokenAudit, market: MarketPrice): TokenCheck {
  const token = view(audit, market);
  const reasons = problems(token).map((r) => (r === "no live pool price" && market.reason ? market.reason : r));
  if (audit.paused) reasons.unshift("transfers are paused by the issuer");
  const issuerPowers = token.issuerKeys.map((k) => POWER[k]).filter((p): p is string => !!p);
  return {
    token,
    verdict: reasons.length ? "refuse" : "buy",
    reasons,
    issuerPowers,
    totalSupply: audit.totalSupply,
    rule: "code",
    readAt: market.readAt,
  };
}
