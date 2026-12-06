"use client";

import Link from "next/link";
import { Countdown } from "./Countdown";
import { LoadError, SnapshotBanner } from "./SnapshotBanner";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useCase, useCases } from "~~/hooks/docket/useDocket";
import { STATUS_BADGE, STATUS_LABEL, fmtHbar, fmtWhen } from "~~/utils/docket/format";
import { outcomeLine, summarize } from "~~/utils/docket/story";
import type { CaseSummary } from "~~/utils/docket/types";

const Stat = ({ k, v }: { k: string; v: string }) => (
  <div className="flex flex-col">
    <span className="eyebrow">{k}</span>
    <span className="tabular text-lg font-medium">{v}</span>
  </div>
);

/** One case: what happened, in numbers, read from the same case detail the case page uses (cached). */
const CaseRow = ({ c }: { c: CaseSummary }) => {
  const { data: d } = useCase(c.id);
  const o = d ? summarize(d) : null;
  return (
    <Link href={`/case/${c.id}`} className="panel lift group grid items-center gap-4 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{c.ensName}</span>
          <span className={`badge badge-sm ${STATUS_BADGE[c.status] ?? "badge-ghost"}`}>{STATUS_LABEL[c.status] ?? c.status}</span>
        </div>
        <span className="mono text-xs text-base-content/55">
          {c.mode}
          {d?.plan ? ` · buys ${d.plan.conditions.token} · budget ${fmtHbar(d.plan.budget)}` : ""} ·{" "}
          {c.status === "open" ? "objections close in " : "closed "}
          {c.status === "open" ? <Countdown expiresAt={c.expiresAt} doneLabel="now" /> : fmtWhen(c.expiresAt)}
        </span>
        {o && <span className="text-sm text-base-content/75">{outcomeLine(o)}</span>}
      </div>
      {o ? (
        <div className="flex gap-6">
          <Stat k="Upheld" v={`${o.upheld}/${o.objections}`} />
          <Stat k="Blocked / passed" v={`${o.refused} / ${o.passed}`} />
          <Stat k="Paid out" v={fmtHbar(String(o.payouts * 5e8))} />
        </div>
      ) : (
        <div className="skeleton h-10 w-48" aria-hidden />
      )}
      <ArrowRightIcon className="hidden h-5 w-5 text-base-content/40 transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden />
    </Link>
  );
};

export const CaseList = () => {
  const { data: cases, isLoading, error, fromSnapshot, stale } = useCases();

  return (
    <div className="flex flex-col gap-3">
      <SnapshotBanner show={fromSnapshot} stale={stale} />
      {isLoading && (
        <div className="flex flex-col gap-2" aria-label="loading cases">
          <div className="skeleton h-14 w-full" />
          <div className="skeleton h-14 w-full" />
        </div>
      )}
      {!isLoading && !cases && <LoadError message={error?.message ?? "Couldn't load cases."} />}
      {cases && cases.length === 0 && (
        <p className="text-sm text-base-content/70">No cases yet. The agent opens one when it has a trade to put on trial.</p>
      )}
      {cases && cases.length > 0 && (
        <ul className="flex flex-col gap-2">
          {cases.map(c => (
            <li key={c.id}>
              <CaseRow c={c} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
