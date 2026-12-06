"use client";

import { useLiveVerdict } from "~~/hooks/docket/useDocket";
import { safeHref } from "~~/utils/docket/api";
import snapshotVerdict from "~~/utils/docket/fixtures/verdict-live.json";
import { fmtMoney, fmtUsd } from "~~/utils/docket/format";
import type { LiveVerdict } from "~~/utils/docket/types";

/** Demo 0:00–0:20: two mainnet tokens both called "USD Coin"; a price rule buys the wrong one. Live reads. */
export const LiveVerdictCard = () => {
  const { data, isLoading, error, fromSnapshot, stale } = useLiveVerdict();
  // While the first live read is in flight, show the recorded Dec 5 read (labelled), never an empty frame.
  const v = data ?? (isLoading ? (snapshotVerdict as LiveVerdict) : undefined);
  const recorded = fromSnapshot || (!data && isLoading);
  const live = !recorded && !stale;

  return (
    <section className="app-frame" aria-labelledby="live-verdict">
      <div className="app-frame__bar">
        <span className="app-frame__dot" />
        <span className="app-frame__dot" />
        <span className="app-frame__dot" />
        <span className="ml-2">docket · live verdict</span>
        <span className="ml-auto flex items-center gap-1.5">
          {live ? <span className="live-dot" aria-hidden /> : <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />}
          {isLoading && !data ? "reading mainnet…" : fromSnapshot ? "recorded Dec 5" : stale ? "last read, updates paused" : "Hedera mainnet, live"}
        </span>
      </div>

      <div className="flex flex-col gap-4 p-5">
        <h2 id="live-verdict" className="m-0 text-base font-medium">
          Two tokens called &ldquo;USD Coin&rdquo;. Which one is safe?
        </h2>

        {!v && <p className="m-0 text-sm text-error">{error?.message ?? "No verdict yet."}</p>}

        {v && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {v.tokens.map(t => {
                const cheap = t.tokenId === v.priceRuleBuys;
                const buy = t.tokenId === v.docketBuys;
                const refused = v.refused.find(r => r.tokenId === t.tokenId);
                const href = safeHref(t.hashscan);
                return (
                  <div
                    key={t.tokenId}
                    className={`rounded-lg border p-4 ${buy ? "border-success/50 bg-success/5" : "border-error/40 bg-error/5"}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">{t.symbol}</span>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="mono draw text-xs">
                          {t.tokenId}
                        </a>
                      ) : (
                        <span className="mono text-xs">{t.tokenId}</span>
                      )}
                    </div>
                    <div className="tabular mt-2 text-3xl font-medium tracking-tight">{fmtUsd(t.priceUsd)}</div>
                    <div className="mono text-xs text-base-content/55">pool {fmtMoney(t.liquidityUsd)}</div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {cheap && (
                        <span className="mono rounded border border-base-content/20 px-1.5 py-0.5 text-[11px]">
                          a price rule buys this
                        </span>
                      )}
                      <span
                        className={`mono rounded px-1.5 py-0.5 text-[11px] font-medium ${buy ? "bg-success text-success-content" : "bg-error text-error-content"}`}
                      >
                        {buy ? "Docket buys" : "Docket refuses"}
                      </span>
                    </div>
                    {refused && (
                      <ul className="m-0 mt-3 list-disc pl-4 text-xs text-base-content/75">
                        {refused.reasons.map(r => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="m-0 text-xs text-base-content/50">
              Plain code, no model: buy only within 5% of $1 in a pool over $10,000. {recorded ? "Recorded read from Dec 5." : `Read ${new Date(v.readAt).toLocaleTimeString()}.`}
            </p>
          </>
        )}
      </div>
    </section>
  );
};
