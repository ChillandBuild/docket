// Check 5 prerequisite (Person B): register the parent name (docket.eth) on SEPOLIA ENSv2.
// Run once. Safe to re-run: if our wallet already controls the name, it stops without sending anything.
//
// Flow (ETHRegistrar commit/reveal, values read from the live contracts on 2026-12-04):
//   1. Name must be free (isAvailable) or already ours.
//   2. Pay in MockUSDC 0x240b…14aa: the rent price oracle accepts it (isPaymentToken = true);
//      the "test USDC" 0x16f9…aa8e on ENS's readiness page is NOT accepted. 1 year ≈ 8 USDC (6 decimals).
//      MockUSDC.mint is open on Sepolia, so the script mints what it needs to the wallet if short.
//   3. approve(registrar, price) → commit(makeCommitment(...)) → wait ≥ MIN_COMMITMENT_AGE (60 s)
//      → register(...) with the same arguments. Commitments expire after MAX_COMMITMENT_AGE (24 h).
// Needs only Sepolia ETH for gas.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createPublicClient, createWalletClient, http, parseAbi, labelhash, zeroAddress, toHex, formatUnits } from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { normalize } from "viem/ens";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const abi = (n) => JSON.parse(readFileSync(fileURLToPath(new URL(`./abi/${n}.json`, import.meta.url)), "utf8"));
const REGISTRAR = abi("ETHRegistrar"), ETH_REG = abi("ETHRegistry");
const MOCK_USDC = "0x240b0316df57887dbbe58b586508b19e633a14aa"; // accepted by the oracle; see abi/SOURCE.md
const ERC20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
]);
const ROLE_SET_SUBREGISTRY = 1n << 20n; // ENSv2 docs
const STATUS = ["AVAILABLE", "RESERVED", "REGISTERED"];
const DURATION = BigInt(process.env.ENS_PARENT_SECONDS ?? 365 * 24 * 3600); // 1 year (minimum is 28 days)
const ZERO32 = `0x${"0".repeat(64)}`;

const need = (k) => {
  const v = process.env[k];
  if (!v || v.includes("xxxx") || v.endsWith("...")) throw new Error(`Set ${k} in .env (see env.example)`);
  return v;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const result = { step: "check5-register-parent", network: "sepolia", startedAt: new Date().toISOString(), txs: [] };
try {
  const parent = normalize(need("ENS_PARENT_NAME"));
  if (!parent.endsWith(".eth") || parent.split(".").length !== 2) throw new Error(`ENS_PARENT_NAME must look like docket.eth, got ${parent}`);
  const label = parent.slice(0, -4);
  const key = need("SEPOLIA_PRIVATE_KEY");
  const account = privateKeyToAccount(key.startsWith("0x") ? key : `0x${key}`);
  const transport = http(need("SEPOLIA_RPC_URL"));
  const pub = createPublicClient({ chain: sepolia, transport });
  const wallet = createWalletClient({ chain: sepolia, transport, account });
  const read = (address, a, functionName, args = []) => pub.readContract({ address, abi: a, functionName, args });
  const send = async (tx, step) => {
    const hash = await wallet.writeContract(tx);
    const rcpt = await pub.waitForTransactionReceipt({ hash });
    if (rcpt.status !== "success") throw new Error(`${step} reverted: https://sepolia.etherscan.io/tx/${hash}`);
    result.txs.push({ step, etherscan: `https://sepolia.etherscan.io/tx/${hash}` });
    console.log(`${step}: ${hash}`);
    return rcpt;
  };
  Object.assign(result, { parent, wallet: account.address });
  console.log("wallet:", account.address);

  // 1. Already ours? Then there is nothing to do.
  const id = BigInt(labelhash(label));
  const status = STATUS[await read(ETH_REG.address, ETH_REG.abi, "getStatus", [id])];
  if (status === "REGISTERED") {
    const ours = await read(ETH_REG.address, ETH_REG.abi, "hasRoles", [id, ROLE_SET_SUBREGISTRY, account.address]);
    if (!ours) throw new Error(`${parent} is registered by someone else. Pick another ENS_PARENT_NAME.`);
    Object.assign(result, { alreadyOurs: true, pass: true });
    console.log(`${parent} is already registered and controlled by this wallet. Nothing to do.`);
  } else {
    if (!(await read(REGISTRAR.address, REGISTRAR.abi, "isAvailable", [label]))) throw new Error(`${parent} is not available`);

    // 2. Price, and enough MockUSDC approved for the registrar.
    const [base, premium] = await read(REGISTRAR.address, REGISTRAR.abi, "getRegisterPrice", [label, DURATION, MOCK_USDC]);
    const price = base + premium;
    const budget = price + price / 100n; // 1% headroom in case the price ticks between reads
    console.log(`price for ${DURATION}s: ${formatUnits(price, 6)} MockUSDC`);
    if ((await read(MOCK_USDC, ERC20, "balanceOf", [account.address])) < budget)
      await send({ address: MOCK_USDC, abi: ERC20, functionName: "mint", args: [account.address, budget] }, "mint MockUSDC (test token)");
    if ((await read(MOCK_USDC, ERC20, "allowance", [account.address, REGISTRAR.address])) < budget)
      await send({ address: MOCK_USDC, abi: ERC20, functionName: "approve", args: [REGISTRAR.address, budget] }, "approve registrar");

    // 3. Commit, wait, register. The secret only hides which name we are about to register.
    const secret = toHex(randomBytes(32));
    const args = [label, account.address, secret, zeroAddress, zeroAddress, DURATION];
    const commitment = await read(REGISTRAR.address, REGISTRAR.abi, "makeCommitment", [...args, ZERO32]);
    await send({ address: REGISTRAR.address, abi: REGISTRAR.abi, functionName: "commit", args: [commitment] }, "commit");
    const minAge = await read(REGISTRAR.address, REGISTRAR.abi, "MIN_COMMITMENT_AGE");
    const committedAt = await read(REGISTRAR.address, REGISTRAR.abi, "commitmentAt", [commitment]);
    console.log(`waiting until block time ≥ ${committedAt + minAge} (MIN_COMMITMENT_AGE ${minAge}s)...`);
    while ((await pub.getBlock()).timestamp <= committedAt + minAge) await sleep(6_000);
    await send({ address: REGISTRAR.address, abi: REGISTRAR.abi, functionName: "register",
      args: [label, account.address, secret, zeroAddress, zeroAddress, DURATION, MOCK_USDC, ZERO32] }, `register ${parent}`);

    // 4. Confirm from the registry, not from our own receipt.
    const after = STATUS[await read(ETH_REG.address, ETH_REG.abi, "getStatus", [id])];
    const canSetSubreg = await read(ETH_REG.address, ETH_REG.abi, "hasRoles", [id, ROLE_SET_SUBREGISTRY, account.address]);
    const expiry = await read(ETH_REG.address, ETH_REG.abi, "getExpiry", [id]);
    Object.assign(result, { statusAfter: after, walletCanSetSubregistry: canSetSubreg, expiry: Number(expiry),
      pricePaidMockUsdc: formatUnits(price, 6), pass: after === "REGISTERED" && canSetSubreg });
  }
} catch (e) {
  Object.assign(result, { pass: false, error: e.shortMessage ?? e.message ?? String(e) });
}
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}check5-register-parent.json`, JSON.stringify(result, null, 2));
console.log(result.pass ? "PARENT READY" : "PARENT NOT READY", "→ scripts/spikes/results/check5-register-parent.json");
if (result.error) console.log("error:", result.error);
process.exit(result.pass ? 0 : 1);
