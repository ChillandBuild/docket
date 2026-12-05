"use client";

import { useLiveVerdict } from "~~/hooks/docket/useDocket";
import { safeHref } from "~~/utils/docket/api";
import { fmtMoney, fmtUsd } from "~~/utils/docket/format";

/** Demo 0:00–0:20: two mainnet tokens both called "USD Coin"; a price rule buys the wrong one. Live reads. */
export const LiveVerdictCard = () => {
  const { data: v, isLoading, error, fromSnapshot, stale } = useLiveVerdict();

  return (
    <section className="card bg-base-100 border border-base-300 shadow-sm" aria-labelledby="live-verdict">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="live-verdict" className="card-title text-lg">
            Live verdict: two tokens called &ldquo;USD Coin&rdquo;
          </h2>
          <span className={`badge badge-sm ${fromSnapshot || stale ? "badge-warning" : "badge-success"}`}>
            {fromSnapshot ? "recorded Dec 5" : stale ? "last read; updates paused" : "Hedera mainnet, live"}
          </span>
        </div>

        {isLoading && <div className="skeleton h-28 w-full" aria-label="loading live verdict" />}
        {!isLoading && !v && <p className="text-sm text-error">{error?.message ?? "No verdict yet."}</p>}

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
                    className={`rounded-box border p-4 ${buy ? "border-success bg-success/5" : "border-error/40 bg-error/5"}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{t.symbol}</span>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="link text-xs font-mono">
                          {t.tokenId}
                        </a>
                      ) : (
                        <span className="text-xs font-mono">{t.tokenId}</span>
                      )}
                    </div>
                    <div className="text-3xl font-bold tabular-nums mt-1">{fmtUsd(t.priceUsd)}</div>
                    <div className="text-xs text-base-content/60">pool liquidity {fmtMoney(t.liquidityUsd)}</div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {cheap && <span className="badge badge-sm badge-outline">price rule buys this</span>}
                      {buy && <span className="badge badge-sm badge-success">Docket buys this</span>}
                      {!buy && <span className="badge badge-sm badge-error">Docket refuses</span>}
                    </div>
                    {refused && (
                      <ul className="mt-2 text-xs list-disc pl-4 text-base-content/80">
                        {refused.reasons.map(r => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-sm">{v.summary}</p>
            <p className="text-xs text-base-content/50">
              Ruled by plain code (no model, so nothing can steer it): buy only a coin within 5% of $1 in a pool over
              $10,000. Read {new Date(v.readAt).toLocaleTimeString()}.
            </p>
          </>
        )}
      </div>
    </section>
  );
};
