# What the AI decides vs. what code and the contract check

Hedera asks for "how the agent makes its decisions" (docs/PRIZES.md H2). This file is the honest split:
the model gives opinions; code and `Docket.sol` decide what actually happens to money.

## The split, one objection end to end

| Step | Who decides | Where |
|---|---|---|
| Is the objection on time, and paid? | Code: consensus time vs the case's ENS expiry; fee read from the mirror node | case lifecycle (B4) |
| Does the payer own the name it objects as? | Code: payer must equal the `hedera.account` text record, read live through the Universal Resolver, parsed strictly | `src/ens`, `scripts/spikes/check5-parse.mjs` |
| Is the objection's claim true? | **AI** (Claude), from a sealed evidence pack | `src/brain/judge.ts` |
| Which change would make the plan safer? | **AI** proposes one change of a fixed kind | `src/brain/judge.ts` |
| May that change be applied? | Code: tighten-only guard, two layers | `src/brain/guard.ts` |
| Is it upheld and paid? | Code: only if the guard applied a real change | `finalizeRuling` in `src/brain/judge.ts` |
| Does the trade run? | Contract: re-checks freezes, keys, supply, reserve and minimum output at fire time | `Docket.fire` |

## Decisions

### 2026-12-05: the judge gets evidence, not tools
TEAM_PLAN B2 first said "Claude with read-only tools (mirror-node lookups)". We changed it:
code reads the evidence first (token audit, pool state, checkpoint events; account freeze status once
A's module has a read for it)
and hands Claude one sealed pack; Claude can't call anything.
- **Why:** objection text is written by strangers. With tools, the text could steer which lookups run
  (PRD §9 rule 5: objection text never becomes a tool call). A fixed pack also makes rulings
  reproducible and testable offline, and it is one model call instead of a loop.
- **Cost:** the judge can't look up something we didn't think to read. Missing reads are listed as
  "unavailable", and the prompt says missing evidence never proves a claim.

### 2026-12-05: no change, no payout
An objection is upheld (and paid 2 + 3 HBAR) only when the guard applied a real change to the plan.
"You're right, but change nothing" and "you're right, but the fix is refused" are both rejected.
- **Why:** PRD: "a true one changes the plan and earns". It stops payouts for true-but-useless objections
  and for model outputs the guard blocks (a prompt injection that fooled the model still earns nothing).
- **Cost:** a true objection whose proposed change was malformed loses its fee.

### 2026-12-05: the guard refuses, never repairs
Unknown kinds, extra fields, bad numbers, unfreezable accounts and over-large steps are refused, and
every approved plan is re-checked as a whole against the old one. Reviewed adversarially; details in
the commit "Add the tighten-only guard for judge rulings (B2a)".
