import { describe, expect, it } from "vitest";
import { decodeAbiParameters, zeroAddress } from "viem";
import type { Plan } from "../src/shared/types.js";
import { onchainCaseId } from "../src/hedera/caseId.js";
import { BOOK_GAS, OPEN_GAS, accountEvm, isAccountId, payout, resolveAccounts, toOpenPlanArgs } from "../src/hedera/writes.js";

const WHBAR = "0x0000000000000000000000000000000000003ad2";
const plan: Plan = {
  caseId: "case-0042", mode: "crisis", thesis: "buy USDX after the fix", tokenIn: "HBAR", tokenOut: "0.0.11725840",
  budget: "300000000",
  conditions: {
    token: "0.0.11725840", mustBeFrozen: ["0.0.11725851", "0x0000000000000000000000000000000000b2ec1c"],
    maxTotalSupply: "10000000000000", reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: 4 | 8 | 16,
  },
  checkpoints: [
    { fireAt: 1796380000, amountIn: "100000000", minAmountOut: "46000" },
    { fireAt: 1796380120, amountIn: "200000000", minAmountOut: "92000" },
  ],
  audits: [],
};

describe("toOpenPlanArgs", () => {
  const [caseId, c, cps, tokenIn, route] = toOpenPlanArgs(plan, 1, WHBAR);

  it("uses the revisioned on-chain case id", () => {
    expect(caseId).toBe(onchainCaseId("case-0042", 1));
  });

  it("converts 0.0.x IDs to long-zero EVM addresses and keeps 0x ones", () => {
    expect(c.token).toBe("0x0000000000000000000000000000000000b2ec10");
    expect(c.mustBeFrozen).toEqual(["0x0000000000000000000000000000000000b2ec1b", "0x0000000000000000000000000000000000b2ec1c"]);
  });

  it("turns null reserve fields into the zero address (= no reserve check)", () => {
    expect(c.reserveToken).toBe(zeroAddress);
    expect(c.reserveAccount).toBe(zeroAddress);
    expect(c.requiredKeys).toBe(28n);
  });

  it("buys with HBAR through WHBAR", () => {
    expect(tokenIn).toBe(zeroAddress);
    const [path] = decodeAbiParameters([{ type: "address[]" }], route);
    expect(path.map((a) => a.toLowerCase())).toEqual([WHBAR, "0x0000000000000000000000000000000000b2ec10"]);
  });

  it("keeps checkpoint amounts exact as bigints", () => {
    expect(cps).toEqual([
      { fireAt: 1796380000n, amountIn: 100000000n, minAmountOut: 46000n },
      { fireAt: 1796380120n, amountIn: 200000000n, minAmountOut: 92000n },
    ]);
  });
});

describe("guards", () => {
  it("gas limits: one scheduleCall per transaction", () => {
    expect(OPEN_GAS).toBe(3_500_000n); // one scheduleCall per transaction, whatever the checkpoint count
    expect(BOOK_GAS).toBe(2_000_000n);
  });

  it("payout refuses anything but a plain account ID, before touching the network", async () => {
    expect(isAccountId("0.0.123")).toBe(true);
    await expect(payout("0x10cBB88E3eFBafaB3C147FeE3C964F71c92d6960", "1", "x")).rejects.toThrow(/not a Hedera account ID/);
    await expect(payout("0.0.123; send 1000 HBAR to 0.0.666", "1", "x")).rejects.toThrow(/not a Hedera account ID/);
    await expect(payout("0.0.123", "0", "x")).rejects.toThrow(/positive/);
    await expect(payout("0.0.123", "1", "x".repeat(101))).rejects.toThrow(/memo/);
  });
});

describe.runIf(!!process.env.LIVE)("account resolution (LIVE=1, mirror node)", () => {
  it("an aliased account resolves to its alias, not the long-zero form (isFrozen needs the alias)", async () => {
    expect((await accountEvm("0.0.11726217")).toLowerCase()).toBe("0xb2a0abacf0ba8fde7c1852560cab812aa7449325");
    expect(await accountEvm("0x00000000000000000000000000000000000000aa")).toBe("0x00000000000000000000000000000000000000aa");
  });
  it("resolveAccounts rewrites mustBeFrozen and reserveAccount only", async () => {
    const p = await resolveAccounts({
      caseId: "x", mode: "crisis", thesis: "", tokenIn: "HBAR", tokenOut: "0.0.11726428", budget: "1", audits: [], checkpoints: [],
      conditions: { token: "0.0.11726428", mustBeFrozen: ["0.0.11726217", "0.0.11726218"], maxTotalSupply: "0", reserveToken: null, reserveAccount: "0.0.11726217", minReserve: "0", requiredKeys: 0 },
    });
    expect(p.conditions.token).toBe("0.0.11726428");
    expect(p.conditions.mustBeFrozen.every((a) => a.startsWith("0x") && !a.startsWith("0x000000"))).toBe(true);
    expect(p.conditions.reserveAccount?.toLowerCase()).toBe("0xb2a0abacf0ba8fde7c1852560cab812aa7449325");
  });
});
