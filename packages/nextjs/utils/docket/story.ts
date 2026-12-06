// A case as a story: the steps in order, each with the transaction that proves it. Pure, no network.
// Built only from the CaseDetail the page already has; every link goes through safeHref.
import { safeHref } from "~~/utils/docket/api";
import { fmtHbar, fmtUsdx } from "~~/utils/docket/format";
import type { CaseDetail, PlanChange, Schedule } from "~~/utils/docket/types";

export type StoryTone = "neutral" | "good" | "bad" | "warn" | "protected";
export interface StoryStep {
  key: string;
  icon: string;
  tone: StoryTone;
  title: string;
  detail: string;
  href: string | null;
}

export interface StoryHelpers {
  describeChange: (c: PlanChange) => string | null;
  why: { [code: string]: string };
}

const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function buildStory(c: CaseDetail, h: StoryHelpers): StoryStep[] {
  const steps: StoryStep[] = [];
  const by =
    c.planner?.source === "model"
      ? `${c.planner.model ?? "the model"} wrote the plan`
      : c.planner
        ? "a code-written baseline plan"
        : "plan opened";
  steps.push({
    key: "open",
    icon: "⚖️",
    tone: "neutral",
    title: "Case opened",
    detail: `${c.ensName}: ${by}${c.plan ? `, budget ${fmtHbar(c.plan.budget)}` : ""}`,
    href: safeHref(c.links.ensRegistration[0]),
  });

  for (const o of [...c.objections].sort((a, b) => a.seq - b.seq)) {
    const r = o.ruling;
    const who = o.ensName || o.payer;
    if (!r) {
      steps.push({
        key: `o${o.seq}`,
        icon: "✋",
        tone: "neutral",
        title: `Objection by ${who}`,
        detail: "waiting for a ruling",
        href: safeHref(o.link),
      });
      continue;
    }
    const change = r.verdict === "upheld" ? h.describeChange(r.change) : null;
    const title =
      r.verdict === "refused"
        ? `Refused unread: ${who}`
        : r.verdict === "upheld"
          ? `Upheld: ${who}`
          : r.verdict === "late"
            ? `Too late: ${who}`
            : `Rejected: ${who}`;
    const detail =
      r.verdict === "refused"
        ? "the ENS name doesn't list the account that paid"
        : change
          ? `plan tightened: ${change}`
          : short(r.reason || "no change to the plan");
    steps.push({
      key: `o${o.seq}`,
      icon: r.verdict === "upheld" ? "✅" : r.verdict === "refused" ? "🚫" : "❌",
      tone: r.verdict === "upheld" ? "good" : r.verdict === "refused" ? "warn" : "bad",
      title,
      detail,
      href: safeHref(o.link),
    });
    if (o.payout?.paid) {
      steps.push({
        key: `p${o.seq}`,
        icon: "💸",
        tone: "good",
        title: `Paid ${who}`,
        detail: "fee back plus a reward, to the account that paid",
        href: safeHref(o.payout.link),
      });
    }
  }

  const schedules: Schedule[] = c.schedules?.length ? c.schedules : c.schedule ? [c.schedule] : [];
  for (const s of schedules) {
    steps.push({
      key: `s${s.revision}`,
      icon: "📅",
      tone: "neutral",
      title: s.revision === 0 ? "Plan booked on-chain" : `Re-plan booked (revision ${s.revision})`,
      detail: `${s.booked.length} checkpoint${s.booked.length === 1 ? "" : "s"} scheduled by the contract itself (HIP-1215)`,
      href: safeHref(s.link),
    });
    for (const k of c.checkpoints.filter(x => x.revision === s.revision).sort((a, b) => a.index - b.index)) {
      steps.push(
        k.kind === "passed"
          ? {
              key: `c${k.revision}.${k.index}`,
              icon: "🟢",
              tone: "good",
              title: `Checkpoint ${k.index} passed`,
              detail: `swapped ${fmtHbar(k.amountIn)} → ${fmtUsdx(k.amountOut)} on SaucerSwap`,
              href: safeHref(k.link),
            }
          : {
              key: `c${k.revision}.${k.index}`,
              icon: "🛑",
              tone: "protected",
              title: `Checkpoint ${k.index} blocked the swap${k.codeName ? ` (${k.codeName})` : ""}`,
              detail: `${h.why[k.codeName ?? ""] ?? "a condition failed"}: nothing bought, nothing lost`,
              href: safeHref(k.link),
            },
      );
    }
  }

  if (c.status === "done") {
    steps.push({
      key: "done",
      icon: "🏁",
      tone: "neutral",
      title: "Case done",
      detail: "every step is on the public HCS log",
      href: safeHref(c.links.logTopic),
    });
  }
  return steps;
}

export interface CaseOutcome {
  objections: number;
  upheld: number;
  rejected: number; // rejected, refused unread or late
  payouts: number; // each pays 5 HBAR (2 fee back + 3 reward)
  passed: number;
  refused: number;
  spentTinybar: bigint; // HBAR the passed checkpoints swapped
}

/** The case in numbers, from the CaseDetail the page already has. */
export function summarize(c: CaseDetail): CaseOutcome {
  const rulings = c.objections.map(o => o.ruling?.verdict).filter(Boolean);
  const passed = c.checkpoints.filter(k => k.kind === "passed");
  return {
    objections: c.objections.length,
    upheld: rulings.filter(v => v === "upheld").length,
    rejected: rulings.filter(v => v !== "upheld").length,
    payouts: c.objections.filter(o => o.payout?.paid).length,
    passed: passed.length,
    refused: c.checkpoints.length - passed.length,
    spentTinybar: passed.reduce((s, k) => s + (k.amountIn && /^\d+$/.test(k.amountIn) ? BigInt(k.amountIn) : 0n), 0n),
  };
}

/** One line for a case row: "1 of 3 objections upheld · checkpoints: 3 blocked, 3 passed · 1 HBAR spent". */
export function outcomeLine(o: CaseOutcome): string {
  const parts = [`${o.upheld} of ${o.objections} objection${o.objections === 1 ? "" : "s"} upheld`];
  if (o.passed + o.refused > 0) {
    parts.push(`checkpoints: ${o.refused} blocked, ${o.passed} passed`);
    parts.push(`${fmtHbar(o.spentTinybar.toString())} spent`);
  }
  return parts.join(" · ");
}
