import type { TokenAudit } from "../shared/types.js";
import type { CheckpointEvent, Network, ObjectionRead, PoolState } from "./types.js";

const todo = (name: string, slice: number) => () => Promise.reject(new Error(`hedera.${name}: not implemented yet (slice ${slice}); use createMockHedera()`));
export const auditToken: (tokenId: string, network: Network) => Promise<TokenAudit> = todo("auditToken", 2);
export const poolState: (poolId: string) => Promise<PoolState> = todo("poolState", 2);
export const readObjections: (topicId: string, sinceSeq: number) => Promise<ObjectionRead[]> = todo("readObjections", 2);
export const checkpointEvents: (caseId: string) => Promise<CheckpointEvent[]> = todo("checkpointEvents", 2);
