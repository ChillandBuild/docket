// B4 re-plan (crisis step 9): cancel a revision, book the next, watch it; never looser. And the store's view of it.
import { describe, expect, it } from "vitest";
import { createMockHedera } from "../src/hedera/index.js";
import { looserReplan, replanCase } from "../src/brain/lifecycle.js";
import { buildCase, type LoggedEntry } from "../src/api/store.js";
import type { Plan } from "../src/shared/types.js";

const A = "0.0.11726217";
const B = "0.0.11726218";
const now = Math.floor(Date.now() / 1000);
const old: Plan = {
  caseId: "case-0042", mode: "crisis", thesis: "STAGED", tokenIn: "HBAR", tokenOut: "0.0.11726428", budget: "100000000",
  conditions: { token: "0.0.11726428", mustBeFrozen: [A, B], maxTotalSupply: "15000000", reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: 12 },
  checkpoints: [
    { fireAt: now - 600, amountIn: "50000000", minAmountOut: "1500000" },
    { fireAt: now - 540, amountIn: "50000000", minAmountOut: "1500000" },
  ],
  audits: [],
};
// After the wipe: supply fell, so the cap tightens; new times; same price, same spend.
const next: Plan = {
  ...old,
  conditions: { ...old.conditions, maxTotalSupply: "13000000" },
  checkpoints: old.checkpoints.map((c, i) => ({ ...c, fireAt: now + 120 + 60 * i })),
};

describe("looserReplan", () => {
  it("accepts a stricter or equal plan", () => {
    expect(looserReplan(old, next)).toBeNull();
  });
  it.each([
    ["raises the budget", { ...next, budget: "200000000" }],
    ["spends more", { ...next, checkpoints: [...next.checkpoints, { fireAt: now + 300, amountIn: "1", minAmountOut: "1" }] }],
    ["drops a frozen account", { ...next, conditions: { ...next.conditions, mustBeFrozen: [A] } }],
    ["drops a key", { ...next, conditions: { ...next.conditions, requiredKeys: 4 } }],
    ["removes the supply cap", { ...next, conditions: { ...next.conditions, maxTotalSupply: "0" } }],
    ["raises the supply cap", { ...next, conditions: { ...next.conditions, maxTotalSupply: "20000000" } }],
    ["accepts a worse price", { ...next, checkpoints: [{ ...next.checkpoints[0]!, minAmountOut: "1000000" }, next.checkpoints[1]!] }],
    ["changes the token", { ...next, tokenOut: "0.0.9", conditions: { ...next.conditions, token: "0.0.9" } }],
  ])("refuses a re-plan that %s", (_, p) => {
    expect(looserReplan(old, p as Plan)).not.toBeNull();
  });
});

describe("replanCase", () => {
  it("cancels revision 0, books revision 1, logs it, and watches revision 1 only", async () => {
    const h = createMockHedera();
    const cancelled: number[] = [];
    const realCancel = h.cancelPlan.bind(h);
    h.cancelPlan = async (id, rev) => (cancelled.push(rev ?? 0), realCancel(id, rev));
    h.checkpointEvents = async (caseId) => {
      const ev = { caseId, onchainCaseId: "0x", txHash: "0xab", consensusAt: "0.0", link: "https://hashscan.io/testnet/transaction/1.2" };
      return [
        { ...ev, kind: "failed", revision: 0, index: 0, code: 1, codeName: "NOT_FROZEN" },
        { ...ev, kind: "passed", revision: 1, index: 0, amountIn: "50000000", amountOut: "1600000" },
        { ...ev, kind: "passed", revision: 1, index: 1, amountIn: "50000000", amountOut: "1550000" },
      ];
    };
    const r = await replanCase({ hedera: h, sleep: async () => {} }, { old, next, fromRevision: 0 });
    expect(r.refused).toBeNull();
    expect(cancelled).toEqual([0]);
    expect(r.scheduled?.revision).toBe(1);
    expect(h.state.plans.get("case-0042#1")?.conditions.maxTotalSupply).toBe("13000000");
    expect(r.checkpoints.map((e) => [e.revision, e.index, e.kind])).toEqual([[1, 0, "passed"], [1, 1, "passed"]]);
    const kinds = h.state.log.map((e) => e.kind);
    expect(kinds).toEqual(["PLAN_SCHEDULED", "CHECKPOINT", "CHECKPOINT"]);
    expect(h.state.log[0]!.data).toMatchObject({ revision: 1, replacesRevision: 0 });
    expect(h.state.log[1]!.data).toMatchObject({ revision: 1, kind: "passed" });
  });

  it("books nothing and logs CHANGE_BLOCKED when the new plan is looser", async () => {
    const h = createMockHedera();
    const r = await replanCase({ hedera: h }, { old, next: { ...next, budget: "999999999" }, fromRevision: 0 });
    expect(r.refused).toMatch(/budget/);
    expect(r.scheduled).toBeNull();
    expect(h.state.plans.size).toBe(0);
    expect(h.state.log.map((e) => e.kind)).toEqual(["CHANGE_BLOCKED"]);
  });
});

describe("store: a case with a re-plan", () => {
  const e = (kind: LoggedEntry["kind"], data: unknown, logSeq: number): LoggedEntry => ({ kind, caseId: "case-0042", at: "", data, logSeq, consensusAt: "" });
  const entries = [
    e("CASE_OPENED", { name: "case-0042.docket.eth", expiry: now - 900, plan: old }, 1),
    e("CASE_CLOSED", { conditions: old.conditions }, 2),
    e("PLAN_SCHEDULED", { revision: 0, scheduled: [{ index: 0, fireAt: now - 600 }, { index: 1, fireAt: now - 540 }], conditions: old.conditions }, 3),
    e("CHECKPOINT", { index: 0, kind: "failed", codeName: "NOT_FROZEN" }, 4), // old entry, no revision field
    e("CHECKPOINT", { revision: 0, index: 1, kind: "failed", codeName: "NOT_FROZEN" }, 5),
    e("PLAN_SCHEDULED", { revision: 1, replacesRevision: 0, scheduled: [{ index: 0, fireAt: now + 120 }, { index: 1, fireAt: now + 180 }], conditions: next.conditions }, 6),
  ];

  it("shows every booking, takes the latest as the plan in force, and isn't done until revision 1 finishes", () => {
    const c = buildCase("case-0042", entries, now, "0.0.2")!;
    expect(c.schedules.map((s) => [s.revision, s.replacesRevision])).toEqual([[0, null], [1, 0]]);
    expect(c.schedule?.revision).toBe(1);
    expect(c.finalConditions?.maxTotalSupply).toBe("13000000");
    expect(c.status).toBe("scheduled"); // revision 0's two refusals don't finish revision 1
    expect(c.checkpoints.map((k) => [k.revision, k.index])).toEqual([[0, 0], [0, 1]]);

    const done = buildCase("case-0042", [
      ...entries,
      e("CHECKPOINT", { revision: 1, index: 0, kind: "passed", amountIn: "50000000", amountOut: "1600000" }, 7),
      e("CHECKPOINT", { revision: 1, index: 1, kind: "passed", amountIn: "50000000", amountOut: "1550000" }, 8),
    ], now, "0.0.2")!;
    expect(done.status).toBe("done");
  });
});
