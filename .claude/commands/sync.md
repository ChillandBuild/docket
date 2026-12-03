---
description: Run a sync-point check against the team plan
---

We are at a sync point. Do this:

1. Read docs/TEAM_PLAN.md. Use the timeline and the current time to find which sync point this is.
2. Run every test suite that exists (contracts, backend, frontend) and report pass or fail.
3. Compare this sync point's "done when" items with what is actually in git (`git log --oneline --all`).
4. List the blockers. For each one, say which fallback in TEAM_PLAN.md applies.
5. If we are behind, say what to cut, using the plan's stretch and drop lists.

Keep the report short. Do not edit any files.
