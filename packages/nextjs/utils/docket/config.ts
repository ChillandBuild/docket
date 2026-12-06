// Where the page finds the agent and the chains. Every value can be overridden at build time with NEXT_PUBLIC_*.
// The IDs default to deployments/testnet.json (Dec 5); ENS names are never hard-coded: the API and the chain say.

/** The agent API (packages/agent: npm run agent). It must list this page's origin in DOCKET_PAGE_ORIGIN. */
export const API_URL = (process.env.NEXT_PUBLIC_DOCKET_API_URL ?? "http://localhost:8787").replace(/\/+$/, "");

/** Sepolia JSON-RPC for live ENS reads in the browser (viem's built-in Universal Resolver). */
export const SEPOLIA_RPC_URL = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";

/** Public Hedera testnet IDs, shown on the proof page. */
export const IDS = {
  docketContract: process.env.NEXT_PUBLIC_DOCKET_CONTRACT_ID ?? "0.0.11726732",
  logTopic: process.env.NEXT_PUBLIC_DOCKET_LOG_TOPIC ?? "0.0.11726225",
  objectionTopic: process.env.NEXT_PUBLIC_DOCKET_OBJECTION_TOPIC ?? "0.0.11725822",
  usdx: process.env.NEXT_PUBLIC_DOCKET_USDX_ID ?? "0.0.11726428",
} as const;

/** How often open cases refresh (ms). The API caches the log for 5 s, so faster gains nothing. */
export const POLL_MS = 5000;

/** Display labels for the STAGED actors' accounts (deployments/testnet.json). Labels only: no logic reads them. */
const STAGED_ACCOUNTS: { [id: string]: string } = {
  [process.env.NEXT_PUBLIC_DOCKET_ATTACKER_A ?? "0.0.11726217"]: "STAGED attacker A",
  [process.env.NEXT_PUBLIC_DOCKET_ATTACKER_B ?? "0.0.11726218"]: "STAGED attacker B",
};

/** "0.0.11726218" → "STAGED attacker B · 0.0.11726218"; unknown ids pass through. */
export const labelAccount = (id: string) => (STAGED_ACCOUNTS[id] ? `${STAGED_ACCOUNTS[id]} · ${id}` : id);
