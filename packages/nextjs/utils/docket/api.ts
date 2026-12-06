// The agent API client. Every response is untrusted data: it is shown as text, and links pass safeHref().
import { API_URL } from "./config";
import type { CaseDetail, CaseSummary, Health, LiveVerdict, ObjectAs, ObjectionPosted, Replay, TokenCheck } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number, // 0: the API could not be reached at all
    message: string,
    readonly retryAfter: number | null = null, // seconds, from a 429
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit, timeoutMs = 6_000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(`${API_URL}${path}`, { ...init, signal: ctrl.signal, cache: "no-store" });
  } catch {
    throw new ApiError(0, "The Docket agent can't be reached right now.");
  } finally {
    clearTimeout(timer);
  }
  const body = (await r.json().catch(() => null)) as { error?: unknown } | null;
  if (!r.ok) {
    const msg = typeof body?.error === "string" ? body.error : `The agent answered ${r.status}.`;
    // The Retry-After header (exposed by the API's CORS), else the "try again in N s" the API writes in its message.
    const header = Number(r.headers.get("retry-after"));
    const inText = Number(/try again in (\d+) s/.exec(msg)?.[1]);
    const retry = header > 0 ? header : inText > 0 ? inText : null;
    throw new ApiError(r.status, msg, r.status === 429 ? retry : null);
  }
  return body as T;
}

const CASE_ID = /^case-\d{4,8}$/;
export const TOKEN_ID = /^0\.0\.\d{1,10}$/;

export const docketApi = {
  cases: () => call<CaseSummary[]>("/api/cases"),
  case: (id: string) => {
    if (!CASE_ID.test(id)) return Promise.reject(new ApiError(404, `${id} is not a case id`));
    return call<CaseDetail>(`/api/cases/${id}`);
  },
  liveVerdict: () => call<LiveVerdict>("/api/verdict/live"),
  replays: () => call<Replay[]>("/api/replays"),
  check: (tokenId: string) => {
    if (!TOKEN_ID.test(tokenId)) return Promise.reject(new ApiError(400, "A Hedera token id looks like 0.0.456858."));
    return call<TokenCheck>(`/api/check/${tokenId}`, undefined, 15_000);
  },
  health: () => call<Health>("/api/health"),
  object: (id: string, text: string, as: ObjectAs) =>
    call<ObjectionPosted>(
      `/api/cases/${id}/objections`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, as }) },
      20_000, // longer than the API's own 15 s, so we don't give up on a post that may still land
    ),
};

/** Only links to the explorers we use are ever rendered as links; anything else is shown as plain text. */
export function safeHref(url: string | undefined | null): string | null {
  if (!url) return null;
  return /^https:\/\/(hashscan\.io\/(testnet|mainnet)|sepolia\.etherscan\.io)\/[\w./@%:?=&-]*$/.test(url) ? url : null;
}

/**
 * Replay sources are public news and docs pages we read, not explorers. Only https links to these exact hosts become
 * links; anything else is shown as plain text.
 */
const SOURCE_HOSTS = [
  "www.theblock.co",
  "cointelegraph.com",
  "coinmarketcap.com",
  "crypto.news",
  "docs.resolv.xyz",
  "mainnet-public.mirrornode.hedera.com",
  "hashscan.io",
];
export function safeSourceHref(url: string | undefined | null): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const ok = u.protocol === "https:" && u.port === "" && !u.username && !u.password && SOURCE_HOSTS.includes(u.hostname);
  return ok && !/[\s<>"'`]/.test(url) ? u.href : null;
}

export const hashscanTx = (txId: string) => (/^0\.0\.\d+@\d+\.\d+$/.test(txId) ? `https://hashscan.io/testnet/transaction/${txId}` : null);
export const hashscanAccount = (id: string) => (/^0\.0\.\d+$/.test(id) ? `https://hashscan.io/testnet/account/${id}` : null);
