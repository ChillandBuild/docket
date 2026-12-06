import { describe, expect, it } from "vitest";
import { callApi, discover, MAX_OUTPUT_CHARS, normalizeApiUrl, STAGED_NOTE, tools, type Fetch } from "../src/tools.js";

type Call = { url: string; method: string; body?: string };
function fake(status: number, body: string, headers: Record<string, string> = {}) {
  const calls: Call[] = [];
  const f: Fetch = async (url, init) => {
    calls.push({ url, method: init?.method ?? "GET", body: init?.body });
    return { ok: status < 400, status, headers: { get: (n) => headers[n.toLowerCase()] ?? null }, text: async () => body };
  };
  return { f, calls };
}
const API = "http://api.test";
const out = (r: { content: { text: string }[] }) => r.content[0]!.text;

describe("normalizeApiUrl", () => {
  it("defaults to localhost and strips a trailing slash and /api", () => {
    expect(normalizeApiUrl(undefined)).toBe("http://localhost:8787");
    expect(normalizeApiUrl(" ")).toBe("http://localhost:8787");
    expect(normalizeApiUrl("https://x.onrender.com/")).toBe("https://x.onrender.com");
    expect(normalizeApiUrl("https://x.onrender.com/api/")).toBe("https://x.onrender.com");
  });
  it("refuses garbage and non-http", () => {
    expect(() => normalizeApiUrl("not a url")).toThrow();
    expect(() => normalizeApiUrl("file:///etc/passwd")).toThrow(/http/);
  });
});

describe("read tools hit the right route", () => {
  it.each([
    ["liveVerdict", "/api/verdict/live"],
    ["listCases", "/api/cases"],
    ["replays", "/api/replays"],
    ["health", "/api/health"],
  ] as const)("%s → %s", async (name, path) => {
    const { f, calls } = fake(200, "[]");
    const r = await tools[name](API, f);
    expect(calls).toEqual([{ url: `${API}${path}`, method: "GET", body: undefined }]);
    expect(r.isError).toBeUndefined();
  });
  it("getCase checks the id before calling", async () => {
    const { f, calls } = fake(200, '{"id":"case-0004"}');
    expect(out(await tools.getCase(API, f, "case-0004"))).toContain('"id": "case-0004"');
    expect(calls[0]!.url).toBe(`${API}/api/cases/case-0004`);
    const bad = await tools.getCase(API, f, "../health");
    expect(bad.isError).toBe(true);
    expect(calls).toHaveLength(1);
  });
  it("case output carries the STAGED note; the mainnet verdict does not", async () => {
    const { f } = fake(200, "{}");
    expect(out(await tools.listCases(API, f))).toContain(STAGED_NOTE);
    expect(out(await tools.liveVerdict(API, f))).not.toContain(STAGED_NOTE);
  });
});

describe("checkToken", () => {
  it("calls /api/check/:id for a valid id, without the STAGED note (mainnet data)", async () => {
    const { f, calls } = fake(200, '{"verdict":"buy"}');
    const r = await tools.checkToken(API, f, " 0.0.456858 ");
    expect(calls[0]!.url).toBe(`${API}/api/check/0.0.456858`);
    expect(out(r)).not.toContain(STAGED_NOTE);
  });
  it("refuses a bad id without calling", async () => {
    const { f, calls } = fake(200, "{}");
    expect((await tools.checkToken(API, f, "USDC")).isError).toBe(true);
    expect((await tools.checkToken(API, f, "0.0.1/../../x")).isError).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("fileObjection", () => {
  it("posts {text, as: guest} to the case", async () => {
    const { f, calls } = fake(200, '{"seq":12,"txId":"0.0.1@1.2"}');
    const r = await tools.fileObjection(API, f, "case-0005", "  0.0.11726218 still holds USDX  ");
    expect(r.isError).toBeUndefined();
    expect(calls[0]).toEqual({ url: `${API}/api/cases/case-0005/objections`, method: "POST", body: '{"text":"0.0.11726218 still holds USDX","as":"guest"}' });
  });
  it("refuses empty, too long, or a bad case id without calling", async () => {
    const { f, calls } = fake(200, "{}");
    expect((await tools.fileObjection(API, f, "case-0005", "   ")).isError).toBe(true);
    expect((await tools.fileObjection(API, f, "case-0005", "x".repeat(501))).isError).toBe(true);
    expect((await tools.fileObjection(API, f, "case-5/../x", "hi")).isError).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("errors", () => {
  it("passes the API's message and retry-after on 429", async () => {
    const { f } = fake(429, '{"error":"too many objections from you; try again in 412 s"}', { "retry-after": "412" });
    const r = await tools.fileObjection(API, f, "case-0005", "hi");
    expect(r.isError).toBe(true);
    expect(out(r)).toBe("Docket API 429: too many objections from you; try again in 412 s (retry in 412 s)");
  });
  it("4xx non-JSON body is cut, not dumped", async () => {
    const { f } = fake(404, "x".repeat(1000));
    expect(out(await tools.getCase(API, f, "case-9999")).length).toBeLessThan(400);
  });
  it("network failure says how to fix it, without a stack", async () => {
    const f: Fetch = async () => { throw new TypeError("fetch failed"); };
    const r = await tools.health(API, f);
    expect(r.isError).toBe(true);
    expect(out(r)).toContain("DOCKET_API_URL");
    expect(out(r)).not.toMatch(/fetch failed|\n\s+at /);
  });
  it("long output is cut", async () => {
    const { f } = fake(200, JSON.stringify("y".repeat(MAX_OUTPUT_CHARS * 2)));
    expect(out(await callApi(API, f, "/api/cases", undefined, false)).length).toBeLessThan(MAX_OUTPUT_CHARS + 100);
  });
});

describe("discover", () => {
  it("lists only the records that are set", async () => {
    const r = await discover("docket.eth", async (k) => (k === "agent-endpoint[mcp]" ? "https://mcp.example" : null));
    expect(out(r)).toContain("agent-endpoint[mcp]: https://mcp.example");
    expect(out(r)).not.toContain("agent-context:");
  });
  it("says none are set, and survives a failing read", async () => {
    const r = await discover("docket.eth", async () => { throw new Error("rpc down"); });
    expect(out(r)).toContain("lists none");
  });
});
