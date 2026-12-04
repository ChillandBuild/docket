// Shared types: PRD §8.3, copied verbatim (lines between the two markers). Locked: change only at a sync point.
// --- PRD §8.3 verbatim ---
export type Mode = "everyday" | "crisis";
export type KeyState = "present" | "absent";            // absent can never be added (HIP-540)
export interface TokenAudit {
  tokenId: string; evmAddress: string; name: string; symbol: string;
  keys: Record<"admin"|"kyc"|"freeze"|"wipe"|"supply"|"fee_schedule"|"pause"|"metadata", KeyState>;
  totalSupply: string; paused: boolean; network: "testnet" | "mainnet"; readAt: string;
}
export interface Plan {
  caseId: string; mode: Mode; thesis: string; tokenIn: string; tokenOut: string;
  budget: string; conditions: Conditions; checkpoints: Checkpoint[]; audits: TokenAudit[];
}
export interface Objection {
  seq: number; consensusAt: string; payer: string;      // payer = account that paid the HIP-991 fee
  ensName: string; text: string; evidence?: string[];
}
export type Verdict = "upheld" | "rejected" | "refused" | "late";
export type PlanChange =                                 // tighten-only: anything else is dropped
  | { kind: "reduce_amount"; checkpoint: number; newAmountIn: string }
  | { kind: "add_frozen_account"; account: string }
  | { kind: "lower_ceiling"; newMinAmountOut: string; checkpoint: number }
  | { kind: "add_reserve_check"; reserveAccount: string; minReserve: string }
  | { kind: "delay"; seconds: number }
  | { kind: "none" };
export interface Ruling { seq: number; verdict: Verdict; reason: string; change: PlanChange; payoutTxId?: string }
export type LogKind = "CASE_OPENED"|"OBJECTION"|"RULING"|"REFUSED"|"PAYOUT"|"CHANGE_BLOCKED"|"PLAN_SCHEDULED"|"CHECKPOINT"|"CASE_CLOSED";
export interface LogEntry { kind: LogKind; caseId: string; at: string; data: unknown }
// --- end PRD §8.3 ---

// ADDED by A, to agree at S1: PRD §8.3 uses Conditions and Checkpoint without defining them.
// They mirror IDocket.sol's structs (PRD §8.1). Amounts are decimal strings in base units
// (HBAR in tinybars, USDX with 6 decimals). Accounts and tokens may be "0.0.x" IDs or 0x EVM addresses.
export interface Conditions {
  token: string;              // HTS token being bought
  mustBeFrozen: string[];     // every account that must be frozen at fire time (max 8)
  maxTotalSupply: string;     // "0" = no supply check
  reserveToken: string | null;   // null = no reserve check
  reserveAccount: string | null;
  minReserve: string;
  requiredKeys: number;       // HTS key-type bits: 1 admin, 2 kyc, 4 freeze, 8 wipe, 16 supply, 32 fee, 64 pause
}
export interface Checkpoint {
  fireAt: number;             // unix seconds; the contract adds a 3 s margin
  amountIn: string;           // what this checkpoint spends (tinybars when tokenIn is HBAR)
  minAmountOut: string;       // price ceiling expressed as a minimum output
}
