// The Vercel AI Gateway judge adapter, offline with a fake fetch (no key, no network).
import { describe, expect, it } from "vitest";
import { GATEWAY_JUDGE_MODEL, GATEWAY_URL, gatewayJudgeModel, pickJudgeModel } from "../src/brain/gateway.js";
import { judgeObjection, RULING_SCHEMA, type JudgeInput } from "../src/brain/judge.js";
import type { Plan } from "../src/shared/types.js";

const KEY = "test-gateway-key-not-real";
const USDX = "0.0.11726428";
const A = "0.0.11726217";
const B = "0.0.11726218";

type Call = { url: string; init: RequestInit };
const fakeFetch = (reply: () => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return reply(); }) as unknown as typeof fetch;
  return { fn, calls };
};
const completion = (content: unknown, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { role: "assistant", content, ...extra } }] }), { status: 200 });

const ruling = (verdict: "upheld" | "rejected", kind: string, account: string | null) => JSON.stringify({
  verdict, reason: "Evidence shows the account is unfrozen.",
  change: { kind, checkpoint: null, newAmountIn: null, account, newMinAmountOut: null, reserveAccount: null, minReserve: null, seconds: null },
});

describe("gatewayJudgeModel request", () => {
  it("posts the system and user text with a strict JSON schema and the key as a bearer token", async () => {
    const f = fakeFetch(() => completion(ruling("rejected", "none", null)));
    const reply = await gatewayJudgeModel(KEY, undefined, f.fn)({ system: "SYS", user: "USER" });
    expect(reply.ok).toBe(true);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.url).toBe(GATEWAY_URL);
    expect((f.calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(f.calls[0]!.init.body as string);
    expect(body.model).toBe(GATEWAY_JUDGE_MODEL);
    expect(body.messages).toEqual([{ role: "system", content: "SYS" }, { role: "user", content: "USER" }]);
    expect(body.response_format).toEqual({ type: "json_schema", json_schema: { name: "ruling", strict: true, schema: RULING_SCHEMA } });
    expect(body.tools).toBeUndefined(); // the judge can't call anything
  });
});

describe("gatewayJudgeModel failures never throw and never leak the key", () => {
  const cases: [string, () => Response | Promise<Response>, RegExp][] = [
    ["HTTP error", () => new Response(`{"error":"bad key ${KEY}"}`, { status: 401 }), /^gateway HTTP 401$/],
    ["refusal", () => completion(null, { refusal: "I can't help with that" }), /declined/],
    ["cut off", () => new Response(JSON.stringify({ choices: [{ finish_reason: "length", message: { content: "{\"verd" } }] }), { status: 200 }), /cut off/],
    ["empty content", () => completion(""), /no text/],
    ["non-string content", () => completion({ verdict: "upheld" }), /no text/],
    ["no choices", () => new Response("{}", { status: 200 }), /no choice/],
    ["not JSON", () => new Response("<html>", { status: 200 }), /unreachable/],
    ["network down", () => { throw new TypeError(`fetch failed ${KEY}`); }, /unreachable/],
    ["timeout", () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); }, /timed out/],
  ];
  for (const [name, reply, want] of cases) {
    it(name, async () => {
      const r = await gatewayJudgeModel(KEY, undefined, fakeFetch(reply).fn)({ system: "s", user: "u" });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toMatch(want);
        expect(r.error).not.toContain(KEY);
      }
    });
  }
});

describe("pickJudgeModel", () => {
  it("prefers the gateway key, then Anthropic, else none", () => {
    expect(pickJudgeModel({ AI_GATEWAY_API_KEY: "g", ANTHROPIC_API_KEY: "a" })?.label).toBe(`${GATEWAY_JUDGE_MODEL} via Vercel AI Gateway`);
    expect(pickJudgeModel({ AI_GATEWAY_API_KEY: "g", JUDGE_GATEWAY_MODEL: "openai/gpt-5-mini" })?.label).toMatch(/^openai\/gpt-5-mini /);
    expect(pickJudgeModel({ ANTHROPIC_API_KEY: "a" })?.label).toMatch(/Anthropic/);
    expect(pickJudgeModel({})).toBeNull();
  });
});

describe("end to end through judgeObjection (guard still decides)", () => {
  const plan = (): Plan => ({
    caseId: "case-0002", mode: "crisis", thesis: "STAGED", tokenIn: "HBAR", tokenOut: USDX, budget: "100000000",
    conditions: { token: USDX, mustBeFrozen: [A], maxTotalSupply: "0", reserveToken: null, reserveAccount: null, minReserve: "0", requiredKeys: 12 },
    checkpoints: [{ fireAt: 1796412000, amountIn: "50000000", minAmountOut: "1500000" }],
    audits: [],
  });
  const input = (): JudgeInput => ({
    plan: plan(),
    objection: { seq: 9, consensusAt: "1796411900.000000000", payer: "0.0.11726219", ensName: "kavya-bot.docket.eth", text: `${B} is not frozen` },
    evidence: { audits: [], pool: null, checkpoints: [], readAt: "2026-12-05T07:00:00Z", unavailable: [],
      accountFreeze: [{ account: A, token: USDX, frozen: false }, { account: B, token: USDX, frozen: false }] },
  });

  it("an upheld add_frozen_account ruling tightens the plan", async () => {
    const j = await judgeObjection(input(), gatewayJudgeModel(KEY, undefined, fakeFetch(() => completion(ruling("upheld", "add_frozen_account", B))).fn));
    expect(j.ruling.verdict).toBe("upheld");
    expect(j.plan.conditions.mustBeFrozen).toEqual([A, B]);
  });

  it("a model that tries to loosen the plan is refused by the guard", async () => {
    const loosen = JSON.stringify({ verdict: "upheld", reason: "r", change: { kind: "reduce_amount", checkpoint: 0, newAmountIn: "90000000", account: null, newMinAmountOut: null, reserveAccount: null, minReserve: null, seconds: null } });
    const j = await judgeObjection(input(), gatewayJudgeModel(KEY, undefined, fakeFetch(() => completion(loosen)).fn));
    expect(j.ruling.verdict).toBe("rejected");
    expect(j.plan.checkpoints[0]!.amountIn).toBe("50000000");
  });
});
