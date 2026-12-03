// Gate Check 5 (Person B): ENSv2 on SEPOLIA, from code, on the official deployment.
// Builds on rw-checks/check3-ens-subname.mjs; addresses and calls checked against docs.ens.domains (Dec 4).
//
// What it does:
//   1. Confirms our wallet controls the parent (docket.eth): it must hold ROLE_SET_SUBREGISTRY on it.
//      Registering the parent itself is NOT done here (ETHRegistrar commit/reveal, paid in test USDC).
//   2. Gives the parent its own registry (a UserRegistry proxy) if it has none yet.
//   3. Registers case-0001.<parent> expiring 10 minutes from now, with Docket text records.
//   4. Registers (or reuses) an objector name, kavya-bot.<parent>, with text record hedera.account.
//   5. Reads both back through the Universal Resolver (viem's built-in Sepolia one), like any other agent.
//   6. Waits until the case name expires and checks the registry reports it AVAILABLE again.
//
// PASS means: case text resolves before expiry, the objector's Hedera account resolves and parses to the
// value we wrote, the case is REGISTERED before and AVAILABLE after expiry, and the objector name still
// resolves after the case expired.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import {
  createPublicClient, createWalletClient, http, keccak256, toHex, toBytes, encodeAbiParameters,
  encodeFunctionData, parseEventLogs, namehash, labelhash, zeroAddress,
} from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { normalize } from "viem/ens";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const abi = (n) => JSON.parse(readFileSync(fileURLToPath(new URL(`./abi/${n}.json`, import.meta.url)), "utf8"));
const ETH_REG = abi("ETHRegistry"), REGISTRAR = abi("ETHRegistrar"), FACTORY = abi("VerifiableFactory"),
  USER_REG = abi("UserRegistryImpl"), RESOLVER = abi("PermissionedResolverImpl");

// Role numbers from the ENSv2 docs (not exposed by the ABIs). See abi/SOURCE.md.
const ROLE_REGISTRAR = 1n;
const ROLE_SET_TEXT = 1n << 4n;
const ROLE_SET_SUBREGISTRY = 1n << 20n;
const ALL_ROLES = BigInt("0x" + "1".repeat(64)); // every regular role + its _ADMIN twin (one nybble each)
const STATUS = ["AVAILABLE", "RESERVED", "REGISTERED"];

const need = (k) => {
  const v = process.env[k];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${k} in .env (see env.example)`);
  return v;
};
const WINDOW = Number(process.env.WINDOW_SECONDS ?? 600); // 10 minutes, the trial window
const OBJECTOR_TTL = 30 * 24 * 3600; // objector names live 30 days
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Turn the raw `hedera.account` text record into a canonical Hedera account ID ("0.0.12345"),
 * or null if it is not a usable account. Docket's refusal rule depends on this: an objection whose
 * payer doesn't equal this account is refused unread.
 * @param {string | null} text  the record exactly as the Universal Resolver returned it
 * @returns {string | null}
 */
function parseHederaAccount(text) {
  // TODO(human)
  throw new Error("parseHederaAccount not written yet");
}

// DNS wire format (<len><label>…<0>). ENSv2 setText takes the name in this form, not a namehash.
const dnsEncode = (name) => toHex(new Uint8Array([...name.split(".").flatMap((l) => {
  const b = toBytes(l); return [b.length, ...b];
}), 0]));

const result = { check: "5-ensv2-case-and-objector", network: "sepolia", startedAt: new Date().toISOString() };
try {
  const parent = normalize(need("ENS_PARENT_NAME"));
  if (!parent.endsWith(".eth") || parent.split(".").length !== 2) throw new Error(`ENS_PARENT_NAME must be a 2LD like docket.eth, got ${parent}`);
  const parentLabel = parent.slice(0, -4);
  const caseLabel = process.env.CASE_LABEL ?? "case-0001";
  const objectorLabel = process.env.OBJECTOR_LABEL ?? "kavya-bot";
  const objectorAccount = process.env.HEDERA_OBJECTOR_ID || need("HEDERA_OPERATOR_ID"); // value we WRITE; reads stay live
  const caseName = `${caseLabel}.${parent}`, objectorName = `${objectorLabel}.${parent}`;

  const key = need("SEPOLIA_PRIVATE_KEY");
  const account = privateKeyToAccount(key.startsWith("0x") ? key : `0x${key}`);
  const transport = http(need("SEPOLIA_RPC_URL"));
  const pub = createPublicClient({ chain: sepolia, transport });
  const wallet = createWalletClient({ chain: sepolia, transport, account });
  const txs = [];
  const send = async (tx, label) => {
    const hash = await wallet.writeContract(tx);
    const rcpt = await pub.waitForTransactionReceipt({ hash });
    if (rcpt.status !== "success") throw new Error(`${label} reverted: https://sepolia.etherscan.io/tx/${hash}`);
    txs.push({ step: label, etherscan: `https://sepolia.etherscan.io/tx/${hash}` });
    console.log(`${label}: ${hash}`);
    return rcpt;
  };
  const deployProxy = async (impl, implAbi, salt, initArgs, label) => {
    const data = encodeFunctionData({ abi: implAbi.abi, functionName: "initialize", args: initArgs });
    const rcpt = await send({ address: FACTORY.address, abi: FACTORY.abi, functionName: "deployProxy", args: [impl, salt, data] }, label);
    return parseEventLogs({ abi: FACTORY.abi, logs: rcpt.logs, eventName: "ProxyDeployed" })[0].args.proxyAddress;
  };
  const read = (address, a, functionName, args) => pub.readContract({ address, abi: a.abi, functionName, args });
  const blockTime = async () => (await pub.getBlock()).timestamp;
  console.log("wallet:", account.address);

  // 1. Parent: registered, and our wallet may set its subregistry.
  const parentId = BigInt(labelhash(parentLabel));
  const parentStatus = STATUS[await read(ETH_REG.address, ETH_REG, "getStatus", [parentId])];
  const canSetSubreg = await read(ETH_REG.address, ETH_REG, "hasRoles", [parentId, ROLE_SET_SUBREGISTRY, account.address]);
  Object.assign(result, { parent, parentStatus, walletCanSetSubregistry: canSetSubreg });
  console.log(`parent ${parent}: ${parentStatus}; wallet can set subregistry: ${canSetSubreg}`);
  if (parentStatus !== "REGISTERED") {
    const free = await read(REGISTRAR.address, REGISTRAR, "isAvailable", [parentLabel]).catch(() => "unknown");
    throw new Error(`${parent} is not registered (registrar says available: ${free}). Register it first via ETHRegistrar.`);
  }
  if (!canSetSubreg) throw new Error(`${parent} is registered but this wallet lacks ROLE_SET_SUBREGISTRY on it (someone else owns it?)`);

  // 2. The parent's own registry: reuse ours, or deploy a UserRegistry proxy and attach it.
  let subreg = await read(ETH_REG.address, ETH_REG, "getSubregistry", [parentLabel]);
  if (subreg !== zeroAddress) {
    const ours = await read(subreg, USER_REG, "hasRootRoles", [ROLE_REGISTRAR, account.address]).catch(() => false);
    if (!ours) throw new Error(`${parent} already has subregistry ${subreg}, and this wallet can't register in it`);
  } else {
    const salt = BigInt(keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }],
      [keccak256(toHex("UserRegistry")), namehash(parent), BigInt(Date.now())])));
    subreg = await deployProxy(USER_REG.address, USER_REG, salt, [[{ account: account.address, roleBitmap: ALL_ROLES }]], "deploy UserRegistry");
    await send({ address: ETH_REG.address, abi: ETH_REG.abi, functionName: "setSubregistry", args: [parentId, subreg] }, "setSubregistry");
  }
  result.subregistry = subreg;
  console.log("parent's registry:", subreg);

  // 3. A resolver we can write to (ROLE_SET_TEXT). Reuse the objector name's if it is ours; else deploy one.
  //    It is never the parent's own resolver, so an expired case can't fall back to the parent's records.
  let resolver = await read(subreg, USER_REG, "getResolver", [objectorLabel]).catch(() => zeroAddress);
  if (resolver === zeroAddress || !(await read(resolver, RESOLVER, "hasRootRoles", [ROLE_SET_TEXT, account.address]).catch(() => false))) {
    const salt = BigInt(keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
      [keccak256(toHex("DocketResolver")), account.address, BigInt(Date.now())])));
    resolver = await deployProxy(RESOLVER.address, RESOLVER, salt, [[{ account: account.address, roleBitmap: ALL_ROLES }], []], "deploy PermissionedResolver");
  }
  result.resolver = resolver;

  // 4. The case: 10-minute subname with Docket records.
  const caseId = BigInt(labelhash(caseLabel));
  if (STATUS[await read(subreg, USER_REG, "getStatus", [caseId])] === "REGISTERED")
    throw new Error(`${caseName} is still registered from an earlier run; wait for it to expire or set CASE_LABEL`);
  const expiry = (await blockTime()) + BigInt(WINDOW);
  await send({ address: subreg, abi: USER_REG.abi, functionName: "register",
    args: [caseLabel, account.address, zeroAddress, resolver, 0n, expiry] }, `register ${caseName} (expires ${expiry})`);
  const thesis = "CHECK 5 TEST: swap 400 HBAR to USDC via SaucerSwap pool 91; objections open until expiry";
  await send({ address: resolver, abi: RESOLVER.abi, functionName: "setText", args: [dnsEncode(caseName), "docket.thesis", thesis] }, "setText docket.thesis");
  await send({ address: resolver, abi: RESOLVER.abi, functionName: "setText", args: [dnsEncode(caseName), "docket.window-close", expiry.toString()] }, "setText docket.window-close");

  // 5. The objector: long-lived name whose hedera.account says which Hedera account may object as it.
  const objId = BigInt(labelhash(objectorLabel));
  if (STATUS[await read(subreg, USER_REG, "getStatus", [objId])] !== "REGISTERED") {
    await send({ address: subreg, abi: USER_REG.abi, functionName: "register",
      args: [objectorLabel, account.address, zeroAddress, resolver, 0n, (await blockTime()) + BigInt(OBJECTOR_TTL)] }, `register ${objectorName}`);
  }
  await send({ address: resolver, abi: RESOLVER.abi, functionName: "setText", args: [dnsEncode(objectorName), "hedera.account", objectorAccount] }, "setText hedera.account");

  // 6. Read back through the Universal Resolver: the live path every Docket read must use (rule 6).
  const caseThesis = await pub.getEnsText({ name: caseName, key: "docket.thesis" });
  const rawAccount = await pub.getEnsText({ name: objectorName, key: "hedera.account" });
  const parsedAccount = parseHederaAccount(rawAccount);
  const statusBefore = STATUS[await read(subreg, USER_REG, "getStatus", [caseId])];
  console.log(`resolved: ${caseName} thesis ok=${caseThesis === thesis}; ${objectorName} hedera.account "${rawAccount}" → ${parsedAccount}`);

  // 7. Wait past expiry by block time, then check the clock really closed.
  console.log(`waiting until block time passes ${expiry} (~${WINDOW}s)...`);
  while ((await blockTime()) <= expiry) await sleep(15_000);
  const statusAfter = STATUS[await read(subreg, USER_REG, "getStatus", [caseId])];
  const caseAfter = await pub.getEnsText({ name: caseName, key: "docket.thesis" }).catch((e) => `error: ${e.shortMessage ?? e.message}`);
  const objectorAfter = await pub.getEnsText({ name: objectorName, key: "hedera.account" }).catch(() => null);

  Object.assign(result, {
    caseName, objectorName, expiry: Number(expiry), txs,
    caseThesisResolved: caseThesis, objectorRaw: rawAccount, objectorParsed: parsedAccount, objectorExpected: objectorAccount,
    statusBefore, statusAfter, caseResolvesAfterExpiry: caseAfter, objectorAfter,
    pass: caseThesis === thesis && parsedAccount === parseHederaAccount(objectorAccount)
      && statusBefore === "REGISTERED" && statusAfter === "AVAILABLE" && objectorAfter === rawAccount,
  });
  if (caseAfter && !String(caseAfter).startsWith("error"))
    result.note = "Registry says expired but the Universal Resolver still returns the record: Docket must check getStatus, not just resolve.";
} catch (e) {
  Object.assign(result, { pass: false, error: e.shortMessage ?? e.message ?? String(e) });
}
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}check5.json`, JSON.stringify(result, null, 2));
console.log(result.pass ? "CHECK 5 PASS" : "CHECK 5 FAIL", "→ scripts/spikes/results/check5.json");
if (result.error) console.log("error:", result.error);
if (result.note) console.log("note:", result.note);
process.exit(result.pass ? 0 : 1);
