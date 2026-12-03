# Docket: Team Split and Development Plan

> Deadline: **<day, time IST>**. Target submission: **1 hour earlier**.

## 0. The team at a glance

| | **Person A: <area>** | **Person B: <area>** | **Person C: <area>** |
|---|---|---|---|
| Owns folders | | | |
| Sponsor track | | | |
| Claude subagent | | | |
| Docs owned | | | |
| Workshops to attend | | | |

**Rule of thumb:** nobody edits another person's files. Shared files change only at a sync point, with everyone agreeing.

**Shared files (edit only at sync points):**
- `<interfaces path>`: the API everyone codes against (§2)
- `deployments/<network>.json`: deployed addresses
- `CLAUDE.md`, this file

## 1. What we're building (one paragraph everyone knows by heart)
<Paragraph.>

**Decisions already made (don't re-debate):**
-

## 2. Locked interfaces (agree at S0, then code against them)

```
<contract interfaces / shared types>
```

### Backend API (B serves, C consumes; C builds against fixtures with exactly this shape)

| Method | Path | Returns |
|---|---|---|
| | | |

## 3. Person A: <area>
**Goal:**
### Tasks
- [ ] A1. <Riskiest item first, with a time limit>
- [ ] A2.
### Done when
### Fallbacks (decide at S1)
-

## 4. Person B: <area>
**Goal:**
### Tasks
- [ ] B1. <Sponsor sandbox spike: get one real round trip working before anything else>
- [ ] B2.
### Done when
### Fallbacks (decide at S1)
-

## 5. Person C: <area>
**Goal:** a judge understands the whole product in 3 minutes from the screen alone.
### Tasks
- [ ] C1. Scaffold, then build every page against mocks
- [ ] C2.
### Done when
The whole demo script (§7) can be clicked through on the deployed URL, with no terminal.

## 6. Timeline and sync points

Fill in clock times once the hacking start is announced. T0 = hacking starts.
Leave slack in the schedule: the Surety team ran about 5 hours behind at the deploy checkpoint and still shipped.

| Sync | When | Clock (IST) | Gate |
|---|---|---|---|
| Step 0 | T0 → T0+1h | | Repo, CLAUDE.md, folders, agents, interfaces pasted in, README skeleton |
| **S0** | T0+1h | | **Interfaces locked. Everyone starts.** |
| **S1** | T0+4h | | Go/no-go on the riskiest sponsor integration. Pick fallbacks now. |
<!-- TODO(human): rows S2–S5 for a 72-hour async event (old 36h values: S2 T0+10h deploy, S3 T0+18h end-to-end, S4 T0+24h freeze, S5 T0+31h video). -->
| **S2** | T0+?h | | Everything deployed to testnet; real addresses and ABIs shared |
| **S3** | T0+?h | | End-to-end flow works on testnet. After this, fix only blockers. |
| **S4** | T0+?h | | Feature freeze. README draft done. |
| **S5** | T0+?h | | Rehearse the demo 3 times, record the video, run `/prize-check` |
| **Submit** | Deadline − 1h | | Submitted, with a 1-hour buffer |

**If S3 slips:** drop the stretch items in reverse priority order. Everything in the demo script must still work.

## 7. Demo script (3 min): the acceptance test

| Time | What the judge sees | Sponsor | Requirement it proves (`docs/PRIZES.md`) |
|---|---|---|---|
| 0:00–0:25 | Problem, in one line | | |
| | | | |
| | Failure path shown working (denied / held / reverted) | | |
| 2:35–3:00 | Proof (tx links, audit trail) and a one-line business model | | |

## 8. Working agreements
- **Git:** one branch per person, small commits, merge to `main` at every sync point. Judges check history, so no giant commits (`/commit-small`).
- **Ownership:** touch only your own files. Shared files change only at sync points.
- **Tests:** nothing is done until its tests pass. `main` stays green.
- **Secrets:** only in `.env` (git-ignored). Each folder has a `.env.example` listing variable names only.
- **Blocked for more than 30 minutes?** Say so in the team chat and take the fallback.
- **Claude Code:** each person runs their own session with their subagent. Everyone uses the same `CLAUDE.md` from `main`.
- **Sync points:** run `/sync`.

## 9. Open items to confirm at S0
- [ ] Who is A / B / C?
- [ ] Sponsor sandbox credentials obtained?
- [ ] Testnet funds in every wallet (deployer, agent, signer)?
- [ ] Deployment target for the backend and frontend?
