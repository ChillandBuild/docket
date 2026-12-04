// Hedera module (A). B's brain and API import `hedera` (real) or `createMockHedera()` (until S2).
// The 8 functions are TEAM_PLAN §2; their shapes are in ./types.ts.
import type { HederaModule } from "./types.js";
import { auditToken, poolState, readObjections, checkpointEvents } from "./reads.js";
import { logToHcs, payout, openPlan, cancelPlan } from "./writes.js";

export * from "./types.js";
export { createMockHedera } from "./mock.js";
export { onchainCaseId } from "./caseId.js";

export const hedera: HederaModule = {
  auditToken, poolState, readObjections, logToHcs, payout, openPlan, cancelPlan, checkpointEvents,
};
