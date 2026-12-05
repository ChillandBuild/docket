# Handoff: B (brain, ENS, page) → A (Hedera), Sat Dec 5 after S2

Proof links for every claim: `docs/refs.md`.

## 1. What B has on `main`

| Piece | State | Proof |
|---|---|---|
| Check 5 (ENSv2) | passed | refs.md gate row 5 |
| Tighten-only guard + judge | built, 102 agent tests | `src/brain/guard.ts`, `src/brain/judge.ts` |
| ENS module (B5) | case-0002.docket.eth opened from code | refs.md "case-0002" |
| One objection ruled from code (S2) | kavya-bot paid 2 HBAR on 0.0.11725822 seq 5, admitted through ENS, gpt-5.2 ruled REJECTED | refs.md "First objection ruled" |

## 2. Ask: stage attacker B with USDX (your `tx:scenario attack`)

The S2 ruling was rejected for a good reason: kavya-bot claimed attacker B **holds USDX and isn't frozen**, and the
evidence showed B unfrozen but with **0 USDX** (the scenario is reset). The never-cut moment ("one true objection
that changes the plan and gets paid") needs B to actually hold USDX while unfrozen.

```
npm run tx:scenario -w @docket/agent -- attack status
```

Your `attack` step mints to A, A sells, and A moves `moveToB` to B before the freeze: exactly the state we need.
**Don't run `freeze-a` or later yet.** Tell B when it's done; B then reruns `tx:rule-one-objection` and expects
UPHELD, `mustBeFrozen` [A] → [A, B]. Run `reset` after, or leave it staged for the S3 rehearsal: your call.

## 3. What changed that touches you

1. **The judge runs on `openai/gpt-5.2` through Vercel AI Gateway** (`src/brain/gateway.ts`; reason in
   docs/DECISIONS.md). The team's free gateway credit doesn't cover Claude. `AI_GATEWAY_API_KEY` goes in `.env`;
   `ANTHROPIC_API_KEY` still works if set. **CLAUDE.md's stack line still says the Anthropic SDK: let's fix it
   together at S3.**
2. **The judge reads freeze status and balance from the mirror node itself** (`readHoldings` in judge.ts,
   `/accounts/{id}/tokens?token.id=`). So the "freeze read" B asked you for is no longer needed. The accounts it
   reads are chosen by code (the plan's and the staged cast), never from objection text.
3. **The objection body B posts** uses `ensName` = the full ENS name (`kavya-bot.docket.eth`), not the
   `STAGED-kavya-bot` placeholder in `objection-e2e.ts`. The payer must equal that name's `hedera.account`.
