// Replays: recorded incidents run through the live verdict's code rule. Offline.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import data from "../src/api/replays-data.json" with { type: "json" };
import { buildReplays, RECORDED_READ } from "../src/api/replays.js";

const replays = buildReplays();
const byId = (id: string) => replays.find((r) => r.id === id)!;
const live = JSON.parse(readFileSync(new URL("../../nextjs/utils/docket/fixtures/verdict-live.json", import.meta.url), "utf8"));

describe("replays", () => {
  it("has the two incidents", () => {
    expect(replays.map((r) => r.id)).toEqual(["usr-resolv-2026-03-22", "usdc-hts-2026-12-05"]);
    expect(replays.every((r) => r.recorded === true)).toBe(true);
  });

  it("USR: a price rule buys the dip, Docket refuses on price and on the supply check", () => {
    const r = byId("usr-resolv-2026-03-22");
    expect(r.date).toBe("2026-03-22");
    expect(r.priceRule.action).toBe("Buys USR at $0.025 and again at $0.845");
    expect(r.docket.action).toBe("Refuses USR: buys nothing, at any recorded price");
    expect(r.docket.reasons).toEqual([
      "The low, 17 minutes after the first mint (Curve USR/USDC pool): trades at $0.025, 98% off $1",
      "The partial rebound (time of day not stated) (Curve USR/USDC pool): trades at $0.845, 16% off $1",
      "80,000,000 USR were minted with no backing, so total supply is above any cap set before the mint: the supply check fails",
      "Pool depth is not checked here: no source states it",
    ]);
    expect(r.notVerified.join(" ")).toMatch(/total supply before or after/);
  });

  it("USDC[hts]: a price rule buys the cheap twin, Docket refuses it and buys native USDC", () => {
    const r = byId("usdc-hts-2026-12-05");
    expect(r.priceRule.action).toBe("Buys USDC[hts] (0.0.1055459) at $0.410");
    expect(r.docket.action).toBe("Refuses USDC[hts] (0.0.1055459) and buys USDC (0.0.456858)");
    expect(r.docket.reasons).toEqual([
      "USDC[hts] (0.0.1055459): trades at $0.410, 59% off $1",
      "USDC[hts] (0.0.1055459): pool holds only $315 (under $10,000)",
      'USDC[hts] (0.0.1055459): shares the name "USD Coin" with 0.0.456858',
      "USDC (0.0.456858): trades at $1.034, inside the 5% band around $1, in a pool holding $371,033",
    ]);
  });

  it("USDC[hts] inputs are exactly the recorded live read, and agree with its verdict", () => {
    const raw = data.replays.find((r) => r.id === "usdc-hts-2026-12-05")!;
    expect(raw.readAt).toBe(live.readAt);
    for (const c of raw.candidates!) {
      const t = live.tokens.find((x: { tokenId: string }) => x.tokenId === c.tokenId);
      expect([c.priceUsd, c.liquidityUsd, c.symbol, c.issuerKeys]).toEqual([t.priceUsd, t.liquidityUsd, t.symbol, t.issuerKeys]);
    }
    const r = byId("usdc-hts-2026-12-05");
    expect(r.priceRule.action).toContain(live.priceRuleBuys);
    expect(r.docket.action).toContain(`buys USDC (${live.docketBuys})`);
  });

  it("every replay lists at least one https source, and every input names one of them", () => {
    for (const r of replays) {
      expect(r.sources.length).toBeGreaterThanOrEqual(1);
      for (const s of r.sources) expect(s).toMatch(/^https:\/\/[\w.-]+\/[\w./%:?=&@-]*$/);
      expect(r.inputs.length).toBeGreaterThan(0);
      for (const i of r.inputs) expect(r.sources.includes(i.source) || i.source.startsWith("recorded read 2026-")).toBe(true);
    }
  });

  it("no number in the data file sits outside an object that names a source from its replay", () => {
    for (const r of data.replays) {
      const sources: string[] = r.sources;
      const check = (node: unknown, path: string) => {
        if (Array.isArray(node)) return node.forEach((x, i) => check(x, `${path}[${i}]`));
        if (node === null || typeof node !== "object") return;
        const o = node as Record<string, unknown>;
        const hasNumber = Object.values(o).some((v) => typeof v === "number");
        if (hasNumber) {
          const src = o.source;
          expect(typeof src === "string" && (src === RECORDED_READ || sources.includes(src)), `${r.id}${path} has a number but no listed source`).toBe(true);
        }
        for (const [k, v] of Object.entries(o)) if (k !== "sources") check(v, `${path}.${k}`);
      };
      check(r, "");
    }
  });
});
