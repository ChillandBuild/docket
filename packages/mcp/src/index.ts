#!/usr/bin/env -S npx tsx
// Docket MCP server (stdio). Lets Claude Code, Claude Desktop or any MCP client ask Docket before trading:
// the live verdict, the cases and their checkpoints, the recorded replays, and file an objection.
//
//   claude mcp add docket -e DOCKET_API_URL=http://localhost:8787 -- npx tsx packages/mcp/src/index.ts
//
// Settings: DOCKET_API_URL (bare host of the agent API, default http://localhost:8787), SEPOLIA_RPC_URL and
// ENS_PARENT_NAME (docket.eth) for discovery. Holds no keys; logs go to stderr (stdout is the protocol).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { z } from "zod";
import { discover, MAX_OBJECTION_CHARS, normalizeApiUrl, tools, type Fetch } from "./tools.js";

const api = normalizeApiUrl(process.env.DOCKET_API_URL);
const f = fetch as unknown as Fetch;
const parent = normalize(process.env.ENS_PARENT_NAME || "docket.eth");
const ens = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com") });

const server = new McpServer(
  { name: "docket", version: "0.0.1" },
  {
    instructions:
      "Docket is a court for an AI trading agent's plan on Hedera testnet. Before buying any Hedera stablecoin, call docket_check_token with its token id (docket_live_verdict compares the two USD Coins). " +
      "Cases show the agent's plan, the objections, the rulings and the on-chain checkpoints (each with a HashScan link). " +
      "docket_file_objection spends testnet HBAR from a staged guest account: ask the user before calling it. Everything on testnet; the crisis is STAGED.",
  },
);

const ro = { readOnlyHint: true, openWorldHint: true } as const;

server.registerTool("docket_live_verdict", {
  title: "Live verdict (mainnet, read-only)",
  description: "Docket's live verdict on bridged USDC[hts] vs native USDC on Hedera mainnet: price, liquidity and the code rule's answer. A plain code rule over live mainnet reads, no model.",
  annotations: ro,
}, () => tools.liveVerdict(api, f));

server.registerTool("docket_check_token", {
  title: "Pre-trade check of any Hedera stablecoin (mainnet, read-only)",
  description:
    "Is this stablecoin safe to buy right now? Reads any Hedera mainnet token live: its SaucerSwap price and pool depth, " +
    "whether transfers are paused, and what the issuer can still do (mint, freeze, wipe). Plain code rule: buy only within 5% of $1 " +
    "in a pool over $10,000 and not paused. Built for stablecoins: any other token reads as off $1.",
  inputSchema: { tokenId: z.string().describe("Hedera token id, e.g. 0.0.456858 (USDC) or 0.0.1055459 (USDC[hts])") },
  annotations: ro,
}, ({ tokenId }) => tools.checkToken(api, f, tokenId));

server.registerTool("docket_list_cases", {
  title: "List cases",
  description: "Every Docket case (rebuilt from the public HCS log): id, ENS name, status, window end.",
  annotations: ro,
}, () => tools.listCases(api, f));

server.registerTool("docket_get_case", {
  title: "Get a case",
  description: "One case in full: the AI planner's plan, objections (who paid, ENS check), the judge's rulings, payouts, and each on-chain checkpoint (passed or refused, with HashScan links).",
  inputSchema: { id: z.string().describe("Case id, e.g. case-0004") },
  annotations: ro,
}, ({ id }) => tools.getCase(api, f, id));

server.registerTool("docket_replays", {
  title: "Recorded replays",
  description: "Recorded past depegs (USR, USDC[hts]) ruled by the same code rule as the live verdict. Recorded, not live.",
  annotations: ro,
}, () => tools.replays(api, f));

server.registerTool("docket_health", {
  title: "Docket health",
  description: "Whether Docket's agent, mirror node, ENS, treasury and guest accounts are ok.",
  annotations: ro,
}, () => tools.health(api, f));

server.registerTool("docket_file_objection", {
  title: "File an objection (spends testnet HBAR)",
  description:
    "Object to an open case's plan, e.g. 'account 0.0.X still holds unfrozen USDX'. Posted to the paid HCS objection topic by a STAGED guest account " +
    "(guest-N.docket.eth), costing ~3.1 testnet HBAR. The judge rules on it; an upheld objection that tightens the plan is paid back plus a reward. " +
    "Rate-limited by the API. Ask the user before calling.",
  inputSchema: {
    caseId: z.string().describe("An open case, e.g. case-0005"),
    text: z.string().max(MAX_OBJECTION_CHARS).describe(`The objection, at most ${MAX_OBJECTION_CHARS} chars. Name accounts as 0.0.N.`),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
}, ({ caseId, text }) => tools.fileObjection(api, f, caseId, text));

server.registerTool("docket_discover", {
  title: "Discover Docket through ENS",
  description: `Read ${parent}'s ENSIP-26 agent records (agent-context, agent-endpoint[mcp]) on Sepolia through the Universal Resolver: how agents find Docket.`,
  annotations: ro,
}, () => discover(parent, (key) => ens.getEnsText({ name: parent, key })));

await server.connect(new StdioServerTransport());
console.error(`docket MCP server on stdio, API ${api}`);
