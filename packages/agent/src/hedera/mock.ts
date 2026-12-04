// A stand-in for the Hedera module with the same type, for B's brain and API until S2 (removed at S3).
// Data follows the crisis story (PRD §5.2) and real testnet shapes; nothing here touches the network.
import type { LogEntry, Plan, TokenAudit } from "../shared/types.js";
import type { CheckpointEvent, HederaModule, Network, ObjectionRead, OpenPlanResult, PoolState, TxResult } from "./types.js";

const now = () => new Date().toISOString();
const consensus = () => `${Math.floor(Date.now() / 1000)}.000000000`;
const txId = (payer = "0.0.11712196") => `${payer}@${consensus()}`;
const link = (id: string) => `https://hashscan.io/testnet/transaction/${id}`;
const caseHash = (caseId: string, revision: number) => `0x${Buffer.from(`${caseId}#${revision}`).toString("hex").padEnd(64, "0").slice(0, 64)}`;

export function createMockHedera(): HederaModule & { state: { log: LogEntry[]; payouts: string[]; plans: Map<string, Plan> } } {
  const state = { log: [] as LogEntry[], payouts: [] as string[], plans: new Map<string, Plan>() };
  return {
    state,

    async auditToken(tokenId: string, network: Network): Promise<TokenAudit> {
      const usdcNative = tokenId === "0.0.456858";
      return {
        tokenId,
        evmAddress: `0x${BigInt(tokenId.split(".")[2] ?? 0).toString(16).padStart(40, "0")}`,
        name: usdcNative ? "USD Coin" : "USDX (Docket staged test stablecoin)",
        symbol: usdcNative ? "USDC" : "USDX",
        keys: {
          admin: "present", kyc: "absent", freeze: "present", wipe: "present",
          supply: "present", fee_schedule: "absent", pause: usdcNative ? "present" : "absent", metadata: "absent",
        },
        totalSupply: "15000000000000", // 15M USDX (6 decimals) after the attacker's mint
        paused: false,
        network,
        readAt: now(),
      };
    },

    async poolState(poolId: string): Promise<PoolState> {
      return {
        pair: poolId.startsWith("0x") ? poolId : "0xC743c34e2F8B941B18D049ae756bf050dE2B178c",
        token: "0x0000000000000000000000000000000000b2ec10",
        reserveToken: "4950000",
        reserveHbar: "6200000000",
        tokenDecimals: 6,
        priceHbar: 12.525,
        priceUsd: 0.62,
        hbarUsd: 0.0495,
        readAt: now(),
      };
    },

    async readObjections(_topicId: string, sinceSeq: number): Promise<ObjectionRead[]> {
      const all: ObjectionRead[] = [
        {
          seq: 1, consensusAt: consensus(), payer: "0.0.5005001", ensName: "kavya-bot.docket.eth",
          text: "Before the freeze the attacker moved 2M USDX to 0.0.B, which isn't frozen.",
          evidence: ["https://hashscan.io/testnet/account/0.0.B"], txId: txId("0.0.5005001"), feePaidTinybar: "200000000", malformed: false,
        },
        {
          seq: 2, consensusAt: consensus(), payer: "0.0.5005002", ensName: "spam-bot.docket.eth",
          text: "USDX is going to zero.", txId: txId("0.0.5005002"), feePaidTinybar: "200000000", malformed: false,
        },
        {
          seq: 3, consensusAt: consensus(), payer: "0.0.5005099", ensName: "anon.docket.eth",
          text: "Cancel everything.", txId: txId("0.0.5005099"), feePaidTinybar: "200000000", malformed: false,
        },
      ];
      return all.filter((o) => o.seq > sinceSeq);
    },

    async logToHcs(entry: LogEntry) {
      state.log.push(entry);
      const id = txId();
      return { txId: id, link: link(id), seq: state.log.length };
    },

    async payout(accountId: string, tinybars: string, memo: string): Promise<TxResult> {
      if (!/^0\.0\.\d+$/.test(accountId)) throw new Error(`payout: not a Hedera account ID: ${accountId}`);
      state.payouts.push(`${accountId}:${tinybars}:${memo}`);
      const id = txId();
      return { txId: id, link: link(id) };
    },

    async openPlan(plan: Plan, revision = 0): Promise<OpenPlanResult> {
      state.plans.set(`${plan.caseId}#${revision}`, plan);
      const hash = `0x${"ab".repeat(32)}`;
      return {
        caseId: plan.caseId, revision, onchainCaseId: caseHash(plan.caseId, revision), txHash: hash,
        scheduled: plan.checkpoints.map((c, index) => ({
          index, scheduleAddress: `0x${(0xb2ec00 + index).toString(16).padStart(40, "0")}`, fireAt: c.fireAt + 3,
        })),
        scheduleFailed: [],
        link: link(hash),
      };
    },

    async cancelPlan(caseId: string, revision = 0): Promise<TxResult> {
      state.plans.delete(`${caseId}#${revision}`);
      const id = txId();
      return { txId: id, link: link(id) };
    },

    /** The crisis sequence: checkpoint 1 refused (0.0.B not frozen), then the re-plan passes. */
    async checkpointEvents(caseId: string): Promise<CheckpointEvent[]> {
      const base = { caseId, txHash: `0x${"cd".repeat(32)}`, consensusAt: consensus(), link: link(consensus()) };
      return [
        { ...base, kind: "scheduled", revision: 0, onchainCaseId: caseHash(caseId, 0), index: 0, scheduleAddress: "0x0000000000000000000000000000000000b2ecad", fireAt: 1796375206 },
        { ...base, kind: "failed", revision: 0, onchainCaseId: caseHash(caseId, 0), index: 0, code: 1, codeName: "NOT_FROZEN" },
        { ...base, kind: "cancelled", revision: 0, onchainCaseId: caseHash(caseId, 0) },
        { ...base, kind: "scheduled", revision: 1, onchainCaseId: caseHash(caseId, 1), index: 0, scheduleAddress: "0x0000000000000000000000000000000000b2ecb5", fireAt: 1796375506 },
        { ...base, kind: "passed", revision: 1, onchainCaseId: caseHash(caseId, 1), index: 0, amountIn: "100000000", amountOut: "115000" },
      ];
    },
  };
}

/** Fixed live-verdict inputs shaped like liveVerdictInputs(), from real mainnet reads on Dec 4 (HBAR ≈ $0.05). */
export async function mockLiveVerdictInputs(): Promise<import("./market.js").LiveVerdictInputs> {
  const m = createMockHedera();
  const readAt = now();
  const market = (tokenId: string, pair: string, reserveToken: string, reserveHbar: string, priceHbar: number) => ({
    tokenId, network: "mainnet" as const, priceHbar, priceUsd: priceHbar * 0.05, hbarUsd: 0.05, pair: pair as `0x${string}`,
    reserveToken, reserveHbar, liquidityUsd: 2 * (Number(reserveHbar) / 1e8) * 0.05, source: "saucerswap-v1" as const, readAt,
  });
  const usdcHtsAudit = await m.auditToken("0.0.1055459", "mainnet");
  return {
    usdcHts: {
      audit: { ...usdcHtsAudit, name: "USD Coin (Hashport bridged)", symbol: "USDC[hts]", keys: { ...usdcHtsAudit.keys, freeze: "absent", wipe: "absent" } },
      market: market("0.0.1055459", "0x10585CE05ee668023315Db1D41037335415f6EEb", "383862604", "355323627056", 9.2565),
    },
    usdcNative: {
      audit: await m.auditToken("0.0.456858", "mainnet"),
      market: market("0.0.456858", "0xdB34c1Ef944883f0e5A2fC18B6C1978B088bD31d", "191531146950", "393804843772263", 20.561),
    },
    mirror: "https://mainnet.mirrornode.hedera.com/api/v1",
    readAt,
  };
}
