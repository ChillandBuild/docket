// The hosted agent (TEAM_PLAN B6; A10 hosts it): the API, plus optionally one live STAGED case judges object to.
//
//   npm run agent -w @docket/agent                          API only (read routes; POST works on open cases)
//   npm run agent -w @docket/agent -- case-NNNN [minutes]   API + run that case (Sepolia and testnet txs)
//
// Settings (.env): PORT (8787), DOCKET_PAGE_ORIGIN (http://localhost:3000), TRUST_PROXY=1 only behind our own
// proxy. POST signs with DOCKET_GUEST1..3 keys; their names guest-1..3.docket.eth must list them (registerGuest).
import { parentName } from "../ens/index.js";
import { submitObjection } from "../hedera/index.js";
import { deployments, mirror, named } from "../hedera/config.js";
import { tokenAuditFromMirror } from "../hedera/reads.js";
import { marketPrice } from "../hedera/market.js";
import { health } from "../hedera/health.js";
import { alertText, shouldAlert, type AlertState } from "../hedera/monitor.js";
import { liveVerdictInputs } from "../hedera/market.js";
import { runStagedCase } from "../brain/staged-case.js";
import { ruleTokenCheck } from "./check.js";
import { HttpError } from "./http.js";
import { ObjectionDesk, type SubmitAsGuest } from "./objections.js";
import { cached, createApi } from "./server.js";
import { CaseStore } from "./store.js";
import { replays } from "./replays.js";
import { ruleLiveVerdict } from "./verdict.js";

const GUESTS = 3;
const say = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
const d = deployments();
const logTopic = d.topics.log?.id;
const objectionTopic = d.topics.objections?.id;
if (!logTopic || !objectionTopic) throw new Error("deployments/testnet.json is missing the log or objection topic");

const submitAsGuest: SubmitAsGuest = async (guest, ensName, text) => {
  const r = await submitObjection(named(`DOCKET_GUEST${guest}`), objectionTopic, { ensName, text, evidence: [] }, 3);
  return { ok: r.ok, seq: r.seq, txId: r.txId, status: r.status };
};

/** A guest pays ~3.1 HBAR per objection (2 fee + ~1.01 network); below this it is skipped. */
const GUEST_MIN_TINYBAR = 320_000_000;
const guestBalance = [1, 2, 3].map((n) => {
  const id = d.accounts[`guest${n}`]?.id;
  return cached(async () => (id ? (await mirror<{ balance?: { balance?: number } }>("testnet", `/accounts/${id}`)).balance?.balance ?? 0 : 0), 15_000);
});
const canPay = async (guest: number) => {
  const bal = await guestBalance[guest - 1]!().catch(() => GUEST_MIN_TINYBAR); // mirror down: let the submit decide
  if (bal < GUEST_MIN_TINYBAR) say(`guest${guest} holds ${bal / 1e8} HBAR: below ${GUEST_MIN_TINYBAR / 1e8}, skipped (top it up)`);
  return bal >= GUEST_MIN_TINYBAR;
};

// Pre-trade check of any mainnet token (check.ts): cached 60 s per token, at most CHECK_CACHE_MAX tokens kept.
const CHECK_CACHE_MAX = 200;
const checks = new Map<string, () => Promise<unknown>>();
const checkToken = (tokenId: string) => {
  let fn = checks.get(tokenId);
  if (!fn) {
    if (checks.size >= CHECK_CACHE_MAX) checks.delete(checks.keys().next().value!);
    fn = cached(async () => {
      const t = await mirror<Parameters<typeof tokenAuditFromMirror>[0]>("mainnet", `/tokens/${tokenId}`, 1).catch((e: unknown) => {
        if (e instanceof Error && /HTTP 404/.test(e.message)) throw new HttpError(404, `no token ${tokenId} on Hedera mainnet`);
        throw e;
      });
      return ruleTokenCheck(tokenAuditFromMirror(t, "mainnet"), await marketPrice(tokenId, "mainnet"));
    }, 60_000);
    checks.set(tokenId, fn);
  }
  return fn();
};

const server = createApi({
  store: new CaseStore(<T,>(p: string) => mirror<T>("testnet", p), logTopic, 5000, Date.now, say),
  desk: new ObjectionDesk(submitAsGuest, GUESTS, parentName(), Date.now, canPay),
  health: cached(health, 15_000),
  liveVerdict: cached(async () => ruleLiveVerdict(await liveVerdictInputs()), 60_000), // mainnet reads, a code rule
  replays, // B8: recorded incidents, static
  checkToken, // any mainnet token, read-only
  pageOrigin: process.env.DOCKET_PAGE_ORIGIN ?? "http://localhost:3000",
  trustProxy: process.env.TRUST_PROXY === "1",
  log: say,
});

// A10 alerts in this same process (so Railway runs one service): A's alert rules (src/hedera/monitor.ts) on a
// timer. `||` not `??`: a blank setting means "use the default", never 0 (env.example explains why).
const WEBHOOK = process.env.DISCORD_WEBHOOK_URL || "";
const ALERT_EVERY_MS = (Number(process.env.MONITOR_INTERVAL_MIN) || 10) * 60_000;
const WHERE = process.env.RAILWAY_PUBLIC_DOMAIN || process.env.MONITOR_NAME || "local";
let alertState: AlertState | null = null;
const alertTick = async () => {
  try {
    const h = await health();
    const now = Date.now();
    if (shouldAlert(alertState, h.status, now)) {
      const content = alertText(h.status, h.checks, WHERE);
      if (WEBHOOK) {
        const r = await fetch(WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content }) });
        if (!r.ok) say(`discord webhook: HTTP ${r.status}`);
      } else say(`[alert, no webhook] health ${h.status}`);
      alertState = { level: h.status, lastAlertAt: now };
    } else if (!alertState || alertState.level !== h.status) {
      alertState = { level: h.status, lastAlertAt: alertState?.lastAlertAt ?? null };
    }
  } catch (e) {
    say(`health read failed: ${e instanceof Error ? e.message : String(e)}`);
  }
};
void alertTick();
setInterval(() => void alertTick(), ALERT_EVERY_MS);

const port = Number(process.env.PORT) || 8787;
server.listen(port, () => say(`agent API on http://localhost:${port}/api (page origin ${process.env.DOCKET_PAGE_ORIGIN ?? "http://localhost:3000"})`));

const [caseId, minutes] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (caseId) {
  runStagedCase(caseId, Number(minutes ?? 10), false, say)
    .then((r) => say(`${caseId} finished: ${r.rulings.length} ruling(s), ${r.payouts.length} paid, ${r.checkpoints.length} checkpoint(s); API keeps serving`))
    .catch((e: unknown) => say(`${caseId} stopped: ${e instanceof Error ? e.message : String(e)}`));
}
