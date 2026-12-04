---
description: Walk the TEAM_PLAN §7 demo script on the hosted page and report what a judge would see
argument-hint: <hosted demo URL>
---

Check the hosted demo the way a judge will see it. The URL is: $ARGUMENTS
If no URL was given, ask for it and stop. Do not edit any file.

1. Read `docs/TEAM_PLAN.md` §7 (the demo script table) and the "Never cut" list in CLAUDE.md.
2. Open the URL in the built-in browser in a new tab, with no sign-in. A judge has no wallet and no keys.
3. Walk each row of the demo script in order. For each row, check what the page actually shows, and look at a screenshot before you judge it:
   - ENS: case names, expiry countdown and objector accounts must come from live reads. Compare one value against a fresh Universal Resolver read (viem, Sepolia). If the page and the chain disagree, or the value is in the page's source as a constant, it is hard-coded (fails ENS requirement E3).
   - Links: every HashScan, Sepolia Etherscan and HCS link must open and show the transaction, contract or topic it claims.
   - Labels (Rule 7): USDX, the attacker, the issuer, bots and guests must be labelled as staged wherever they appear.
   - Refusals: the `spam-bot` rejection and the `anon` unlisted-account refusal must be visible.
4. The guest objection form: fill it in, but **do not submit it**. Submitting sends a real 2 HBAR testnet payment. Ask the user first, and submit only after a clear yes in chat.
5. Read the browser console for errors on every step.
6. Report one table: `time | what the judge should see | seen? (yes / partly / no) | evidence (screenshot note, link) | prize row in docs/PRIZES.md`. Then list every "Never cut" item and whether the page shows it.

Keep it short. A row only counts as "yes" if you saw it, not if the code suggests it would work.
