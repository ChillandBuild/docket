import type { LogEntry, Plan } from "../shared/types.js";
import type { OpenPlanResult, TxResult } from "./types.js";

const todo = (name: string, slice: number) => () => Promise.reject(new Error(`hedera.${name}: not implemented yet (slice ${slice}); use createMockHedera()`));
export const logToHcs: (entry: LogEntry) => Promise<TxResult & { seq: number }> = todo("logToHcs", 4);
export const payout: (accountId: string, tinybars: string, memo: string) => Promise<TxResult> = todo("payout", 4);
export const openPlan: (plan: Plan, revision?: number) => Promise<OpenPlanResult> = todo("openPlan", 4);
export const cancelPlan: (caseId: string, revision?: number) => Promise<TxResult> = todo("cancelPlan", 4);
