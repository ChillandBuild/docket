import { safeHref } from "~~/utils/docket/api";
import { fmtHbar, fmtUsdx, fmtWhen } from "~~/utils/docket/format";
import type { CaseDetail } from "~~/utils/docket/types";

const WHY: Record<string, string> = {
  NOT_FROZEN: "an account the plan requires frozen was not frozen",
  SUPPLY_TOO_HIGH: "the token's supply was above the ceiling",
  RESERVE_SHORT: "the reserve was short",
  KEY_MISSING: "a required token key was missing",
  MIN_OUT: "the pool wouldn't give the minimum output",
  SCHEDULE_FAILED: "the schedule service couldn't book it",
};

/** What the Docket contract decided on its own at each checkpoint (no agent involved at fire time). */
export const CheckpointsCard = ({ c }: { c: CaseDetail }) => {
  if (!c.schedule) return null;
  return (
    <section className="card bg-base-100 border border-base-300" aria-labelledby="checkpoints">
      <div className="card-body gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="checkpoints" className="card-title text-base">
            Checkpoints: the contract re-checks on-chain
          </h2>
          {safeHref(c.schedule.link) && (
            <a href={safeHref(c.schedule.link)!} target="_blank" rel="noopener noreferrer" className="link text-sm">
              booking on HashScan
            </a>
          )}
        </div>
        {!c.schedule.ok && (
          <p className="text-sm text-warning">Booking stopped part-way; showing what the chain has booked.</p>
        )}
        <ul className="flex flex-col gap-2">
          {c.schedule.booked.map(b => {
            const r = c.checkpoints.find(k => k.index === b.index);
            const href = safeHref(r?.link);
            return (
              <li key={b.index} className="flex flex-wrap items-center justify-between gap-2 rounded-box bg-base-200 p-3">
                <span>
                  Checkpoint {b.index} · fires {fmtWhen(b.fireAt)}
                </span>
                {!r && <span className="badge badge-outline">waiting to fire</span>}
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
                    <span className="badge badge-error">REFUSED {r.codeName}</span>
                    <span className="text-sm">{WHY[r.codeName ?? ""] ?? ""}: no swap</span>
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
    </section>
  );
};
