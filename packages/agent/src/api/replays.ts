// Replays (PRD §5.3, §8.2 GET /api/replays; TEAM_PLAN B8; demo 2:45–3:10): real incidents re-run over RECORDED public
// inputs. Each shows what a price rule does next to what Docket's code rule does. Plain code, no model: the same
// rule that rules the live verdict (verdict.ts), plus a supply check where the incident is an unbacked mint.
// The inputs live in replays-data.json; every number there names its source, and anything we could not verify is
// listed under notVerified instead of being filled in.
import data from "./replays-data.json" with { type: "json" };
import { judgeTokens, priceProblem, problems, type TokenView } from "./verdict.js";

export interface ReplayInput {
  label: string;
  value: string; // display text, e.g. "$0.025" or "80,000,000 USR"
  source: string; // an https URL from `sources`, or "recorded read <time>" for Docket's own saved mainnet read
}

export interface Replay {
  id: string;
  incident: string;
  date: string; // YYYY-MM-DD
  chain: string;
  token: string;
  summary: string;
  priceRule: { action: string; why: string };
  docket: { action: string; reasons: string[] };
  inputs: ReplayInput[];
  notVerified: string[]; // what we could not source: shown, never guessed
  sources: string[];
  recorded: true;
}

interface RawInput { label: string; value: number; unit: string; source: string }
interface RawObservation { label: string; priceUsd: number; venue: string; source: string }
interface RawCandidate { tokenId: string; name: string; symbol: string; priceUsd: number; liquidityUsd: number; issuerKeys: string[]; source: string }
export interface RawReplay {
  id: string; kind: "unbacked-mint" | "lookalike-tokens"; incident: string; date: string; chain: string; token: string;
  whatHappened: string; inputs: RawInput[]; notVerified: string[]; sources: string[];
  observations?: RawObservation[]; supplyMintedUnbacked?: { value: number; unit: string; source: string };
  candidates?: RawCandidate[]; readAt?: string;
}

export const RECORDED_READ = "RECORDED_READ";

const n = (x: number) => x.toLocaleString("en-US");
const usd = (x: number) => (x < 10 ? `$${x.toFixed(3)}` : `$${Math.round(x).toLocaleString("en-US")}`);
const shown = (i: RawInput) => (i.unit === "USD" ? usd(i.value) : `${n(i.value)} ${i.unit}`);

/** The price rule from IDEA.md: any price under $1 is a dip to buy. */
const DIP_BELOW = 1;

function unbackedMint(r: RawReplay): Pick<Replay, "priceRule" | "docket"> {
  const obs = r.observations ?? [];
  const minted = r.supplyMintedUnbacked?.value ?? 0;
  const dips = obs.filter((o) => o.priceUsd < DIP_BELOW);
  const priceRule = {
    action: dips.length ? `Buys ${r.token} at ${dips.map((o) => usd(o.priceUsd)).join(" and again at ")}` : "Buys nothing",
    why: `The rule only reads the price. ${dips.length ? "Every recorded price is under $1, so each looks like a dip worth buying." : "No recorded price is under $1."} It cannot see that the supply was just inflated.`,
  };
  const reasons: string[] = [];
  for (const o of obs) {
    const p = priceProblem(o.priceUsd); // the live verdict's own peg check
    if (p) reasons.push(`${o.label} (${o.venue}): ${p}`);
  }
  // The on-chain supply check is totalSupply <= maxTotalSupply, with the cap set from the supply read at plan time.
  // Any mint after that moves supply past the cap, so only the minted amount is needed (no supply figure is sourced).
  const supplyFails = minted > 0;
  if (supplyFails) {
    reasons.push(`${n(minted)} ${r.supplyMintedUnbacked?.unit} were minted with no backing, so total supply is above any cap set before the mint: the supply check fails`);
  }
  const refused = reasons.length > 0;
  reasons.push("Pool depth is not checked here: no source states it");
  return {
    priceRule,
    docket: { action: refused ? `Refuses ${r.token}: buys nothing, at any recorded price` : `Buys ${r.token}`, reasons },
  };
}

function lookalikes(r: RawReplay): Pick<Replay, "priceRule" | "docket"> {
  const tokens: TokenView[] = (r.candidates ?? []).map((c) => ({
    tokenId: c.tokenId, name: c.name, symbol: c.symbol, priceUsd: c.priceUsd, liquidityUsd: c.liquidityUsd,
    issuerKeys: c.issuerKeys, hashscan: `https://hashscan.io/mainnet/token/${c.tokenId}`,
  }));
  const ruling = judgeTokens(tokens); // the same function that rules the live verdict
  const label = (id: string | null) => {
    const t = tokens.find((x) => x.tokenId === id);
    return t ? `${t.symbol} (${t.tokenId})` : "nothing";
  };
  const cheap = tokens.find((t) => t.tokenId === ruling.priceRuleBuys);
  const reasons = ruling.refused.flatMap((x) => x.reasons.map((reason) => `${label(x.tokenId)}: ${reason}`));
  const bought = tokens.find((t) => t.tokenId === ruling.docketBuys);
  if (bought && problems(bought).length === 0) {
    reasons.push(`${label(bought.tokenId)}: trades at ${usd(bought.priceUsd ?? 0)}, inside the 5% band around $1, in a pool holding ${usd(bought.liquidityUsd)}`);
  }
  const docketRefused = ruling.refused.map((x) => label(x.tokenId)).join(" and ");
  return {
    priceRule: {
      action: cheap ? `Buys ${label(ruling.priceRuleBuys)} at ${usd(cheap.priceUsd ?? 0)}` : "Buys nothing",
      why: `Both tokens are named "${tokens[0]?.name}", so the rule buys the cheapest one. It never asks why the price is low.`,
    },
    docket: {
      action: ruling.docketBuys ? `Refuses ${docketRefused} and buys ${label(ruling.docketBuys)}` : `Refuses ${docketRefused}: buys nothing`,
      reasons,
    },
  };
}

export function buildReplays(raw: { replays: RawReplay[] } = data as unknown as { replays: RawReplay[] }): Replay[] {
  return raw.replays.map((r) => {
    const ruled = r.kind === "unbacked-mint" ? unbackedMint(r) : lookalikes(r);
    const recorded = `recorded read ${r.readAt ?? ""}`.trim();
    return {
      id: r.id,
      incident: r.incident,
      date: r.date,
      chain: r.chain,
      token: r.token,
      summary: r.whatHappened,
      ...ruled,
      inputs: r.inputs.map((i) => ({ label: i.label, value: shown(i), source: i.source === RECORDED_READ ? recorded : i.source })),
      notVerified: r.notVerified,
      sources: r.sources,
      recorded: true,
    };
  });
}

/** GET /api/replays: static, so built on each call from the JSON. */
export const replays = async (): Promise<Replay[]> => buildReplays();
