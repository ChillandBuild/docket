// A case as a story: the steps in order, each with the transaction that proves it. Pure, no network.
// Built only from the CaseDetail the page already has; every link goes through safeHref.
import { safeHref } from "~~/utils/docket/api";
import { fmtHbar, fmtUsdx } from "~~/utils/docket/format";
import type { CaseDetail, PlanChange, Schedule } from "~~/utils/docket/types";

export type StoryTone = "neutral" | "good" | "bad" | "warn";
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
              tone: "bad",
              title: `Checkpoint ${k.index} refused${k.codeName ? ` (${k.codeName})` : ""}`,
              detail: `${h.why[k.codeName ?? ""] ?? "a condition failed"}: nothing bought`,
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
