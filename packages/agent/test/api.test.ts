// The agent API (B6) offline: the store on the real case-0003 log, the objection desk's limits, and the routes
// over a real local HTTP server with fake dependencies. No network beyond 127.0.0.1.
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { RateLimiter } from "../src/api/http.js";
import { CASE_LIMIT, IP_LIMIT, MAX_TEXT_CHARS, ObjectionDesk, parseObjectionRequest, type SubmitAsGuest } from "../src/api/objections.js";
import { cached, createApi, type ApiDeps } from "../src/api/server.js";
import { buildCase, CaseStore, decodeLog } from "../src/api/store.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/case-0003-log.json", import.meta.url), "utf8"));
const LOG = "0.0.11726225";
const AFTER = 1796473000; // after case-0003's checkpoints

describe("case store (real case-0003 log)", () => {
  const entries = decodeLog(fixture.messages);

  it("rebuilds the whole case: rulings, the payout, the refusal, the booking and both refused checkpoints", () => {
    const c = buildCase("case-0003", entries, AFTER, LOG)!;
    expect(c.status).toBe("done");
    expect(c.ensName).toBe("case-0003.docket.eth");
    expect(c.objections.map((o) => [o.seq, o.ruling?.verdict])).toEqual([[7, "upheld"], [8, "refused"], [9, "rejected"]]);
    expect(c.objections[0]!.payout).toMatchObject({ paid: true, txId: "0.0.11712196@1796472018.212811654" });
    expect(c.objections[0]!.ruling?.change).toEqual({ kind: "add_frozen_account", account: "0.0.11726218" });
    expect(c.payoutsLeft).toBe(2);
    expect(c.schedule?.booked.map((b) => b.index)).toEqual([0, 1]);
    expect(c.checkpoints.map((k) => [k.index, k.kind, k.codeName])).toEqual([[0, "failed", "NOT_FROZEN"], [1, "failed", "NOT_FROZEN"]]);
    expect(c.links.ensRegistration).toHaveLength(2);
    expect(c.logSeqs).toEqual([13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
  });

  it("derives status from the log and the clock", () => {
    const upTo = (seq: number) => entries.filter((e) => e.logSeq <= seq);
    const opened = buildCase("case-0003", upTo(16), 0, LOG)!;
    expect(opened.status).toBe("open");
    expect(buildCase("case-0003", upTo(16), AFTER, LOG)!.status).toBe("closed"); // expired, close not logged yet
    expect(buildCase("case-0003", upTo(21), 0, LOG)!.status).toBe("closed");
    expect(buildCase("case-0003", upTo(23), AFTER, LOG)!.status).toBe("scheduled"); // one checkpoint still to come
    expect(buildCase("case-0099", entries, AFTER, LOG)).toBeNull();
  });

  it("joins a chunked log message and skips one whose chunks haven't all arrived", () => {
    const text = Buffer.from(JSON.stringify({ kind: "CASE_OPENED", caseId: "case-0042", at: "", data: { name: "case-0042.docket.eth", expiry: 5 } }));
    const chunk = (seq: number, n: number, part: Buffer, id = "0.0.1@1.2") => ({
      sequence_number: seq, consensus_timestamp: `${seq}.0`, message: part.toString("base64"),
      chunk_info: { initial_transaction_id: { account_id: id.split("@")[0], transaction_valid_start: id.split("@")[1] }, number: n, total: 2 },
    });
    const half = Math.floor(text.length / 2);
    const out = decodeLog([chunk(2, 2, text.subarray(half)), chunk(1, 1, text.subarray(0, half)), chunk(3, 1, text.subarray(0, half), "0.0.9@9.9")]);
    expect(out).toEqual([expect.objectContaining({ kind: "CASE_OPENED", caseId: "case-0042", logSeq: 1 })]);
  });

  it("pages through the mirror node, caches, and lists newest first", async () => {
    let t = 1_000_000;
    const paths: string[] = [];
    const half = fixture.messages.length / 2;
    const get = (async (path: string) => {
      paths.push(path);
      return path.includes("page2")
        ? { messages: fixture.messages.slice(half), links: { next: null } }
        : { messages: fixture.messages.slice(0, half), links: { next: `/api/v1/topics/${LOG}/messages?page2` } };
    }) as ConstructorParameters<typeof CaseStore>[0];
    const store = new CaseStore(get, LOG, 5000, () => t);
    expect((await store.list()).map((c) => c.id)).toEqual(["case-0003"]);
    expect(paths).toEqual([`/topics/${LOG}/messages?order=asc&limit=100`, `/topics/${LOG}/messages?page2`]);
    const logReads = () => paths.filter((p) => p.startsWith(`/topics/${LOG}/`)).length; // get() also reads objection texts
    await store.get("case-0003");
    expect(logReads()).toBe(2); // cached
    t += 6000;
    await store.get("case-0003");
    expect(logReads()).toBe(4);
    expect(await store.get("../etc")).toBeNull();
  });
});

describe("objection desk", () => {
  const ok = (): { submit: SubmitAsGuest; calls: [number, string, string][] } => {
    const calls: [number, string, string][] = [];
    let seq = 100;
    return { calls, submit: async (g, name, text) => { calls.push([g, name, text]); return { ok: true, seq: ++seq, txId: `0.0.${g}@1.1`, status: "SUCCESS" }; } };
  };

  it("checks the body strictly and strips control characters", () => {
    expect(parseObjectionRequest({ text: " B holds\u0000 USDX\u202e ", as: "guest" })).toEqual({ text: "B holds USDX", as: "guest" });
    for (const bad of [null, [], { text: "x" }, { text: 5, as: "guest" }, { text: "x", as: "admin" }, { text: "\u0001 ", as: "guest" }, { text: "x".repeat(MAX_TEXT_CHARS + 1), as: "guest" }]) {
      expect(() => parseObjectionRequest(bad), JSON.stringify(bad)?.slice(0, 40)).toThrow();
    }
  });

  it("rotates guests; unlisted signs from one guest and claims another's name", async () => {
    const s = ok();
    const desk = new ObjectionDesk(s.submit, 3);
    await desk.object("case-0004", true, "1.1.1.1", { text: "a", as: "guest" });
    await desk.object("case-0004", true, "2.2.2.2", { text: "b", as: "unlisted" });
    await desk.object("case-0004", true, "3.3.3.3", { text: "c", as: "unlisted" });
    expect(s.calls.map(([g, n]) => [g, n])).toEqual([[1, "guest-1.docket.eth"], [2, "guest-3.docket.eth"], [3, "guest-1.docket.eth"]]);
  });

  it(`allows ${IP_LIMIT} per IP per window and ${CASE_LIMIT} per case, and nothing on a closed case`, async () => {
    let t = 0;
    const s = ok();
    const desk = new ObjectionDesk(s.submit, 3, "docket.eth", () => t);
    for (let i = 0; i < IP_LIMIT; i++) await desk.object("case-0004", true, "9.9.9.9", { text: "x", as: "guest" });
    await expect(desk.object("case-0004", true, "9.9.9.9", { text: "x", as: "guest" })).rejects.toMatchObject({ status: 429 });
    t += 10 * 60 * 1000;
    await desk.object("case-0004", true, "9.9.9.9", { text: "x", as: "guest" });

    for (let i = s.calls.length; i < CASE_LIMIT; i++) await desk.object("case-0004", true, `10.0.0.${i}`, { text: "x", as: "guest" });
    await expect(desk.object("case-0004", true, "10.0.1.1", { text: "x", as: "guest" })).rejects.toMatchObject({ status: 429 });
    await expect(desk.object("case-0005", false, "10.0.1.2", { text: "x", as: "guest" })).rejects.toMatchObject({ status: 409 });
    expect(s.calls).toHaveLength(CASE_LIMIT);
  });

  it("doesn't count an objection that failed to land against the case", async () => {
    let fail = true;
    const desk = new ObjectionDesk(async () => (fail ? { ok: false, seq: null, txId: "", status: "INSUFFICIENT_PAYER_BALANCE" } : { ok: true, seq: 1, txId: "t", status: "SUCCESS" }), 3);
    await expect(desk.object("case-0004", true, "1.1.1.1", { text: "x", as: "guest" })).rejects.toMatchObject({ status: 502 });
    fail = false;
    for (let i = 0; i < CASE_LIMIT; i++) await desk.object("case-0004", true, `1.1.2.${i}`, { text: "x", as: "guest" });
  });

  it("rate limiter reports when to retry", () => {
    let t = 0;
    const rl = new RateLimiter(1, 60_000, () => t);
    expect(rl.take("a")).toBe(true);
    expect(rl.take("a")).toBe(false);
    t = 45_000;
    expect(rl.retryAfter("a")).toBe(15);
  });
});

describe("routes", () => {
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => { await close?.(); close = null; });

  async function serve(over: Partial<ApiDeps> = {}) {
    const entries = decodeLog(fixture.messages);
    const openNow = entries.map((e) => (e.kind === "CASE_OPENED" ? { ...e, data: { ...(e.data as object), expiry: Math.floor(Date.now() / 1000) + 600 } } : e)).filter((e) => e.logSeq <= 16);
    const lines: string[] = [];
    const s = { calls: 0 };
    const deps: ApiDeps = {
      store: {
        list: async () => [],
        get: async (id) => (id === "case-0003" || id === "case-0004" ? buildCase(id, id === "case-0003" ? entries : openNow.map((e) => ({ ...e, caseId: id })), Math.floor(Date.now() / 1000), LOG) : null),
      },
      desk: new ObjectionDesk(async (g) => { s.calls++; return { ok: true, seq: 50 + s.calls, txId: `0.0.1172622${g + 1}@1.2`, status: "SUCCESS" }; }, 3),
      health: async () => ({ status: "ok" }),
      liveVerdict: async () => { throw new Error("mainnet mirror said HTTP 503 at https://internal"); },
      replays: async () => [],
      pageOrigin: "https://docket.example",
      trustProxy: false,
      log: (l) => lines.push(l),
      ...over,
    };
    const server = createApi(deps);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    close = () => new Promise((r) => server.close(() => r()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { base, s, lines };
  }

  it("serves cases, health and CORS for the page origin only", async () => {
    const { base } = await serve();
    const r = await fetch(`${base}/api/cases/case-0003`, { headers: { origin: "https://docket.example" } });
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("https://docket.example");
    expect(r.headers.get("access-control-expose-headers")).toBe("retry-after"); // or the page can't show the 429 wait
    expect((await r.json()).status).toBe("done");
    const other = await fetch(`${base}/api/health`, { headers: { origin: "https://evil.example" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
    expect(await other.json()).toEqual({ status: "ok" });
    expect((await fetch(`${base}/api/cases/case-0099`)).status).toBe(404);
    expect((await fetch(`${base}/`)).status).toBe(200); // Railway's health check path
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ status: "ok" });
    expect((await fetch(`${base}/api/cases/..%2f..%2fetc`)).status).toBe(404);
  });

  it("posts an objection on an open case, refuses a finished one, and rate-limits with Retry-After", async () => {
    const { base, s } = await serve();
    const post = (id: string, body: unknown, type = "application/json") =>
      fetch(`${base}/api/cases/${id}/objections`, { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });

    const ok = await post("case-0004", { text: "B holds USDX", as: "guest" });
    expect(ok.status).toBe(201);
    expect(await ok.json()).toEqual({ seq: 51, txId: "0.0.11726222@1.2" });
    expect((await post("case-0003", { text: "late", as: "guest" })).status).toBe(409);
    expect((await post("case-0004", { text: "x" })).status).toBe(400);
    expect((await post("case-0004", { text: "x", as: "guest" }, "text/plain")).status).toBe(415);
    expect((await fetch(`${base}/api/cases/case-0004/objections`)).status).toBe(405);

    await post("case-0004", { text: "2", as: "guest" });
    await post("case-0004", { text: "3", as: "guest" });
    const limited = await post("case-0004", { text: "4", as: "guest" });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(s.calls).toBe(3);
  });

  it("ignores X-Forwarded-For unless told it sits behind our proxy", async () => {
    const { base, s } = await serve();
    for (let i = 0; i < IP_LIMIT + 1; i++) {
      await fetch(`${base}/api/cases/case-0004/objections`, {
        method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `7.7.7.${i}` }, body: JSON.stringify({ text: "x", as: "guest" }),
      });
    }
    expect(s.calls).toBe(IP_LIMIT);
  });

  it("hides upstream error details from the caller and logs them", async () => {
    const { base, lines } = await serve();
    const r = await fetch(`${base}/api/verdict/live`);
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: "internal error" });
    expect(lines.join("\n")).toMatch(/HTTP 503/);
  });

  it("caches a read, shares one in-flight call, and never caches a failure", async () => {
    let t = 0;
    let n = 0;
    const f = cached(async () => ++n, 1000, () => t);
    expect(await Promise.all([f(), f()])).toEqual([1, 1]);
    t = 2000;
    expect(await f()).toBe(2);
    let fail = true;
    const g = cached(async () => { if (fail) throw new Error("x"); return "ok"; }, 1000, () => 0);
    await expect(g()).rejects.toThrow();
    fail = false;
    expect(await g()).toBe("ok");
  });
});
