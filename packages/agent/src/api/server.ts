// The agent API (PRD §8.2; TEAM_PLAN B6). B serves it, packages/nextjs consumes it.
//   GET  /api/cases                     CaseSummary[]          (from the HCS log)
//   GET  /api/cases/:id                 CaseDetail             (from the HCS log)
//   POST /api/cases/:id/objections      { text, as } → { seq, txId }   rate-limited
//   GET  /api/replays                   Replay[]               (recorded incidents, ruled by verdict.ts's code)
//   GET  /api/verdict/live              mainnet USDC[hts] vs native USDC inputs (read-only)
//   GET  /api/check/:tokenId            TokenCheck             (any Hedera mainnet token, read-only)
//   GET  /api/health                    agent, mirror node, ENS, treasury and guest balances
// The 3-upheld-payout cap lives in the lifecycle, where money moves; the API only shows payoutsLeft.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { clientIp, cors, HttpError, readJson, sendJson } from "./http.js";
import { TOKEN_ID } from "./check.js";
import { ObjectionDesk, parseObjectionRequest } from "./objections.js";
import type { CaseStore } from "./store.js";

export interface ApiDeps {
  store: Pick<CaseStore, "list" | "get">;
  desk: ObjectionDesk;
  health: () => Promise<unknown>;
  liveVerdict: () => Promise<unknown>;
  replays: () => Promise<unknown[]>;
  /** Pre-trade check of any mainnet token (check.ts). Absent: the route 404s. */
  checkToken?: (tokenId: string) => Promise<unknown>;
  pageOrigin: string;
  trustProxy: boolean;
  log?: (line: string) => void;
}

const CASE_PATH = /^\/api\/cases\/(case-\d{4,8})$/;
const CHECK_PATH = /^\/api\/check\/([^/]{1,40})$/;
const OBJECTION_PATH = /^\/api\/cases\/(case-\d{4,8})\/objections$/;

/** Caches an expensive read (mainnet, health) for `ms`, sharing one in-flight call. */
export function cached<T>(fn: () => Promise<T>, ms: number, now: () => number = Date.now): () => Promise<T> {
  let hit: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (hit && now() - hit.at < ms) return hit.value;
    const value = fn();
    hit = { at: now(), value };
    value.catch(() => { hit = null; }); // never cache a failure
    return value;
  };
}

export function createApi(deps: ApiDeps): Server {
  const log = deps.log ?? (() => {});
  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    cors(req, res, deps.pageOrigin);
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = req.method ?? "GET";
    if (method === "OPTIONS") return void res.writeHead(204).end();

    if (method === "GET" && path === "/api/cases") return sendJson(res, 200, await deps.store.list());
    let m = CASE_PATH.exec(path);
    if (method === "GET" && m) {
      const c = await deps.store.get(m[1]!);
      if (!c) throw new HttpError(404, `no case ${m[1]}`);
      return sendJson(res, 200, c);
    }
    m = OBJECTION_PATH.exec(path);
    if (m) {
      if (method !== "POST") throw new HttpError(405, "POST only");
      const body = parseObjectionRequest(await readJson(req));
      const c = await deps.store.get(m[1]!);
      if (!c) throw new HttpError(404, `no case ${m[1]}`);
      const ip = clientIp(req, deps.trustProxy);
      const r = await deps.desk.object(c.id, c.status === "open" && Date.now() / 1000 < c.expiresAt, ip, body);
      log(`objection ${c.id} seq ${r.seq} as ${body.as} (${r.ensName})`);
      return sendJson(res, 201, { seq: r.seq, txId: r.txId });
    }
    if (method === "GET" && path === "/api/replays") return sendJson(res, 200, await deps.replays());
    m = CHECK_PATH.exec(path);
    if (method === "GET" && m && deps.checkToken) {
      const id = decodeURIComponent(m[1]!);
      if (!TOKEN_ID.test(id)) throw new HttpError(400, "token id must look like 0.0.456858");
      return sendJson(res, 200, await deps.checkToken(id));
    }
    if (method === "GET" && path === "/api/verdict/live") return sendJson(res, 200, await deps.liveVerdict());
    if (method === "GET" && (path === "/api/health" || path === "/health")) return sendJson(res, 200, await deps.health());
    // Railway's health check (railway.json healthcheckPath "/"): the process is up. Health details are at /api/health.
    if (method === "GET" && path === "/") return sendJson(res, 200, { service: "docket agent", api: "/api", testnet: true });
    throw new HttpError(404, "not found");
  };

  const server = createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      const status = e instanceof HttpError ? e.status : 500;
      // 5xx detail stays in our log; the caller gets a fixed message (no stack, no upstream text).
      if (status >= 500) log(`error ${req.method} ${req.url}: ${e instanceof Error ? e.message : String(e)}`);
      const retry = status === 429 && e instanceof Error ? /in (\d+) s/.exec(e.message)?.[1] : undefined;
      const headers: Record<string, string> = {};
      if (retry) headers["retry-after"] = retry;
      if (status === 413) headers.connection = "close"; // don't keep reading an oversized body
      if (!res.headersSent) sendJson(res, status, { error: status >= 500 && status !== 502 && status !== 503 ? "internal error" : (e as Error).message }, headers);
      else res.end();
    });
  });
  // Slow clients can't hold sockets open: headers within 10 s, the whole request within 15 s, at most 200 sockets.
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.maxConnections = 200;
  return server;
}
