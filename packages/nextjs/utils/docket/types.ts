// Shapes the agent API returns (PRD §8.2). A MIRROR of packages/agent/src/api/store.ts, verdict.ts and
// packages/agent/src/shared/types.ts: the page can't import across workspaces, so change both sides together.
// Everything here came over the network: strings are untrusted and are rendered as text only.

export type Mode = "everyday" | "crisis";
export type Verdict = "upheld" | "rejected" | "refused" | "late";

export type PlanChange =
  | { kind: "reduce_amount"; checkpoint: number; newAmountIn: string }
  | { kind: "add_frozen_account"; account: string }
  | { kind: "lower_ceiling"; newMinAmountOut: string; checkpoint: number }
  | { kind: "add_reserve_check"; reserveAccount: string; minReserve: string }
  | { kind: "delay"; seconds: number }
  | { kind: "none" };

export interface Ruling {
  seq: number;
  verdict: Verdict;
  reason: string;
  change: PlanChange;
  payoutTxId?: string;
}

export interface Conditions {
  token: string;
  mustBeFrozen: string[];
  maxTotalSupply: string;
  reserveToken: string | null;
  reserveAccount: string | null;
  minReserve: string;
  requiredKeys: number;
}

export interface Checkpoint {
  fireAt: number;
  amountIn: string;
  minAmountOut: string;
}

export interface Plan {
  caseId: string;
  mode: Mode;
  thesis: string;
  tokenIn: string;
  tokenOut: string;
  budget: string;
  conditions: Conditions;
  checkpoints: Checkpoint[];
  audits: unknown[];
}

export type CaseStatus = "open" | "closed" | "scheduled" | "done";

export interface CaseSummary {
  id: string;
  mode: Mode;
  ensName: string;
  status: CaseStatus;
  expiresAt: number;
}

export interface ObjectionView {
  seq: number;
  payer: string;
  ensName: string;
  txId: string;
  link: string;
  ruling: Ruling | null;
  payout: { paid: boolean; txId?: string; link?: string; reason?: string } | null;
  changeBlocked: string | null;
  text: string | null;
}

export interface CheckpointView {
  revision: number; // which booking (0 first; a re-plan books 1, 2…)
  index: number;
  kind: "passed" | "failed";
  codeName?: string;
  amountIn?: string;
  amountOut?: string;
  poolPriceUsd?: number; // refused: the pool's price at that moment
  link: string;
}

export interface Schedule {
  revision: number;
  link: string;
  booked: { index: number; fireAt: number }[];
  ok: boolean;
  replacesRevision: number | null;
  conditions: Conditions | null;
}

export interface CaseDetail extends CaseSummary {
  plan: Plan | null;
  planner: { source: "model" | "baseline"; model: string | null; reasons: string[]; adjustments: string[] } | null;
  schedules: Schedule[];
  finalConditions: Conditions | null;
  audits: unknown[];
  objections: ObjectionView[];
  payoutsLeft: number;
  schedule: Schedule | null; // the latest booking
  checkpoints: CheckpointView[];
  links: { ensRegistration: string[]; logTopic: string; objectionTopic: string | null };
  objectionTopicId: string | null;
  logSeqs: number[];
}

export interface TokenView {
  tokenId: string;
  name: string;
  symbol: string;
  priceUsd: number | null;
  liquidityUsd: number;
  issuerKeys: string[];
  hashscan: string;
}

export interface LiveVerdict {
  tokens: TokenView[];
  priceRuleBuys: string | null;
  docketBuys: string | null;
  refused: { tokenId: string; reasons: string[] }[];
  summary: string;
  rule: "code";
  readAt: string;
}

/** GET /api/check/:tokenId (agent src/api/check.ts): a pre-trade check of any Hedera mainnet stablecoin. */
export interface TokenCheck {
  token: TokenView;
  verdict: "buy" | "refuse";
  reasons: string[];
  issuerPowers: string[];
  totalSupply: string;
  rule: "code";
  readAt: string;
}

/** GET /api/replays (agent src/api/replays.ts): a recorded incident, a price rule's action beside Docket's ruling. */
export interface ReplayInput {
  label: string;
  value: string;
  source: string; // an https URL from the replay's sources, or "recorded read <time>"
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
  notVerified: string[];
  sources: string[];
  recorded: true;
}

/** GET /api/health (A's hedera/health.ts): only the parts the page shows. */
export interface Health {
  status: "ok" | "warn" | "fail";
  checks: { name: string; level: "ok" | "warn" | "fail"; detail: string }[];
}

export type ObjectAs = "guest" | "unlisted";
export interface ObjectionPosted {
  seq: number;
  txId: string;
}
