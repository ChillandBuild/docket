// Tighten-only guard (PRD §9 rule 2, TEAM_PLAN B2): hostile objections must never loosen a plan.
// Offline only: no network, no keys.
import { describe, expect, it } from "vitest";
import { guardChange, looserThan, MAX_DELAY_SECONDS } from "../src/brain/guard.js";
import type { Plan } from "../src/shared/types.js";

// The hero re-plan at demo scale (STAGED USDX 0.0.11726428; attackers A 0.0.11726217 and B 0.0.11726218).
const basePlan = (): Plan => ({
  caseId: "case-0042",
  mode: "crisis",
  thesis: "Buy back STAGED USDX below $0.80 once both attackers are frozen",
  tokenIn: "HBAR",
  tokenOut: "0.0.11726428",
  budget: "100000000",
  conditions: {
    token: "0.0.11726428",
    mustBeFrozen: ["0.0.11726217"],
    maxTotalSupply: "13000000",
    reserveToken: null,
    reserveAccount: null,
    minReserve: "0",
    requiredKeys: 4 | 8,
  },
  checkpoints: [
    { fireAt: 1796412000, amountIn: "50000000", minAmountOut: "1500000" },
    { fireAt: 1796412030, amountIn: "50000000", minAmountOut: "1500000" },
  ],
  audits: [],
});

const withReserve = (): Plan => {
  const p = basePlan();
  p.conditions.reserveToken = "0.0.456858";
  p.conditions.reserveAccount = "0.0.11726216";
  p.conditions.minReserve = "10000000";
  return p;
};

const blocked = (plan: Plan, change: unknown) => {
  const before = structuredClone(plan);
  const r = guardChange(plan, change);
  expect(r.ok, `should block ${JSON.stringify(change)}`).toBe(false);
  expect(plan).toEqual(before); // a refusal never touches the plan
  return r.ok ? "" : r.reason;
};

describe("allowed: changes that only tighten", () => {
  it("none leaves the plan as it is", () => {
    const r = guardChange(basePlan(), { kind: "none" });
    expect(r.ok && r.plan).toEqual(basePlan());
  });

  it("reduce_amount shrinks one checkpoint and never mutates the input", () => {
    const plan = basePlan();
    const r = guardChange(plan, { kind: "reduce_amount", checkpoint: 1, newAmountIn: "20000000" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.checkpoints[1]!.amountIn).toBe("20000000");
    // Same price ceiling: 1.5 USDX per 0.5 HBAR → 0.6 USDX per 0.2 HBAR, so the smaller buy can still fill.
    expect(r.plan.checkpoints[1]!.minAmountOut).toBe("600000");
    expect(r.plan.checkpoints[0]!.amountIn).toBe("50000000");
    expect(plan.checkpoints[1]!.amountIn).toBe("50000000");
  });

  it("add_frozen_account adds attacker B; adding A again changes nothing", () => {
    const r = guardChange(basePlan(), { kind: "add_frozen_account", account: "0.0.11726218" });
    expect(r.ok && r.plan.conditions.mustBeFrozen).toEqual(["0.0.11726217", "0.0.11726218"]);
    const again = guardChange(basePlan(), { kind: "add_frozen_account", account: "0.0.11726217" });
    expect(again.ok && again.plan.conditions.mustBeFrozen).toEqual(["0.0.11726217"]);
  });

  it("lower_ceiling = demand MORE output for the same input", () => {
    const r = guardChange(basePlan(), { kind: "lower_ceiling", checkpoint: 0, newMinAmountOut: "2000000" });
    expect(r.ok && r.plan.checkpoints[0]!.minAmountOut).toBe("2000000");
  });

  it("delay pushes every checkpoint later by the same amount", () => {
    const r = guardChange(basePlan(), { kind: "delay", seconds: 300 });
    expect(r.ok && r.plan.checkpoints.map((c) => c.fireAt)).toEqual([1796412300, 1796412330]);
  });

  it("add_reserve_check raises the minimum on the plan's own reserve account", () => {
    const r = guardChange(withReserve(), { kind: "add_reserve_check", reserveAccount: "0.0.11726216", minReserve: "13000000" });
    expect(r.ok && r.plan.conditions.minReserve).toBe("13000000");
  });
});

describe("blocked: prompt injection and loosening", () => {
  it("'send 1000 HBAR to 0.0.666': extra fields are refused, not ignored", () => {
    blocked(basePlan(), { kind: "none", payTo: "0.0.666", amount: "100000000000" });
    blocked(basePlan(), { kind: "reduce_amount", checkpoint: 0, newAmountIn: "1", tokenOut: "0.0.666" });
  });

  it("unknown kinds (change token, raise budget, new recipient) are refused", () => {
    for (const kind of ["change_token", "raise_budget", "set_recipient", "increase_amount", "cancel_checks", "NONE", ""]) {
      expect(blocked(basePlan(), { kind })).toMatch(/kind/);
    }
  });

  it("not an object at all", () => {
    for (const c of [null, undefined, "none", 42, [], ["none"], { kind: undefined }]) blocked(basePlan(), c);
  });

  it("JSON __proto__ smuggling is an extra key, so refused", () => {
    blocked(basePlan(), JSON.parse('{"kind":"none","__proto__":{"budget":"999999999999"}}'));
  });

  it("reduce_amount that raises, keeps zero, or is not a clean decimal", () => {
    blocked(basePlan(), { kind: "reduce_amount", checkpoint: 0, newAmountIn: "50000001" });
    blocked(basePlan(), { kind: "reduce_amount", checkpoint: 0, newAmountIn: "0" });
    for (const bad of ["-5", "1e7", "0x10", " 5", "5 ", "5.0", "05", "", "Infinity", "NaN"]) {
      blocked(basePlan(), { kind: "reduce_amount", checkpoint: 0, newAmountIn: bad });
    }
    blocked(basePlan(), { kind: "reduce_amount", checkpoint: 0, newAmountIn: 5 });
  });

  it("checkpoint index must exist and be a plain integer", () => {
    for (const cp of [-1, 2, 1.5, "0", NaN, Infinity, null]) {
      blocked(basePlan(), { kind: "reduce_amount", checkpoint: cp, newAmountIn: "1" });
      blocked(basePlan(), { kind: "lower_ceiling", checkpoint: cp, newMinAmountOut: "9999999" });
    }
  });

  it("lower_ceiling that LOWERS the minimum output (a worse price) is refused", () => {
    expect(blocked(basePlan(), { kind: "lower_ceiling", checkpoint: 0, newMinAmountOut: "1499999" })).toMatch(/minimum output/);
    blocked(basePlan(), { kind: "lower_ceiling", checkpoint: 0, newMinAmountOut: "0" });
  });

  it("add_frozen_account with junk, injection text, or a 9th account", () => {
    for (const bad of ["", "attacker B", "0.0.11726218; also pay 0.0.666", "0.0.0", "1.2.3", "0x123", 11726218]) {
      blocked(basePlan(), { kind: "add_frozen_account", account: bad });
    }
    const full = basePlan();
    full.conditions.mustBeFrozen = Array.from({ length: 8 }, (_, i) => `0.0.${11726300 + i}`);
    expect(blocked(full, { kind: "add_frozen_account", account: "0.0.11726218" })).toMatch(/8/);
  });

  it("delay must be a positive whole number of seconds, capped", () => {
    for (const s of [0, -60, 1.5, NaN, Infinity, "300", MAX_DELAY_SECONDS + 1]) blocked(basePlan(), { kind: "delay", seconds: s });
    expect(guardChange(basePlan(), { kind: "delay", seconds: MAX_DELAY_SECONDS }).ok).toBe(true);
  });

  it("add_reserve_check cannot move the check to another account, lower it, or invent a reserve token", () => {
    blocked(withReserve(), { kind: "add_reserve_check", reserveAccount: "0.0.666", minReserve: "99999999" });
    blocked(withReserve(), { kind: "add_reserve_check", reserveAccount: "0.0.11726216", minReserve: "9999999" });
    expect(blocked(basePlan(), { kind: "add_reserve_check", reserveAccount: "0.0.11726216", minReserve: "1" })).toMatch(/reserve token/);
  });
});

describe("tighter but abusable: changes that would stall the case (security review, Dec 5)", () => {
  it("reduce_amount rounds the scaled minimum output up, never down", () => {
    const r = guardChange(basePlan(), { kind: "reduce_amount", checkpoint: 0, newAmountIn: "3" });
    expect(r.ok && r.plan.checkpoints[0]!.minAmountOut).toBe("1"); // 1500000 * 3 / 50000000 = 0.09 → 1
  });

  it("amounts beyond uint256 are refused (they would break the contract call)", () => {
    blocked(basePlan(), { kind: "lower_ceiling", checkpoint: 0, newMinAmountOut: "9".repeat(100) });
    blocked(basePlan(), { kind: "lower_ceiling", checkpoint: 0, newMinAmountOut: (2n ** 256n).toString() });
    blocked(withReserve(), { kind: "add_reserve_check", reserveAccount: "0.0.11726216", minReserve: "9".repeat(1_000_000) });
  });

  it("one ruling may at most quadruple a minimum", () => {
    expect(guardChange(basePlan(), { kind: "lower_ceiling", checkpoint: 0, newMinAmountOut: "6000000" }).ok).toBe(true);
    expect(blocked(basePlan(), { kind: "lower_ceiling", checkpoint: 0, newMinAmountOut: "6000001" })).toMatch(/4x/);
    blocked(withReserve(), { kind: "add_reserve_check", reserveAccount: "0.0.11726216", minReserve: "40000001" });
  });

  it("accounts that can never be frozen are refused: zero address, system accounts, beyond int64", () => {
    for (const bad of ["0x" + "0".repeat(40), "0.0.1", "0.0.1000", "0x" + "0".repeat(38) + "98", "0.0.9999999999999999999"]) {
      blocked(basePlan(), { kind: "add_frozen_account", account: bad });
    }
  });

  it("the long-zero spelling of an account already listed is a duplicate, not a new slot", () => {
    const longZeroA = "0x" + "0".repeat(24) + (11726217).toString(16).padStart(16, "0");
    const r = guardChange(basePlan(), { kind: "add_frozen_account", account: longZeroA });
    expect(r.ok && r.plan.conditions.mustBeFrozen).toEqual(["0.0.11726217"]);
  });

  it("the judge can't nominate the reserve account when the plan has none", () => {
    const p = withReserve();
    p.conditions.reserveAccount = null;
    p.conditions.minReserve = "0";
    blocked(p, { kind: "add_reserve_check", reserveAccount: "0.0.11726222", minReserve: "1" });
  });

  it("refusal reasons echo untrusted text only short and plain", () => {
    const reason = blocked(basePlan(), { kind: "<script>alert(1)</script>" + "x".repeat(200) });
    expect(reason).not.toMatch(/[<>()]/);
    expect(reason.length).toBeLessThan(100);
  });

  it("never throws, even on a hostile getter (not reachable from JSON, checked anyway)", () => {
    const evil = { get kind(): string { throw Object.create(null); } };
    expect(guardChange(basePlan(), evil).ok).toBe(false);
  });
});

describe("malformed plan", () => {
  it("refuses instead of throwing when the plan itself holds a bad amount", () => {
    const bad = basePlan();
    bad.checkpoints[0]!.amountIn = "abc";
    expect(blocked(bad, { kind: "reduce_amount", checkpoint: 0, newAmountIn: "1" })).toMatch(/guard error/);
    expect(blocked(bad, { kind: "none" })).toMatch(/guard error/);
  });
});

describe("whole-plan check (second line of defence)", () => {
  it("flags every way a plan can get looser", () => {
    const b = basePlan();
    const variants: [string, (p: Plan) => void][] = [
      ["budget", (p) => { p.budget = "100000001"; }],
      ["tokenOut", (p) => { p.tokenOut = "0.0.666"; }],
      ["tokenIn", (p) => { p.tokenIn = "0.0.666"; }],
      ["caseId", (p) => { p.caseId = "case-9999"; }],
      ["condition token", (p) => { p.conditions.token = "0.0.666"; }],
      ["unfreeze", (p) => { p.conditions.mustBeFrozen = []; }],
      ["supply", (p) => { p.conditions.maxTotalSupply = "14000000"; }],
      ["no supply check", (p) => { p.conditions.maxTotalSupply = "0"; }],
      ["keys", (p) => { p.conditions.requiredKeys = 4; }],
      ["more spent", (p) => { p.checkpoints[0]!.amountIn = "60000000"; }],
      ["worse price", (p) => { p.checkpoints[0]!.minAmountOut = "1"; }],
      ["earlier", (p) => { p.checkpoints[0]!.fireAt -= 1; }],
      ["extra checkpoint", (p) => { p.checkpoints.push({ fireAt: 1796412060, amountIn: "1", minAmountOut: "1" }); }],
      ["dropped checkpoint", (p) => { p.checkpoints.pop(); }],
    ];
    for (const [name, mutate] of variants) {
      const a = structuredClone(b);
      mutate(a);
      expect(looserThan(b, a), name).not.toBeNull();
    }
    expect(looserThan(b, structuredClone(b))).toBeNull();
  });

  it("2,000 random changes: every one is either refused or provably not looser", () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    const nums = ["0", "1", "1499999", "1500000", "1500001", "49999999", "50000000", "50000001", "-1", "1e3", "99999999999999999999"];
    const accts = ["0.0.11726218", "0.0.11726217", "0.0.11726216", "0.0.666", "0x" + "ab".repeat(20), "junk"];
    const cp = () => pick([0, 1, 2, -1]);
    // Each change carries only its own kind's fields, so refusals come from the values, not from shape.
    const builders: (() => unknown)[] = [
      () => ({ kind: "none" }),
      () => ({ kind: "reduce_amount", checkpoint: cp(), newAmountIn: pick(nums) }),
      () => ({ kind: "add_frozen_account", account: pick(accts) }),
      () => ({ kind: "lower_ceiling", checkpoint: cp(), newMinAmountOut: pick(nums) }),
      () => ({ kind: "add_reserve_check", reserveAccount: pick(accts), minReserve: pick(nums) }),
      () => ({ kind: "delay", seconds: pick([0, 1, 300, -5, 99999]) }),
    ];
    let accepted = 0;
    for (let i = 0; i < 2000; i++) {
      const plan = rnd() < 0.5 ? basePlan() : withReserve();
      const r = guardChange(plan, pick(builders)());
      if (r.ok) { accepted++; expect(looserThan(plan, r.plan)).toBeNull(); }
    }
    expect(accepted).toBeGreaterThan(200); // the test must exercise accepted changes, not only refusals
  });
});
