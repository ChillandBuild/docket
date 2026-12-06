"use client";

import { useEnsHederaAccount } from "~~/hooks/docket/useEns";
import { hashscanAccount, hashscanTx, safeHref } from "~~/utils/docket/api";
import { labelAccount } from "~~/utils/docket/config";
import type { ObjectionView, PlanChange } from "~~/utils/docket/types";

const VERDICT_BADGE: { [v: string]: string } = {
  upheld: "badge-success",
  rejected: "badge-error",
  refused: "badge-warning",
  late: "badge-ghost",
};

export function describeChange(c: PlanChange): string | null {
  switch (c.kind) {
    case "add_frozen_account":
      return `also require ${labelAccount(c.account)} to be frozen`;
    case "reduce_amount":
      return `checkpoint ${c.checkpoint} spends less (${c.newAmountIn} tinybar)`;
    case "lower_ceiling":
      return `checkpoint ${c.checkpoint} needs a better price (min out ${c.newMinAmountOut})`;
    case "add_reserve_check":
      return `require reserve ${c.reserveAccount} to hold ${c.minReserve}`;
    case "delay":
      return `wait ${c.seconds} s longer`;
    default:
      return null;
  }
}

const ExtLink = ({ href, children }: { href: string | null; children: React.ReactNode }) =>
  href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="link">
      {children}
    </a>
  ) : (
    <span>{children}</span>
  );

/** One objection: who (with a LIVE ENS check of the name), what they wrote, the ruling, the payout. */
export const ObjectionCard = ({ o }: { o: ObjectionView }) => {
  const listed = useEnsHederaAccount(o.ensName || undefined);
  const r = o.ruling;
  const change = r ? describeChange(r.change) : null;

  return (
    <li className="panel flex flex-col gap-2 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-semibold break-all">{o.ensName || "(no name given)"}</span>
          <span className="text-xs text-base-content/60">
            objection #{o.seq} · paid by <ExtLink href={hashscanAccount(o.payer)}>{o.payer || "?"}</ExtLink> ·{" "}
            <ExtLink href={safeHref(o.link) ?? hashscanTx(o.txId)}>HashScan</ExtLink>
          </span>
        </div>
        {r ? (
          <span className={`badge ${VERDICT_BADGE[r.verdict] ?? "badge-ghost"}`}>{r.verdict.toUpperCase()}</span>
        ) : (
          <span className="badge badge-outline">being judged…</span>
        )}
      </div>

      <div className="mono text-xs text-base-content/60">
        ENS, read live: {o.ensName || "?"} lists{" "}
        {listed.isLoading ? (
          "…"
        ) : listed.isError ? (
          <span className="text-warning">(couldn&apos;t read ENS right now; retrying)</span>
        ) : listed.data ? (
          <>
            <span className="font-mono">{listed.data}</span>{" "}
            {listed.data === o.payer ? (
              <span className="text-success">= the payer ✓</span>
            ) : (
              <span className="text-error">≠ the payer {o.payer} ✗</span>
            )}
          </>
        ) : (
          <span className="text-error">no hedera.account</span>
        )}
      </div>

      {o.text !== null && (
        <blockquote className="m-0 border-l-2 border-base-300 pl-3 text-sm whitespace-pre-wrap break-words">{o.text}</blockquote>
      )}

      {r && (
        <div className="text-sm">
          {change && <div className="mb-1 font-medium text-success">Plan change: {change}</div>}
          <details className="group">
            <summary className="cursor-pointer list-none text-base-content/75">
              <span className="line-clamp-2 group-open:line-clamp-none">
                <span className="font-medium text-base-content">Ruling: </span>
                {r.reason}
              </span>
              <span className="text-xs text-base-content/55 underline group-open:hidden">Read the full ruling</span>
            </summary>
          </details>
        </div>
      )}
      {o.changeBlocked && <div className="text-sm text-warning">Change blocked by code: {o.changeBlocked}</div>}
      {o.payout &&
        (o.payout.paid ? (
          <div className="text-sm">
            <span className="badge badge-success badge-sm mr-2">PAID 5 HBAR</span>2 HBAR fee back + 3 HBAR reward ·{" "}
            <ExtLink href={safeHref(o.payout.link) ?? hashscanTx(o.payout.txId ?? "")}>transfer on HashScan</ExtLink>
          </div>
        ) : (
          <div className="text-sm text-warning">Not paid: {o.payout.reason}</div>
        ))}
    </li>
  );
};
