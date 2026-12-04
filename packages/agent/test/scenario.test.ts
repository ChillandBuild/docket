import { describe, expect, it } from "vitest";
import { amountOut, hbarForPrice, poolDepthFor, rebalance, scenarioAmounts, spotUsd } from "../src/scenario/config.js";

const HBAR_USD = 0.049;

describe("scenario amounts (PRD §5.2 at demo scale)", () => {
  it("default scale 1e-6 turns 1M USDX into 1 USDX (6 decimals)", () => {
    const a = scenarioAmounts({});
    expect(a).toMatchObject({ supply: 10_000_000n, mint: 5_000_000n, sell: 1_000_000n, moveToB: 2_000_000n, bDump: 2_000_000n });
    expect(Number(a.poolUsdx) / 1e6).toBeCloseTo(3.70, 2);
  });
  it("scale and B's dump are settings, and bad values are refused", () => {
    expect(scenarioAmounts({ SCENARIO_SCALE: "1e-5", SCENARIO_B_DUMP: "1" })).toMatchObject({ supply: 100_000_000n, bDump: 10_000_000n });
    expect(() => scenarioAmounts({ SCENARIO_B_DUMP: "3" })).toThrow();
    expect(() => scenarioAmounts({ SCENARIO_SCALE: "0" })).toThrow();
  });
  it("pool depth makes the first sale drop $1.00 to ~$0.62", () => {
    expect(poolDepthFor(1, 0.62)).toBeCloseTo(3.70, 2);
  });
});

/** Simulates the story on a constant-product pool with the 0.3% fee. */
function sell(x: bigint, y: bigint, s: bigint): [bigint, bigint] {
  const out = amountOut(s, x, y);
  return [x + s, y - out];
}

describe("the story's prices on the staged pool", () => {
  const a = scenarioAmounts({});
  const x0 = a.poolUsdx;
  const y0 = hbarForPrice(x0, 1, HBAR_USD);
  it("starts at $1.00", () => expect(spotUsd(x0, y0, HBAR_USD)).toBeCloseTo(1, 3));
  it("A's sale → ~$0.62; B dumping 2 → ~$0.31, dumping 1 → ~$0.42", () => {
    const [x1, y1] = sell(x0, y0, a.sell);
    expect(spotUsd(x1, y1, HBAR_USD)).toBeCloseTo(0.62, 2);
    const [x2, y2] = sell(x1, y1, 2_000_000n);
    expect(spotUsd(x2, y2, HBAR_USD)).toBeCloseTo(0.31, 1);
    const [x3, y3] = sell(x1, y1, 1_000_000n);
    expect(spotUsd(x3, y3, HBAR_USD)).toBeCloseTo(0.42, 1);
  });
});

describe("rebalance (reset back to $1.00)", () => {
  const x0 = 3_700_000n;
  const y0 = hbarForPrice(x0, 1, HBAR_USD);
  it("buying back after the crash lands within 1% of $1.00", () => {
    const [x, y] = sell(...sell(x0, y0, 1_000_000n), 2_000_000n);
    const m = rebalance(x, y, 1, HBAR_USD);
    expect(m.side).toBe("buy");
    if (m.side !== "buy") return;
    const out = amountOut(m.hbarIn, y, x);
    expect(spotUsd(x - out, y + m.hbarIn, HBAR_USD)).toBeCloseTo(1, 2);
  });
  it("selling when the price is above $1.00 also lands within 1%", () => {
    const m = rebalance(2_000_000n, y0, 1, HBAR_USD);
    expect(m.side).toBe("sell");
    if (m.side !== "sell") return;
    const out = amountOut(m.usdxIn, 2_000_000n, y0);
    expect(spotUsd(2_000_000n + m.usdxIn, y0 - out, HBAR_USD)).toBeCloseTo(1, 2);
  });
  it("does nothing within tolerance", () => expect(rebalance(x0, y0, 1, HBAR_USD).side).toBe("none"));
});
