// Return shapes of the Hedera module (A provides, B's brain and API call). The 8 functions are TEAM_PLAN §2.
import type { LogEntry, Plan, TokenAudit, Objection } from "../shared/types.js";

export type Network = "testnet" | "mainnet";

/** IDocket failure codes (PRD §8.1). */
export const FAILURE_CODES = {
  1: "NOT_FROZEN",
  2: "SUPPLY_TOO_HIGH",
  3: "RESERVE_SHORT",
  4: "KEY_MISSING",
  5: "MIN_OUT",
  6: "SCHEDULE_FAILED",
} as const;
export type FailureName = (typeof FAILURE_CODES)[keyof typeof FAILURE_CODES];

export interface PoolState {
  pair: string; // 0x address of the SaucerSwap V1 pair
  token: string; // 0x address of the non-HBAR side
  reserveToken: string; // base units of the token
  reserveHbar: string; // tinybars
  tokenDecimals: number;
  priceHbar: number; // HBAR for 1 whole token (spot, from reserves)
  priceUsd: number; // priceHbar × HBAR/USD from the mirror node's exchange rate
  hbarUsd: number;
  readAt: string; // ISO time
}

/** An objection as read from the HIP-991 topic, plus what the chain says about who paid. */
export interface ObjectionRead extends Objection {
  txId: string; // the HCS submit transaction, e.g. 0.0.123@1796374282.869152104
  feePaidTinybar: string; // custom fee actually charged ("0" for fee-exempt keys)
  malformed: boolean; // body was not the agreed JSON; `text` then holds the raw message
}

export type CheckpointEventKind = "scheduled" | "passed" | "failed" | "cancelled";
export interface CheckpointEvent {
  kind: CheckpointEventKind;
  caseId: string; // the case name passed to openPlan, e.g. "case-0042"
  revision: number; // which (re)plan of this case it belongs to
  onchainCaseId: string; // bytes32 used on-chain = keccak256("<caseId>#<revision>")
  index?: number;
  scheduleAddress?: string; // scheduled
  fireAt?: number; // scheduled: the second actually booked
  amountIn?: string; // passed
  amountOut?: string; // passed
  code?: number; // failed
  codeName?: FailureName; // failed
  txHash: string;
  consensusAt: string; // seconds.nanos
  link: string; // HashScan
}

export interface OpenPlanResult {
  caseId: string;
  revision: number;
  onchainCaseId: string;
  txHash: string;
  scheduled: { index: number; scheduleAddress: string; fireAt: number }[];
  scheduleFailed: number[]; // checkpoint indexes that emitted SCHEDULE_FAILED
  link: string;
}

export interface TxResult {
  txId: string;
  link: string;
}

export interface HederaModule {
  /** Token keys, supply and pause state from the mirror node. Works on mainnet for the live verdict. */
  auditToken(tokenId: string, network: Network): Promise<TokenAudit>;
  /** Reserves and spot price of a SaucerSwap V1 HBAR pair. poolId: "0.0.x" or 0x pair address. */
  poolState(poolId: string): Promise<PoolState>;
  /** Messages on the objection topic after `sinceSeq`, with the payer and fee taken from the chain. */
  readObjections(topicId: string, sinceSeq: number): Promise<ObjectionRead[]>;
  /** Appends an entry to the free HCS log topic. */
  logToHcs(entry: LogEntry): Promise<TxResult & { seq: number }>;
  /** HBAR transfer from the treasury. Callers enforce "pay only the payer" (PRD §9 rule 3). */
  payout(accountId: string, tinybars: string, memo: string): Promise<TxResult>;
  /** Docket.openPlan, signed by the agent. revision > 0 for a re-plan of the same case (crisis step 9). */
  openPlan(plan: Plan, revision?: number): Promise<OpenPlanResult>;
  /** Docket.cancelPlan for one revision of a case. */
  cancelPlan(caseId: string, revision?: number): Promise<TxResult>;
  /** Every Docket event for a case (all revisions), oldest first. */
  checkpointEvents(caseId: string): Promise<CheckpointEvent[]>;
}
