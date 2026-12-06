// The Docket MCP tools as plain functions over the agent API, so they are unit-tested with a fake fetch.
// No keys and no chain writes here: every write goes through the agent API, which signs with a STAGED guest
// account and enforces its own limits (packages/agent/src/api/objections.ts). ENS discovery is a read.

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; text(): Promise<string> }>;

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

/** Tool output cap: a case with many objections stays readable and well under client limits. */
export const MAX_OUTPUT_CHARS = 20_000;
export const TIMEOUT_MS = 15_000;
/** Same limit the API enforces (objections.ts MAX_TEXT_CHARS); checked here so the caller gets a clear message. */
export const MAX_OBJECTION_CHARS = 500;
const CASE_ID = /^case-\d{4,8}$/;
const TOKEN_ID = /^0\.0\.\d{1,10}$/;

export const STAGED_NOTE =
  "Note: Docket runs on Hedera testnet and Sepolia. The USDX crisis, its token, pool, attackers, objector bots and guest accounts are STAGED by the Docket team; the contract checks, schedules, swaps, fees, payouts and the HCS log are real testnet transactions.";

const text = (t: string, isError = false): ToolResult => ({ content: [{ type: "text", text: t }], ...(isError ? { isError } : {}) });

/** Bare host, no trailing slash, no /api (the code appends /api/...; same rule as the page). */
export function normalizeApiUrl(raw: string | undefined): string {
  const u = (raw ?? "").trim() || "http://localhost:8787";
  const parsed = new URL(u); // throws on garbage: fail at start, not on the first call
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(`DOCKET_API_URL must be http(s): ${u}`);
  return u.replace(/\/+$/, "").replace(/\/api$/, "");
}

function clip(s: string): string {
  return s.length > MAX_OUTPUT_CHARS ? `${s.slice(0, MAX_OUTPUT_CHARS)}\n… (cut at ${MAX_OUTPUT_CHARS} chars)` : s;
}

/** Calls the API and turns any outcome into a tool result. Errors carry the API's own message, never a stack. */
export async function callApi(apiUrl: string, fetchFn: Fetch, path: string, init?: { method: "POST"; body: unknown }, note = true): Promise<ToolResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetchFn(`${apiUrl}${path}`, {
      method: init?.method ?? "GET",
      headers: init ? { "content-type": "application/json" } : {},
      ...(init ? { body: JSON.stringify(init.body) } : {}),
      signal: ctrl.signal,
    });
    const body = await r.text();
    if (!r.ok) {
      let msg = body.slice(0, 300);
      try { const j = JSON.parse(body) as { error?: unknown }; if (typeof j.error === "string") msg = j.error; } catch { /* not JSON */ }
      const retry = r.status === 429 ? r.headers.get("retry-after") : null;
      return text(`Docket API ${r.status}: ${msg}${retry ? ` (retry in ${retry} s)` : ""}`, true);
    }
    let pretty = body;
    try { pretty = JSON.stringify(JSON.parse(body), null, 1); } catch { /* keep as is */ }
    return text(clip(note ? `${pretty}\n\n${STAGED_NOTE}` : pretty));
  } catch (e) {
    const why = e instanceof Error && e.name === "AbortError" ? `no answer in ${TIMEOUT_MS / 1000} s` : "could not reach it";
    return text(`Docket API at ${apiUrl}: ${why}. Is the agent running (npm run agent -w @docket/agent) and DOCKET_API_URL right?`, true);
  } finally {
    clearTimeout(timer);
  }
}

export const tools = {
  liveVerdict: (api: string, f: Fetch) => callApi(api, f, "/api/verdict/live", undefined, false),
  listCases: (api: string, f: Fetch) => callApi(api, f, "/api/cases"),
  getCase: (api: string, f: Fetch, id: string) =>
    CASE_ID.test(id) ? callApi(api, f, `/api/cases/${id}`) : Promise.resolve(text(`case id must look like case-0004, got ${JSON.stringify(id)}`, true)),
  checkToken: (api: string, f: Fetch, tokenId: string) =>
    TOKEN_ID.test(tokenId.trim())
      ? callApi(api, f, `/api/check/${tokenId.trim()}`, undefined, false)
      : Promise.resolve(text(`token id must look like 0.0.456858, got ${JSON.stringify(tokenId)}`, true)),
  replays: (api: string, f: Fetch) => callApi(api, f, "/api/replays", undefined, false),
  health: (api: string, f: Fetch) => callApi(api, f, "/api/health"),
  fileObjection: (api: string, f: Fetch, caseId: string, objection: string) => {
    if (!CASE_ID.test(caseId)) return Promise.resolve(text(`case id must look like case-0004, got ${JSON.stringify(caseId)}`, true));
    const t = objection.trim();
    if (!t) return Promise.resolve(text("objection text is empty", true));
    if (t.length > MAX_OBJECTION_CHARS) return Promise.resolve(text(`objection is ${t.length} chars; the limit is ${MAX_OBJECTION_CHARS}`, true));
    return callApi(api, f, `/api/cases/${caseId}/objections`, { method: "POST", body: { text: t, as: "guest" } });
  },
};

/** ENSIP-26 keys Docket publishes (or will) on docket.eth, read through the Universal Resolver. */
export const DISCOVERY_KEYS = ["agent-context", "agent-endpoint[mcp]", "agent-endpoint[web]", "url", "description"] as const;

export async function discover(name: string, getText: (key: string) => Promise<string | null>): Promise<ToolResult> {
  const values = await Promise.all(DISCOVERY_KEYS.map((k) => getText(k).catch(() => null)));
  const found = DISCOVERY_KEYS.map((k, i) => [k, values[i]] as const).filter(([, v]) => v != null && v !== "");
  if (!found.length) return text(`${name} on Sepolia lists none of ${DISCOVERY_KEYS.join(", ")} yet (read live through the Universal Resolver).`);
  return text([`${name} on Sepolia (read live through the Universal Resolver):`, ...found.map(([k, v]) => `- ${k}: ${v}`)].join("\n"));
}
