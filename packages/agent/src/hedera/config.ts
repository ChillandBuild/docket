// IDs come from deployments/testnet.json (A writes, B reads). Keys come from the root .env (never committed).
import dotenv from "dotenv";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";
import { createPublicClient, createWalletClient, defineChain, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Network } from "./types.js";

dotenv.config({ path: fileURLToPath(new URL("../../../../.env", import.meta.url)), quiet: true });

export const DEPLOYMENTS_PATH = fileURLToPath(new URL("../../../../deployments/testnet.json", import.meta.url));
export const RPC = process.env.HEDERA_RPC_URL ?? "https://testnet.hashio.io/api";
export const MIRROR: Record<Network, string> = {
  testnet: "https://testnet.mirrornode.hedera.com/api/v1",
  mainnet: "https://mainnet.mirrornode.hedera.com/api/v1",
};
export const HASHSCAN = "https://hashscan.io/testnet";
/** Inside the EVM HBAR values are tinybars; the JSON-RPC relay takes weibars. */
export const TINYBAR_TO_WEIBAR = 10_000_000_000n;

export interface Ref {
  id: string;
  evm: string;
}
export interface Deployments {
  network: string;
  chainId: number;
  docket: Ref & { fireGas: number };
  usdx: Ref & { decimals: number; staged?: boolean };
  saucerswapV1: { router: Ref; factory: Ref; whbar: Ref; pairUsdxWhbar: Ref };
  topics: { objections: { id: string; feeHbar: number } | null; log: { id: string } | null };
  accounts: Record<string, Ref & { role?: string }>;
  /** Earlier values of replaced entries (e.g. the check-3 USDX), newest first. */
  previous?: Record<string, unknown>[];
  /** The staged crisis scenario (A7): scale and starting supply, written by stage-pool. */
  scenario?: { scale: number; startSupply: string; poolSeedUsdx: string; stagedAt: string };
}

let cached: Deployments | undefined;
export function deployments(): Deployments {
  cached ??= JSON.parse(readFileSync(DEPLOYMENTS_PATH, "utf8")) as Deployments;
  return cached;
}

/** Writes the cached deployments object back to deployments/testnet.json. */
export function saveDeployments(): void {
  const d = deployments();
  writeFileSync(DEPLOYMENTS_PATH, JSON.stringify({ ...d, updated: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
}

export const hederaTestnet = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});

export function publicClient() {
  return createPublicClient({ chain: hederaTestnet, transport: http(RPC) });
}

function need(name: string): string {
  const v = process.env[name];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${name} in the root .env (see env.example)`);
  return v;
}

export interface Signer {
  id: AccountId;
  key: PrivateKey;
}
/** The treasury pays payouts and HCS log messages. Today it is the operator account. */
export function treasury(): Signer {
  return { id: AccountId.fromString(need("HEDERA_OPERATOR_ID")), key: PrivateKey.fromStringECDSA(need("HEDERA_OPERATOR_KEY")) };
}
/** The agent is the only account Docket.sol lets open and cancel plans. Falls back to the operator until A0 runs. */
export function agent(): Signer {
  if (process.env.DOCKET_AGENT_ID && process.env.DOCKET_AGENT_KEY) {
    return { id: AccountId.fromString(process.env.DOCKET_AGENT_ID), key: PrivateKey.fromStringECDSA(process.env.DOCKET_AGENT_KEY) };
  }
  return treasury();
}

/** A demo account from .env by its setup-accounts prefix, e.g. named("DOCKET_ISSUER"). */
export function named(prefix: string): Signer {
  return { id: AccountId.fromString(need(`${prefix}_ID`)), key: PrivateKey.fromStringECDSA(need(`${prefix}_KEY`)) };
}

export function sdkClient(s: Signer): Client {
  return Client.forTestnet().setOperator(s.id, s.key);
}

export function evmWallet(s: Signer) {
  const account = privateKeyToAccount(`0x${s.key.toStringRaw()}` as Hex);
  return createWalletClient({ account, chain: hederaTestnet, transport: http(RPC) });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET from the mirror node. Retries 404s a few times: the mirror lags consensus by a few seconds. */
export async function mirror<T>(network: Network, path: string, tries = 5): Promise<T> {
  let last = 0;
  for (let i = 0; i < tries; i++) {
    const r = await fetch(`${MIRROR[network]}${path}`);
    if (r.ok) return (await r.json()) as T;
    last = r.status;
    if (r.status !== 404 && r.status < 500) break;
    await sleep(1500);
  }
  throw new Error(`mirror node ${network} ${path}: HTTP ${last}`);
}

/** "0.0.x" or 0x → 0x EVM address. Long-zero form for plain IDs (what HTS tokens and contracts use). */
export function toEvm(idOrEvm: string): Hex {
  if (idOrEvm.startsWith("0x")) return idOrEvm as Hex;
  const num = BigInt(idOrEvm.split(".")[2] ?? "");
  return `0x${num.toString(16).padStart(40, "0")}` as Hex;
}
