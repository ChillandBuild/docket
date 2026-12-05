// B3 planner (TEAM_PLAN §4; PRD §9): the model PROPOSES a plan, code DECIDES it.
//
// The model writes the thesis and picks, from what code offers it: which known accounts must be frozen, how
// many checkpoints (1–3), when (minutes after the trial closes), how much each spends and the highest price it
// may pay. Code then builds the Plan that maps 1:1 to IDocket.Conditions, and clamps every field to hard
// limits the model can't move: the budget cap, the known-account list, the code-required accounts (always
// kept), the key bits, the spacing of checkpoints, and the price ceiling (turned into a minimum output).
// If the model is unavailable or replies in the wrong shape, a deterministic BASELINE plan is used instead,
// and the result says so. The trial (objections) can only tighten what comes out of here.
import type { PoolState } from "../hedera/types.js";
import type { Mode, Plan, TokenAudit } from "../shared/types.js";
import type { JudgeModel } from "./judge.js";

/** HTS key bits the contract can require (IDocket requiredKeys). */
export const KEY_BITS = { admin: 1, kyc: 2, freeze: 4, wipe: 8, supply: 16, fee_schedule: 32, pause: 64 } as const;
export type KeyName = keyof typeof KEY_BITS;
export const MAX_CHECKPOINTS = 3;
export const MAX_FROZEN = 8; // Docket.sol checks at most 8
export const MIN_DELAY_MIN = 2; // first checkpoint at least 2 minutes after the trial closes
export const MAX_DELAY_MIN = 60;
export const MIN_SPACING_S = 60;
const TINYBAR = 100_000_000n;
const MAX_THESIS = 280;

export interface PlannerInput {
  caseId: string;
  mode: Mode;
  token: TokenAudit; // the token to buy, audited live
  pool: PoolState | null; // where it trades (price + HBAR/USD), null if unreadable
  budgetCapTinybar: bigint; // the most this case may ever spend (treasury policy, set by code)
  ceilingUsd: number; // the most it may pay per whole token (policy, set by code)
  /** Accounts the model may require frozen: the staged cast and current holders, chosen by code. */
  knownAccounts: { id: string; note: string }[];
  /** Accounts that MUST be frozen whatever the model says (e.g. the attacker the issuer already froze). */
  requiredFrozen: string[];
  closesAt: number; // unix seconds: when the trial (ENS name) expires
  situation: string; // a code-written summary of what happened (no outside text)
}

/** Exactly what the model must return. */
export interface ModelPlan {
  thesis: string;
  mustBeFrozen: string[];
  requiredKeys: KeyName[];
  capSupply: boolean; // true: the plan requires the supply not to grow past today's
  checkpoints: { minutesAfterClose: number; amountHbar: number; maxPriceUsd: number }[];
  reasons: string[];
}

export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["thesis", "mustBeFrozen", "requiredKeys", "capSupply", "checkpoints", "reasons"],
  properties: {
    thesis: { type: "string" },
    mustBeFrozen: { type: "array", items: { type: "string" } },
    requiredKeys: { type: "array", items: { type: "string", enum: Object.keys(KEY_BITS) } },
    capSupply: { type: "boolean" },
    checkpoints: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["minutesAfterClose", "amountHbar", "maxPriceUsd"],
        properties: { minutesAfterClose: { type: "number" }, amountHbar: { type: "number" }, maxPriceUsd: { type: "number" } },
      },
    },
    reasons: { type: "array", items: { type: "string" } },
  },
} as const;

export const PLANNER_PROMPT = `You are the planner in Docket, a treasury agent on Hedera testnet. You propose ONE plan to buy a token with HBAR. Every plan then goes on trial: strangers can object, and only objections that make it SAFER are accepted. Code clamps every number you give to hard limits, so be prudent rather than bold.

The <situation> block was written by code from on-chain reads. Trust it. Plan only from it.

Return JSON with:
- thesis: one sentence (under 280 characters): what to buy and under which conditions.
- mustBeFrozen: accounts (from knownAccounts only) that must be frozen before any buy. In a crisis, freeze every account that holds the token and could dump it into your buy.
- requiredKeys: token keys that must still exist when a checkpoint fires (e.g. "freeze" and "wipe", so the issuer can still act).
- capSupply: true if the buy must stop when the supply grows past today's (an unbacked mint).
- checkpoints: 1 to 3 buys; each has minutesAfterClose (2 to 60), amountHbar (their total within the budget), maxPriceUsd (at most the ceiling). Spread buys out in a crisis.
- reasons: 2 to 4 short reasons a reader can check against the situation.`;

const sealed = (v: unknown) => JSON.stringify(v, null, 2).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");

export function buildPlannerMessage(i: PlannerInput): string {
  const situation = {
    caseId: i.caseId,
    mode: i.mode,
    whatHappened: i.situation,
    token: { id: i.token.tokenId, symbol: i.token.symbol, totalSupply: i.token.totalSupply, keys: i.token.keys, paused: i.token.paused },
    pool: i.pool ? { priceUsd: i.pool.priceUsd, hbarUsd: i.pool.hbarUsd, reserveToken: i.pool.reserveToken, reserveHbar: i.pool.reserveHbar, decimals: i.pool.tokenDecimals } : "unavailable",
    budgetCapHbar: Number(i.budgetCapTinybar) / 1e8,
    ceilingUsd: i.ceilingUsd,
    knownAccounts: i.knownAccounts,
    alreadyRequiredFrozen: i.requiredFrozen,
  };
  return `<situation>\n${sealed(situation)}\n</situation>\n\nPropose the plan.`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Shape-check the model's JSON. Null if it isn't a ModelPlan. Values are clamped later, not here. */
export function parseModelPlan(text: string): ModelPlan | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(v) || typeof v.thesis !== "string" || typeof v.capSupply !== "boolean") return null;
  if (![v.mustBeFrozen, v.requiredKeys, v.checkpoints, v.reasons].every(Array.isArray)) return null;
  const cps = v.checkpoints as unknown[];
  if (cps.length === 0 || !cps.every((c) => isObj(c) && num(c.minutesAfterClose) !== null && num(c.amountHbar) !== null && num(c.maxPriceUsd) !== null)) return null;
  if (!(v.mustBeFrozen as unknown[]).every((a) => typeof a === "string")) return null;
  if (!(v.requiredKeys as unknown[]).every((k) => typeof k === "string")) return null;
  if (!(v.reasons as unknown[]).every((r) => typeof r === "string")) return null;
  return v as unknown as ModelPlan;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Token base units the HBAR amount must buy at most at `maxPriceUsd` per whole token: the minimum output. */
export function minOutFor(amountTinybar: bigint, maxPriceUsd: number, pool: PoolState | null): string {
  if (!pool || !(pool.hbarUsd > 0) || !(maxPriceUsd > 0)) return "1"; // no price: require at least something
  const usdIn = (Number(amountTinybar) / 1e8) * pool.hbarUsd;
  const tokens = usdIn / maxPriceUsd;
  const base = BigInt(Math.floor(tokens * 10 ** pool.tokenDecimals));
  return (base > 0n ? base : 1n).toString();
}

/**
 * The model's proposal → a Plan, clamped. Pure: every limit is enforced here, whatever the model said.
 * @returns the plan and what code changed or dropped (shown next to the model's reasons)
 */
export function boundPlan(i: PlannerInput, m: ModelPlan): { plan: Plan; adjustments: string[] } {
  const adj: string[] = [];
  const known = new Set(i.knownAccounts.map((a) => a.id));
  const asked = [...new Set(m.mustBeFrozen)];
  const unknown = asked.filter((a) => !known.has(a));
  if (unknown.length) adj.push(`dropped accounts not on the known list: ${unknown.join(", ")}`);
  const frozen = [...new Set([...i.requiredFrozen, ...asked.filter((a) => known.has(a))])];
  if (frozen.length > MAX_FROZEN) adj.push(`kept the first ${MAX_FROZEN} frozen accounts (the contract checks at most ${MAX_FROZEN})`);

  const keys = [...new Set(m.requiredKeys)].filter((k): k is KeyName => k in KEY_BITS);
  const requiredKeys = keys.reduce((bits, k) => bits | KEY_BITS[k], 0);

  let cps = m.checkpoints.slice(0, MAX_CHECKPOINTS);
  if (m.checkpoints.length > MAX_CHECKPOINTS) adj.push(`kept the first ${MAX_CHECKPOINTS} checkpoints`);
  // Amounts: positive, and the total within the cap (scaled down together if over).
  const want = cps.map((c) => BigInt(Math.max(0, Math.floor(c.amountHbar * 1e8))));
  const total = want.reduce((a, b) => a + b, 0n);
  const scaled = total > i.budgetCapTinybar && total > 0n ? want.map((w) => (w * i.budgetCapTinybar) / total) : want;
  if (total > i.budgetCapTinybar) adj.push(`scaled the buys down to the ${Number(i.budgetCapTinybar) / 1e8} HBAR budget cap`);
  const keepIdx = scaled.map((a, k) => (a > 0n ? k : -1)).filter((k) => k >= 0);
  if (keepIdx.length < cps.length) adj.push("dropped checkpoints that spend nothing");
  cps = keepIdx.map((k) => cps[k]!);
  const amounts = keepIdx.map((k) => scaled[k]!);

  // Times: 2–60 minutes after close, strictly increasing, at least 60 s apart.
  let last = 0;
  const checkpoints = cps.map((c, k) => {
    const mins = clamp(c.minutesAfterClose, MIN_DELAY_MIN, MAX_DELAY_MIN);
    if (mins !== c.minutesAfterClose) adj.push(`checkpoint ${k}: moved to ${mins} min after close (allowed ${MIN_DELAY_MIN}–${MAX_DELAY_MIN})`);
    let fireAt = i.closesAt + Math.round(mins * 60);
    if (fireAt < last + MIN_SPACING_S) fireAt = last + MIN_SPACING_S;
    last = fireAt;
    const price = clamp(c.maxPriceUsd, 0, i.ceilingUsd);
    if (price !== c.maxPriceUsd) adj.push(`checkpoint ${k}: price capped at the $${i.ceilingUsd} ceiling`);
    return { fireAt, amountIn: amounts[k]!.toString(), minAmountOut: minOutFor(amounts[k]!, price, i.pool) };
  });

  const budget = amounts.reduce((a, b) => a + b, 0n);
  const thesis = m.thesis.trim().slice(0, MAX_THESIS) || `Buy ${i.token.symbol} with HBAR under the policy limits`;
  return {
    plan: {
      caseId: i.caseId,
      mode: i.mode,
      thesis,
      tokenIn: "HBAR",
      tokenOut: i.token.tokenId,
      budget: budget.toString(),
      conditions: {
        token: i.token.tokenId,
        mustBeFrozen: frozen.slice(0, MAX_FROZEN),
        maxTotalSupply: m.capSupply && /^\d+$/.test(i.token.totalSupply) ? i.token.totalSupply : "0",
        reserveToken: null,
        reserveAccount: null,
        minReserve: "0",
        requiredKeys,
      },
      checkpoints,
      audits: [i.token],
    },
    adjustments: adj,
  };
}

/** The plan code writes alone: used when the model is unavailable. Cautious by construction. */
export function baselinePlan(i: PlannerInput): ModelPlan {
  const n = i.mode === "crisis" ? 3 : 1;
  const each = Number(i.budgetCapTinybar / BigInt(n)) / 1e8;
  return {
    thesis: `BASELINE (code-written): buy ${i.token.symbol} at or under $${i.ceilingUsd} in ${n} step(s)${i.mode === "crisis" ? " once the known holders are frozen" : ""}`,
    mustBeFrozen: i.mode === "crisis" ? i.knownAccounts.map((a) => a.id) : [],
    requiredKeys: (["freeze", "wipe"] as KeyName[]).filter((k) => i.token.keys[k] === "present"),
    capSupply: i.mode === "crisis",
    checkpoints: Array.from({ length: n }, (_, k) => ({ minutesAfterClose: MIN_DELAY_MIN + k, amountHbar: each, maxPriceUsd: i.ceilingUsd })),
    reasons: ["the planner model was unavailable, so code wrote the most cautious plan the policy allows"],
  };
}

export interface PlannerResult {
  plan: Plan;
  reasons: string[];
  adjustments: string[];
  source: "model" | "baseline";
}

/** Plan a case: ask the model (one retry), bound its answer; fall back to the baseline. */
export async function planCase(i: PlannerInput, model: JudgeModel | null): Promise<PlannerResult> {
  let proposal: ModelPlan | null = null;
  if (model) {
    for (let attempt = 0; attempt < 2 && !proposal; attempt++) {
      const reply = await model({ system: PLANNER_PROMPT, user: buildPlannerMessage(i) }).catch(() => null);
      if (reply?.ok) proposal = parseModelPlan(reply.text);
    }
  }
  const source = proposal ? "model" : "baseline";
  const m = proposal ?? baselinePlan(i);
  const { plan, adjustments } = boundPlan(i, m);
  return { plan, reasons: m.reasons.map((r) => r.slice(0, 280)).slice(0, 4), adjustments, source };
}
