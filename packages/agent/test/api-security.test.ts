// Fixes from the B6 security review: one test per finding. Offline.
import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { clientIp, ipKey, RateLimiter } from "../src/api/http.js";
import { CASE_LIMIT, GLOBAL_LIMIT, ObjectionDesk, parseObjectionRequest, type SubmitAsGuest } from "../src/api/objections.js";
import { buildCase, CaseStore, STALE_OK_MS, type LoggedEntry } from "../src/api/store.js";

const req = (remote: string, xff?: string) => ({ socket: { remoteAddress: remote }, headers: xff ? { "x-forwarded-for": xff } : {} }) as unknown as IncomingMessage;
const landed = (): { submit: SubmitAsGuest; calls: number[] } => {
  const calls: number[] = [];
  return { calls, submit: async (g) => { calls.push(g); await new Promise((r) => setTimeout(r, 5)); return { ok: true, seq: calls.length, txId: "t", status: "SUCCESS" }; } };
};

describe("client IP (finding 1)", () => {
  it("behind our proxy, trusts only the LAST X-Forwarded-For entry (the one the proxy added)", () => {
    expect(clientIp(req("10.0.0.1", "6.6.6.6, 203.0.113.7"), true)).toBe("203.0.113.7");
    expect(clientIp(req("10.0.0.1", "6.6.6.6"), false)).toBe("10.0.0.1");
    expect(clientIp(req("10.0.0.1", "not-an-ip"), true)).toBe("10.0.0.1");
  });

  it("folds IPv4-mapped IPv6 to IPv4 and IPv6 to its /64", () => {
    expect(ipKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(ipKey("2001:db8:0:1:aaaa::1")).toBe("2001:db8:0:1::/64");
    expect(ipKey("2001:db8:0:1:bbbb:cccc:dddd:eeee")).toBe("2001:db8:0:1::/64");
    expect(ipKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipKey("x".repeat(16000))).toBeNull();
  });

  it("the limiter forgets keys whose window has passed", () => {
    let t = 0;
    const rl = new RateLimiter(1, 1000, () => t);
    for (let i = 0; i < 100; i++) rl.take(`k${i}`);
    t = 5000;
    rl.take("fresh");
    expect(rl.size).toBe(1);
  });
});

describe("guest spend (findings 2, 3, 4, 7)", () => {
  it(`caps the whole demo at ${GLOBAL_LIMIT} page objections an hour, across cases and IPs`, async () => {
    const s = landed();
    const desk = new ObjectionDesk(s.submit, 3);
    let ok = 0;
    for (let c = 0; c < 4; c++) {
      for (let i = 0; i < 3; i++) {
        await desk.object(`case-000${c}`, true, `9.0.${c}.${i}`, { text: "x", as: "guest" }).then(() => ok++, () => {});
      }
    }
    expect(ok).toBe(GLOBAL_LIMIT);
  });

  it(`parallel requests can't overrun the per-case cap of ${CASE_LIMIT}, and submits run one at a time`, async () => {
    const s = landed();
    const desk = new ObjectionDesk(s.submit, 3);
    const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => desk.object("case-0007", true, `8.8.8.${i}`, { text: "x", as: "guest" })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(CASE_LIMIT);
    expect(s.calls).toHaveLength(CASE_LIMIT);
  });

  it("refuses text that would need a second HCS chunk (each chunk pays the fee)", () => {
    expect(() => parseObjectionRequest({ text: "界".repeat(300), as: "guest" })).toThrow(/bytes/);
    expect(parseObjectionRequest({ text: "a".repeat(500), as: "guest" }).text).toHaveLength(500);
  });

  it("skips a guest that can't pay, and sends nothing when none can", async () => {
    const s = landed();
    const broke = new Set([1]);
    const desk = new ObjectionDesk(s.submit, 3, "docket.eth", Date.now, async (g) => !broke.has(g));
    await desk.object("case-0008", true, "1.1.1.1", { text: "x", as: "guest" });
    expect(s.calls).toEqual([2]);
    broke.add(2).add(3);
    await expect(desk.object("case-0008", true, "1.1.1.2", { text: "x", as: "guest" })).rejects.toMatchObject({ status: 503 });
    expect(s.calls).toEqual([2]);
  });

  it("a failed submit returns only a Hedera status code, never raw SDK text", async () => {
    const say = async (status: string) => new ObjectionDesk(async () => ({ ok: false, seq: null, txId: "", status }), 3)
      .object("case-0009", true, `5.5.5.${status.length}`, { text: "x", as: "guest" }).catch((e: Error) => e.message);
    expect(await say("INSUFFICIENT_PAYER_BALANCE")).toMatch(/\(INSUFFICIENT_PAYER_BALANCE\)/);
    expect(await say("failed to connect to node 35.237.200.180:50211 tx 0.0.1@1.2")).toMatch(/\(unknown error\)/);
  });
});

describe("case store (findings 5, 8)", () => {
  it("shares one mirror read between concurrent requests and serves the last good read when the mirror fails", async () => {
    let t = 0;
    let reads = 0;
    let fail = false;
    const get = (async () => {
      reads++;
      await new Promise((r) => setTimeout(r, 5));
      if (fail) throw new Error("mirror 429");
      return { messages: [], links: { next: null } };
    }) as ConstructorParameters<typeof CaseStore>[0];
    const store = new CaseStore(get, "0.0.1", 5000, () => t);
    await Promise.all([store.list(), store.list(), store.list()]);
    expect(reads).toBe(1);
    fail = true;
    t = 10_000;
    await expect(store.list()).resolves.toEqual([]); // stale but served
    t = STALE_OK_MS + 1;
    await expect(store.list()).rejects.toThrow(/429/);
  });

  it("drops links that don't point at HashScan or Sepolia Etherscan", () => {
    const e = (kind: LoggedEntry["kind"], data: unknown, logSeq: number): LoggedEntry => ({ kind, caseId: "case-0010", at: "", data, logSeq, consensusAt: "" });
    const c = buildCase("case-0010", [
      e("CASE_OPENED", { name: "case-0010.docket.eth", expiry: 1, topic: "0.0.5\"><script>", txs: ["javascript:alert(1)", "https://sepolia.etherscan.io/tx/0xab"] }, 1),
      e("OBJECTION", { seq: 1, payer: "0.0.9", ensName: "x", txId: "0.0.9@1.2" }, 2),
      e("PAYOUT", { seq: 1, paid: true, txId: "t", link: "https://evil.example/hashscan.io/testnet/x" }, 3),
    ], 10, "0.0.2")!;
    expect(c.links.ensRegistration).toEqual(["https://sepolia.etherscan.io/tx/0xab"]);
    expect(c.links.objectionTopic).toBeNull();
    expect(c.objections[0]!.payout?.link).toBeUndefined();
    expect(c.objections[0]!.link).toBe("https://hashscan.io/testnet/transaction/0.0.9@1.2");
    expect(buildCase("case-0010", [e("CASE_OPENED", { expiry: 1 }, 1), e("OBJECTION", { seq: 2, txId: "x/../y" }, 2)], 10, "0.0.2")!.objections[0]!.link).toBe("");
  });
});
