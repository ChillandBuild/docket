// A8: deploy Docket.sol with the agent account as `agent`, funded with HBAR, and record it in deployments/testnet.json.
// Sends real testnet transactions from the operator (who becomes the owner).
//   (cd packages/foundry && forge build) && npm run tx:deploy-docket -w @docket/agent
// Env: DOCKET_FUND_HBAR (default 30): pays scheduled runs (~0.9 HBAR each) and HBAR spent by checkpoints.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Hex } from "viem";
import { DEPLOYMENTS_PATH, HASHSCAN, TINYBAR_TO_WEIBAR, deployments, evmWallet, mirror, publicClient, treasury } from "../src/hedera/config.js";

const ARTIFACT = fileURLToPath(new URL("../../foundry/out/Docket.sol/Docket.json", import.meta.url));
const FUND_HBAR = BigInt(process.env.DOCKET_FUND_HBAR ?? 30);

const d = deployments();
const agentAcct = d.accounts.agent;
if (!agentAcct) throw new Error("no agent account in deployments/testnet.json: run setup:accounts first");
const { abi, bytecode } = JSON.parse(readFileSync(ARTIFACT, "utf8")) as { abi: unknown[]; bytecode: { object: Hex } };

const pub = publicClient();
const wallet = evmWallet(treasury());
const hash = await wallet.deployContract({
  abi, bytecode: bytecode.object,
  args: [agentAcct.evm, d.saucerswapV1.router.evm, d.saucerswapV1.whbar.evm],
  value: FUND_HBAR * 100_000_000n * TINYBAR_TO_WEIBAR,
  gas: 4_000_000n, type: "legacy", gasPrice: await pub.getGasPrice(),
});
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success" || !r.contractAddress) throw new Error(`deploy failed: ${HASHSCAN}/transaction/${hash}`);
const { contract_id } = await mirror<{ contract_id: string }>("testnet", `/contracts/${r.contractAddress}`, 15);

const previous = d.docket;
const next = {
  id: contract_id, evm: r.contractAddress, deployTx: hash,
  owner: wallet.account.address, agent: agentAcct.evm, fireGas: 600000,
  fundedHbar: Number(FUND_HBAR),
  status: "agent = the agent account; verify on Sourcify before S2",
  previous: previous?.id,
};
writeFileSync(DEPLOYMENTS_PATH, JSON.stringify({ ...d, docket: next, updated: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
console.log(`Docket ${contract_id} (${r.contractAddress}), agent ${agentAcct.id}, ${FUND_HBAR} HBAR, gas ${r.gasUsed}`);
console.log(`${HASHSCAN}/contract/${r.contractAddress}`);
