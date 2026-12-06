"use client";

import { useQuery } from "@tanstack/react-query";
import type { NextPage } from "next";
import { docketApi } from "~~/utils/docket/api";
import { IDS } from "~~/utils/docket/config";

const hs = (kind: string, id: string) => `https://hashscan.io/testnet/${kind}/${id}`;

const REAL: [string, string, string | null][] = [
  ["Every transaction", "Hedera testnet and Sepolia, never mainnet. Mainnet is only read (the live verdict).", null],
  ["The Docket contract", "Books its own checkpoints (HIP-1215) and re-checks every condition when each fires. The agent never swaps directly.", hs("contract", IDS.docketContract)],
  ["The paid objection topic", "HIP-991: every objection pays a 2 HBAR fee on-chain.", hs("topic", IDS.objectionTopic)],
  ["The HCS log", "Every step of every case: opened, objections, rulings, payouts, bookings, checkpoints.", hs("topic", IDS.logTopic)],
  ["ENS names", "Case names on Sepolia ENSv2 expire on their own: that is the trial clock. Objector names list the Hedera account that may be paid. This page reads them live.", null],
  ["Rulings", "openai/gpt-5.2 reads a sealed evidence pack; plain code then refuses any change that loosens the plan.", null],
  ["Payouts", "2 + 3 HBAR from the treasury, only to the account that paid, only if its ENS name still lists it, at most 3 per case.", null],
  ["The replays", "USR (Resolv, Mar 2026) and USDC[hts] re-run by the same plain code over recorded public inputs, each with its sources. Not live: public reports for USR, Docket's own saved mainnet read for USDC[hts].", null],
  ["The live verdict", "Two mainnet tokens named USD Coin, read live from the mirror node and SaucerSwap; ruled by plain code.", null],
];

const STAGED: [string, string, string | null][] = [
  ["USDX", "Our own test stablecoin with freeze, wipe and supply keys, so a crisis can be staged.", hs("token", IDS.usdx)],
  ["The attacker and the issuer", "Accounts we control that mint, sell, move and freeze USDX on cue.", null],
  ["The bots", "kavya-bot (a true objection), spam-bot (no evidence), anon (its name lists another account): ours, labelled.", null],
  ["Guest accounts", "Funded by us so you can object without a wallet. Their names are guest-1 to guest-3.", null],
];

const NOT_YET: string[] = [
  "Everyday mode (a normal trade whose checkpoint passes and swaps) is not on this page yet.",
  "The fee collector is a single key today; the 2-of-2 key (so the agent can never spend fees) is in progress.",
];

const LEVEL: { [level: string]: string } = { ok: "badge-success", warn: "badge-warning", fail: "badge-error" };

const Table = ({ rows }: { rows: [string, string, string | null][] }) => (
  <ul className="panel m-0 flex list-none flex-col divide-y divide-base-300 p-0">
    {rows.map(([what, why, href]) => (
      <li key={what} className="p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-semibold">{what}</span>
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer" className="draw mono py-2 text-xs">
              HashScan ↗
            </a>
          )}
        </div>
        <p className="m-0 mt-1 text-sm text-base-content/70">{why}</p>
      </li>
    ))}
  </ul>
);

const Proof: NextPage = () => {
  const health = useQuery({ queryKey: ["docket", "health"], queryFn: docketApi.health, refetchInterval: 30_000, retry: 1 });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-5 py-12">
      <header className="flex flex-col gap-3 border-b border-base-300 pb-8">
        <div className="eyebrow">Proof · Hedera testnet · Sepolia ENS</div>
        <h1 className="m-0 text-4xl sm:text-5xl">What&apos;s real, what&apos;s staged</h1>
        <p className="m-0 max-w-2xl text-lg text-base-content/70">
          Docket is a hackathon demo on Hedera testnet and Sepolia. The machinery is real; the crisis is staged with
          actors we control, and everything staged says so.
        </p>
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-2">
      <section aria-labelledby="real" className="flex flex-col gap-3">
        <h2 id="real" className="m-0 text-xl">
          Real
        </h2>
        <Table rows={REAL} />
      </section>

      <section aria-labelledby="staged" className="flex flex-col gap-3">
        <h2 id="staged" className="m-0 text-xl">
          STAGED (ours, labelled)
        </h2>
        <Table rows={STAGED} />
      </section>
      </div>

      <section aria-labelledby="notyet" className="flex flex-col gap-3">
        <h2 id="notyet" className="m-0 text-xl">
          Not built yet
        </h2>
        <ul className="list-disc pl-5 text-sm text-base-content/80">
          {NOT_YET.map(n => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="health" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="health" className="m-0 text-xl">
            Agent health, live
          </h2>
          {health.data && <span className={`badge ${LEVEL[health.data.status] ?? "badge-ghost"}`}>{health.data.status}</span>}
        </div>
        {health.isLoading && <div className="skeleton h-24 w-full" />}
        {health.error && <p className="text-sm text-error">The agent can&apos;t be reached right now.</p>}
        {health.data && (
          <>
            <p className="text-xs text-base-content/60">
              &ldquo;fail&rdquo; on a scenario check is expected while the crisis is staged (the attackers hold USDX on purpose).
            </p>
            <ul className="grid gap-1 sm:grid-cols-2">
              {health.data.checks.map(c => (
                <li key={c.name} className="flex items-start gap-2 text-sm">
                  <span className={`badge badge-sm ${LEVEL[c.level] ?? "badge-ghost"}`}>{c.level}</span>
                  <span>
                    <span className="font-mono">{c.name}</span>{" "}
                    <span className="text-base-content/60">{c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
};

export default Proof;
