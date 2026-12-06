# Historical Decisions & Migrations

## Migration Index
None yet. No database and no deployed contracts.

## Decisions

| Date | Decision | Why | Rejected |
|---|---|---|---|
| 2026-12-04 | Repo created from the hackathon kit's template with the kit's new-project script (16 files) | It is the path the kit was built for | Starting from an empty folder |
| 2026-12-04 | Local only, no GitHub remote (superseded the same day, see below) | Owner: local is enough for now | Private or public GitHub repo on day one |
| 2026-12-04 | The kit's root tooling and the kit's own .agents folder were not copied | Those files describe the kit, not this product. One of them states that no project code is allowed | Copying the kit root as a block |
| 2026-12-04 | A fresh second brain was scaffolded here instead | Project memory should start empty and be about this product only | Reusing the kit's notes |
| 2026-12-04 | Pre-commit hook is a gitleaks secret scan and nothing else | The stack is not chosen, and a leaked key is the one risk that does not depend on the stack | The kit's three other checks, which would block code commits and pushes here |
| 2026-12-04 | The rw-checks chain scripts, the submission checklist and the research notes stay in the Hackathon folder | Owner: not now | Copying them at repo creation |
| 2026-12-04 | Project and folder renamed from Broomstick to Docket | Owner's choice | Keeping the first name |
| 2026-12-04 | Stack: Scaffold HBAR 1.1.1 blank template, Foundry, npm workspaces | Hedera's recommended starter; Foundry brings hedera-forking for testnet-fork tests of HTS calls | Hardhat; the payments-scheduler template (a whole app to strip out) |
| 2026-12-04 | Hedera Skills via Claude Code plugins (4 of 9), not `npx skills add --all` | Only what A and B need; dev-intelligence and hackathon-prd clash with our own CLAUDE.md and PRD | All 9 skills copied into the repo |
| 2026-12-04 | Hedera Harness not installed | It builds whole features on its own branches, which clashes with the A/B split and is hard to attribute | Installing it for spec-driven feature runs |
| 2026-12-04 | Person A is Solai | Owner's choice | |
| 2026-12-04 | Private GitHub remote ChillandBuild/docket; made public at submission (S5) | Two people need one shared history, and judges read the commits | Staying local only |
| 2026-12-04 | B added the fee-exempt agent case (account G) to A's check4-hip991.mjs | Owner approved the cross-lane edit; the agent key's exemption is a PRD rule and was untested. G is not the topic owner and posts with no fee cap, so a failed exemption shows up as a charge | Leaving it for A to add after S1 |
| 2026-12-04 | Hedera docs MCP enabled for the project (`enabledMcpjsonServers` in .claude/settings.json) | Agents read current Hedera docs instead of memory (rule 9) | WebFetch of docs.hedera.com only |
| 2026-12-05 | Judge runs on openai/gpt-5.2 through Vercel AI Gateway (src/brain/gateway.ts); pickJudgeModel: AI_GATEWAY_API_KEY, then ANTHROPIC_API_KEY | No Anthropic key; the team's $5 free gateway credit covers OpenAI models but no Claude model. Strongest free model with strict JSON; ~$0.03 a ruling. Full entry: docs/DECISIONS.md | Groq (new adapter, open models easier to steer), Claude via the gateway (not on the free tier) |
| 2026-12-05 | The judge's evidence includes freeze status AND balance per account (readHoldings), for accounts chosen in code | The first live ruling rejected a half-true claim because the balance was missing; reading accounts named in objection text would let strangers steer reads (rule 5) | Waiting for a freeze read in A's module; reading accounts the objection names |
| 2026-12-05 | B writes requests to A in docs/handoff-B-to-A.md, mirroring A's handoff-A-to-B.md | One place per direction; it ships with the push | Chat-only requests |
| 2026-12-06 | Everyday mode is cut (CLAUDE.md cut list #2); the README says "not built" | Submission is today; the crisis hero now has AI-booked checkpoints that pass and swap (case-0004 rev 1), which covers H1 | Building the swap route on submission day |
| 2026-12-06 | Prem's session does A's remaining docs and chain steps (docs/FINISH_PLAN.md), owner-approved cross-lane work | Submission day; Solai keeps Railway and the Discord question | Waiting for A on every item |
| 2026-12-06 | Prem decides for the team from here (Solai busy with other work); Solai's items are done from Prem's session unless they need Solai's own key | Submission day, one decider avoids waiting | Waiting on A for each call |
