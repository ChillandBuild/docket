// The judge's model through Vercel AI Gateway (decided 2026-12-05, docs/DECISIONS.md): the team's free
// gateway credits cover OpenAI models but not Claude. Same JudgeModel plug as claudeJudgeModel, so the
// prompt, the guard and finalizeRuling are unchanged.
//
// API (verified 2026-12-05): POST https://ai-gateway.vercel.sh/v1/chat/completions, OpenAI Chat Completions
// shape; response_format json_schema with strict: true (vercel.com/docs/ai-gateway/sdks-and-apis/
// openai-chat-completions/structured-outputs); reasoning_effort is the standard alias for reasoning.effort
// (…/openai-chat-completions/reasoning). Plain fetch: no new package.
import { claudeJudgeModel, RULING_SCHEMA, type JudgeModel } from "./judge.js";
import { PLAN_SCHEMA } from "./planner.js";

export const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
/** On the gateway's free tier (vercel.com/ai-gateway/models?freeTier=true, read 2026-12-05). */
export const GATEWAY_JUDGE_MODEL = "openai/gpt-5.2";
const TIMEOUT_MS = 120_000;

type Fetch = typeof fetch;
interface ChatCompletion {
  choices?: { finish_reason?: string; message?: { content?: unknown; refusal?: unknown } }[];
}

/** A strict JSON schema the reply must follow: the judge's ruling by default, or the planner's plan. */
export interface ReplySchema {
  name: string;
  schema: object;
}

export function gatewayJudgeModel(
  apiKey: string,
  model = GATEWAY_JUDGE_MODEL,
  fetchFn: Fetch = fetch,
  reply: ReplySchema = { name: "ruling", schema: RULING_SCHEMA },
): JudgeModel {
  return async ({ system, user }) => {
    try {
      const res = await fetchFn(GATEWAY_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          reasoning_effort: "high",
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_schema", json_schema: { name: reply.name, strict: true, schema: reply.schema } },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Status only: the body can echo the request, and the request carries the key's account context.
      if (!res.ok) return { ok: false, error: `gateway HTTP ${res.status}` };
      const body = (await res.json()) as ChatCompletion;
      const choice = body.choices?.[0];
      if (!choice?.message) return { ok: false, error: "no choice in reply" };
      if (choice.message.refusal) return { ok: false, error: "model declined" };
      if (choice.finish_reason === "length") return { ok: false, error: "ruling cut off (length)" };
      const text = choice.message.content;
      return typeof text === "string" && text.length > 0 ? { ok: true, text } : { ok: false, error: "no text in reply" };
    } catch (e) {
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) return { ok: false, error: "gateway timed out" };
      return { ok: false, error: "gateway unreachable" };
    }
  };
}

/** The planner's model (gateway only; with no key the planner falls back to its code-written baseline). */
export function pickPlannerModel(env: NodeJS.ProcessEnv = process.env): { model: JudgeModel; label: string } | null {
  if (!env.AI_GATEWAY_API_KEY) return null;
  const name = env.JUDGE_GATEWAY_MODEL || GATEWAY_JUDGE_MODEL;
  return { model: gatewayJudgeModel(env.AI_GATEWAY_API_KEY, name, fetch, { name: "plan", schema: PLAN_SCHEMA }), label: `${name} via Vercel AI Gateway` };
}

/** Which judge to use, from the environment: the gateway key wins, then an Anthropic key, else none. */
export function pickJudgeModel(env: NodeJS.ProcessEnv = process.env): { model: JudgeModel; label: string } | null {
  if (env.AI_GATEWAY_API_KEY) {
    const name = env.JUDGE_GATEWAY_MODEL || GATEWAY_JUDGE_MODEL;
    return { model: gatewayJudgeModel(env.AI_GATEWAY_API_KEY, name), label: `${name} via Vercel AI Gateway` };
  }
  if (env.ANTHROPIC_API_KEY) return { model: claudeJudgeModel(), label: "claude-sonnet-5-5 via Anthropic" };
  return null;
}
