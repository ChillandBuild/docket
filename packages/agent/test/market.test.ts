import { describe, expect, it } from "vitest";
import { LIVE_VERDICT_TOKENS, liveVerdictInputs, marketFromReserves, marketPrice } from "../src/hedera/market.js";
import { mockLiveVerdictInputs } from "../src/hedera/mock.js";

const LIVE = !!process.env.LIVE;

describe("marketFromReserves", () => {
  it("prices one whole token from reserves (Dec 4 mainnet USDC[hts] pair)", () => {
    const m = marketFromReserves(383_862_604n, 355_323_627_056n, 6, 0.05);
    expect(m.priceHbar).toBeCloseTo(9.2565, 3);
    expect(m.priceUsd).toBeCloseTo(0.4628, 3);
    expect(m.liquidityUsd).toBeCloseTo(355.32, 1);
  });
  it("an empty pool gives null price with a reason, not a throw", () => {
    expect(marketFromReserves(0n, 5n, 6, 0.05)).toMatchObject({ priceUsd: null, priceHbar: null, reason: "pool is empty" });
  });
});

describe("mockLiveVerdictInputs", () => {
  it("has the same shape for both tokens", async () => {
    const v = await mockLiveVerdictInputs();
    expect(v.usdcHts.audit.tokenId).toBe(LIVE_VERDICT_TOKENS.usdcHts);
    expect(v.usdcNative.market.tokenId).toBe(LIVE_VERDICT_TOKENS.usdcNative);
    expect(v.usdcHts.market.priceUsd).toBeLessThan(v.usdcNative.market.priceUsd!);
  });
});

describe.runIf(LIVE)("live mainnet market reads (LIVE=1, read-only)", () => {
  it("both live-verdict tokens have a V1 HBAR pool with a price", async () => {
    for (const id of Object.values(LIVE_VERDICT_TOKENS)) {
      const m = await marketPrice(id, "mainnet");
      expect(m.pair).not.toBeNull();
      expect(m.priceUsd).toBeGreaterThan(0);
    }
  }, 30_000);
  it("liveVerdictInputs returns audit + market for both", async () => {
    const v = await liveVerdictInputs();
    console.log(JSON.stringify({ hts: v.usdcHts.market.priceUsd, native: v.usdcNative.market.priceUsd, htsLiq: v.usdcHts.market.liquidityUsd, nativeLiq: v.usdcNative.market.liquidityUsd, hbarUsd: v.usdcNative.market.hbarUsd }));
    expect(v.usdcHts.audit.symbol).toMatch(/USDC/);
    expect(v.usdcNative.audit.keys.freeze).toBe("present");
  }, 30_000);
});
