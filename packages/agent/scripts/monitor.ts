// A10: the always-on process for the hosted agent (Railway). Read-only: no keys used, no transactions.
//   npm run monitor -w @docket/agent
// - Serves GET /health (the JSON from health()) and GET / on $PORT (default 8787).
// - Every MONITOR_INTERVAL_MIN minutes (default 10) runs health(); posts to DISCORD_WEBHOOK_URL when the worst
//   level changes or every 6 h while it stays bad (src/hedera/monitor.ts). No webhook set: logs only.
// - MONITOR_TEST_ALERT=1 posts one test message at start, to check the webhook.
// When B's API exists it can take over the HTTP side and import health() the same way.
import { createServer } from "node:http";
import { health } from "../src/hedera/health.js";
import { alertText, shouldAlert, type AlertState } from "../src/hedera/monitor.js";

const PORT = Number(process.env.PORT ?? 8787);
const INTERVAL_MS = Number(process.env.MONITOR_INTERVAL_MIN ?? 10) * 60_000;
const WEBHOOK = process.env.DISCORD_WEBHOOK_URL ?? "";
const WHERE = process.env.RAILWAY_PUBLIC_DOMAIN ?? process.env.MONITOR_NAME ?? "local";

type Report = Awaited<ReturnType<typeof health>>;
let last: Report | null = null;
let lastError: string | null = null;
let state: AlertState | null = null;

async function post(content: string) {
  if (!WEBHOOK) return console.log(`[alert, no webhook] ${content}`);
  const r = await fetch(WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content }) });
  if (!r.ok) console.error(`discord webhook: HTTP ${r.status}`);
}

async function tick() {
  try {
    last = await health();
    lastError = null;
    const now = Date.now();
    console.log(`${new Date(now).toISOString()} health ${last.status}`);
    if (shouldAlert(state, last.status, now)) {
      await post(alertText(last.status, last.checks, WHERE));
      state = { level: last.status, lastAlertAt: now };
    } else if (!state || state.level !== last.status) {
      state = { level: last.status, lastAlertAt: state?.lastAlertAt ?? null };
    }
  } catch (e) {
    lastError = (e as Error).message;
    console.error(`health read failed: ${lastError}`);
  }
}

createServer((req, res) => {
  if (req.url === "/health") {
    const body = last ?? { status: "starting", error: lastError };
    res.writeHead(last ? (last.status === "fail" ? 503 : 200) : 503, { "content-type": "application/json" });
    return res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  }
  if (req.url === "/") {
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end(`docket agent up (testnet). health: ${last?.status ?? "starting"}. See /health\n`);
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log(`monitor on :${PORT}, every ${INTERVAL_MS / 60_000} min, webhook ${WEBHOOK ? "set" : "not set"}`));

if (process.env.MONITOR_TEST_ALERT === "1") await post(`🔔 Docket monitor test alert from ${WHERE}: the webhook works.`);
await tick();
setInterval(tick, INTERVAL_MS);
