import { ShieldCheckIcon } from "@heroicons/react/24/outline";
import { safeHref } from "~~/utils/docket/api";
import { fmtHbar, fmtUsdx, fmtWhen } from "~~/utils/docket/format";
import type { CaseDetail, Schedule } from "~~/utils/docket/types";

export const WHY: { [code: string]: string } = {
  NOT_FROZEN: "an account the plan requires frozen was not frozen",
  SUPPLY_TOO_HIGH: "the token's supply was above the ceiling",
  RESERVE_SHORT: "the reserve was short",
  KEY_MISSING: "a required token key was missing",
  MIN_OUT: "the pool wouldn't give the minimum output",
  SCHEDULE_FAILED: "the schedule service couldn't book it",
};

const Booking = ({ c, s, latest }: { c: CaseDetail; s: Schedule; latest: boolean }) => (
  <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-medium">
        {s.revision === 0 ? "First booking" : `Re-plan, revision ${s.revision}`}
        {s.replacesRevision !== null && ` (replaces revision ${s.replacesRevision})`}
        {!latest && <span className="badge badge-ghost badge-sm ml-2">cancelled</span>}
      </span>
      {safeHref(s.link) && (
        <a href={safeHref(s.link)!} target="_blank" rel="noopener noreferrer" className="link text-sm">
          booking on HashScan
        </a>
      )}
    </div>
    {!s.ok && <p className="text-sm text-warning">Booking stopped part-way; showing what the chain has booked.</p>}
    <ul className="flex flex-col gap-2">
      {s.booked.map(b => {
        const r = c.checkpoints.find(k => k.revision === s.revision && k.index === b.index);
        const href = safeHref(r?.link);
        return (
          <li key={b.index} className="flex flex-wrap items-center justify-between gap-2 border-t border-base-300 py-3">
            <span>
              Checkpoint {b.index} · fires {fmtWhen(b.fireAt)}
            </span>
            {!r && <span className="badge badge-outline">{latest ? "waiting to fire" : "cancelled before firing"}</span>}
            {r?.kind === "passed" && (
              <span className="flex items-center gap-2">
                <span className="badge badge-success">PASSED</span>
                <span className="text-sm">
                  swapped {fmtHbar(r.amountIn)} → {fmtUsdx(r.amountOut)}
                </span>
              </span>
            )}
            {r?.kind === "failed" && (
              <span className="flex flex-wrap items-center gap-2">
                <span className="badge tone-protected border-0 font-medium">
                  <ShieldCheckIcon className="h-3.5 w-3.5" aria-hidden /> Blocked · {r.codeName}
                </span>
                <span className="text-sm">{WHY[r.codeName ?? ""] ?? ""}: no swap</span>
                {typeof r.poolPriceUsd === "number" && (
                  <span className="text-sm text-base-content/70">
                    (the pool was at ${r.poolPriceUsd.toFixed(2)}: a plan without this check would have bought here)
                  </span>
                )}
              </span>
            )}
            {href && (
              <a href={href} target="_blank" rel="noopener noreferrer" className="link text-sm">
                HashScan
              </a>
            )}
          </li>
        );
      })}
    </ul>
  </div>
);

/** What the Docket contract decided on its own at each checkpoint (no agent involved at fire time), per booking. */
export const CheckpointsCard = ({ c }: { c: CaseDetail }) => {
  const schedules = c.schedules?.length ? c.schedules : c.schedule ? [c.schedule] : [];
  if (schedules.length === 0) return null;
  const latest = schedules[schedules.length - 1]!.revision;
  return (
    <section className="panel" aria-labelledby="checkpoints">
      <div className="flex flex-col gap-4 p-5">
        <h2 id="checkpoints" className="m-0 text-xl">
          Checkpoints: the contract re-checks on-chain
        </h2>
        {schedules.map(s => (
          <Booking key={s.revision} c={c} s={s} latest={s.revision === latest} />
        ))}
      </div>
    </section>
  );
};
