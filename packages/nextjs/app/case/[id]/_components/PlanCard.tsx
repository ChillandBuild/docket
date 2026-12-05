import { hashscanAccount } from "~~/utils/docket/api";
import { fmtHbar, fmtUsdx, fmtWhen } from "~~/utils/docket/format";
import type { Conditions, Plan } from "~~/utils/docket/types";

const Accounts = ({ ids, added = [] }: { ids: string[]; added?: string[] }) => (
  <ul className="flex flex-wrap gap-1">
    {ids.map(id => {
      const href = hashscanAccount(id);
      const cls = `badge font-mono ${added.includes(id) ? "badge-success" : "badge-ghost"}`;
      return (
        <li key={id}>
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
              {id}
            </a>
          ) : (
            <span className={cls}>{id}</span>
          )}
        </li>
      );
    })}
    {ids.length === 0 && <li className="text-sm text-base-content/60">none</li>}
  </ul>
);

/** The plan as opened vs. as booked: what the trial changed. */
export const PlanCard = ({ plan, final }: { plan: Plan | null; final: Conditions | null }) => {
  if (!plan && !final) return null;
  const before = plan?.conditions.mustBeFrozen ?? [];
  const after = final?.mustBeFrozen ?? null;
  const added = after ? after.filter(a => !before.includes(a)) : [];

  return (
    <section className="card bg-base-100 border border-base-300" aria-labelledby="plan">
      <div className="card-body gap-3">
        <h2 id="plan" className="card-title text-base">
          The plan on trial
        </h2>
        {plan && <p className="text-sm">{plan.thesis}</p>}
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
        {added.length > 0 && <p className="text-sm text-success">The trial added {added.join(", ")}: a stricter plan.</p>}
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
