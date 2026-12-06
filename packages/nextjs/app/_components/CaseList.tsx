"use client";

import Link from "next/link";
import { Countdown } from "./Countdown";
import { LoadError, SnapshotBanner } from "./SnapshotBanner";
import { useCases } from "~~/hooks/docket/useDocket";
import { STATUS_BADGE, STATUS_LABEL, fmtWhen } from "~~/utils/docket/format";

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
              <Link
                href={`/case/${c.id}`}
                className="panel lift flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div className="flex flex-col">
                  <span className="font-medium">{c.ensName}</span>
                  <span className="mono text-xs text-base-content/55">
                    {c.mode} · {c.status === "open" ? "objections close in " : "closed "}
                    {c.status === "open" ? <Countdown expiresAt={c.expiresAt} doneLabel="now" /> : fmtWhen(c.expiresAt)}
                  </span>
                </div>
                <span className={`badge ${STATUS_BADGE[c.status] ?? "badge-ghost"}`}>{STATUS_LABEL[c.status] ?? c.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
