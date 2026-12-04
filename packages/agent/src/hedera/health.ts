// A10: read-only health of everything the demo needs on testnet: HBAR balances against what one hero run
// costs, the Docket's wiring, the STAGED scenario at rest, and the topics. No keys, no transactions.
// `snapshot()` reads; `evaluate()` is pure and unit-tested; the CLI is scripts/health.ts.
import type { Hex } from "viem";
import { docketAbi } from "./abi/Docket.js";
import { deployments, mirror, publicClient } from "./config.js";
import { hbarUsdFromRate, poolState } from "./reads.js";

export type Level = "ok" | "warn" | "fail";
export interface Check {
  name: string;
  level: Level;
  detail: string;
}

/**
 * HBAR floors per account, in whole HBAR: below `warn` top up soon, below `fail` the demo breaks.
 * Measured Dec 4: one hero run + reset ≈ 15–20 operator HBAR and ≈ 13 agent HBAR; an attacker's swaps ≈ 0.5;
 * a paid objection ≈ 2 HBAR fee + ≈ 1.01 network fee.
 */
export const FLOORS: Record<string, { warn: number; fail: number; why: string }> = {
  operator: { warn: 60, fail: 25, why: "pays scenario steps, reset, HCS log, payouts (≈20 per hero run)" },
  agent: { warn: 30, fail: 14, why: "pays openPlan + bookCheckpoint gas (≈13 per hero run)" },
  docket: { warn: 10, fail: 3, why: "funds checkpoint buys and its own scheduled calls" },
  attackerA: { warn: 3, fail: 1, why: "STAGED: pays its own swap gas" },
  attackerB: { warn: 3, fail: 1, why: "STAGED: pays its own swap gas" },
  bot1: { warn: 7, fail: 3.2, why: "STAGED: one paid objection ≈ 3.1" },
  bot2: { warn: 7, fail: 3.2, why: "STAGED: one paid objection ≈ 3.1" },
  bot3: { warn: 7, fail: 3.2, why: "STAGED: one paid objection ≈ 3.1" },
  guest1: { warn: 7, fail: 3.2, why: "a judge's objection ≈ 3.1" },
  guest2: { warn: 7, fail: 3.2, why: "a judge's objection ≈ 3.1" },
  guest3: { warn: 7, fail: 3.2, why: "a judge's objection ≈ 3.1" },
};
/** Per hero run, for the "runs left" estimate. */
export const HERO_COST = { operator: 20, agent: 13 } as const;
/** The scenario's pool must be back near $1.00 before a run. */
export const PRICE_TOLERANCE = 0.02;

export interface Snapshot {
  readAt: string;
  /** Whole HBAR by FLOORS key. */
  hbar: Record<string, number>;
  docket: { id: string; agentOnChain: string; agentExpected: string };
  scenario: {
    staged: boolean;
    priceUsd: number;
    supply: string;
    startSupply: string;
    attackers: { id: string; balance: string; frozen: boolean }[];
  } | null;
  logTopic: { id: string; lastMessageAt: string | null };
  objectionTopic: { id: string; status: string; feeHbar: number | null };
}

const lvl = (v: number, f: { warn: number; fail: number }): Level => (v < f.fail ? "fail" : v < f.warn ? "warn" : "ok");

export function evaluate(s: Snapshot): Check[] {
  const out: Check[] = [];
  for (const [name, floor] of Object.entries(FLOORS)) {
    const v = s.hbar[name];
    if (v === undefined) {
      out.push({ name: `hbar:${name}`, level: "warn", detail: "not in deployments/testnet.json" });
      continue;
    }
    out.push({ name: `hbar:${name}`, level: lvl(v, floor), detail: `${v.toFixed(2)} HBAR (warn < ${floor.warn}, fail < ${floor.fail}: ${floor.why})` });
  }
  const runs = Math.min(Math.floor((s.hbar.operator ?? 0) / HERO_COST.operator), Math.floor((s.hbar.agent ?? 0) / HERO_COST.agent));
  out.push({ name: "hero runs left", level: runs < 1 ? "fail" : runs < 3 ? "warn" : "ok", detail: `${runs} (operator ÷ ${HERO_COST.operator}, agent ÷ ${HERO_COST.agent})` });

  const agentOk = s.docket.agentOnChain.toLowerCase() === s.docket.agentExpected.toLowerCase();
  out.push({ name: "docket agent", level: agentOk ? "ok" : "fail", detail: agentOk ? `${s.docket.id} agent() = the agent account` : `${s.docket.id} agent() = ${s.docket.agentOnChain}, expected ${s.docket.agentExpected}` });

  if (!s.scenario) {
    out.push({ name: "scenario", level: "fail", detail: "no STAGED scenario in deployments (run tx:scenario stage-pool)" });
  } else {
    const sc = s.scenario;
    const off = Math.abs(sc.priceUsd - 1);
    out.push({ name: "scenario price", level: off <= PRICE_TOLERANCE ? "ok" : "fail", detail: `$${sc.priceUsd.toFixed(4)} (needs $1.00 ± ${PRICE_TOLERANCE * 100}%; fix: tx:scenario reset)` });
    out.push({ name: "scenario supply", level: sc.supply === sc.startSupply ? "ok" : "fail", detail: `${sc.supply} base units, start ${sc.startSupply}` });
    const dirty = sc.attackers.filter((a) => a.frozen || a.balance !== "0");
    out.push({ name: "scenario attackers", level: dirty.length ? "fail" : "ok", detail: dirty.length ? `not reset: ${dirty.map((a) => `${a.id} ${a.balance}${a.frozen ? " frozen" : ""}`).join(", ")}` : "unfrozen, 0 USDX" });
    out.push({ name: "scenario label", level: sc.staged ? "ok" : "fail", detail: sc.staged ? "USDX marked staged" : "USDX is missing staged: true (CLAUDE.md rule 7)" });
  }

  out.push({ name: "log topic", level: s.logTopic.lastMessageAt ? "ok" : "warn", detail: `${s.logTopic.id} last message ${s.logTopic.lastMessageAt ?? "never"}` });
  const checkFour = /check-4|single key|not yet/i.test(s.objectionTopic.status);
  out.push({ name: "objection topic", level: checkFour ? "warn" : "ok", detail: `${s.objectionTopic.id} fee ${s.objectionTopic.feeHbar ?? "?"} HBAR${checkFour ? ": still the check-4 topic; the 2-of-2 collector is not set up" : ""}` });
  return out;
}

export const worst = (checks: Check[]): Level => (checks.some((c) => c.level === "fail") ? "fail" : checks.some((c) => c.level === "warn") ? "warn" : "ok");

// ------------------------------------------------------------------ reads

async function hbarOf(id: string): Promise<number> {
  return (await mirror<{ balance: { balance: number } }>("testnet", `/accounts/${id}`)).balance.balance / 1e8;
}

async function holding(accountId: string, tokenId: string) {
  const r = await mirror<{ tokens: { balance: number; freeze_status: string }[] }>("testnet", `/accounts/${accountId}/tokens?token.id=${tokenId}`);
  const t = r.tokens[0];
  return { id: accountId, balance: String(t?.balance ?? 0), frozen: t?.freeze_status === "FROZEN" };
}

export async function snapshot(): Promise<Snapshot> {
  const d = deployments();
  const topics = d.topics as unknown as Record<string, { id: string; feeHbar?: number; status?: string } | null>;
  const ids: Record<string, string> = { docket: d.docket.id };
  for (const name of Object.keys(FLOORS)) {
    const acc = d.accounts[name];
    if (acc) ids[name] = acc.id;
  }
  const entries = await Promise.all(Object.entries(ids).map(async ([k, id]) => [k, await hbarOf(id)] as const));

  const agentOnChain = await publicClient().readContract({ address: d.docket.evm as Hex, abi: docketAbi, functionName: "agent" }) as string;

  let scenario: Snapshot["scenario"] = null;
  if (d.scenario && d.saucerswapV1.pairUsdxWhbar) {
    const usdx = d.usdx.id;
    const [p, tok, a, b] = await Promise.all([
      poolState(d.saucerswapV1.pairUsdxWhbar.evm),
      mirror<{ total_supply: string }>("testnet", `/tokens/${usdx}`),
      holding(d.accounts.attackerA!.id, usdx),
      holding(d.accounts.attackerB!.id, usdx),
    ]);
    scenario = { staged: d.usdx.staged === true, priceUsd: p.priceUsd, supply: tok.total_supply, startSupply: d.scenario.startSupply, attackers: [a, b] };
  }

  const logId = topics.log!.id;
  const last = await mirror<{ messages: { consensus_timestamp: string }[] }>("testnet", `/topics/${logId}/messages?order=desc&limit=1`);
  const ts = last.messages[0]?.consensus_timestamp;
  const obj = topics.objections!;

  return {
    readAt: new Date().toISOString(),
    hbar: Object.fromEntries(entries),
    docket: { id: d.docket.id, agentOnChain, agentExpected: d.accounts.agent!.evm },
    scenario,
    logTopic: { id: logId, lastMessageAt: ts ? new Date(Number(ts.split(".")[0]) * 1000).toISOString() : null },
    objectionTopic: { id: obj.id, status: obj.status ?? "", feeHbar: obj.feeHbar ?? null },
  };
}

/** Snapshot + checks + HBAR/USD, for the CLI or a hosted /health route. */
export async function health() {
  const [s, rate] = await Promise.all([snapshot(), mirror<Parameters<typeof hbarUsdFromRate>[0]>("testnet", "/network/exchangerate")]);
  const checks = evaluate(s);
  return { status: worst(checks), checks, snapshot: s, hbarUsd: hbarUsdFromRate(rate) };
}
