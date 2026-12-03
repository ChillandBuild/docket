# Docket: project memory

## What this is
<One sentence.> Full spec: `docs/PRD.md` (the source of truth). Team split and timeline: `docs/TEAM_PLAN.md`.
Prize requirements we must meet: `docs/PRIZES.md`. Read the relevant PRD section before touching a module.

## Stack
<!-- Delete the folders you don't use. -->
- `contracts/` <Solidity version + Foundry or Hardhat, network, EVM version>
- `backend/`   <language and framework, what it does>
- `frontend/`  <framework + wallet libraries>
- Shared interfaces: `<path>`. These are locked; change them only at a sync point with the whole team's agreement.

## Ownership (don't edit other people's files)
- A (<area / sponsor>): <folders and files>
- B (<area / sponsor>): <folders and files>
- C (<area>): <folders and files>

## Non-negotiable rules (never relax these while coding)
1. <The money or security rule that must always hold.>
2. Secrets live only in `.env` (git-ignored). Never commit or log keys, tokens or raw user identifiers.
3. Anything the browser or a user reports is untrusted until the backend or a contract checks it.
4. <Sponsor-specific rule, e.g. "<X> results are validated server-side only.">

## Sponsor facts (from docs and workshops; check these before relying on memory)
- <Sponsor>: <endpoint, network, chain id, required config, gotcha found>
- SDK and framework versions change fast. Read the current docs, or the installed package's docs in `node_modules/`, before writing code against them.

## Verified SDK patterns (only code you have seen work; copy from here, don't re-derive)
- <Sponsor / call>: <minimal working snippet or file:line>

## Error → fix log (facts learned the hard way)
| Error / symptom | Cause | Fix |
|---|---|---|
| | | |

## Decided: do not revisit
- <Decision> (why, in one line)

## Conventions
- One PR-sized change per commit; no giant commits (judges check history).
- Branches: `a/<area>`, `b/<area>`, `c/<area>`; merge to `main` at sync points.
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
