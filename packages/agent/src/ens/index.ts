// ENS module (B5; PRD §8.2): case names on Sepolia ENSv2 whose expiry is the trial clock, and objector
// names whose `hedera.account` record says who may object (and be paid) as that name.
//
// Rule 6: everything is read live. The parent's registry is found through ETHRegistry, records are read
// through the Universal Resolver (viem's built-in Sepolia one), and nothing about a name is hard-coded.
// Writes need SEPOLIA_PRIVATE_KEY (the wallet that owns docket.eth) and SEPOLIA_RPC_URL in the root .env.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  createPublicClient, createWalletClient, encodeFunctionData, http, labelhash, toBytes, toHex, zeroAddress,
  type Address, type Hex, type PublicClient, type WalletClient,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { parseHederaAccount } from "./account.js";

export { parseHederaAccount } from "./account.js";

dotenv.config({ path: fileURLToPath(new URL("../../../../.env", import.meta.url)), quiet: true });

type Abi = { address: Address; abi: readonly unknown[] };
const abi = (n: string): Abi => JSON.parse(readFileSync(fileURLToPath(new URL(`./abi/${n}.json`, import.meta.url)), "utf8"));
const ETH_REG = abi("ETHRegistry"), USER_REG = abi("UserRegistryImpl"), RESOLVER = abi("PermissionedResolverImpl");

// Role numbers from the ENSv2 docs (see abi/SOURCE.md).
const ROLE_REGISTRAR = 1n;
const ROLE_SET_TEXT = 1n << 4n;
const STATUS = ["AVAILABLE", "RESERVED", "REGISTERED"] as const;
export type NameStatus = (typeof STATUS)[number];

/** Text records on case-NNNN.<parent> (PRD §8.2), plus the window close time the page counts down to. */
export const CASE_RECORD_KEYS = [
  "docket.thesis", "docket.mode", "docket.audit", "docket.topic", "docket.fee", "docket.schedule", "docket.status", "docket.window-close",
] as const;
export type CaseRecordKey = (typeof CASE_RECORD_KEYS)[number];
export type CaseRecords = Partial<Record<CaseRecordKey, string>>;

export const OBJECTOR_TTL_SECONDS = 30 * 24 * 3600;
export const CASE_LABEL_RE = /^case-\d{4,8}$/;
const OBJECTOR_LABEL_RE = /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/;

export interface TxLink { step: string; hash: Hex; etherscan: string }

/** DNS wire format (<len><label>…<0>). ENSv2 setText takes the name in this form, not a namehash. */
export const dnsEncode = (name: string): Hex =>
  toHex(new Uint8Array([...name.split(".").flatMap((l) => { const b = toBytes(l); return [b.length, ...b]; }), 0]));

const need = (k: string) => {
  const v = process.env[k];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${k} in .env (see env.example)`);
  return v;
};

export const parentName = () => normalize(process.env.ENS_PARENT_NAME ?? "docket.eth");
const parentLabel = () => parentName().slice(0, -".eth".length);
export const caseName = (caseId: string) => {
  if (!CASE_LABEL_RE.test(caseId)) throw new Error(`case id must look like case-0042, got ${JSON.stringify(caseId)}`);
  return `${caseId}.${parentName()}`;
};

// ---- clients (lazy, so reads work without a key and tests can import this file) ----
let readClient: PublicClient | undefined;
export const ensReader = (): PublicClient =>
  (readClient ??= createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com") }) as PublicClient);

let writer: { wallet: WalletClient; account: PrivateKeyAccount } | undefined;
const ensWriter = () => {
  if (!writer) {
    const key = need("SEPOLIA_PRIVATE_KEY");
    const account = privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as Hex);
    writer = { account, wallet: createWalletClient({ chain: sepolia, transport: http(need("SEPOLIA_RPC_URL")), account }) };
  }
  return writer;
};

const read = <T>(address: Address, a: Abi, functionName: string, args: readonly unknown[]): Promise<T> =>
  ensReader().readContract({ address, abi: a.abi as never, functionName, args } as never) as Promise<T>;

async function send(address: Address, a: Abi, functionName: string, args: readonly unknown[], step: string, txs: TxLink[]): Promise<void> {
  const { wallet, account } = ensWriter();
  const hash = await wallet.writeContract({ address, abi: a.abi as never, functionName, args, account, chain: sepolia } as never);
  const rcpt = await ensReader().waitForTransactionReceipt({ hash });
  const etherscan = `https://sepolia.etherscan.io/tx/${hash}`;
  if (rcpt.status !== "success") throw new Error(`${step} reverted: ${etherscan}`);
  txs.push({ step, hash, etherscan });
}

// ---- the parent's registry and our resolver, found live ----
let ctx: { registry: Address; resolver: Address } | undefined;

/**
 * docket.eth's own registry (set at Check 5) and a resolver this wallet may write text to.
 * The resolver is the one already serving the objector name in ENS_RESOLVER_LABEL (default kavya-bot).
 */
let registryAddr: Address | undefined;
/** docket.eth's own registry, read live from ETHRegistry (no key needed). */
export async function parentRegistry(): Promise<Address> {
  if (registryAddr) return registryAddr;
  const registry = await read<Address>(ETH_REG.address, ETH_REG, "getSubregistry", [parentLabel()]);
  if (registry === zeroAddress) throw new Error(`${parentName()} has no registry yet: run Check 5 (tx:check5) first`);
  return (registryAddr = registry);
}

export async function ensContext(): Promise<{ registry: Address; resolver: Address }> {
  if (ctx) return ctx;
  const { account } = ensWriter();
  const registry = await parentRegistry();
  if (!(await read<boolean>(registry, USER_REG, "hasRootRoles", [ROLE_REGISTRAR, account.address]))) {
    throw new Error(`this wallet can't register names in ${parentName()}'s registry ${registry}`);
  }
  const label = process.env.ENS_RESOLVER_LABEL ?? "kavya-bot";
  const resolver = await read<Address>(registry, USER_REG, "getResolver", [label]);
  if (resolver === zeroAddress || !(await read<boolean>(resolver, RESOLVER, "hasRootRoles", [ROLE_SET_TEXT, account.address]))) {
    throw new Error(`no writable resolver found on ${label}.${parentName()}; set ENS_RESOLVER_LABEL to a name this wallet owns`);
  }
  return (ctx = { registry, resolver });
}

/** Registry status of a label under the parent, plus its expiry (unix seconds, 0 when not registered). */
export async function nameStatus(label: string): Promise<{ status: NameStatus; expiry: number }> {
  const registry = await parentRegistry();
  const id = BigInt(labelhash(label));
  const [s, e] = await Promise.all([read<number>(registry, USER_REG, "getStatus", [id]), read<bigint>(registry, USER_REG, "getExpiry", [id])]);
  const status = STATUS[Number(s)] ?? "AVAILABLE";
  return { status, expiry: status === "REGISTERED" ? Number(e) : 0 };
}

const setTexts = async (name: string, records: [string, string][], step: string, txs: TxLink[]) => {
  if (!records.length) return;
  const { resolver } = await ensContext();
  const calls = records.map(([k, v]) => encodeFunctionData({ abi: RESOLVER.abi as never, functionName: "setText", args: [dnsEncode(name), k, v] } as never));
  await send(resolver, RESOLVER, "multicall", [calls], step, txs);
};

// ---- PRD §8.2 ----

/** Open a case: register case-NNNN.<parent> expiring at `expiresAt` (the trial clock) and write its records. */
export async function openCase(caseId: string, records: CaseRecords, expiresAt: number): Promise<{ name: string; expiry: number; txs: TxLink[] }> {
  const name = caseName(caseId);
  const unknown = Object.keys(records).filter((k) => !(CASE_RECORD_KEYS as readonly string[]).includes(k));
  if (unknown.length) throw new Error(`unknown case record keys: ${unknown.join(", ")}`);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(expiresAt) || expiresAt <= now + 30) throw new Error("expiresAt must be a unix time at least 30 s from now");

  const { registry, resolver } = await ensContext();
  if ((await nameStatus(caseId)).status === "REGISTERED") throw new Error(`${name} is still open; pick another case id`);
  const { account } = ensWriter();
  const txs: TxLink[] = [];
  await send(registry, USER_REG, "register", [caseId, account.address, zeroAddress, resolver, 0n, BigInt(expiresAt)], `register ${name}`, txs);
  const all: CaseRecords = { "docket.status": "open", ...records, "docket.window-close": String(expiresAt) };
  await setTexts(name, Object.entries(all) as [string, string][], `records for ${name}`, txs);
  return { name, expiry: expiresAt, txs };
}

/** Update records on an open case (e.g. docket.status, docket.schedule). */
export async function setCaseRecords(caseId: string, records: CaseRecords): Promise<TxLink[]> {
  const txs: TxLink[] = [];
  await setTexts(caseName(caseId), Object.entries(records) as [string, string][], `update ${caseName(caseId)}`, txs);
  return txs;
}

/** Read a case live: registry status and expiry, and every record through the Universal Resolver. */
export async function readCase(caseId: string): Promise<{ name: string; status: NameStatus; expiry: number; records: CaseRecords }> {
  const name = caseName(caseId);
  const [st, values] = await Promise.all([
    nameStatus(caseId),
    Promise.all(CASE_RECORD_KEYS.map((key) => ensReader().getEnsText({ name, key }).catch(() => null))),
  ]);
  const records: CaseRecords = {};
  CASE_RECORD_KEYS.forEach((k, i) => { if (values[i] != null) records[k] = values[i]!; });
  return { name, ...st, records };
}

/**
 * Close a case. The name expires on its own (that is the clock), so this only confirms it: closed means
 * the registry says AVAILABLE. Callers must treat a case as open until this returns closed: true.
 */
export async function closeCase(caseId: string): Promise<{ name: string; closed: boolean; status: NameStatus }> {
  const { status } = await nameStatus(caseId);
  return { name: caseName(caseId), closed: status === "AVAILABLE", status };
}

/** The Hedera account an objector name lists, or null if it lists none or an unusable one. */
export async function resolveHederaAccount(ensName: string): Promise<string | null> {
  let name: string;
  try { name = normalize(ensName); } catch { return null; }
  const text = await ensReader().getEnsText({ name, key: "hedera.account" }).catch(() => null);
  return parseHederaAccount(text);
}

/** Register (or reuse) <label>.<parent> as an objector name listing `hederaAccount`. Bots: kavya-bot, spam-bot, anon. */
export async function registerObjector(label: string, hederaAccount: string, ttlSeconds = OBJECTOR_TTL_SECONDS): Promise<{ name: string; txs: TxLink[] }> {
  if (!OBJECTOR_LABEL_RE.test(label) || CASE_LABEL_RE.test(label)) throw new Error(`bad objector label ${JSON.stringify(label)}`);
  if (parseHederaAccount(hederaAccount) === null) throw new Error(`not a Hedera account: ${JSON.stringify(hederaAccount)}`);
  const name = `${label}.${parentName()}`;
  const { registry, resolver } = await ensContext();
  const { account } = ensWriter();
  const txs: TxLink[] = [];
  if ((await nameStatus(label)).status !== "REGISTERED") {
    const expiry = BigInt(Math.floor(Date.now() / 1000) + ttlSeconds);
    await send(registry, USER_REG, "register", [label, account.address, zeroAddress, resolver, 0n, expiry], `register ${name}`, txs);
  }
  await setTexts(name, [["hedera.account", hederaAccount]], `hedera.account on ${name}`, txs);
  return { name, txs };
}

/** Give a judge a guest name: the first free guest-N, listing a STAGED guest account from deployments. */
export async function registerGuest(hederaAccount: string): Promise<{ name: string; txs: TxLink[] }> {
  for (let n = 1; n <= 99; n++) {
    if ((await nameStatus(`guest-${n}`)).status !== "REGISTERED") return registerObjector(`guest-${n}`, hederaAccount);
  }
  throw new Error("no free guest-N name (1–99)");
}
