"use client";

import { LoadError } from "../_components/SnapshotBanner";
import type { NextPage } from "next";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { useReplays } from "~~/hooks/docket/useDocket";
import { safeSourceHref } from "~~/utils/docket/api";
import type { Replay } from "~~/utils/docket/types";

/** A source URL: a link only if it passes safeSourceHref (https, an allowlisted host); otherwise plain text. */
const Source = ({ url }: { url: string }) => {
  const href = safeSourceHref(url);
  const label = url.replace(/^https:\/\//, "");
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="link break-all">
      {label}
    </a>
  ) : (
    <span className="break-all">{label}</span>
  );
};

const ReplayCard = ({ r }: { r: Replay }) => (
  <article className="card bg-base-100 border border-base-300 shadow-sm" aria-labelledby={`replay-${r.id}`}>
    <div className="card-body gap-4">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`replay-${r.id}`} className="card-title text-lg">
            {r.incident}
          </h2>
          <span className="badge badge-sm badge-warning">recorded replay, not live</span>
        </div>
        <p className="text-xs text-base-content/60">
          {r.date} · {r.chain} · {r.token}
        </p>
        <p className="text-sm text-base-content/80">{r.summary}</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-box border border-base-300 bg-base-200/40 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-base-content/60">A price rule says</div>
          <div className="mt-1 font-semibold">{r.priceRule.action}</div>
          <p className="mt-1 text-sm text-base-content/70">{r.priceRule.why}</p>
        </div>
        <div className="rounded-box border border-success bg-success/5 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-success">Docket says</div>
          <div className="mt-1 font-semibold">{r.docket.action}</div>
          <ul className="mt-2 list-disc pl-4 text-sm text-base-content/80">
            {r.docket.reasons.map(reason => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      </div>

      <section aria-label={`Recorded inputs for ${r.incident}`}>
        <h3 className="text-sm font-semibold">Recorded inputs</h3>
        <ul className="mt-1 flex flex-col gap-1 text-sm">
          {r.inputs.map(i => {
            const href = safeSourceHref(i.source);
            return (
              <li key={i.label} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-base-content/70">{i.label}</span>
                <span className="tabular-nums">
                  <span className="font-semibold">{i.value}</span>{" "}
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="link text-xs">
                      source
                    </a>
                  ) : (
                    <span className="text-xs text-base-content/50">({i.source})</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {r.notVerified.length > 0 && (
        <section aria-label="Not verified">
          <h3 className="text-sm font-semibold">Not verified</h3>
          <ul className="mt-1 list-disc pl-4 text-xs text-base-content/70">
            {r.notVerified.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Sources">
        <h3 className="text-sm font-semibold">Sources</h3>
        <ul className="mt-1 flex flex-col gap-0.5 text-xs">
          {r.sources.map(s => (
            <li key={s}>
              <Source url={s} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  </article>
);

const Replays: NextPage = () => {
  const { data: replays, isLoading, error, fromSnapshot } = useReplays();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-12">
      <header className="flex flex-col gap-3 border-b border-base-300 pb-8">
        <div className="eyebrow">Replays · recorded public inputs · not live</div>
        <h1 className="m-0 text-4xl sm:text-5xl">A price rule against Docket</h1>
        <p className="m-0 max-w-3xl text-lg text-base-content/70">
          Two real incidents, re-run over recorded public inputs. The price rule buys anything that looks cheap. Docket
          runs the same plain code as the live verdict (a coin must be within 5% of $1 in a pool over $10,000), plus a
          supply check where tokens were minted from nothing. Nothing here is live and no model is involved.
        </p>
      </header>

      {fromSnapshot && (
        <div role="status" className="alert alert-warning text-sm">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
          <span>The agent can&apos;t be reached, so this page shows its recorded replays, bundled with the page.</span>
        </div>
      )}
      {isLoading && (
        <div className="flex flex-col gap-3" aria-label="loading replays">
          <div className="skeleton h-64 w-full" />
          <div className="skeleton h-64 w-full" />
        </div>
      )}
      {!isLoading && !replays && <LoadError message={error?.message ?? "Couldn't load the replays."} />}
      {replays && replays.length === 0 && <p className="text-sm text-base-content/70">No replays recorded yet.</p>}
      {replays?.map(r => (
        <ReplayCard key={r.id} r={r} />
      ))}
    </div>
  );
};

export default Replays;
