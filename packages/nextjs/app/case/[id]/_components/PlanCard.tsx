import { hashscanAccount } from "~~/utils/docket/api";
import { labelAccount } from "~~/utils/docket/config";
import { fmtHbar, fmtUsdx, fmtWhen } from "~~/utils/docket/format";
import type { CaseDetail, Conditions, Plan } from "~~/utils/docket/types";

const Accounts = ({ ids, added = [] }: { ids: string[]; added?: string[] }) => (
  <ul className="flex flex-wrap gap-1">
    {ids.map(id => {
      const href = hashscanAccount(id);
      const cls = `badge font-mono ${added.includes(id) ? "badge-success" : "badge-ghost"}`;
      return (
        <li key={id}>
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
              {labelAccount(id)}
            </a>
          ) : (
            <span className={cls}>{labelAccount(id)}</span>
          )}
        </li>
      );
    })}
    {ids.length === 0 && <li className="text-sm text-base-content/60">none</li>}
  </ul>
);

/** The plan as opened vs. as booked: what the trial changed. */
export const PlanCard = ({ plan, final, planner }: { plan: Plan | null; final: Conditions | null; planner?: CaseDetail["planner"] }) => {
  if (!plan && !final) return null;
  const before = plan?.conditions.mustBeFrozen ?? [];
  const after = final?.mustBeFrozen ?? null;
  const added = after ? after.filter(a => !before.includes(a)) : [];

  return (
    <section className="panel" aria-labelledby="plan">
      <div className="flex flex-col gap-3 p-5">
        <h2 id="plan" className="m-0 text-xl">
          The plan on trial
        </h2>
        {plan && <p className="text-sm">{plan.thesis}</p>}
        {planner && (
          <div className="text-sm rounded-box bg-base-200 p-3 flex flex-col gap-1">
            <span className="text-xs text-base-content/60">
              {planner.source === "model"
                ? `Written by ${planner.model ?? "the planner model"}; code then held it to the policy limits.`
                : "Written by code (the planner model was unavailable): the most cautious plan the policy allows."}
            </span>
            {planner.reasons.length > 0 && (
              <ul className="list-disc pl-5">
                {planner.reasons.map(r => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
            {planner.adjustments.length > 0 && (
              <ul className="list-disc pl-5 text-warning">
                {planner.adjustments.map(a => (
                  <li key={a}>Code adjusted: {a}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="text-xs text-base-content/60 mb-1">Must be frozen before any buy: as opened</div>
            {plan ? <Accounts ids={before} /> : <span className="text-sm text-base-content/60">not logged</span>}
          </div>
          <div>
            <div className="text-xs text-base-content/60 mb-1">After the trial (as booked on-chain)</div>
            {after ? <Accounts ids={after} added={added} /> : <span className="text-sm text-base-content/60">still on trial</span>}
          </div>
        </div>
        {added.length > 0 && <p className="text-sm text-success">The trial added {added.map(labelAccount).join(", ")}: a stricter plan.</p>}
        {plan && plan.checkpoints.length > 0 && (
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Checkpoint</th>
                  <th>Planned for</th>
                  <th>Spends</th>
                  <th>Must get at least</th>
                </tr>
              </thead>
              <tbody>
                {plan.checkpoints.map((c, i) => (
                  <tr key={i}>
                    <td>{i}</td>
                    <td>{fmtWhen(c.fireAt)}</td>
                    <td>{fmtHbar(c.amountIn)}</td>
                    <td>{fmtUsdx(c.minAmountOut)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
