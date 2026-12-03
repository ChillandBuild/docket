# Invariants, Tech Stack & File Map

## Tech Stack
Not chosen yet (as of 2026-12-04). There is no product code in this repo.

When it is chosen: the one-line-per-folder summary goes in CLAUDE.md under "Stack" (always loaded). The detail goes here: exact versions, networks, chain ids, and why each was picked.

Tools confirmed on the first dev machine (2026-12-04): gitleaks 8.30.1, lefthook 2.1.9, python3, all under /opt/homebrew/bin.

## Hard Invariants
The short list lives in CLAUDE.md under "Non-negotiable rules" (always loaded). This section holds the detail behind each rule: why it exists and what enforces it.

1. <!-- TODO(human): the one money-or-security rule that must always hold for Docket. State the rule, why it exists, and what enforces it. -->
2. Secrets live only in `.env`. Never commit or log keys, tokens or raw user identifiers.
   - Why: the repo goes public at submission, and a key in git history stays there.
   - Enforced by: the ignore file (ignores `.env` and `.env.*`, allows `.env.example`) and the pre-commit secret-scan hook in lefthook.yml (gitleaks on staged changes).
3. Anything the browser or a user reports is untrusted until the backend or a contract checks it.
   - Why: a client can send any value it likes.
   - Enforced by: nothing automatic yet. Review only.

## File Map
What exists today (2026-12-04). No product folders yet.

| Path | What it is |
|---|---|
| CLAUDE.md | Always-loaded project memory and the routing table into this folder |
| `docs/PRD.md` | The spec (filled Dec 4): flows, architecture, locked interfaces, rules, scope |
| `docs/TEAM_PLAN.md` | Two-person split, sync points in IST, fallbacks, demo script (filled Dec 4) |
| `docs/PRIZES.md` | Prize requirements to meet. Still a blank template |
| `docs/PROGRESS.md`, `docs/FEEDBACK.md` | Progress log and feedback notes |
| `.claude/agents/` | Five subagents, one per work area |
| `.claude/commands/` | commit-small, prize-check, sync, second-brain-close |
| `scripts/second_brain_close.py` | Read-only session-end health check |
| Makefile | One target, second-brain-close, which runs the script above |
| lefthook.yml | Git hooks: secret scan before commit, placeholder before push |
