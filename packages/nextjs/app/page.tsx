import Link from "next/link";
import type { NextPage } from "next";
import { CaseList } from "./_components/CaseList";
import { LiveVerdictCard } from "./_components/LiveVerdictCard";

const STEPS = [
  ["Plan", "The agent writes a trade plan and the conditions it must meet."],
  ["Trial", "The plan opens as an ENS name that expires: anyone can object while it lives, for a 2 HBAR fee."],
  ["Ruling", "A true objection tightens the plan and earns its sender 2 + 3 HBAR. Code refuses anything that loosens it."],
  ["Checkpoints", "The Docket contract re-checks every condition on-chain when each checkpoint fires."],
] as const;

const Home: NextPage = () => (
  <div className="w-full max-w-5xl mx-auto px-4 py-8 flex flex-col gap-8">
    <header className="flex flex-col gap-2">
      <h1 className="text-3xl sm:text-4xl font-bold">Every stablecoin trade goes on trial before it runs.</h1>
      <p className="text-base-content/70 max-w-3xl">
        Docket is a treasury agent on Hedera. Before it swaps, it opens a case anyone can object to. ENS names are the
        clock and the identities; the Docket contract re-checks the facts on-chain at every checkpoint.
      </p>
    </header>

    <LiveVerdictCard />

    <CaseList />

    <section aria-labelledby="how" className="flex flex-col gap-3">
      <h2 id="how" className="text-lg font-semibold">
        How a case works
      </h2>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="rounded-box border border-base-300 bg-base-100 p-4">
            <div className="text-xs text-base-content/50">Step {i + 1}</div>
            <div className="font-semibold">{title}</div>
            <p className="text-sm text-base-content/70 mt-1">{body}</p>
          </li>
        ))}
      </ol>
      <p className="text-sm">
        Everything here runs on Hedera testnet and Sepolia with STAGED actors.{" "}
        <Link href="/proof" className="link">
          See what&apos;s real and what&apos;s staged
        </Link>
        .
      </p>
    </section>
  </div>
);

export default Home;
