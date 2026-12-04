# Invariants, Tech Stack & File Map

## Tech Stack
Chosen 2026-12-04. The one-line-per-folder summary is in CLAUDE.md under "Stack"; the detail is here.
- **Scaffold HBAR 1.1.1, blank template**, run with `--solidity-framework foundry --package-manager npm --skip-hedera-skills`, then merged into this repo.
  - Package names were renamed from `@sh/*` to `@docket/*`.
  - Root husky and lint-staged were dropped in favour of lefthook.
  - The scaffold's Hardhat CI workflow was left out.
  - The public Alchemy key in `packages/foundry/.env.example` was blanked; we use Hashio.
- **Foundry**: forge 1.10.1 (Homebrew). `evm_version = "cancun"`.
  - Submodules are pinned to the template's commits: forge-std v1.15.0, hedera-forking v0.1.2, openzeppelin-contracts 5fd1781, solidity-bytes-utils v0.8.4.
  - Why Foundry: `hedera-forking` lets tests run on a fork of testnet with HTS emulated.
- **Node 22.23.5.** The templates pin `>=22.23.4 <23`. Node 26 is the default on Solai's Mac, so Node 22 is keg-only at `/opt/homebrew/opt/node@22/bin`.
- **Next.js 15, wagmi 2.19, viem 2.39** in `packages/nextjs`.
- **Networks:** Hedera testnet (chain 296, https://testnet.hashio.io/api) and Ethereum Sepolia (ENSv2).
- **Agent tooling:**
  - Hedera Docs MCP: `.mcp.json`, plus user scope on Solai's Mac.
  - Hedera Skills plugins (project scope): native-services-js, system-contracts, hiero-cli, hackathon-helper.
  - Hedera Harness: deliberately not installed. It generates whole features on its own branches, which clashes with the A/B folder split and is hard to attribute.

Tools confirmed on Solai's Mac (2026-12-04): gitleaks and lefthook (Homebrew), forge 1.10.1, Node 22.23.5.

Tools confirmed on the first dev machine (2026-12-04): gitleaks 8.30.1, lefthook 2.1.9, python3, all under /opt/homebrew/bin.

## Hard Invariants
The short list lives in CLAUDE.md under "Non-negotiable rules" (always loaded). This section holds the detail behind each rule: why it exists and what enforces it.

1. No swap without `Docket.fire`'s on-chain checks at fire time.
   - Why: the whole product claims the agent's word is never the last check. A direct swap would break that claim.
   - Enforced by: the agent has no swap code path except `IDocket.openPlan`. Review, plus a test that the agent's Hedera module exposes no swap function.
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
| `packages/foundry/` | Contracts, Forge scripts, tests; `lib/` holds git submodules |
| `packages/nextjs/` | Scaffold HBAR's Next.js app (B's demo page goes here) |
| `AGENTS.md` | Scaffold HBAR's briefing: commands, layout, hooks |
| `.mcp.json`, `.codex/`, `.cursor/` | Hedera Docs MCP for Claude Code, Codex and Cursor |
| `.claude/settings.json` | Hedera Skills marketplace and the 4 enabled plugins |
| `docs/TEAM_PLAN.md` | Two-person split, sync points in IST, fallbacks, demo script (filled Dec 4) |
| `docs/PRIZES.md` | Hedera and ENS requirements copied exactly from the ETHGlobal page (Dec 4), with evidence columns |
| `docs/PROGRESS.md`, `docs/FEEDBACK.md` | Progress log and feedback notes |
| `.claude/agents/` | Seven subagents: five builders/reviewers per work area, docs-verifier, grumpy-carlos-code-reviewer |
| `.claude/commands/` | commit-small, prize-check, sync, second-brain-close, gate, verify-demo |
| `scripts/second_brain_close.py` | Read-only session-end health check |
| Makefile | One target, second-brain-close, which runs the script above |
| lefthook.yml | Git hooks: secret scan before commit, forge build + forge test before push |
