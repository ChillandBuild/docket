// runCase (B4) offline: mock Hedera module, fake ENS, fake judge, fake clock. No network.
import { describe, expect, it } from "vitest";
import { createMockHedera } from "../src/hedera/index.js";
import type { ObjectionRead } from "../src/hedera/types.js";
import type { JudgeModel, ModelRuling } from "../src/brain/judge.js";
import { MAX_UPHELD_PAYOUTS, PAYOUT_TINYBAR, runCase, type CaseDeps, type CaseOptions } from "../src/brain/lifecycle.js";
import type { Plan } from "../src/shared/types.js";

const USDX = "0.0.11726428";
const A = "0.0.11726217";
const B = "0.0.11726218";
const KAVYA = "0.0.5005001";
const SPAM = "0.0.5005002";
const FEE = 200000000n;
const WINDOW = 600;

const noChange: ModelRuling["change"] = {
  kind: "none", checkpoint: null, newAmountIn: null, account: null, newMinAmountOut: null, reserveAccount: null, minReserve: null, seconds: null,
};
const upheld = (change: Partial<ModelRuling["change"]>): ModelRuling => ({ verdict: "upheld", reason: "B holds USDX and isn't frozen.", change: { ...noChange, ...change } });
const rejected: ModelRuling = { verdict: "rejected", reason: "No evidence.", change: noChange };

/** Judge that upholds "freeze B" when the objection's own text claims it (B is in every prompt's evidence), else rejects. */
const freezeBJudge: JudgeModel = async ({ user }) => ({
  ok: true,
  text: JSON.stringify(user.includes("0.0.B,") || user.includes(`${B} holds`) ? upheld({ kind: "add_frozen_account", account: B }) : rejected),
});

function setup(over: { objections?: (now: number) => ObjectionRead[]; judge?: JudgeModel; listed?: Record<string, string | null> } = {}) {
  let t = Date.now();
  const hedera = createMockHedera();
  const listed: Record<string, string | null> = over.listed ?? {
    "kavya-bot.docket.eth": KAVYA, "spam-bot.docket.eth": SPAM, "anon.docket.eth": "0.0.5005003",
  };
  const ensCalls: string[] = [];
  if (over.objections) {
    const make = over.objections;
    hedera.readObjections = async (_topic, since) => make(Math.floor(t / 1000)).filter((o) => o.seq > since);
  }
  const deps: CaseDeps = {
    hedera,
    ens: {
      async openCase(caseId, _records, expiresAt) { ensCalls.push(`open ${caseId}`); return { name: `${caseId}.docket.eth`, expiry: expiresAt, txs: [] }; },
      async closeCase() { return { closed: true }; },
      async resolveHederaAccount(name) { ensCalls.push(`resolve ${name}`); return name in listed ? listed[name]! : null; },
    },
    judge: over.judge ?? freezeBJudge,
    mirrorGet: (async (path: string) => {
      if (path.startsWith("/topics/")) return { messages: [] };
      const acct = decodeURIComponent(/\/accounts\/([^/]+)\//.exec(path)?.[1] ?? "");
      return { tokens: [{ token_id: USDX, freeze_status: "UNFROZEN", balance: acct === B ? 2000000 : 0 }] };
    }) as CaseDeps["mirrorGet"],
    nowMs: () => t,
    sleep: async (ms) => { t += ms; },
  };
  const now = Math.floor(t / 1000);
  const plan: Plan = {
    caseId: "case-0003", mode: "crisis", thesis: "STAGED", tokenIn: "HBAR", tokenOut: USDX, budget: "100000000",
    conditions: { token: USDX, mustBeFrozen: [A], maxTotalSupply: "0", reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: 12 },
    checkpoints: [{ fireAt: now + WINDOW + 120, amountIn: "50000000", minAmountOut: "1500000" }],
    audits: [],
  };
  const opts: CaseOptions = { plan, topicId: "0.0.11725822", minFeeTinybar: FEE, poolId: null, windowSeconds: WINDOW, records: {}, holdingsAccounts: [A, B] };
  return { deps, opts, hedera, ensCalls, clock: () => t };
}

const obj = (seq: number, consensus: number, over: Partial<ObjectionRead> = {}): ObjectionRead => ({
  seq, consensusAt: `${consensus}.000000000`, payer: KAVYA, ensName: "kavya-bot.docket.eth", text: `${B} holds USDX, not frozen`,
  txId: `${KAVYA}@${consensus}.0`, feePaidTinybar: "200000000", malformed: false, ...over,
});

describe("runCase", () => {
  it("the demo story: kavya upheld and paid, spam rejected, anon refused, plan tightened and booked", async () => {
    const { deps, opts, hedera } = setup(); // the mock's own 3 objections
    const r = await runCase(deps, opts);

    expect(r.rulings.map((x) => [x.seq, x.verdict])).toEqual([[1, "upheld"], [2, "rejected"], [3, "refused"]]);
    expect(r.payouts).toHaveLength(1);
    expect(hedera.state.payouts).toEqual([`${KAVYA}:${PAYOUT_TINYBAR}:Docket case-0003 objection 1 upheld: fee back + reward`]);
    expect(r.rulings[0]!.payoutTxId).toBe(r.payouts[0]!.txId);
    expect(r.plan.conditions.mustBeFrozen).toEqual([A, B]);
    expect(hedera.state.plans.get("case-0003#0")?.conditions.mustBeFrozen).toEqual([A, B]);
    expect(r.checkpoints.map((e) => [e.index, e.kind, e.codeName])).toEqual([[0, "failed", "NOT_FROZEN"]]);

    const kinds = hedera.state.log.map((e) => e.kind);
    expect(kinds[0]).toBe("CASE_OPENED");
    expect(kinds).toContain("REFUSED");
    expect(kinds.indexOf("PAYOUT")).toBeGreaterThan(kinds.indexOf("RULING"));
    expect(kinds.slice(-3)).toEqual(["CASE_CLOSED", "PLAN_SCHEDULED", "CHECKPOINT"]);
    expect(hedera.state.log.every((e) => e.caseId === "case-0003")).toBe(true);
    expect(r.logFailures).toBe(0);
  });

  it(`pays at most ${MAX_UPHELD_PAYOUTS} upheld objections, but the 4th still tightens the plan`, async () => {
    const freezes = ["0.0.11726218", "0.0.11726221", "0.0.11726222", "0.0.11726223"];
    const judge: JudgeModel = async ({ user }) => {
      const acct = freezes.find((a) => user.includes(`freeze ${a}`))!;
      return { ok: true, text: JSON.stringify(upheld({ kind: "add_frozen_account", account: acct })) };
    };
    const { deps, opts, hedera } = setup({ judge, objections: (now) => freezes.map((a, i) => obj(i + 1, now, { text: `freeze ${a}` })) });
    const r = await runCase(deps, opts);

    expect(r.rulings.map((x) => x.verdict)).toEqual(["upheld", "upheld", "upheld", "upheld"]);
    expect(hedera.state.payouts).toHaveLength(3);
    expect(r.plan.conditions.mustBeFrozen).toEqual([A, ...freezes]);
    expect(hedera.state.log.filter((e) => e.kind === "PAYOUT").at(-1)?.data).toMatchObject({ seq: 4, paid: false });
  });

  it("doesn't rule an objection that landed after the name expired", async () => {
    let called = false;
    const judge: JudgeModel = async (req) => { called = true; return freezeBJudge(req); };
    const { deps, opts, hedera } = setup({ judge, objections: (now) => [obj(1, now + WINDOW + 1)] });
    const r = await runCase(deps, opts);
    expect(r.rulings).toEqual([expect.objectContaining({ seq: 1, verdict: "late" })]);
    expect(called).toBe(false);
    expect(hedera.state.payouts).toEqual([]);
  });

  it("doesn't pay if the objector's name stops listing the payer before payout", async () => {
    const { deps, opts, hedera } = setup({ objections: (now) => [obj(1, now)] });
    let lookups = 0;
    deps.ens.resolveHederaAccount = async () => (++lookups === 1 ? KAVYA : "0.0.666");
    const r = await runCase(deps, opts);
    expect(r.rulings[0]?.verdict).toBe("upheld");
    expect(hedera.state.payouts).toEqual([]);
    expect(hedera.state.log.find((e) => e.kind === "PAYOUT")?.data).toMatchObject({ paid: false, reason: expect.stringMatching(/no longer lists/) });
  });

  it("logs CHANGE_BLOCKED and pays nothing when the judge asks for a looser plan", async () => {
    const judge: JudgeModel = async () => ({ ok: true, text: JSON.stringify(upheld({ kind: "reduce_amount", checkpoint: 0, newAmountIn: "90000000" })) });
    const { deps, opts, hedera } = setup({ judge, objections: (now) => [obj(1, now)] });
    const r = await runCase(deps, opts);
    expect(r.rulings[0]?.verdict).toBe("rejected");
    expect(hedera.state.log.map((e) => e.kind)).toContain("CHANGE_BLOCKED");
    expect(hedera.state.payouts).toEqual([]);
    expect(r.plan.checkpoints[0]?.amountIn).toBe("50000000");
  });

  it("retries the judge once, then rejects without paying", async () => {
    let calls = 0;
    const flaky: JudgeModel = async (req) => (++calls === 1 ? { ok: false, error: "timeout" } : freezeBJudge(req));
    const a = setup({ judge: flaky, objections: (now) => [obj(1, now)] });
    expect((await runCase(a.deps, a.opts)).rulings[0]?.verdict).toBe("upheld");

    const b = setup({ judge: async () => ({ ok: true, text: "not json" }), objections: (now) => [obj(1, now)] });
    const r = await runCase(b.deps, b.opts);
    expect(r.rulings[0]).toMatchObject({ verdict: "rejected", reason: expect.stringMatching(/no valid ruling/) });
    expect(b.hedera.state.payouts).toEqual([]);
  });

  it("caps the total delay rulings can add to one case", async () => {
    const judge: JudgeModel = async () => ({ ok: true, text: JSON.stringify(upheld({ kind: "delay", seconds: 2400 })) });
    const { deps, opts, hedera } = setup({ judge, objections: (now) => [obj(1, now), obj(2, now)] });
    const r = await runCase(deps, opts);
    expect(r.rulings.map((x) => x.verdict)).toEqual(["upheld", "rejected"]);
    expect(hedera.state.payouts).toHaveLength(1);
    expect(r.plan.checkpoints[0]!.fireAt).toBe(opts.plan.checkpoints[0]!.fireAt + 2400);
  });

  it("keeps going when a payout or a log write fails, and counts the missing log entries", async () => {
    const { deps, opts, hedera } = setup({ objections: (now) => [obj(1, now)] });
    hedera.payout = async () => { throw new Error("INSUFFICIENT_PAYER_BALANCE"); };
    const realLog = hedera.logToHcs.bind(hedera);
    let n = 0;
    hedera.logToHcs = async (e) => { if (++n === 2) throw new Error("hcs down"); return realLog(e); };
    const r = await runCase(deps, opts);
    expect(r.payouts).toEqual([]);
    expect(r.logFailures).toBe(1);
    expect(hedera.state.log.find((e) => e.kind === "PAYOUT")?.data).toMatchObject({ paid: false, reason: expect.stringMatching(/INSUFFICIENT/) });
    expect(r.scheduled).not.toBeNull();
  });

  it("retries a failed read after the window instead of dropping what came in at the end", async () => {
    let postedAt: number | undefined; // consensus = the moment of the first read, inside the window
    const { deps, opts, hedera } = setup({ objections: (now) => [obj(1, (postedAt ??= now))] });
    const real = hedera.readObjections;
    let reads = 0;
    hedera.readObjections = async (t, s) => {
      const got = await real(t, s);
      reads++;
      if (reads === 1) return []; // the mirror hasn't shown it during the window
      if (reads === 2) throw new Error("mirror 429"); // the final read fails once
      return got;
    };
    const r = await runCase(deps, { ...opts, pollMs: 1_000_000 }); // one window poll, then the final read
    expect(r.rulings.map((x) => x.verdict)).toEqual(["upheld"]);
    expect(hedera.state.payouts).toHaveLength(1);
  });

  it("waits for a message whose fee transaction the mirror hasn't indexed, without skipping past it", async () => {
    let calls = 0;
    const { deps, opts, hedera } = setup({
      objections: (now) => [obj(1, now, calls++ < 2 ? { txId: "", feePaidTinybar: "0" } : {})],
    });
    const r = await runCase(deps, opts);
    expect(r.rulings.map((x) => [x.seq, x.verdict])).toEqual([[1, "upheld"]]);
    expect(hedera.state.payouts).toHaveLength(1);
  });

  it("counts a payout that threw against the cap: it may have reached consensus", async () => {
    const freezes = ["0.0.11726218", "0.0.11726221", "0.0.11726222", "0.0.11726223"];
    const judge: JudgeModel = async ({ user }) => ({
      ok: true, text: JSON.stringify(upheld({ kind: "add_frozen_account", account: freezes.find((a) => user.includes(`freeze ${a}`))! })),
    });
    const { deps, opts, hedera } = setup({ judge, objections: (now) => freezes.map((a, i) => obj(i + 1, now, { text: `freeze ${a}` })) });
    const realPay = hedera.payout.bind(hedera);
    let n = 0;
    hedera.payout = async (...a) => { if (++n === 1) throw new Error("receipt timeout"); return realPay(...a); };
    await runCase(deps, opts);
    expect(n).toBe(3); // 1 ambiguous + 2 sent; the 4th upheld ruling is never sent
    expect(hedera.state.payouts).toHaveLength(2);
  });

  it("refuses a message posted before this case opened (it belongs to an earlier case)", async () => {
    const { deps, opts, hedera } = setup({ objections: (now) => [obj(1, now - 3600)] });
    const r = await runCase(deps, opts);
    expect(r.rulings[0]).toMatchObject({ verdict: "refused", reason: expect.stringMatching(/before this case opened/) });
    expect(hedera.state.payouts).toEqual([]);
  });

  it("when openPlan fails part-way, watches whatever the chain shows as booked", async () => {
    const { deps, opts, hedera } = setup({ objections: () => [] });
    hedera.openPlan = async () => { throw new Error("bookCheckpoint(1) reverted"); };
    const fireAt = opts.plan.checkpoints[0]!.fireAt;
    const ev = { caseId: "case-0003", revision: 0, onchainCaseId: "0xab", txHash: "0xcd", consensusAt: "0.0", link: "https://hashscan.io/x" };
    hedera.checkpointEvents = async () => [ // checkpoint 0 got booked before the revert, then failed when it fired
      { ...ev, kind: "scheduled", index: 0, fireAt, scheduleAddress: "0x01" },
      { ...ev, kind: "failed", index: 0, code: 1, codeName: "NOT_FROZEN" },
    ];
    const r = await runCase(deps, opts);
    expect(r.scheduled?.scheduled.map((s) => s.index)).toEqual([0]);
    expect(r.checkpoints.map((e) => [e.index, e.kind])).toEqual([[0, "failed"]]);
    expect(hedera.state.log.find((e) => e.kind === "PLAN_SCHEDULED")?.data).toMatchObject({ ok: false, bookedOnChain: [expect.objectContaining({ index: 0 })] });
  });

  it("logs the pool's price when a checkpoint is refused (what the old plan would have paid)", async () => {
    const { deps, opts, hedera } = setup({ objections: () => [] });
    const r = await runCase(deps, { ...opts, poolId: "0.0.11726429" }); // the mock pool reads $0.62
    expect(r.checkpoints[0]?.kind).toBe("failed");
    expect(hedera.state.log.find((e) => e.kind === "CHECKPOINT")?.data).toMatchObject({ kind: "failed", poolPriceUsd: 0.62, revision: 0 });
  });

  it("moves checkpoints that would fire too soon later, never earlier", async () => {
    const { deps, opts, hedera } = setup({ objections: () => [] });
    opts.plan.checkpoints[0]!.fireAt = Math.floor(Date.now() / 1000); // already past by close
    const r = await runCase(deps, opts);
    const booked = hedera.state.plans.get("case-0003#0")!.checkpoints[0]!.fireAt;
    expect(booked).toBeGreaterThan(r.expiry);
    expect(hedera.state.log.find((e) => e.kind === "PLAN_SCHEDULED")?.data).toMatchObject({ shiftedBy: expect.any(Number) });
  });
});
