// A10: read-only health check (no keys, no transactions). Exit 0 ok, 1 fail, 2 warn only.
//   npm run health -w @docket/agent            human-readable
//   npm run health -w @docket/agent -- --json  one JSON object, for cron or the hosted agent
import { health } from "../src/hedera/health.js";

const json = process.argv.includes("--json");
const h = await health();
if (json) {
  console.log(JSON.stringify(h, null, 2));
} else {
  const mark = { ok: "  ok ", warn: " WARN", fail: " FAIL" } as const;
  console.log(`Docket testnet health ${h.snapshot.readAt}  (HBAR $${h.hbarUsd.toFixed(4)})\n`);
  for (const c of h.checks) console.log(`${mark[c.level]}  ${c.name.padEnd(20)} ${c.detail}`);
  console.log(`\n${h.status.toUpperCase()}`);
}
process.exit(h.status === "fail" ? 1 : h.status === "warn" ? 2 : 0);
