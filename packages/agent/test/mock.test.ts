import { describe, expect, it } from "vitest";
import { createMockHedera, hedera, onchainCaseId, type HederaModule } from "../src/hedera/index.js";

describe("mock Hedera module", () => {
  it("has the same 8 functions as the real module", () => {
    const mock: HederaModule = createMockHedera();
    expect(Object.keys(hedera).sort()).toEqual(
      Object.keys(mock).filter((k) => k !== "state").sort(),
    );
  });

  it("returns objections after sinceSeq only", async () => {
    const m = createMockHedera();
    expect((await m.readObjections("0.0.1", 0)).map((o) => o.seq)).toEqual([1, 2, 3]);
    expect((await m.readObjections("0.0.1", 2)).map((o) => o.seq)).toEqual([3]);
  });

  it("tells the crisis story in checkpoint events", async () => {
    const ev = await createMockHedera().checkpointEvents("case-0042");
    expect(ev.find((e) => e.kind === "failed")?.codeName).toBe("NOT_FROZEN");
    expect(ev.at(-1)?.kind).toBe("passed");
  });

  it("refuses a payout to something that isn't an account ID", async () => {
    await expect(createMockHedera().payout("0xabc", "1", "x")).rejects.toThrow();
  });
});

describe("onchainCaseId", () => {
  it("differs per revision and is stable", () => {
    expect(onchainCaseId("case-0042", 0)).toBe(onchainCaseId("case-0042"));
    expect(onchainCaseId("case-0042", 1)).not.toBe(onchainCaseId("case-0042", 0));
  });
});
