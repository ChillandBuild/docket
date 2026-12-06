"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ApiError, TOKEN_ID, docketApi, safeHref } from "~~/utils/docket/api";
import { fmtMoney, fmtUsd } from "~~/utils/docket/format";
import type { TokenCheck as Check } from "~~/utils/docket/types";

const EXAMPLES = [
  { id: "0.0.456858", label: "USDC" },
  { id: "0.0.1055459", label: "USDC[hts]" },
] as const;

const Result = ({ r }: { r: Check }) => {
  const buy = r.verdict === "buy";
  const href = safeHref(r.token.hashscan);
  return (
    <div className={`panel overflow-hidden ${buy ? "border-success/50" : "border-error/50"}`} aria-live="polite">
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3 ${buy ? "bg-success/10" : "bg-error/10"}`}
      >
        <div className="flex items-center gap-3">
          <span className={`mono rounded-md px-2 py-0.5 text-xs font-medium ${buy ? "bg-success text-success-content" : "bg-error text-error-content"}`}>
            {buy ? "BUY" : "REFUSE"}
          </span>
          <span className="font-medium">
            {r.token.symbol} <span className="text-base-content/50">· {r.token.name}</span>
          </span>
        </div>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="mono draw text-xs">
            {r.token.tokenId} on HashScan
          </a>
        ) : (
          <span className="mono text-xs">{r.token.tokenId}</span>
        )}
      </div>
      <div className="grid gap-6 p-5 sm:grid-cols-[auto_1fr]">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-1">
          <div>
            <dt className="eyebrow">Price</dt>
            <dd className="tabular text-2xl font-medium">{fmtUsd(r.token.priceUsd)}</dd>
          </div>
          <div>
            <dt className="eyebrow">Pool depth</dt>
            <dd className="tabular text-2xl font-medium">{fmtMoney(r.token.liquidityUsd)}</dd>
          </div>
        </dl>
        <div className="flex flex-col gap-4 text-sm">
          <div>
            <div className="eyebrow mb-1.5">{buy ? "Why it passes" : "Why Docket refuses"}</div>
            {buy ? (
              <p className="m-0">Within 5% of $1, in a pool over $10,000, transfers not paused.</p>
            ) : (
              <ul className="m-0 flex flex-col gap-1 pl-4 list-disc">
                {r.reasons.map(x => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          {r.issuerPowers.length > 0 && (
            <div>
              <div className="eyebrow mb-1.5">What the issuer can still do</div>
              <div className="flex flex-wrap gap-1.5">
                {r.issuerPowers.map(p => (
                  <span key={p} className="rounded-md border border-base-300 px-2 py-0.5 text-xs text-base-content/70">
                    {p}
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="m-0 text-xs text-base-content/50">
            Plain code over live Hedera mainnet reads (mirror node, SaucerSwap V1). No model. Read{" "}
            {new Date(r.readAt).toLocaleTimeString()}.
          </p>
        </div>
      </div>
    </div>
  );
};

const READS = [
  ["Mirror node", "issuer keys, total supply, paused"],
  ["SaucerSwap V1", "the HBAR pool's price and depth"],
  ["Rule, in code", "within 5% of $1, pool over $10,000"],
] as const;

/** Pre-trade check of any Hedera mainnet stablecoin, live (GET /api/check/:tokenId). Opens on a real example. */
export const TokenCheck = () => {
  const [id, setId] = useState("");
  const m = useMutation<Check, ApiError, string>({ mutationFn: t => docketApi.check(t) });
  const run = (t: string) => {
    const v = t.trim();
    setId(v);
    if (TOKEN_ID.test(v)) m.mutate(v);
  };
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    m.mutate(EXAMPLES[1].id); // read-only GET; the section never opens empty
  }, [m]);
  const invalid = id.trim() !== "" && !TOKEN_ID.test(id.trim());

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <div className="flex flex-col gap-4">
        <form
          className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row"
          onSubmit={e => {
            e.preventDefault();
            run(id);
          }}
        >
          <label className="sr-only" htmlFor="token-id">
            Hedera token id
          </label>
          <input
            id="token-id"
            className={`input mono h-11 w-full ${invalid ? "input-error" : ""}`}
            placeholder="Any token id, e.g. 0.0.456858"
            value={id}
            onChange={e => setId(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="btn btn-primary h-11" disabled={m.isPending}>
            {m.isPending ? "Reading mainnet…" : "Check this token"}
          </button>
        </form>
        <div className="flex flex-wrap items-center gap-2 text-sm text-base-content/60">
          <span>Try:</span>
          {EXAMPLES.map(x => (
            <button
              key={x.id}
              type="button"
              className="mono min-h-11 rounded-md border border-base-300 px-3 text-xs transition-colors hover:border-primary hover:text-base-content"
              onClick={() => run(x.id)}
            >
              {x.label} {x.id}
            </button>
          ))}
        </div>
        {invalid && <p className="m-0 text-sm text-error">A Hedera token id looks like 0.0.456858.</p>}
        <dl className="m-0 mt-2 flex flex-col divide-y divide-base-300 border-y border-base-300 text-sm">
          {READS.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5">
              <dt className="text-base-content/55">{k}</dt>
              <dd className="m-0 text-right">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="min-w-0">
        {m.isError && (
          <p className="m-0 text-sm text-error">
            {m.error.status === 0 ? "The Docket agent can't be reached right now, so this check can't run." : m.error.message}
          </p>
        )}
        {m.isPending && <div className="skeleton h-56 w-full" aria-label="reading Hedera mainnet" />}
        {m.data && !m.isPending && <Result r={m.data} />}
      </div>
    </div>
  );
};
