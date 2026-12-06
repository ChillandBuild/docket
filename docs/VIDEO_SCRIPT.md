# Video script (B10): 3:30, two speakers

Follows TEAM_PLAN §7 beat by beat. Speakers: **Prem** (brain, ENS, page) and **Solai** (Hedera, contract). Plain first-person speech. Read prices and names off the screen; do not memorise numbers.

**Event rules (TEAM_PLAN §7):** 2–4 minutes, at least 720p, our own voices, no speed-up, no AI voiceover, no music with captions instead of talking. Hedera allows up to 5 minutes, so 2–4 satisfies both.

**Status key.** READY = proof exists (link given). NOT BUILT = say the "instead" line or cut. Status checked against `docs/refs.md` and the code on 2026-12-06; the code is still moving, so recheck at S5.

## Facts that shape the recording

- A case window is at least 5 minutes ([staged-case.ts:17](../packages/agent/src/brain/staged-case.ts#L17)). The first checkpoint is booked at least 2 minutes after the window closes, later ones at least 60 s apart ([planner.ts:19-21](../packages/agent/src/brain/planner.ts#L19-L21)). In the case-0003 run, checkpoint 0 fired about 700 s after the true objection (timestamps in refs.md). So the story cannot be one continuous take. Record **three takes** (open + objections, refusals, checkpoint), and cut the waiting with a plain hard cut and an on-screen "a few minutes later". That is not a speed-up. Open question for the organisers: are hard cuts allowed? (TEAM_PLAN §7 only bans speed-up, AI voiceover and music-for-speech.)
- Who wrote the opening plan: case-0003, the only proven run, used a hard-coded STAGED plan with 2 checkpoints. A planner (model proposes, code clamps) is now wired in ([staged-case.ts:41-61](../packages/agent/src/brain/staged-case.ts#L41-L61), [planner.ts:1-9](../packages/agent/src/brain/planner.ts#L1-L9)) but refs.md has no run with it, and it allows 1 to 3 checkpoints. Say "the agent wrote this plan" only after rehearsal run 2 shows the log line "plan by <model>", not "the code baseline". Do not say "3 checkpoints" unless the plan card shows 3.
- A checkpoint refusal prints only a code (`NOT_FROZEN`), not which account was unfrozen. In refs.md the staged scenario was left with attacker A **unfrozen** too (row "Scenario staged…"). So before recording, freeze A first, or the line "refused because B is not frozen" may be false. Check with `npm run scenario:status -w @docket/agent`.
- Case names and bots: real names are `case-NNNN.docket.eth`, `kavya-bot.docket.eth`, `spam-bot.docket.eth`, `anon.docket.eth` (not `spam-bot.eth`). Next free case id after `case-0003` (used).

## Beats

### 0:00–0:20 Problem, live mainnet. Status: READY
Screen: home page, the live verdict card (mainnet, read only). Proof: refs.md "A9 live verdict inputs"; rule is plain code with no model ([verdict.ts:1-4](../packages/agent/src/api/verdict.ts#L1-L4)).
- **Prem:** "Two tokens on Hedera are both called USD Coin. This one trades near a dollar in a deep pool. This one trades far below it in a pool of a few hundred dollars. A price rule buys the cheap one. Docket's rule does not: it refuses the cheap one and says why. No model is involved in this one, so nothing can talk it into a different answer."
- Check the badge before recording. If it says "recorded Dec 5", say "this is a read we recorded on the fifth", not "live".

### 0:20–0:40 Everyday trade. Status: NOT BUILT
Missing: an everyday trade whose checkpoint passes ([proof/page.tsx:29-32](../packages/nextjs/app/proof/page.tsx#L29-L32) says so). Do not show `case-0041`.
Instead, screen: an open case page with its ENS name and countdown. Proof the name works: [ENS_USAGE rows 5-7](ENS_USAGE.md).
- **Prem:** "Every decision Docket makes becomes a case, and a case is a name on ENS. This one, case dash zero zero zero four dot docket dot eth, expires in ten minutes. That expiry is the clock. Anyone can read it, and anyone can object before it runs out."
- If the everyday trade gets built, restore the TEAM_PLAN line and mark it READY only with a tx link.

### 0:40–1:00 Crisis opens. Status: READY: case-0004 was planned by openai/gpt-5.2 (3 checkpoints, $0.70 ceiling, reasons on the case page) and run end to end (refs.md "Planner-made case"). Freeze attacker A before recording, or a plan reason that reads the chain will say A is not frozen yet
Screen: the case page (plan card), then Sepolia Etherscan for the case registration. Proof: refs.md case-0003 register and records txs; staged crisis: refs.md rows "A7 crisis scenario" and "Scenario staged".
- **Prem:** "We staged a crisis on testnet with our own token, USDX. All of this is staged and labelled: the token, the attacker, the issuer. An attacker minted coins from nothing, sold, and moved some to a second account. Docket's plan is to buy USDX back, but only once the attacker we know about is frozen. It does not know about the second account yet."
- **Prem, if the planner run is proven:** "The agent wrote this plan: which accounts must be frozen, how many checkpoints, how much each may spend. Code clamps every number to limits the model cannot move."
- **Prem, if not:** "We wrote this opening plan by hand. The agent's job is the trial."

### 1:00–1:30 The true objection, paid. Status: bot version READY; hosted guest version PROVEN as REJECTED (case-0005 seq 16, https://hashscan.io/testnet/transaction/0.0.11726222@1796566105.050781884: the judge refused a stale supply claim against live evidence); an upheld guest objection is not proven
Screen: the objection card on the case page, with the live line "ENS, read live: kavya-bot.docket.eth lists 0.0.… = the payer". Then the payout on HashScan. Proof: refs.md case-0003 seq 7 (upheld, add_frozen_account 0.0.11726218) and the 5 HBAR payout; same ruling first seen at case-0002 seq 6.
- **Prem:** "An objector, kavya-bot, our staged bot, paid two HBAR to say the second attacker account still holds coins and is not frozen. Plain code checks first that the account that paid is the account kavya-bot's ENS name lists. It is. The judge, GPT-5.2, checks the evidence and agrees. Code, not the model, decides the change is allowed, because it only makes the plan stricter. Now the plan also requires that second account frozen, and the objector is paid five HBAR: the fee back and three more."
- Missing: a judge filing this from a **hosted** page. The page is hosted (https://docket-ten-liart.vercel.app), but refs.md has no row yet for a guest objection filed from it (case-0005 is that run). Rehearse it on `localhost` first. A guest's own words may be ruled rejected, so keep the bot take as the safe one.

### 1:30–1:50 Refusals. Status: READY
Screen: the `anon` card (red "≠ the payer"), then the `spam-bot` card (REJECTED). Proof: refs.md case-0003 seq 8 (anon refused unread) and seq 9 (spam rejected, fee kept); [ENS_USAGE row 11](ENS_USAGE.md).
- **Prem:** "Two more objections. anon dot docket dot eth lists one account, but a different account paid. Refused, unread, no ruling. spam-bot paid, but it has no evidence. The judge rejects it, and the fee stays spent. The page checks the ENS name live, in your browser."
- Say plainly: the refusal is our agent's code and a log entry, not a blockchain revert.

### 1:50–2:20 Checkpoint refuses on HashScan. Status: READY (check which account first)
Screen: HashScan, the Docket contract's scheduled call, `CheckpointFailed(NOT_FROZEN)`. Proof: refs.md case-0003 "checkpoint 0 FAILED NOT_FROZEN" (scheduled call to Docket 0.0.11726732). Contract: README proof row 1.
- **Solai:** "Ten minutes pass, the name expires, and Hedera itself calls our contract. The contract looks at the chain again. A required account is not frozen. So it refuses, and nothing is bought. No bot sent this call; the contract booked it itself."
- Cut: "The old plan would have bought here at $0.64." Nothing in refs.md proves it.

### 2:20–2:45 Issuer wipes, plan re-booked, checkpoints pass. Status: READY (agent-driven: case-0004 revision 1, refs.md "AI-booked checkpoints PASS", README proof row 16)
The re-plan step ([replanCase, lifecycle.ts:304](../packages/agent/src/brain/lifecycle.ts#L304), `npm run tx:replan-case -w @docket/agent -- case-0004`) re-booked case-0004's plan in force: the gpt-5.2 plan plus the upheld objection, with the supply cap tightened to the live supply. It refuses anything looser. Run Dec 6, all 3 checkpoints passed.
Screen: HashScan, case-0004's three passed checkpoints (https://hashscan.io/testnet/transaction/1796532264.050401208). Proof: refs.md "AI-booked checkpoints PASS" (revision 1, all 3 PASSED, buys at about $0.32–0.33). Label the token and the freezes STAGED; the plan is the agent's. The older script-run rehearsal ("Hero on-chain rehearsal") is the backup.
- **Solai:** "Here the issuer froze the second account and wiped the stolen coins. The crisis is staged by us; the plan is the agent's. Its tighter plan, the one the objection forced, is booked again, all three checkpoints pass, and each swap on SaucerSwap has a minimum output the contract enforces."
- Do not say $0.43. case-0004 bought at roughly $0.32 to $0.33 (the rehearsal at $0.31 to $0.32).

### 2:45–3:10 Replays. Status: READY (recorded, not live)
Screen: the Replays page. Proof: [replays.ts:1-6](../packages/agent/src/api/replays.ts#L1-L6), [replays-data.json](../packages/agent/src/api/replays-data.json), test [replays.test.ts](../packages/agent/test/replays.test.ts); the page badge says "recorded replay, not live".
- **Prem:** "Two real incidents, re-run over public numbers we saved. Resolv's USR and the two USD Coins. A price rule treats any price under a dollar as a dip to buy. Each card says what that rule does and what Docket's rule does; read both lines off the screen. These are recorded, not live, and the page says what we could not verify."
- Read the "what we could not verify" line aloud once. Do not state a USR number that is not on screen.

### 3:10–3:30 Proof and what is staged. Status: READY except "file one yourself"
Screen: the Proof page; then the HCS log topic 0.0.11726225 on HashScan; then Sepolia names. Proof: [proof/page.tsx](../packages/nextjs/app/proof/page.tsx); refs.md.
- **Solai:** "Every step is on a public log on Hedera, and every transaction is on HashScan. It is all testnet and Sepolia."
- **Prem:** "Staged and ours: the USDX token, the attacker, the issuer, the bots, the guest accounts, and the opening plan's situation text and budget. Real: the contract's checks, the ENS names and refusals, the judge, the payouts. Not built: the everyday trade. This is for anyone who has to decide whether to trust an agent with a treasury."
- Missing: "file one yourself" uses the hosted URL (https://docket-ten-liart.vercel.app). Add the line once it has been tried in a private window.

## Timing if beats stay cut

Beat 2 and the "$0.64" line are replaced, not removed, so the total stays near 3:30. If a take runs long, shorten beat 7 first (it is the weakest claim), then beat 8.

## Rehearsal checklist (3 runs; A plays the judge)

- [ ] **Run 1, talk-through, no chain.** Read the script against the saved case-0003 page (snapshot) and the HashScan tabs below. Time each beat. Target 3:15–3:35.
- [ ] **Run 2, live case on localhost.** Stage the crisis (`tx:scenario attack`), freeze A, start the case with bots (`npm run tx:run-case -- case-NNNN 10 --with-bots`, as in refs.md). Check: both bot rulings match the script (kavya UPHELD and paid, anon REFUSED, spam REJECTED), and checkpoint 0 shows `NOT_FROZEN`. Note the real wait times.
- [ ] **Run 3, hosted, private window, no terminal.** Hosted URL: https://docket-ten-liart.vercel.app. A files a guest objection and one "unlisted" objection from the page. Record whether the guest one is upheld; if not, the bot take stays.
- [ ] After every live run: `npm run health -w @docket/agent`, treasury at least 25 HBAR ([staged-case.ts:37](../packages/agent/src/brain/staged-case.ts#L37)), guest accounts funded (backlog says about 6 page objections), `tx:scenario reset` when done.
- [ ] Say "STAGED" aloud each time you name USDX, the attacker, the issuer, a bot or a guest.
- [ ] Nobody reads a number that is not on screen.

## Recording checklist

- Screen recorder at 1080p or 720p minimum, microphone check, our own voices, no music.
- Browser tabs, in order:
  1. Home page (live verdict card).
  2. Case page for the recording case.
  3. Replays page.
  4. Proof page.
  5. HashScan: [Docket contract](https://hashscan.io/testnet/contract/0xad351ef140e32f5cb91eddf27945aae2c7516d0e); [objection seq 7](https://hashscan.io/testnet/transaction/0.0.11726219@1796471997.064427990) and its [5 HBAR payout](https://hashscan.io/testnet/transaction/0.0.11712196@1796472018.212811654); [anon refused](https://hashscan.io/testnet/transaction/0.0.11726221@1796471998.537652925); [spam rejected](https://hashscan.io/testnet/transaction/0.0.11726220@1796472002.415741751); [checkpoint 0 refused](https://hashscan.io/testnet/transaction/1796472697.043036208); [HCS log topic](https://hashscan.io/testnet/topic/0.0.11726225). These are case-0003 (the backup if the live take fails); swap in the new case's links after the live run.
  6. HashScan, hero rehearsal: [rev 1 checkpoint 0 passed](https://hashscan.io/testnet/transaction/1796379121.208882716), [checkpoint 1 passed](https://hashscan.io/testnet/transaction/1796379151.029315733).
  7. Sepolia Etherscan: [case-0003 registered](https://sepolia.etherscan.io/tx/0x63c7c8b1de815d690d96320007fcc64fb51fe481c93ed511f5238241f3c1d39f), [anon's hedera.account](https://sepolia.etherscan.io/tx/0xa89a35f0c4eaab7a5aae87e93cb00d34c33f92c45ab76284d23dcd5266f72712), [docket.eth registered](https://sepolia.etherscan.io/tx/0xa8d31442e69648b22345c7c2867c3b5c6dbc2b3f168c4c46256c8e3e0e12a742).
- Take order: (A) beats 1–5 up to the refusals, with the case open; (B) beat 6 when the checkpoint fires; (C) beats 7–9 from saved links. Say "a few minutes later" on screen between takes.
- Before upload: length 2:00–4:00, no sped-up clip, only our voices, STAGED said aloud, the README link and the live URL in the description, and every number spoken is visible on screen.
