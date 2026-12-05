// B4: one case from open to its last checkpoint (TEAM_PLAN §4 B4; PRD §9). Every step goes to the HCS log.
//
//   open the case name (ENS expiry = the trial clock) → read objections until it expires →
//   admit (payer = the account the objector's name lists, fee paid) → judge → guard → pay 2 + 3 HBAR →
//   close → openPlan (the contract re-checks every condition at fire time) → watch the checkpoints.
//
// Code, not the model, enforces: who is paid (the payer, re-checked in ENS at payout time), how much,
// at most MAX_UPHELD_PAYOUTS per case, the total delay rulings may add, and that late objections aren't ruled.
// Network pieces (Hedera module, ENS, the model, mirror reads, the clock) are passed in, so tests run offline.
//
// One case at a time: the objection topic has no case field, so every message after the case opens is its.
import type { CaseRecords, TxLink } from "../ens/index.js";
import type { CheckpointEvent, HederaModule, ObjectionRead, OpenPlanResult } from "../hedera/types.js";
import type { LogKind, Plan, Ruling } from "../shared/types.js";
import { admit, type ResolveAccount } from "./admit.js";
import { MAX_DELAY_SECONDS } from "./guard.js";
import { gatherEvidence, judgeObjection, readHoldings, type Judgement, type JudgeModel, type MirrorGet } from "./judge.js";

/** A true objection earns its 2 HBAR fee back plus a 3 HBAR reward (PRD "2 + 3 HBAR"). */
export const PAYOUT_TINYBAR = 500_000_000n;
/** PRD §9 / TEAM_PLAN B6: at most 3 upheld payouts per case. A 4th upheld ruling still tightens the plan. */
export const MAX_UPHELD_PAYOUTS = 3;
/** All delay rulings together may push a case back at most this far (guard.ts caps one ruling at the same). */
export const MAX_TOTAL_DELAY_SECONDS = MAX_DELAY_SECONDS;
/** How long after expiry we keep reading: the mirror node lags consensus by a few seconds. */
export const MIRROR_LAG_SECONDS = 15;
/** After the window, how many more times a failed or incomplete objection read is retried (3 s apart). */
export const MAX_FINAL_RETRIES = 5;
/** How long after the last booked checkpoint we wait for its event before giving up. */
export const CHECKPOINT_GRACE_SECONDS = 180;
/** openPlan needs every checkpoint at least this far ahead; earlier ones are moved later (never earlier). */
export const MIN_SCHEDULE_LEAD_SECONDS = 60;

export interface CaseDeps {
  hedera: HederaModule;
  ens: {
    openCase(caseId: string, records: CaseRecords, expiresAt: number): Promise<{ name: string; expiry: number; txs: TxLink[] }>;
    closeCase(caseId: string): Promise<{ closed: boolean }>;
    resolveHederaAccount: ResolveAccount;
  };
  judge: JudgeModel;
  /** Testnet mirror-node GET (path under /api/v1). */
  mirrorGet: MirrorGet;
  nowMs?: () => number;
  sleep?: (ms: number) => Promise<void>;
  say?: (line: string) => void;
}

export interface CaseOptions {
  /** The starting plan. Checkpoint times are absolute; ones that end up too soon are moved later. */
  plan: Plan;
  topicId: string;
  /** The topic's HIP-991 fee: an objection that paid less (a fee-exempt key) is refused. */
  minFeeTinybar: bigint;
  poolId: string | null;
  windowSeconds: number;
  records: CaseRecords;
  /** How the plan was made (planner source, reasons, what code adjusted): logged with CASE_OPENED. */
  planNote?: unknown;
  /** Accounts whose freeze status and balance the judge sees, chosen by code (never from objection text). */
  holdingsAccounts: string[];
  pollMs?: number;
  checkpointPollMs?: number;
  watchCheckpoints?: boolean;
}

export interface CaseResult {
  caseId: string;
  name: string;
  expiry: number;
  rulings: Ruling[];
  payouts: { seq: number; account: string; txId: string; link: string }[];
  plan: Plan;
  scheduled: OpenPlanResult | null;
  checkpoints: CheckpointEvent[];
  logFailures: number;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);
const NONE = { kind: "none" } as const;

export async function runCase(deps: CaseDeps, opts: CaseOptions): Promise<CaseResult> {
  const now = deps.nowMs ?? Date.now;
  const nowS = () => Math.floor(now() / 1000);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const say = deps.say ?? (() => {});
  const caseId = opts.plan.caseId;

  let logFailures = 0;
  const log = async (kind: LogKind, data: unknown) => {
    try {
      const r = await deps.hedera.logToHcs({ kind, caseId, at: new Date(now()).toISOString(), data });
      say(`  log ${kind} → seq ${r.seq}`);
    } catch (e) {
      logFailures++; // the trial goes on; the result says how many entries are missing
      say(`  log ${kind} FAILED: ${errMsg(e)}`);
    }
  };

  // 0. This case's objections are the ones after the topic's current last message.
  const last = await deps.mirrorGet<{ messages?: { sequence_number?: number }[] }>(
    `/topics/${encodeURIComponent(opts.topicId)}/messages?order=desc&limit=1`);
  const startSeq = last.messages?.[0]?.sequence_number ?? 0;

  // 1. Open the case name. Its ENS expiry is the trial clock.
  const openedAt = nowS(); // anything posted before this belongs to an earlier case, not this one
  const opened = await deps.ens.openCase(caseId, opts.records, openedAt + opts.windowSeconds);
  const expiry = opened.expiry;
  say(`open ${opened.name}, expires ${new Date(expiry * 1000).toISOString()}`);
  await log("CASE_OPENED", { name: opened.name, expiry, topic: opts.topicId, fromSeq: startSeq + 1, txs: opened.txs.map((t) => t.etherscan), plan: opts.plan, planner: opts.planNote ?? null });

  // 2. The trial: read, admit, rule, pay.
  let plan = opts.plan;
  let seen = startSeq;
  let paidCount = 0;
  let delayAdded = 0;
  const rulings: Ruling[] = [];
  const payouts: CaseResult["payouts"] = [];

  const rule = async (o: ObjectionRead): Promise<void> => {
    await log("OBJECTION", { seq: o.seq, payer: o.payer, ensName: o.ensName.slice(0, 255), txId: o.txId, feePaidTinybar: o.feePaidTinybar });
    const record = async (r: Ruling, kind: LogKind = "RULING") => {
      rulings.push(r);
      say(`seq ${o.seq} ${r.verdict.toUpperCase()}: ${r.reason}`);
      await log(kind, r);
    };

    const at = Number.parseInt(o.consensusAt.split(".")[0] ?? "", 10);
    if (!Number.isFinite(at) || at >= expiry) return record({ seq: o.seq, verdict: "late", reason: "arrived after the case name expired", change: NONE });
    if (at < openedAt) return record({ seq: o.seq, verdict: "refused", reason: "posted before this case opened", change: NONE }, "REFUSED");

    const refused = await admit(o, deps.ens.resolveHederaAccount, opts.minFeeTinybar);
    if (refused) return record({ seq: o.seq, verdict: "refused", reason: refused, change: NONE }, "REFUSED");

    const evidence = await gatherEvidence(deps.hedera, plan, opts.poolId);
    const accounts = [...new Set([...plan.conditions.mustBeFrozen, ...opts.holdingsAccounts])];
    evidence.accountFreeze = await readHoldings(deps.mirrorGet, accounts, plan.conditions.token);
    evidence.unavailable = evidence.unavailable.filter((u) => !u.startsWith("account freeze"));

    let j: Judgement | null = null;
    for (let attempt = 1; attempt <= 2 && !j; attempt++) {
      try {
        j = await judgeObjection({ plan, objection: o, evidence }, deps.judge);
      } catch (e) {
        say(`seq ${o.seq} judge attempt ${attempt} failed: ${errMsg(e)}`);
      }
    }
    // No valid ruling after a retry: not upheld, so not paid. Safe side; the log says why.
    if (!j) return record({ seq: o.seq, verdict: "rejected", reason: "The judge gave no valid ruling after a retry.", change: NONE });

    if (j.guard && !j.guard.ok) await log("CHANGE_BLOCKED", { seq: o.seq, reason: j.guard.reason });
    let ruling = j.ruling;
    if (ruling.verdict === "upheld" && ruling.change.kind === "delay" && delayAdded + ruling.change.seconds > MAX_TOTAL_DELAY_SECONDS) {
      const reason = `total delay would pass ${MAX_TOTAL_DELAY_SECONDS} s for this case`;
      await log("CHANGE_BLOCKED", { seq: o.seq, reason });
      ruling = { seq: o.seq, verdict: "rejected", reason: `Proposed change refused (${reason}).`, change: NONE };
    }
    if (ruling.verdict === "upheld") {
      plan = j.plan;
      if (ruling.change.kind === "delay") delayAdded += ruling.change.seconds;
    }
    await record(ruling);
    if (ruling.verdict !== "upheld") return;

    // Pay: only the account that paid, only if its name still lists it (PRD §9 rule 3), at most 3 per case.
    const unpaid = (reason: string) => log("PAYOUT", { seq: o.seq, paid: false, reason });
    if (paidCount >= MAX_UPHELD_PAYOUTS) return void (await unpaid(`cap of ${MAX_UPHELD_PAYOUTS} upheld payouts reached`));
    const stillListed = await deps.ens.resolveHederaAccount(o.ensName);
    if (stillListed !== o.payer) return void (await unpaid("the objector's ENS name no longer lists the payer"));
    // Take the slot BEFORE sending and never give it back: a transfer can reach consensus and still throw
    // (receipt timeout), so a failure may have paid. Counting it keeps "at most 3" true on-chain.
    paidCount++;
    try {
      const tx = await deps.hedera.payout(o.payer, PAYOUT_TINYBAR.toString(), `Docket ${caseId} objection ${o.seq} upheld: fee back + reward`);
      ruling.payoutTxId = tx.txId;
      payouts.push({ seq: o.seq, account: o.payer, txId: tx.txId, link: tx.link });
      say(`seq ${o.seq} PAID ${Number(PAYOUT_TINYBAR) / 1e8} HBAR → ${o.payer} ${tx.link}`);
      await log("PAYOUT", { seq: o.seq, paid: true, account: o.payer, tinybars: PAYOUT_TINYBAR.toString(), txId: tx.txId, link: tx.link });
    } catch (e) {
      await unpaid(`transfer failed or unconfirmed (counted against the cap; check the treasury on HashScan): ${errMsg(e)}`);
    }
  };

  // Read until expiry + mirror lag. A failed read, or a message whose fee transaction the mirror hasn't
  // indexed yet (txId ""), is never skipped past: `seen` stops before it and the read is retried.
  let finalRetries = 0;
  for (;;) {
    const finalRead = nowS() >= expiry + MIRROR_LAG_SECONDS;
    let batch: ObjectionRead[] = [];
    let incomplete = false;
    try {
      batch = await deps.hedera.readObjections(opts.topicId, seen);
    } catch (e) {
      incomplete = true;
      say(`read objections failed: ${errMsg(e)}`);
    }
    for (const o of batch.sort((a, b) => a.seq - b.seq)) {
      if (o.seq <= seen) continue;
      if (o.txId === "" && finalRetries < MAX_FINAL_RETRIES) { incomplete = true; break; } // not indexed yet
      seen = o.seq;
      await rule(o);
    }
    if (finalRead && (!incomplete || finalRetries >= MAX_FINAL_RETRIES)) break;
    if (finalRead) finalRetries++;
    await sleep(finalRead ? 3000 : (opts.pollMs ?? 5000));
  }

  // 3. Close. ENS reports the name AVAILABLE a little after expiry; our own clock has already passed it.
  let ensClosed = false;
  for (let i = 0; i < 6 && !ensClosed; i++) {
    ensClosed = (await deps.ens.closeCase(caseId).catch(() => ({ closed: false }))).closed;
    if (!ensClosed) await sleep(10_000);
  }
  const count = (v: Ruling["verdict"]) => rulings.filter((r) => r.verdict === v).length;
  await log("CASE_CLOSED", {
    name: opened.name, expiry, ensSaysExpired: ensClosed,
    upheld: count("upheld"), rejected: count("rejected"), refused: count("refused"), late: count("late"), paid: payouts.length,
    mustBeFrozen: plan.conditions.mustBeFrozen, conditions: plan.conditions, checkpoints: plan.checkpoints,
  });

  // 4. Book the plan on-chain. The contract checks every condition again when each checkpoint fires.
  const earliest = Math.min(...plan.checkpoints.map((c) => c.fireAt));
  const shift = Math.max(0, nowS() + MIN_SCHEDULE_LEAD_SECONDS - earliest);
  if (shift > 0) plan = { ...plan, checkpoints: plan.checkpoints.map((c) => ({ ...c, fireAt: c.fireAt + shift })) };
  let scheduled: OpenPlanResult | null = null;
  try {
    scheduled = await deps.hedera.openPlan(structuredClone(plan), 0);
    say(`scheduled ${scheduled.scheduled.length} checkpoint(s) ${scheduled.link}`);
    await log("PLAN_SCHEDULED", { ...scheduled, shiftedBy: shift, mustBeFrozen: plan.conditions.mustBeFrozen, conditions: plan.conditions, checkpoints: plan.checkpoints });
  } catch (e) {
    // openPlan books checkpoint 0 and then one tx per further checkpoint, so it can fail with some booked.
    // Ask the chain what is really booked, log it, and watch that rather than nothing.
    const booked = (await deps.hedera.checkpointEvents(caseId).catch(() => [] as CheckpointEvent[]))
      .filter((ev) => ev.revision === 0 && ev.kind === "scheduled" && ev.index !== undefined && ev.fireAt !== undefined);
    say(`openPlan failed: ${errMsg(e)}; ${booked.length} checkpoint(s) found booked on-chain`);
    await log("PLAN_SCHEDULED", { ok: false, error: errMsg(e), bookedOnChain: booked.map((ev) => ({ index: ev.index, fireAt: ev.fireAt, link: ev.link })) });
    if (booked.length > 0) {
      scheduled = {
        caseId, revision: 0, onchainCaseId: booked[0]!.onchainCaseId, txHash: booked[0]!.txHash,
        scheduled: booked.map((ev) => ({ index: ev.index!, scheduleAddress: ev.scheduleAddress ?? "", fireAt: ev.fireAt! })),
        scheduleFailed: [], link: booked[0]!.link,
      };
    }
  }

  // 5. Watch each booked checkpoint pass or fail.
  const checkpoints =
    scheduled && opts.watchCheckpoints !== false
      ? await watchCheckpoints(deps, caseId, scheduled, log, opts.checkpointPollMs ?? 15_000, poolPrice(deps.hedera, opts.poolId))
      : [];

  return { caseId, name: opened.name, expiry, rulings, payouts, plan, scheduled, checkpoints, logFailures };
}

type Log = (kind: LogKind, data: unknown) => Promise<void>;

/** The pool's USD price right now, or null: logged when a checkpoint is refused ("it would have bought at…"). */
export const poolPrice = (h: HederaModule, poolId: string | null) =>
  poolId ? () => h.poolState(poolId).then((p) => (Number.isFinite(p.priceUsd) ? p.priceUsd : null)).catch(() => null) : undefined;

/** Poll the contract's events until every booked checkpoint of this revision passed or failed (or a deadline). */
export async function watchCheckpoints(
  deps: Pick<CaseDeps, "hedera" | "nowMs" | "sleep" | "say">,
  caseId: string,
  scheduled: OpenPlanResult,
  log: Log,
  pollMs: number,
  priceNow?: () => Promise<number | null>,
): Promise<CheckpointEvent[]> {
  const nowS = () => Math.floor((deps.nowMs ?? Date.now)() / 1000);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const say = deps.say ?? (() => {});
  const out: CheckpointEvent[] = [];
  if (scheduled.scheduled.length === 0) return out;
  const revision = scheduled.revision;
  const waiting = new Set(scheduled.scheduled.map((s) => s.index));
  const deadline = Math.max(...scheduled.scheduled.map((s) => s.fireAt)) + CHECKPOINT_GRACE_SECONDS;
  while (waiting.size > 0 && nowS() < deadline) {
    const events = await deps.hedera.checkpointEvents(caseId).catch(() => [] as CheckpointEvent[]);
    for (const e of events) {
      if (e.revision !== revision || (e.kind !== "passed" && e.kind !== "failed")) continue;
      if (e.index === undefined || !waiting.has(e.index)) continue;
      waiting.delete(e.index);
      out.push(e);
      say(`checkpoint ${e.index} (revision ${revision}) ${e.kind.toUpperCase()}${e.codeName ? ` ${e.codeName}` : ""} ${e.link}`);
      // A refused buy: what the pool would have charged, so the page can show what the refusal avoided.
      const poolPriceUsd = e.kind === "failed" && priceNow ? await priceNow() : null;
      await log("CHECKPOINT", {
        revision, index: e.index, kind: e.kind, code: e.code, codeName: e.codeName, amountIn: e.amountIn, amountOut: e.amountOut, txHash: e.txHash, link: e.link,
        ...(poolPriceUsd !== null && { poolPriceUsd }),
      });
    }
    if (waiting.size > 0) await sleep(pollMs);
  }
  if (waiting.size > 0) say(`no event yet for checkpoint(s) ${[...waiting].join(", ")} by the deadline`);
  return out;
}

/**
 * Re-plan a case after the facts changed (crisis step 9: the issuer froze the last holder and wiped the
 * attacker): cancel the booked revision, book the next one, watch it. The new plan must be at least as strict
 * as the old (same token and recipient, no new spending): code checks, the caller can't loosen through here.
 */
export async function replanCase(
  deps: Pick<CaseDeps, "hedera" | "nowMs" | "sleep" | "say">,
  opts: { old: Plan; next: Plan; fromRevision: number; watch?: boolean; checkpointPollMs?: number },
): Promise<{ cancelled: string | null; scheduled: OpenPlanResult | null; checkpoints: CheckpointEvent[]; refused: string | null; logFailures: number }> {
  const now = deps.nowMs ?? Date.now;
  const say = deps.say ?? (() => {});
  const caseId = opts.old.caseId;
  let logFailures = 0;
  const log: Log = async (kind, data) => {
    try {
      await deps.hedera.logToHcs({ kind, caseId, at: new Date(now()).toISOString(), data });
    } catch (e) {
      logFailures++;
      say(`  log ${kind} FAILED: ${errMsg(e)}`);
    }
  };
  const refused = looserReplan(opts.old, opts.next);
  if (refused) {
    await log("CHANGE_BLOCKED", { replan: true, reason: refused });
    return { cancelled: null, scheduled: null, checkpoints: [], refused, logFailures };
  }

  let cancelled: string | null = null;
  try {
    const tx = await deps.hedera.cancelPlan(caseId, opts.fromRevision);
    cancelled = tx.txId;
    say(`cancelled revision ${opts.fromRevision} ${tx.link}`);
  } catch (e) {
    say(`cancel revision ${opts.fromRevision} failed: ${errMsg(e)} (it may have no checkpoints left; booking the next anyway)`);
  }
  const revision = opts.fromRevision + 1;
  let scheduled: OpenPlanResult | null = null;
  try {
    scheduled = await deps.hedera.openPlan(structuredClone(opts.next), revision);
    say(`booked revision ${revision}: ${scheduled.scheduled.length} checkpoint(s) ${scheduled.link}`);
    await log("PLAN_SCHEDULED", { ...scheduled, replacesRevision: opts.fromRevision, cancelTx: cancelled, conditions: opts.next.conditions, checkpoints: opts.next.checkpoints });
  } catch (e) {
    say(`openPlan revision ${revision} failed: ${errMsg(e)}`);
    await log("PLAN_SCHEDULED", { ok: false, revision, replacesRevision: opts.fromRevision, error: errMsg(e) });
  }
  const checkpoints =
    scheduled && opts.watch !== false ? await watchCheckpoints(deps, caseId, scheduled, log, opts.checkpointPollMs ?? 15_000) : [];
  return { cancelled, scheduled, checkpoints, refused: null, logFailures };
}

/** Why `next` would loosen `old` (null if it is at least as strict). Same rules as the guard, for a whole plan. */
export function looserReplan(old: Plan, next: Plan): string | null {
  if (next.caseId !== old.caseId) return "a re-plan must keep the case";
  if (next.tokenIn !== old.tokenIn || next.tokenOut !== old.tokenOut || next.conditions.token !== old.conditions.token) return "a re-plan must keep the tokens";
  if (BigInt(next.budget) > BigInt(old.budget)) return "a re-plan can't raise the budget";
  const spend = (p: Plan) => p.checkpoints.reduce((s, c) => s + BigInt(c.amountIn), 0n);
  if (spend(next) > spend(old)) return "a re-plan can't spend more in total";
  const missing = old.conditions.mustBeFrozen.filter((a) => !next.conditions.mustBeFrozen.includes(a));
  if (missing.length) return `a re-plan can't drop frozen accounts (${missing.join(", ")})`;
  if ((next.conditions.requiredKeys & old.conditions.requiredKeys) !== old.conditions.requiredKeys) return "a re-plan can't drop required keys";
  const oldCap = BigInt(old.conditions.maxTotalSupply);
  const newCap = BigInt(next.conditions.maxTotalSupply);
  if (oldCap > 0n && (newCap === 0n || newCap > oldCap)) return "a re-plan can't raise or remove the supply cap";
  // Price: each new checkpoint must demand at least the old minimum output per HBAR spent (same or better price).
  const rate = (c: Plan["checkpoints"][number]) => (BigInt(c.minAmountOut) * 10n ** 18n) / BigInt(c.amountIn);
  const worstOld = old.checkpoints.reduce((m, c) => (rate(c) < m ? rate(c) : m), rate(old.checkpoints[0]!));
  if (next.checkpoints.some((c) => rate(c) < worstOld)) return "a re-plan can't accept a worse price";
  return null;
}
