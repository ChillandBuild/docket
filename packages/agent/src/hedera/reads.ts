// Read side of the Hedera module: mirror node and JSON-RPC reads only, no transactions.
import { decodeEventLog, parseAbi, type Hex } from "viem";
import type { KeyState, TokenAudit } from "../shared/types.js";
import { docketAbi } from "./abi/Docket.js";
import { onchainCaseId } from "./caseId.js";
import { HASHSCAN, deployments, mirror, publicClient, toEvm } from "./config.js";
import { FAILURE_CODES, type CheckpointEvent, type Network, type ObjectionRead, type PoolState } from "./types.js";

/** How many re-plans of one case checkpointEvents looks for. */
export const MAX_REVISIONS = 10;

// ------------------------------------------------------------------ auditToken

interface MirrorToken {
  token_id: string;
  name: string;
  symbol: string;
  decimals: string;
  total_supply: string;
  pause_status: "PAUSED" | "UNPAUSED" | "NOT_APPLICABLE";
  admin_key: unknown;
  kyc_key: unknown;
  freeze_key: unknown;
  wipe_key: unknown;
  supply_key: unknown;
  fee_schedule_key: unknown;
  pause_key: unknown;
  metadata_key?: unknown;
}

export function tokenAuditFromMirror(t: MirrorToken, network: Network, readAt = new Date().toISOString()): TokenAudit {
  const k = (v: unknown): KeyState => (v === null || v === undefined ? "absent" : "present");
  return {
    tokenId: t.token_id,
    evmAddress: toEvm(t.token_id),
    name: t.name,
    symbol: t.symbol,
    keys: {
      admin: k(t.admin_key),
      kyc: k(t.kyc_key),
      freeze: k(t.freeze_key),
      wipe: k(t.wipe_key),
      supply: k(t.supply_key),
      fee_schedule: k(t.fee_schedule_key),
      pause: k(t.pause_key),
      metadata: k(t.metadata_key),
    },
    totalSupply: t.total_supply,
    paused: t.pause_status === "PAUSED",
    network,
    readAt,
  };
}

export async function auditToken(tokenId: string, network: Network): Promise<TokenAudit> {
  return tokenAuditFromMirror(await mirror<MirrorToken>(network, `/tokens/${tokenId}`), network);
}

// ------------------------------------------------------------------ poolState

const PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
]);
const DECIMALS_ABI = parseAbi(["function decimals() view returns (uint8)"]);

interface MirrorRate {
  current_rate: { cent_equivalent: number; hbar_equivalent: number };
}
export const hbarUsdFromRate = (r: MirrorRate) => r.current_rate.cent_equivalent / r.current_rate.hbar_equivalent / 100;

/** Spot price of one whole token, from the pair's reserves. */
export function priceFromReserves(reserveToken: bigint, reserveHbar: bigint, tokenDecimals: number, hbarUsd: number) {
  const priceHbar = Number(reserveHbar) / 1e8 / (Number(reserveToken) / 10 ** tokenDecimals);
  return { priceHbar, priceUsd: priceHbar * hbarUsd };
}

async function contractEvm(idOrEvm: string): Promise<Hex> {
  if (idOrEvm.startsWith("0x")) return idOrEvm as Hex;
  return (await mirror<{ evm_address: Hex }>("testnet", `/contracts/${idOrEvm}`)).evm_address;
}

export async function poolState(poolId: string): Promise<PoolState> {
  const pub = publicClient();
  const pair = await contractEvm(poolId);
  const whbar = deployments().saucerswapV1.whbar.evm.toLowerCase();
  const [t0, t1, [r0, r1], rate] = await Promise.all([
    pub.readContract({ address: pair, abi: PAIR_ABI, functionName: "token0" }),
    pub.readContract({ address: pair, abi: PAIR_ABI, functionName: "token1" }),
    pub.readContract({ address: pair, abi: PAIR_ABI, functionName: "getReserves" }),
    mirror<MirrorRate>("testnet", "/network/exchangerate"),
  ]);
  const hbarIs0 = t0.toLowerCase() === whbar;
  if (!hbarIs0 && t1.toLowerCase() !== whbar) throw new Error(`poolState: ${pair} is not an HBAR pair`);
  const token = hbarIs0 ? t1 : t0;
  const [reserveHbar, reserveToken] = hbarIs0 ? [r0, r1] : [r1, r0];
  const tokenDecimals = await pub.readContract({ address: token, abi: DECIMALS_ABI, functionName: "decimals" });
  const hbarUsd = hbarUsdFromRate(rate);
  return {
    pair,
    token,
    reserveToken: reserveToken.toString(),
    reserveHbar: reserveHbar.toString(),
    tokenDecimals,
    ...priceFromReserves(reserveToken, reserveHbar, tokenDecimals, hbarUsd),
    hbarUsd,
    readAt: new Date().toISOString(),
  };
}

// ------------------------------------------------------------------ readObjections

interface MirrorTopicMessage {
  consensus_timestamp: string;
  message: string; // base64
  payer_account_id: string;
  sequence_number: number;
  chunk_info?: { initial_transaction_id?: { account_id: string; transaction_valid_start: string }; number: number; total: number } | null;
}
interface MirrorTopic {
  custom_fees?: { fixed_fees?: { amount: number; collector_account_id: string; denominating_token_id: string | null }[] };
}
interface MirrorTx {
  transactions: { transaction_id: string; result: string; transfers: { account: string; amount: number }[] }[];
}

/** HIP-991 fees don't appear in assessed_custom_fees on the mirror node; they show as an HBAR transfer to the
 *  topic's fee collector inside the submit transaction. This sums those transfers. */
export function feePaidToCollectors(tx: MirrorTx["transactions"][number], collectors: string[]): bigint {
  return tx.transfers.filter((t) => t.amount > 0 && collectors.includes(t.account)).reduce((s, t) => s + BigInt(t.amount), 0n);
}

/** The agreed body is JSON {ensName, text, evidence?}. Anything else is kept as raw text and marked malformed. */
export function parseObjectionBody(raw: string): { ensName: string; text: string; evidence?: string[]; malformed: boolean } {
  try {
    const b = JSON.parse(raw) as { ensName?: unknown; text?: unknown; evidence?: unknown };
    if (typeof b.ensName === "string" && typeof b.text === "string") {
      const evidence = Array.isArray(b.evidence) ? b.evidence.filter((e): e is string => typeof e === "string") : undefined;
      return { ensName: b.ensName, text: b.text, ...(evidence ? { evidence } : {}), malformed: false };
    }
  } catch {
    /* fall through */
  }
  return { ensName: "", text: raw, malformed: true };
}

/** mirror transaction ID form: 0.0.123-1796374277-892713081 → SDK form 0.0.123@1796374277.892713081 */
export const sdkTxId = (mirrorId: string) => mirrorId.replace(/^(\d+\.\d+\.\d+)-(\d+)-(\d+)$/, "$1@$2.$3");

export function objectionFromMirror(m: MirrorTopicMessage, tx: MirrorTx["transactions"][number] | undefined, collectors: string[]): ObjectionRead {
  const raw = Buffer.from(m.message, "base64").toString("utf8");
  const multiChunk = (m.chunk_info?.total ?? 1) > 1;
  const body = multiChunk ? { ensName: "", text: raw, malformed: true } : parseObjectionBody(raw);
  return {
    seq: m.sequence_number,
    consensusAt: m.consensus_timestamp,
    payer: m.payer_account_id,
    ...body,
    txId: tx ? sdkTxId(tx.transaction_id) : "",
    feePaidTinybar: tx ? feePaidToCollectors(tx, collectors).toString() : "0",
  };
}

export async function readObjections(topicId: string, sinceSeq: number): Promise<ObjectionRead[]> {
  const topic = await mirror<MirrorTopic>("testnet", `/topics/${topicId}`);
  const collectors = (topic.custom_fees?.fixed_fees ?? []).filter((f) => f.denominating_token_id === null).map((f) => f.collector_account_id);
  const messages: MirrorTopicMessage[] = [];
  // The mirror node rejects gt:0, so ask for gte:(sinceSeq + 1).
  let path: string | null = `/topics/${topicId}/messages?sequencenumber=gte:${sinceSeq + 1}&order=asc&limit=100`;
  while (path) {
    const page: { messages: MirrorTopicMessage[]; links?: { next: string | null } } = await mirror("testnet", path);
    messages.push(...page.messages);
    path = page.links?.next ? page.links.next.replace(/^\/api\/v1/, "") : null;
  }
  return Promise.all(
    messages.map(async (m) => {
      const { transactions } = await mirror<MirrorTx>("testnet", `/transactions?timestamp=${m.consensus_timestamp}`);
      return objectionFromMirror(m, transactions[0], collectors);
    }),
  );
}

// ------------------------------------------------------------------ checkpointEvents

export interface MirrorLog {
  data: Hex;
  topics: (Hex | null)[];
  timestamp: string;
  transaction_hash: Hex;
  index: number;
}

/** Decodes Docket logs and keeps those whose on-chain case id is in `ids` (on-chain id → case name + revision). */
export function decodeDocketLogs(logs: MirrorLog[], ids: Map<string, { caseId: string; revision: number }>): CheckpointEvent[] {
  const out: CheckpointEvent[] = [];
  for (const l of logs) {
    let e;
    try {
      e = decodeEventLog({ abi: docketAbi, data: l.data, topics: l.topics.filter((t): t is Hex => t !== null) as [Hex, ...Hex[]] });
    } catch {
      continue;
    }
    if (!("caseId" in (e.args as object))) continue;
    const onchain = (e.args as { caseId: Hex }).caseId.toLowerCase();
    const who = ids.get(onchain);
    if (!who) continue;
    const base = { ...who, onchainCaseId: onchain, txHash: l.transaction_hash, consensusAt: l.timestamp, link: `${HASHSCAN}/transaction/${l.timestamp}` };
    switch (e.eventName) {
      case "PlanScheduled":
        out.push({ ...base, kind: "scheduled", index: e.args.index, scheduleAddress: e.args.scheduleAddress, fireAt: Number(e.args.fireAt) });
        break;
      case "CheckpointPassed":
        out.push({ ...base, kind: "passed", index: e.args.index, amountIn: e.args.amountIn.toString(), amountOut: e.args.amountOut.toString() });
        break;
      case "CheckpointFailed": {
        const code = e.args.code;
        out.push({ ...base, kind: "failed", index: e.args.index, code, codeName: FAILURE_CODES[code as keyof typeof FAILURE_CODES] });
        break;
      }
      case "PlanCancelled":
        out.push({ ...base, kind: "cancelled" });
        break;
    }
  }
  return out;
}

export async function docketLogs(): Promise<MirrorLog[]> {
  const logs: MirrorLog[] = [];
  let path: string | null = `/contracts/${deployments().docket.evm}/results/logs?order=asc&limit=100`;
  while (path) {
    const page: { logs: MirrorLog[]; links?: { next: string | null } } = await mirror("testnet", path);
    logs.push(...page.logs);
    path = page.links?.next ? page.links.next.replace(/^\/api\/v1/, "") : null;
  }
  return logs;
}

export async function checkpointEvents(caseId: string): Promise<CheckpointEvent[]> {
  const ids = new Map<string, { caseId: string; revision: number }>();
  for (let revision = 0; revision < MAX_REVISIONS; revision++) ids.set(onchainCaseId(caseId, revision).toLowerCase(), { caseId, revision });
  return decodeDocketLogs(await docketLogs(), ids);
}
