# Docket MCP server: ask Docket from Claude (or any agent)

`packages/mcp` is an MCP server that lets Claude Code, Claude Desktop or any other MCP client use Docket as a tool. A trading agent can ask "is this stablecoin safe to buy right now?", read a case's plan, rulings and on-chain checkpoints, and file an objection.

It is a thin client over the agent API ([server.ts](../packages/agent/src/api/server.ts)). It **holds no keys** and sends no transactions itself. The one write, filing an objection, goes through the API, which signs with a STAGED guest account and applies its own limits ([objections.ts:7-16](../packages/agent/src/api/objections.ts#L7-L16)).

## Connect it

You need Node 22 and a running agent API, either local (`npm run agent -w @docket/agent`, port 8787) or the hosted one.

**Claude Code**, from the repo root:
```bash
claude mcp add docket -e DOCKET_API_URL=http://localhost:8787 -- npx tsx packages/mcp/src/index.ts
```

**Claude Desktop** (`claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "docket": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/docket/packages/mcp/src/index.ts"],
      "env": { "DOCKET_API_URL": "http://localhost:8787" }
    }
  }
}
```

`DOCKET_API_URL` is the bare host, with no `/api` at the end; the server appends the path itself. Optional settings: `SEPOLIA_RPC_URL` and `ENS_PARENT_NAME` (default `docket.eth`) for discovery.

Try asking: *"Using Docket, is Hedera token 0.0.1055459 safe to buy right now? And what happened in case-0004?"*

## Tools

| Tool | What it does | API route | Writes? |
|---|---|---|---|
| `docket_live_verdict` | Live verdict on bridged USDC[hts] vs native USDC (Hedera mainnet reads, plain code rule, no model) | `GET /api/verdict/live` | no |
| `docket_check_token` | Pre-trade check of **any** Hedera mainnet stablecoin: live SaucerSwap price and pool depth, paused or not, and what the issuer can still do. Buy only within 5% of $1, in a pool over $10,000, and not paused | `GET /api/check/:tokenId` | no |
| `docket_list_cases` | Every case, rebuilt from the public HCS log | `GET /api/cases` | no |
| `docket_get_case` | One case: the planner's plan, objections and ENS check, rulings, payouts, checkpoints with HashScan links | `GET /api/cases/:id` | no |
| `docket_replays` | Recorded past depegs (USR, USDC[hts]), labelled as recorded | `GET /api/replays` | no |
| `docket_health` | Agent, mirror node, ENS, treasury and guest balances | `GET /api/health` | no |
| `docket_file_objection` | Object to an open case's plan | `POST /api/cases/:id/objections` | **yes**: a STAGED guest pays about 3.1 testnet HBAR |
| `docket_discover` | Reads `docket.eth`'s ENSIP-26 agent records (`agent-context`, `agent-endpoint[mcp]`) on Sepolia through the Universal Resolver | Sepolia ENS (read) | no |

`docket_file_objection` is annotated `destructiveHint: true`, and both its description and the server instructions say to ask the user first. It is rate-limited by the API: 500 characters, 3 per IP per 10 minutes, 4 per case, 6 per hour.

Case and health output ends with a note that the crisis is STAGED (CLAUDE.md rule 7). Errors pass on the API's own message, including the retry time on a 429, and never a stack trace.

## Tests
```bash
npm test -w @docket/mcp                                               # 18 unit tests, fake fetch
DOCKET_API_URL=http://localhost:8787 npx tsx packages/mcp/test/smoke.live.ts  # live: spawns the server over stdio, calls every read tool
```
The live smoke test never calls `docket_file_objection`.

## Not built yet
- **ENSIP-26 records on `docket.eth`.** `docket_discover` reads them, but they are not set: the server says "lists none" (checked 2026-12-06). Setting `agent-context` and `agent-endpoint[mcp]` is a Sepolia transaction with the ENS wallet.
- **A hosted MCP endpoint.** stdio only for now, so `agent-endpoint[mcp]` has no URL to point at yet.
