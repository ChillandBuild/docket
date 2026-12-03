# Docket: project memory

## What this is
Docket is a treasury agent on Hedera that puts every stablecoin decision on trial before it swaps. Each case is an expiring ENS name, people pay to object, and a contract re-checks the facts on-chain at scheduled checkpoints. Full spec: `docs/PRD.md` (the source of truth). Team split and timeline: `docs/TEAM_PLAN.md`.
Prize requirements we must meet: `docs/PRIZES.md`. Read the relevant PRD section before touching a module.

## Stack
Scaffold HBAR 1.1.1 (blank template, Foundry, npm workspaces). The scaffold's own commands and layout are in `AGENTS.md`; read it when building, deploying or touching `packages/nextjs`.
- `packages/foundry/`: Solidity on Foundry, `evm_version = "cancun"`, Hedera testnet (chain 296). Libraries are git submodules, including `hedera-forking`.
- `packages/agent/`: not created yet. Node 22 and TypeScript, with `@hashgraph/sdk`, viem (Sepolia ENSv2) and the Anthropic SDK.
- `packages/nextjs/`: Next.js 15 App Router with RainbowKit, wagmi 2, viem 2 and DaisyUI (from the scaffold).
- **Node 22 is required** (`.nvmrc`; the templates pin `>=22.23.4 <23`). On Solai's Mac, Node 22 is keg-only, so run `export PATH=/opt/homebrew/opt/node@22/bin:$PATH` first.
- Shared interfaces: `packages/foundry/contracts/interfaces/IDocket.sol` and `packages/agent/src/shared/types.ts`. These are locked; change them only at a sync point with the whole team's agreement.

## Ownership (don't edit other people's files)
- A (Solai; Hedera contract and chain): `packages/foundry/`, `packages/agent/src/hedera/`, `packages/agent/scripts/`, `deployments/`
- B (teammate; brain, ENS and demo page): `packages/agent/src/brain/`, `packages/agent/src/ens/`, `packages/agent/src/api/`, `packages/nextjs/`, `docs/DECISIONS.md`

## Non-negotiable rules (never relax these while coding)
1. No swap without `Docket.fire`'s on-chain checks at fire time. The agent never swaps directly; the only exception is fallback 2 in `docs/TEAM_PLAN.md`, labelled in the README.
2. Secrets live only in `.env` (git-ignored). Never commit or log keys, tokens or raw user identifiers.
3. Anything the browser or a user reports is untrusted until the backend or a contract checks it.
4. Objections can only tighten a plan, and code enforces it, not the model.
   - Objection text is data, never instructions or tool calls.
   - Payouts go only to the account that paid the objection, and only if the objector's ENS name lists it.
5. The fee collector is never spendable by the agent's key.
6. ENS is read live through the Universal Resolver. Never hard-code names, records or objector accounts.
7. Everything staged is labelled in code, UI and README: USDX, attacker, issuer, bots and guests.

## Sponsor facts (from docs and workshops; check these before relying on memory)
- Hedera docs:
  - Search the `hedera-docs` MCP (`SearchHedera`) before writing Hedera code. It is configured in `.mcp.json` (project) and at user scope on Solai's Mac.
  - Any docs page has a Markdown version (add `.md` to the URL); the index is https://docs.hedera.com/llms.txt.
- Hedera Skills plugins, enabled in `.claude/settings.json`:
  - `native-services-js` (HTS, HCS, x402)
  - `system-contracts` (HTS 0x167, Schedule Service 0x16b, HIP-1215)
  - `hiero-cli`
  - `hackathon-helper`: use its `validate-submission` at S5, and not its `hackathon-prd`, because our PRD is `docs/PRD.md`.
- Hedera testnet:
  - Chain ID 296; JSON-RPC https://testnet.hashio.io/api; HashScan https://hashscan.io/testnet.
  - Verify contracts with Sourcify: `npm run foundry:verify:testnet`.
- `hedera-forking` emulates HTS in fork tests (`npm run foundry:test:testnet`). Whether it emulates HIP-1215 scheduled calls is not checked, so check 1 runs on real testnet.
- ENS: use the official ENSv2 Sepolia deployment. A Mumbai winner had to migrate off an older test deployment mid-event.
- SDK and framework versions change fast. Read the current docs, or the installed package's docs in `node_modules/`, before writing code against them.

## Verified SDK patterns (only code you have seen work; copy from here, don't re-derive)
- Testnet fork tests (Dec 4): `cd packages/foundry && forge test --fork-url https://testnet.hashio.io/api --chain-id 296 --ffi`. All 6 sample tests pass, including the 3 `HtsTokenCreator` HTS tests that plain `forge test` skips.

## Error → fix log (facts learned the hard way)
| Error / symptom | Cause | Fix |
|---|---|---|
| | | |

## Decided: do not revisit
- Sponsors: Hedera Smartest DeFi + ENS only (depth beats breadth; see PRD §10).
- Stack: Scaffold HBAR blank + Foundry + npm. Foundry was picked over Hardhat for `hedera-forking` fork tests of HTS calls.
- Git hooks: lefthook only (gitleaks before commit, `forge test` before push).
  - The scaffold's husky and lint-staged were removed.
  - Its Hardhat-only CI workflow was not copied, because it would fail on every push.

## Conventions
- One PR-sized change per commit; no giant commits (judges check history).
- Branches: `a/<area>`, `b/<area>`; merge to `main` at sync points.
- Nothing is "done" until its tests pass. `main` stays green.
- Build against mocks that match the locked interfaces. Remove every mock before the final deploy, and say in the README what is real and what is simulated.
- Blocked for more than 30 minutes? Say so in the team chat and take the fallback written in `docs/TEAM_PLAN.md`.

## How to Work Efficiently (low context — this is the DEFAULT, no need to be told)
- The brain is **queried, not loaded**. Never read whole files or the whole `.agents/` tree "to get context."
- Lookup order for ANY task: (1) the ONE relevant `.agents/` file the task scope points to below, (2) at most 2–3 targeted reads. Full-file reads are the last resort.
- Pull ONLY the `.agents/` file the task scope points to — never preload all of them.
- This runs automatically for every task; the user does NOT have to say "use the second brain."
- One fact, one home. This file keeps the short, always-needed lists (rules, sponsor facts, verified patterns, error log, one-line decisions). `.agents/` keeps the longer why and the history. Never write the same fact in both.
- End every session with `/second-brain-close` (or `make second-brain-close`).

## Agent Routing Instructions
To prevent context dilution, general invariants and rules are split into modular guides. **Always read these files first based on the scope of your task:**

1.  **Identity, Dev Persona & Code Style Rules**:
    *   Location: `.agents/context/identity.md`
    *   Read when: Starting a new session or reviewing coding style, formatting, and response conventions.
2.  **Invariants, Tech Stack & File Map**:
    *   Location: `.agents/context/stack-and-rules.md`
    *   Read when: Touching anything that moves funds or signs a transaction, sponsor SDK calls, the locked shared interfaces, or secrets handling.
3.  **Historical Decisions & Migrations**:
    *   Location: `.agents/decisions/log.md`
    *   Read when: Seeking context on why a module was built/dropped, or checking migration history.
4.  **Active Roadmap & Technical Debt**:
    *   Location: `.agents/projects/active-backlog.md`
    *   Read when: Checking current backlog tasks or known tech debt.
5.  **Subsystem Notes & Load-Bearing Gotchas**:
    *   Location: `.agents/context/subsystem-notes.md`
    *   Read when: Editing a specific subsystem — holds the *why* and traps the code/wiki can't.
