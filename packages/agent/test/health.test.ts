import { describe, expect, it } from "vitest";
import { evaluate, FLOORS, worst, type Snapshot } from "../src/hedera/health.js";

const AGENT = "0x454fde561e0f08d07e318fa1820f797443096699";
function healthy(): Snapshot {
  return {
    readAt: "2026-12-04T10:00:00Z",
    hbar: Object.fromEntries(Object.entries(FLOORS).map(([k, f]) => [k, f.warn * 3])),
    docket: { id: "0.0.1", agentOnChain: "0x454FDE561E0F08D07E318FA1820F797443096699", agentExpected: AGENT },
    scenario: {
      staged: true, priceUsd: 1.0013, supply: "10000000", startSupply: "10000000",
      attackers: [{ id: "0.0.A", balance: "0", frozen: false }, { id: "0.0.B", balance: "0", frozen: false }],
    },
    logTopic: { id: "0.0.L", lastMessageAt: "2026-12-04T09:00:00Z" },
    objectionTopic: { id: "0.0.O", status: "2-of-2 collector", feeHbar: 2 },
  };
}
const byName = (s: Snapshot, n: string) => evaluate(s).find((c) => c.name === n)!;

describe("health.evaluate", () => {
  it("all ok when funded, wired and reset (agent address compared case-insensitively)", () => {
    expect(worst(evaluate(healthy()))).toBe("ok");
  });
  it("balance floors: warn, then fail", () => {
    const s = healthy();
    s.hbar.agent = 20;
    expect(byName(s, "hbar:agent").level).toBe("warn");
    s.hbar.agent = 10;
    expect(byName(s, "hbar:agent").level).toBe("fail");
    expect(byName(s, "hero runs left").level).toBe("fail");
  });
  it("runs left is the tighter of operator and agent", () => {
    const s = healthy();
    s.hbar.operator = 147;
    s.hbar.agent = 40;
    expect(byName(s, "hero runs left").detail).toMatch(/^3 /);
  });
  it("wrong Docket agent fails", () => {
    const s = healthy();
    s.docket.agentOnChain = "0x0000000000000000000000000000000000000001";
    expect(byName(s, "docket agent").level).toBe("fail");
  });
  it("scenario not reset fails: price, supply, frozen attacker", () => {
    const s = healthy();
    s.scenario!.priceUsd = 0.31;
    s.scenario!.supply = "15000000";
    s.scenario!.attackers[1]!.frozen = true;
    for (const n of ["scenario price", "scenario supply", "scenario attackers"]) expect(byName(s, n).level).toBe("fail");
  });
  it("no scenario fails; the check-4 objection topic warns", () => {
    const s = healthy();
    s.scenario = null;
    s.objectionTopic.status = "check-4 topic: collector is a single key, not yet 2-of-2";
    expect(byName(s, "scenario").level).toBe("fail");
    expect(byName(s, "objection topic").level).toBe("warn");
  });
});
