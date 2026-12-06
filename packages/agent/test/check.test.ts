// Pre-trade check of any mainnet token (check.ts), and its route. Offline: fake audits, markets and deps.
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { ruleTokenCheck, TOKEN_ID } from "../src/api/check.js";
import { createApi, type ApiDeps } from "../src/api/server.js";
import { HttpError } from "../src/api/http.js";
import type { MarketPrice } from "../src/hedera/market.js";
import type { TokenAudit } from "../src/shared/types.js";

const audit = (over: Partial<TokenAudit> = {}): TokenAudit => ({
  tokenId: "0.0.456858", evmAddress: "0x", name: "USD Coin", symbol: "USDC",
  keys: { admin: "present", kyc: "absent", freeze: "present", wipe: "present", supply: "present", fee_schedule: "absent", pause: "present", metadata: "absent" },
  totalSupply: "1000", paused: false, network: "mainnet", readAt: "t", ...over,
});
const market = (over: Partial<MarketPrice> = {}): MarketPrice => ({
  tokenId: "0.0.456858", network: "mainnet", priceUsd: 0.998, priceHbar: 5, hbarUsd: 0.2, pair: "0x1",
  reserveToken: "1", reserveHbar: "1", liquidityUsd: 380_000, source: "saucerswap-v1", readAt: "2026-12-06T10:00:00Z", ...over,
});

describe("ruleTokenCheck", () => {
  it("buys a token at peg in a deep pool, and lists what the issuer can still do", () => {
    const r = ruleTokenCheck(audit(), market());
    expect(r.verdict).toBe("buy");
    expect(r.reasons).toEqual([]);
    expect(r.issuerPowers).toEqual(expect.arrayContaining(["can mint or burn supply", "can freeze holders", "can wipe holders' balances"]));
    expect(r.token.hashscan).toBe("https://hashscan.io/mainnet/token/0.0.456858");
    expect(r.rule).toBe("code");
  });
  it("refuses off peg and a shallow pool, with both reasons", () => {
    const r = ruleTokenCheck(audit({ tokenId: "0.0.1055459" }), market({ priceUsd: 0.45, liquidityUsd: 346 }));
    expect(r.verdict).toBe("refuse");
    expect(r.reasons).toEqual(["trades at $0.450, 55% off $1", "pool holds only $346 (under $10,000)"]);
  });
  it("refuses a token with no pool, saying so", () => {
    const r = ruleTokenCheck(audit(), market({ priceUsd: null, liquidityUsd: 0, pair: null, reason: "no SaucerSwap V1 HBAR pool" }));
    expect(r.verdict).toBe("refuse");
    expect(r.reasons[0]).toBe("no SaucerSwap V1 HBAR pool");
  });
  it("refuses a paused token even at peg", () => {
    const r = ruleTokenCheck(audit({ paused: true }), market());
    expect(r.verdict).toBe("refuse");
    expect(r.reasons).toEqual(["transfers are paused by the issuer"]);
  });
  it("token ids", () => {
    expect(TOKEN_ID.test("0.0.456858")).toBe(true);
    for (const bad of ["0.0.", "1.0.5", "0.0.12345678901", "0.0.5/../x", "USDC"]) expect(TOKEN_ID.test(bad)).toBe(false);
  });
});

describe("GET /api/check/:tokenId", () => {
  let close: (() => void) | null = null;
  afterEach(() => { close?.(); close = null; });
  const serve = async (checkToken?: ApiDeps["checkToken"]) => {
    const server = createApi({
      store: { list: async () => [], get: async () => null },
      desk: {} as ApiDeps["desk"],
      health: async () => ({}),
      liveVerdict: async () => ({}),
      replays: async () => [],
      checkToken,
      pageOrigin: "http://localhost:3000",
      trustProxy: false,
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    close = () => server.close();
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  it("returns the check for a valid id", async () => {
    const seen: string[] = [];
    const base = await serve(async (id) => { seen.push(id); return { verdict: "buy" }; });
    const r = await fetch(`${base}/api/check/0.0.456858`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ verdict: "buy" });
    expect(seen).toEqual(["0.0.456858"]);
  });
  it("400 on a bad id, without calling the check", async () => {
    let called = false;
    const base = await serve(async () => { called = true; return {}; });
    const r = await fetch(`${base}/api/check/USDC`);
    expect(r.status).toBe(400);
    expect(called).toBe(false);
  });
  it("passes a 404 for an unknown token", async () => {
    const base = await serve(async (id) => { throw new HttpError(404, `no token ${id} on Hedera mainnet`); });
    const r = await fetch(`${base}/api/check/0.0.999999999`);
    expect(r.status).toBe(404);
    expect((await r.json()).error).toBe("no token 0.0.999999999 on Hedera mainnet");
  });
  it("404 when no checker is wired", async () => {
    const base = await serve();
    expect((await fetch(`${base}/api/check/0.0.456858`)).status).toBe(404);
  });
});
