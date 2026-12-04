// Tighten-only guard: PRD §9 rule 2 and TEAM_PLAN B2. CLAUDE.md rule 4: code enforces this, not the model.
//
// The judge (an LLM reading untrusted objection text) proposes a PlanChange. This file decides whether
// it may touch the plan. Two layers:
//   1. Per-kind rules: the change must be well-formed and strictly no looser than the plan.
//   2. looserThan(): the whole new plan is re-checked against the old one, so a bug in layer 1
//      still cannot let a looser plan out.
// Anything unclear is refused, never repaired. A refusal is logged as CHANGE_BLOCKED by the caller.
//
// "Tighter" can still be abused to stall a case (a freeze that can never happen, a price no pool gives).
// The bounds below keep each step realistic; the caller (case lifecycle, B4) also caps upheld rulings
// per case and the total delay against the case's own clock, which this file cannot see.
import type { Checkpoint, Plan, PlanChange } from "../shared/types.js";

/** Longest delay one ruling may add. HIP-1215's own maximum delay is unverified (CLAUDE.md). */
export const MAX_DELAY_SECONDS = 3600;
/** Docket.sol checks at most 8 frozen accounts (Conditions.mustBeFrozen). */
export const MAX_FROZEN_ACCOUNTS = 8;
/** One ruling may at most quadruple a minimum (price or reserve): stricter, but still fillable. */
export const MAX_TIGHTEN_FACTOR = 4n;
/** Hedera's system accounts 0.0.1–0.0.1000 (and 0.0.0) are never a real holder to freeze. */
const MIN_USER_ACCOUNT = 1001n;
const MAX_ACCOUNT_NUM = 2n ** 63n - 1n;
const MAX_UINT256 = 2n ** 256n - 1n;

export type GuardResult =
  | { ok: true; plan: Plan; change: PlanChange }
  | { ok: false; reason: string };

const FIELDS: Record<PlanChange["kind"], readonly string[]> = {
  none: [],
  reduce_amount: ["checkpoint", "newAmountIn"],
  add_frozen_account: ["account"],
  lower_ceiling: ["newMinAmountOut", "checkpoint"],
  add_reserve_check: ["reserveAccount", "minReserve"],
  delay: ["seconds"],
};

const DECIMAL = /^(0|[1-9]\d{0,77})$/; // base units: no sign, spaces, exponent or 0x; ≤ 78 digits (uint256)
const HEDERA_ID = /^0\.0\.([1-9]\d{0,18})$/;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const LONG_ZERO = /^0x0{24}([0-9a-fA-F]{16})$/; // 0.0.n written as an EVM address

/** A uint256 amount as a clean decimal string, or null. */
function amount(v: unknown): bigint | null {
  if (typeof v !== "string" || !DECIMAL.test(v)) return null;
  const n = BigInt(v);
  return n <= MAX_UINT256 ? n : null;
}

/**
 * One spelling per account, so duplicates and comparisons can't be dodged: "0.0.n" for Hedera IDs and
 * long-zero addresses, lowercase for other EVM addresses (ECDSA aliases). Null if it can't be a real holder.
 */
export function canonicalAccount(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const id = HEDERA_ID.exec(v);
  const longZero = LONG_ZERO.exec(v);
  const num = id ? BigInt(id[1]!) : longZero ? BigInt("0x" + longZero[1]!) : null;
  if (num !== null) return num >= MIN_USER_ACCOUNT && num <= MAX_ACCOUNT_NUM ? `0.0.${num}` : null;
  return EVM_ADDRESS.test(v) ? v.toLowerCase() : null;
}

const sameAccount = (a: string | null, b: string | null) => {
  const ca = canonicalAccount(a), cb = canonicalAccount(b);
  return ca !== null && ca === cb;
};

const isIndex = (v: unknown, plan: Plan): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v < plan.checkpoints.length;

/** Untrusted text echoed into a reason: short and plain, because reasons reach the HCS log and the page. */
const show = (v: unknown): string => {
  let s: string;
  try { s = typeof v === "string" ? v : JSON.stringify(v) ?? typeof v; } catch { s = typeof v; }
  const clean = s.replace(/[^\w.\- ]/g, "?");
  return clean.length > 40 ? `${clean.slice(0, 40)}…` : clean;
};

const refuse = (reason: string): GuardResult => ({ ok: false, reason });

/**
 * Apply a proposed change only if it tightens the plan. Never mutates `plan`, never throws.
 * @param change untrusted: whatever the judge returned, before any type check
 */
export function guardChange(plan: Plan, change: unknown): GuardResult {
  try {
    return applyChange(plan, change);
  } catch {
    // A malformed plan (e.g. a non-decimal amount from a planner bug) makes BigInt throw: refuse, don't crash.
    return refuse("guard error: the plan or the change could not be read");
  }
}

function applyChange(plan: Plan, change: unknown): GuardResult {
  if (typeof change !== "object" || change === null || Array.isArray(change)) return refuse("change is not an object");
  const c = change as Record<string, unknown>;
  const kind = c.kind;
  if (typeof kind !== "string" || !Object.hasOwn(FIELDS, kind)) return refuse(`unknown change kind ${show(kind)}`);
  const allowed = FIELDS[kind as PlanChange["kind"]];
  const extra = Object.keys(c).filter((k) => k !== "kind" && !allowed.includes(k));
  if (extra.length) return refuse(`unexpected fields for ${kind}: ${show(extra.join(","))}`);

  const next = structuredClone(plan);
  let clean: PlanChange;

  switch (kind) {
    case "none":
      clean = { kind: "none" };
      break;

    case "reduce_amount": {
      if (!isIndex(c.checkpoint, plan)) return refuse("reduce_amount: no such checkpoint");
      const newIn = amount(c.newAmountIn);
      if (newIn === null) return refuse("reduce_amount: amount is not a clean decimal string");
      const cp = next.checkpoints[c.checkpoint] as Checkpoint;
      const oldIn = BigInt(cp.amountIn);
      if (newIn === 0n) return refuse("reduce_amount: zero would leave an empty swap; use delay or none");
      if (newIn > oldIn) return refuse("reduce_amount: new amount is larger than the current one");
      // Keep the same price ceiling: the minimum output shrinks with the input (rounded up, never down).
      // Without this, a smaller swap would need a far better price and could never fill.
      const oldMin = BigInt(cp.minAmountOut);
      cp.amountIn = newIn.toString();
      cp.minAmountOut = ((oldMin * newIn + oldIn - 1n) / oldIn).toString();
      clean = { kind, checkpoint: c.checkpoint, newAmountIn: cp.amountIn };
      break;
    }

    case "add_frozen_account": {
      const account = canonicalAccount(c.account);
      if (account === null) return refuse("add_frozen_account: not a real account (0.0.n above 0.0.1000, or an EVM address)");
      const list = next.conditions.mustBeFrozen;
      if (!list.some((a) => sameAccount(a, account))) {
        if (list.length >= MAX_FROZEN_ACCOUNTS) return refuse(`add_frozen_account: the contract checks at most ${MAX_FROZEN_ACCOUNTS} accounts`);
        list.push(account);
      }
      clean = { kind, account };
      break;
    }

    case "lower_ceiling": {
      // "Lower the price ceiling" = demand a HIGHER minimum output for the same input.
      // The locked type's name reads backwards; see .agents/projects/active-backlog.md.
      if (!isIndex(c.checkpoint, plan)) return refuse("lower_ceiling: no such checkpoint");
      const newMin = amount(c.newMinAmountOut);
      if (newMin === null) return refuse("lower_ceiling: amount is not a clean decimal string");
      const cp = next.checkpoints[c.checkpoint] as Checkpoint;
      const oldMin = BigInt(cp.minAmountOut);
      if (newMin < oldMin) return refuse("lower_ceiling: new minimum output is lower, which accepts a worse price");
      if (oldMin > 0n && newMin > oldMin * MAX_TIGHTEN_FACTOR) return refuse(`lower_ceiling: more than ${MAX_TIGHTEN_FACTOR}x the current minimum output in one ruling`);
      cp.minAmountOut = newMin.toString();
      clean = { kind, checkpoint: c.checkpoint, newMinAmountOut: cp.minAmountOut };
      break;
    }

    case "add_reserve_check": {
      const cond = next.conditions;
      // The change can't name a token, and letting the judge pick the account would let an objector
      // nominate an account they fund themselves. So it may only raise a reserve check the planner set up.
      if (cond.reserveToken === null || cond.reserveAccount === null) return refuse("add_reserve_check: the plan has no reserve token and account to check");
      if (!sameAccount(cond.reserveAccount, typeof c.reserveAccount === "string" ? c.reserveAccount : null)) {
        return refuse("add_reserve_check: would move the check to a different account");
      }
      const newMin = amount(c.minReserve);
      if (newMin === null || newMin === 0n) return refuse("add_reserve_check: minimum must be a positive decimal string");
      const oldMin = BigInt(cond.minReserve);
      if (newMin < oldMin) return refuse("add_reserve_check: new minimum is lower than the current one");
      if (oldMin > 0n && newMin > oldMin * MAX_TIGHTEN_FACTOR) return refuse(`add_reserve_check: more than ${MAX_TIGHTEN_FACTOR}x the current minimum in one ruling`);
      cond.minReserve = newMin.toString();
      clean = { kind, reserveAccount: cond.reserveAccount, minReserve: cond.minReserve };
      break;
    }

    case "delay": {
      const s = c.seconds;
      if (typeof s !== "number" || !Number.isInteger(s) || s <= 0 || s > MAX_DELAY_SECONDS) {
        return refuse(`delay: seconds must be a whole number from 1 to ${MAX_DELAY_SECONDS}`);
      }
      for (const cp of next.checkpoints) cp.fireAt += s;
      clean = { kind, seconds: s };
      break;
    }

    default:
      return refuse(`unknown change kind ${show(kind)}`);
  }

  const looser = looserThan(plan, next);
  if (looser) return refuse(`whole-plan check: ${looser}`);
  return { ok: true, plan: next, change: clean };
}

/**
 * Second line of defence: null if `after` is no looser than `before` in every respect, else the first reason.
 * Equal is fine; a different token, a bigger spend, a worse price, an earlier time or a dropped check is not.
 * Price is compared as a rate (minimum output per unit of input), so a smaller swap at the same price passes.
 */
export function looserThan(before: Plan, after: Plan): string | null {
  const same: (keyof Plan)[] = ["caseId", "mode", "tokenIn", "tokenOut", "budget"];
  for (const k of same) if (before[k] !== after[k]) return `${k} changed`;

  const b = before.conditions, a = after.conditions;
  if (a.token !== b.token) return "condition token changed";
  if (a.requiredKeys !== b.requiredKeys) return "required keys changed";
  if (a.maxTotalSupply !== b.maxTotalSupply) return "supply ceiling changed";
  if (!b.mustBeFrozen.every((x) => a.mustBeFrozen.some((y) => y === x || sameAccount(x, y)))) return "an account no longer has to be frozen";
  if (a.mustBeFrozen.length > MAX_FROZEN_ACCOUNTS) return "too many frozen accounts";
  if (a.reserveToken !== b.reserveToken) return "reserve token changed";
  if (a.reserveAccount !== b.reserveAccount) return "reserve account changed";
  if (BigInt(a.minReserve) < BigInt(b.minReserve)) return "reserve minimum lowered";

  if (after.checkpoints.length !== before.checkpoints.length) return "number of checkpoints changed";
  for (const [i, bc] of before.checkpoints.entries()) {
    const ac = after.checkpoints[i] as Checkpoint;
    const bIn = BigInt(bc.amountIn), aIn = BigInt(ac.amountIn);
    if (aIn > bIn) return `checkpoint ${i} spends more`;
    // after.min / after.in >= before.min / before.in, cross-multiplied to stay in integers.
    if (BigInt(ac.minAmountOut) * bIn < BigInt(bc.minAmountOut) * aIn) return `checkpoint ${i} accepts a worse price`;
    if (ac.fireAt < bc.fireAt) return `checkpoint ${i} fires earlier`;
  }
  return null;
}
