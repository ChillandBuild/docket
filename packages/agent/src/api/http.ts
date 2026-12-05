// Small HTTP helpers for the agent API (PRD §8.2), on node:http so the API adds no dependency.
import type { IncomingMessage, ServerResponse } from "node:http";
import { isIP } from "node:net";

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(text);
}

/** CORS for the demo page only: the one origin in DOCKET_PAGE_ORIGIN (default the local Next.js dev server). */
export function cors(req: IncomingMessage, res: ServerResponse, allowedOrigin: string): void {
  if (req.headers.origin === allowedOrigin) {
    res.setHeader("access-control-allow-origin", allowedOrigin);
    res.setHeader("vary", "origin");
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type");
    // Browsers hide response headers from cross-origin pages unless listed here; the page needs the 429 wait.
    res.setHeader("access-control-expose-headers", "retry-after");
  }
}

/** Read a JSON body of at most `maxBytes`; anything else is a 400/413, never a crash. */
export async function readJson(req: IncomingMessage, maxBytes = 4096): Promise<unknown> {
  if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) throw new HttpError(415, "send application/json");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) {
      req.resume(); // stop buffering; the server answers 413 and closes the connection
      throw new HttpError(413, `body over ${maxBytes} bytes`);
    }
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "body is not JSON");
  }
}

/**
 * One rate-limit key per client: IPv4-mapped IPv6 becomes plain IPv4, and IPv6 is cut to its /64 (one
 * home or server usually owns a whole /64, so per-address limits are free to walk around). Not an IP → null.
 */
export function ipKey(raw: string): string | null {
  const ip = raw.trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, "");
  const v = isIP(ip);
  if (v === 4) return ip;
  if (v !== 6) return null;
  const [head = "", tail = ""] = ip.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...h, ...Array(8 - h.length - t.length).fill("0"), ...t] : h;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * The caller's rate-limit key. Behind our own proxy (trustProxy), the proxy APPENDS the address it saw to
 * X-Forwarded-For, so only the LAST entry is trustworthy; anything to its left is whatever the client sent.
 */
export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1) ?? "";
    const key = ipKey(fwd);
    if (key) return key;
  }
  return ipKey(req.socket.remoteAddress ?? "") ?? "unknown";
}

/** Sliding-window limiter: at most `max` hits per key in any `windowMs`. In memory, per process. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly max: number, private readonly windowMs: number, private readonly now: () => number = Date.now) {}

  /** Records a hit and returns true if allowed; returns false (recording nothing) when over the limit. */
  take(key: string): boolean {
    const t = this.now();
    this.prune(t);
    const recent = (this.hits.get(key) ?? []).filter((h) => t - h < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(key, recent);
    return true;
  }

  /** Gives back the most recent hit for `key` (an attempt that cost nothing, e.g. the case was full). */
  refund(key: string): void {
    const recent = this.hits.get(key);
    recent?.pop();
    if (recent && recent.length === 0) this.hits.delete(key);
  }

  /** Drops keys with no hit inside the window, so the map can't grow without bound. */
  private prune(t: number): void {
    for (const [k, hits] of this.hits) if (!hits.some((h) => t - h < this.windowMs)) this.hits.delete(k);
  }

  get size(): number {
    return this.hits.size;
  }

  /** Seconds until `key` may try again (0 if it may now). */
  retryAfter(key: string): number {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((h) => t - h < this.windowMs);
    if (recent.length < this.max) return 0;
    return Math.ceil((recent[0]! + this.windowMs - t) / 1000);
  }
}
