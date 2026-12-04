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
