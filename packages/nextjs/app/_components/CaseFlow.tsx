import { CalendarDaysIcon, DocumentTextIcon, MegaphoneIcon, ScaleIcon } from "@heroicons/react/24/outline";

const NODES = [
  {
    n: "01",
    title: "Plan",
    tag: "the agent",
    body: "Writes the trade and its conditions: accounts frozen, supply capped, a minimum price.",
    Icon: DocumentTextIcon,
  },
  {
    n: "02",
    title: "Trial",
    tag: "an ENS name",
    body: "The plan opens as a name that expires. Anyone can object for a 2 HBAR fee.",
    Icon: MegaphoneIcon,
  },
  {
    n: "03",
    title: "Ruling",
    tag: "model + code",
    body: "A true objection tightens the plan and pays 2 + 3 HBAR. Code refuses any loosening.",
    Icon: ScaleIcon,
  },
  {
    n: "04",
    title: "Checkpoints",
    tag: "HIP-1215",
    body: "The contract books its own calls and re-checks every condition before each swap.",
    Icon: CalendarDaysIcon,
  },
] as const;

/** How a case works, as one flow with a pulse running along it (the home page's dealt moment). */
export const CaseFlow = () => (
  <div className="app-frame">
    <div className="app-frame__bar">
      <span className="app-frame__dot" />
      <span className="app-frame__dot" />
      <span className="app-frame__dot" />
      <span className="ml-2">case lifecycle · Hedera testnet + Sepolia ENS</span>
    </div>
    <div className="relative p-5 sm:p-8">
      <div className="flow-line hidden lg:block" aria-hidden />
      <ol className="relative m-0 grid list-none gap-6 p-0 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
        {NODES.map(({ n, title, tag, body, Icon }) => (
          <li key={n} className="flex flex-col gap-3">
            <span className="flow-node">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <div className="flex items-baseline gap-2">
              <span className="mono text-xs text-base-content/45">{n}</span>
              <span className="text-lg font-medium">{title}</span>
              <span className="mono ml-auto rounded border border-base-300 px-1.5 py-0.5 text-[11px] text-base-content/60">
                {tag}
              </span>
            </div>
            <p className="m-0 text-sm text-base-content/70">{body}</p>
          </li>
        ))}
      </ol>
    </div>
  </div>
);
