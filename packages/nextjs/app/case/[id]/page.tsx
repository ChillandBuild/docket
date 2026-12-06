"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Countdown } from "../../_components/Countdown";
import { LoadError, SnapshotBanner } from "../../_components/SnapshotBanner";
import { CaseStory } from "./_components/CaseStory";
import { CheckpointsCard } from "./_components/CheckpointsCard";
import { ObjectionCard } from "./_components/ObjectionCard";
import { ObjectionForm } from "./_components/ObjectionForm";
import { PlanCard } from "./_components/PlanCard";
import { useCase } from "~~/hooks/docket/useDocket";
import { useEnsCase } from "~~/hooks/docket/useEns";
import { safeHref } from "~~/utils/docket/api";
import { STATUS_BADGE, STATUS_LABEL, fmtWhen } from "~~/utils/docket/format";

const CasePage = () => {
  const { id } = useParams<{ id: string }>();
  const { data: c, isLoading, error, fromSnapshot, stale } = useCase(id);
  const open = c?.status === "open";
  const ens = useEnsCase(c?.ensName, open);

  // The trial clock is the ENS name's own record, read live; the API's copy is only a fallback.
  const clock = ens.data?.windowClose ?? c?.expiresAt;
  const clockSource = ens.data?.windowClose ? "read live from ENS" : "from the agent's log";

  return (
    <div className="w-full max-w-6xl mx-auto px-5 py-10 flex flex-col gap-8">
      <Link href="/#cases" className="draw text-sm w-fit text-base-content/60">
        ← All cases
      </Link>

      <SnapshotBanner show={fromSnapshot} stale={stale} />
      {isLoading && (
        <div className="flex flex-col gap-3" aria-label="loading case">
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-40 w-full" />
        </div>
      )}
      {!isLoading && !c && <LoadError message={error?.status === 404 ? `There is no case ${id}.` : (error?.message ?? "Couldn't load this case.")} />}

      {c && (
        <>
          <header className="flex flex-col gap-3 border-b border-base-300 pb-8">
            <div className="eyebrow">Case · {c.mode} · STAGED on testnet</div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="m-0 text-3xl sm:text-5xl break-all">{c.ensName}</h1>
              <span className={`badge ${STATUS_BADGE[c.status] ?? "badge-ghost"}`}>{STATUS_LABEL[c.status] ?? c.status}</span>
                          </div>
            {clock && (
              <p className="text-sm">
                {open ? (
                  <>
                    Objections close in{" "}
                    <strong className="text-lg">
                      <Countdown expiresAt={clock} doneLabel="0:00, closing" />
                    </strong>{" "}
                    <span className="text-base-content/60">({clockSource})</span>
                  </>
                ) : (
                  <>
                    Objections closed {fmtWhen(clock)}.{" "}
                    {ens.isSuccess && !ens.data.resolves && (
                      <span className="text-base-content/60">ENS, read live: the case name has expired and no longer resolves.</span>
                    )}
                    {ens.isError && <span className="text-warning">(couldn&apos;t read ENS right now)</span>}
                  </>
                )}
              </p>
            )}
            <p className="mono m-0 text-xs text-base-content/55">
              {c.payoutsLeft} of 3 payouts left for this case ·{" "}
              {c.links.ensRegistration.map(safeHref).filter(Boolean).length > 0 && (
                <>
                  name registered on{" "}
                  {c.links.ensRegistration
                    .map(safeHref)
                    .filter((h): h is string => !!h)
                    .map((h, i) => (
                      <a key={h} href={h} target="_blank" rel="noopener noreferrer" className="link mr-1">
                        Sepolia{i > 0 ? ` (${i + 1})` : ""}
                      </a>
                    ))}
                  ·{" "}
                </>
              )}
              {safeHref(c.links.logTopic) && (
                <a href={safeHref(c.links.logTopic)!} target="_blank" rel="noopener noreferrer" className="link">
                  every step on the HCS log
                </a>
              )}
            </p>
          </header>

          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="lg:sticky lg:top-20">
              <CaseStory c={c} />
            </div>
            <div className="flex flex-col gap-6">
              <PlanCard plan={c.plan} final={c.finalConditions} planner={c.planner} />

              {!fromSnapshot && <ObjectionForm caseId={c.id} open={open} />}

              <section aria-labelledby="objections" className="flex flex-col gap-3">
                <h2 id="objections" className="m-0 text-xl">
                  Objections <span className="mono text-base text-base-content/45">({c.objections.length})</span>
                </h2>
                {c.objections.length === 0 && (
                  <p className="text-sm text-base-content/70">{open ? "None yet. Be the first." : "Nobody objected."}</p>
                )}
                <ul className="m-0 flex flex-col gap-3 p-0">
                  {c.objections.map(o => (
                    <ObjectionCard key={o.seq} o={o} />
                  ))}
                </ul>
              </section>

              <CheckpointsCard c={c} />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default CasePage;
