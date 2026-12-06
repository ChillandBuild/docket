// Live smoke test: start the MCP server over stdio like Claude would, list its tools, call every read tool.
// Never calls docket_file_objection (it spends testnet HBAR).
//   DOCKET_API_URL=http://localhost:8787 npx tsx packages/mcp/test/smoke.live.ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("../src/index.ts", import.meta.url));
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["--import", "tsx", entry],
  env: { ...(process.env as Record<string, string>) },
  stderr: "inherit",
});
const client = new Client({ name: "docket-smoke", version: "0.0.1" });
await client.connect(transport);

const { tools } = await client.listTools();
console.log(`tools: ${tools.map((t) => `${t.name}${t.annotations?.destructiveHint ? " (destructive)" : ""}`).join(", ")}`);

const calls: [string, Record<string, unknown>][] = [
  ["docket_health", {}],
  ["docket_live_verdict", {}],
  ["docket_check_token", { tokenId: "0.0.1055459" }],
  ["docket_list_cases", {}],
  ["docket_get_case", { id: "case-0004" }],
  ["docket_replays", {}],
  ["docket_discover", {}],
];
let bad = 0;
for (const [name, args] of calls) {
  const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  const t = r.content[0]?.text ?? "";
  if (r.isError) bad++;
  console.log(`\n== ${name} ${r.isError ? "ERROR" : "ok"} (${t.length} chars)\n${t.slice(0, 400)}`);
}
await client.close();
process.exit(bad ? 1 : 0);
