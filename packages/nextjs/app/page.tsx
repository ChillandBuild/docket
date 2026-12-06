import Link from "next/link";
import type { NextPage } from "next";
import { CaseList } from "./_components/CaseList";
import { LiveVerdictCard } from "./_components/LiveVerdictCard";
import { TokenCheck } from "./_components/TokenCheck";

const STEPS = [
  ["01", "Plan", "The agent writes the trade and the conditions it must meet: accounts frozen, supply capped, a minimum price."],
  ["02", "Trial", "The plan opens as an ENS name that expires. Anyone can object while it lives, for a 2 HBAR fee."],
  ["03", "Ruling", "A true objection tightens the plan and pays its sender 2 + 3 HBAR. Code refuses anything that loosens it."],
  ["04", "Checkpoints", "The contract books its own calls and re-checks every condition on-chain before each swap."],
] as const;

const MCP_CMD = "claude mcp add docket -e DOCKET_API_URL=<api> -- npx tsx packages/mcp/src/index.ts";

const Section = ({ id, eyebrow, title, children }: { id?: string; eyebrow: string; title: string; children: React.ReactNode }) => (
  <section id={id} aria-labelledby={id ? `${id}-h` : undefined} className="scroll-mt-20 py-14 sm:py-20">
    <div className="eyebrow">{eyebrow}</div>
    <h2 id={id ? `${id}-h` : undefined} className="mt-3 mb-8 max-w-2xl text-3xl sm:text-4xl">
      {title}
    </h2>
    {children}
  </section>
);

const Home: NextPage = () => (
  <div className="w-full">
    <div className="relative overflow-hidden border-b border-base-300">
      <div className="grid-ground pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 px-5 py-14 sm:py-20 lg:grid-cols-[1.05fr_1fr]">
        <div className="flex flex-col gap-6">
          <div className="eyebrow" data-enter>
            Hedera · ENS · for AI trading agents
          </div>
          <h1 className="display m-0" data-enter="2">
            Pre-trade checks for AI trading agents on Hedera.
          </h1>
          <p className="m-0 max-w-xl text-lg text-base-content/70" data-enter="3">
            Docket reads any stablecoin live before your agent buys it. Every planned trade goes on trial: anyone can
            object, and the contract re-checks the facts on-chain before it swaps.
          </p>
          <div className="flex flex-wrap gap-3" data-enter="4">
            <Link href="#check" className="btn btn-primary">
              Check a token
            </Link>
            <Link href="/case/case-0004" className="btn btn-ghost border border-base-300">
              Watch a case play out
            </Link>
          </div>
        </div>
        <div data-enter="3">
          <LiveVerdictCard />
        </div>
      </div>
    </div>

    <div className="mx-auto w-full max-w-6xl px-5">
      <Section id="check" eyebrow="Live · Hedera mainnet · read-only" title="Check any Hedera stablecoin before you buy it.">
        <div className="panel p-5 sm:p-6">
          <TokenCheck />
        </div>
      </Section>

      <Section eyebrow="How a case works" title="A trade your agent can't take back gets a trial first.">
        <div className="pipe mb-8 hidden sm:block" aria-hidden />
        <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([n, title, body]) => (
            <li key={n} className="panel p-5">
              <div className="mono text-xs text-base-content/45">{n}</div>
              <div className="mt-2 text-lg font-medium">{title}</div>
              <p className="mb-0 mt-2 text-sm text-base-content/70">{body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="cases" eyebrow="Cases · from the public HCS log" title="Every case, rebuilt from the chain.">
        <CaseList />
        <p className="mb-0 mt-5 text-sm text-base-content/60">
          The USDX crisis, its attackers and the objector bots are STAGED on testnet; the checks, swaps, fees and payouts
          are real transactions.{" "}
          <Link href="/proof" className="draw text-base-content">
            See what&apos;s real and what&apos;s staged
          </Link>
        </p>
      </Section>

      <Section eyebrow="MCP server" title="Ask Docket from your own agent.">
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <p className="m-0 max-w-lg text-base-content/70">
            Claude, or any MCP client, can check a token, read the live verdict, follow a case and file an objection.
            Filing spends testnet HBAR, so the client asks you first.
          </p>
          <div className="app-frame">
            <div className="app-frame__bar">
              <span className="app-frame__dot" />
              <span className="app-frame__dot" />
              <span className="app-frame__dot" />
              <span className="ml-2">terminal</span>
            </div>
            <pre className="mono m-0 overflow-x-auto whitespace-pre-wrap break-words p-5 text-xs leading-relaxed">
              <span className="text-base-content/45">$ </span>
              {MCP_CMD}
              {"\n"}
              <span className="text-base-content/45">
                tools: docket_check_token, docket_live_verdict, docket_get_case, docket_file_objection …
              </span>
            </pre>
          </div>
        </div>
      </Section>
    </div>
  </div>
);

export default Home;
