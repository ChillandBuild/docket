// The live verdict's code rule and the objection text the case page shows. Offline.
import { describe, expect, it } from "vitest";
import type { LiveVerdictInputs, MarketPrice } from "../src/hedera/market.js";
import { CaseStore, objectionText } from "../src/api/store.js";
import { MIN_LIQUIDITY_USD, ruleLiveVerdict } from "../src/api/verdict.js";
import type { TokenAudit } from "../src/shared/types.js";
import { readFileSync } from "node:fs";

const audit = (tokenId: string, symbol: string): TokenAudit => ({
  tokenId, evmAddress: "0x0", name: "USD Coin", symbol, totalSupply: "1", paused: false, network: "mainnet", readAt: "t",
  keys: { admin: "present", kyc: "absent", freeze: "present", wipe: "present", supply: "present", fee_schedule: "absent", pause: "present", metadata: "absent" },
});
const market = (tokenId: string, priceUsd: number | null, liquidityUsd: number): MarketPrice => ({
  tokenId, network: "mainnet", priceUsd, priceHbar: null, hbarUsd: 0.05, pair: null, reserveToken: "0", reserveHbar: "0", liquidityUsd, source: "saucerswap-v1", readAt: "t",
});
const inputs = (hts: [number | null, number], native: [number | null, number]): LiveVerdictInputs => ({
  usdcHts: { audit: audit("0.0.1055459", "USDC[hts]"), market: market("0.0.1055459", ...hts) },
  usdcNative: { audit: audit("0.0.456858", "USDC"), market: market("0.0.456858", ...native) },
  mirror: "m", readAt: "t",
});

describe("live verdict code rule", () => {
  it("the demo case: the price rule buys the cheap twin, Docket refuses it and buys the one at peg", () => {
    const v = ruleLiveVerdict(inputs([0.41, 50_000], [0.999, 2_000_000]));
    expect(v.priceRuleBuys).toBe("0.0.1055459");
    expect(v.docketBuys).toBe("0.0.456858");
    expect(v.refused).toEqual([{ tokenId: "0.0.1055459", reasons: ["trades at $0.410, 59% off $1", 'shares the name "USD Coin" with 0.0.456858'] }]);
    expect(v.summary).toMatch(/Docket refuses it and buys 0\.0\.456858/);
    expect(v.tokens[0]!.issuerKeys).toEqual(["admin", "freeze", "wipe", "supply", "pause"]);
  });

  it("buys nothing when neither is at peg in a deep pool", () => {
    const v = ruleLiveVerdict(inputs([0.5, 50_000], [1.0, MIN_LIQUIDITY_USD - 1]));
    expect(v.docketBuys).toBeNull();
    expect(v.refused.map((r) => r.reasons[0])).toEqual(["trades at $0.500, 50% off $1", `pool holds only $9,999 (under $10,000)`]);
    expect(v.summary).toMatch(/buys nothing/);
  });

  it("with no pool price, says so and never picks it", () => {
    const v = ruleLiveVerdict(inputs([null, 0], [1.001, 2_000_000]));
    expect(v.priceRuleBuys).toBe("0.0.456858");
    expect(v.docketBuys).toBe("0.0.456858");
    expect(v.refused[0]!.reasons).toContain("no live pool price");
  });
});

describe("objection text", () => {
  const b64 = (s: string) => Buffer.from(s).toString("base64");
  it("takes the JSON body's text, else the raw message, stripped and capped", () => {
    expect(objectionText(b64(JSON.stringify({ ensName: "x", text: " B holds‮ USDX " })))).toBe("B holds USDX");
    expect(objectionText(b64("plain words"))).toBe("plain words");
    const long = objectionText(b64(JSON.stringify({ text: "y".repeat(900) })));
    expect([...long]).toHaveLength(500);
    expect(long.endsWith("…")).toBe(true);
  });

  it("the store fills each objection's text from the objection topic once, and leaves null on a failed read", async () => {
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/case-0003-log.json", import.meta.url), "utf8"));
    const paths: string[] = [];
    let failTexts = false;
    const get = (async (path: string) => {
      paths.push(path);
      if (path.startsWith("/topics/0.0.11726225")) return { messages: fixture.messages, links: { next: null } };
      if (failTexts) throw new Error("mirror down");
      return { messages: [7, 8, 9].map((n) => ({ sequence_number: n, message: b64(JSON.stringify({ text: `objection ${n}` })) })) };
    }) as ConstructorParameters<typeof CaseStore>[0];
    const store = new CaseStore(get, "0.0.11726225", 0);
    const c = (await store.get("case-0003"))!;
    expect(c.objections.map((o) => o.text)).toEqual(["objection 7", "objection 8", "objection 9"]);
    expect(paths.filter((p) => p.startsWith("/topics/0.0.11725822"))).toEqual(["/topics/0.0.11725822/messages?sequencenumber=gte:7&sequencenumber=lte:9&limit=100"]);
    await store.get("case-0003");
    expect(paths.filter((p) => p.startsWith("/topics/0.0.11725822"))).toHaveLength(1); // kept, not re-read
    failTexts = true;
    const fresh = new CaseStore(get, "0.0.11726225", 0);
    expect((await fresh.get("case-0003"))!.objections.every((o) => o.text === null)).toBe(true);
  });
});

describe("peg band", () => {
  it("treats the measurement noise seen live (native USDC at $1.034) as at peg, and a real depeg as not", () => {
    const v = ruleLiveVerdict(inputs([0.41, 314], [1.034, 2_000_000]));
    expect(v.docketBuys).toBe("0.0.456858");
    expect(ruleLiveVerdict(inputs([0.41, 314], [1.06, 2_000_000])).docketBuys).toBeNull();
  });
});
