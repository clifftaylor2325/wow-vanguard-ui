---
name: fixed-by-morning
description: "The daily Fixed by morning run for Vanguard: read the night's bug reports (the site's form, Cliff's bug log, Test mode results), turn each new error into a failing test and a fix, merge the low-risk ones, put the high-risk ones on Cliff's card, ship them in a beta, and keep the fixes ledger. Use when the daily trigger fires, or when Cliff asks to run it."
---

# Fixed by morning

A player's report becomes a failing test, then a fix, then a beta, without anyone asking. The run is the same every day, so it reads like a checklist. It never invents a bug: every fix starts from an error someone saw.

## 1. Gather what is new since the last run

- **The site's form.** Issues labelled `from-site` and `bug` opened or commented on since the last run: `gh api -X GET search/issues -f q='repo:clifftaylor2325/wow-vanguard-ui is:issue label:from-site updated:>=<date>'`. The body holds the player's `/vg report` block when they pasted one.
- **Cliff's bug log.** `VanguardDB.bugLog` in his saved variables, read as the `triage-game-report` skill says (The bug log on Cliff's computer). Only when this thread can reach his folder; otherwise say in the reply that it was not read.
- **Test mode results.** Issues labelled `test-mode`, and the `docs/smoke-results.json` entries recorded since the last run whose `result` is `fail`.
- The last run's date is the newest `fixed-by-morning` line in the project's memory; with none, the last 24 hours.

## 2. One issue per distinct error

Group by the error text's `<where>` and file (a line number drifts between versions; the message does not). Search before opening (`gh api -X GET search/issues -f q='repo:clifftaylor2325/wow-vanguard-ui <file> <words>'`) and comment on the existing issue instead of opening a twin. An entry from a version older than the fix already on `main` is not new: comment with the fix's PR. Label each `bug`, and `from-site` when a player sent it.

## 3. Each error: a failing test, then the fix

- Write the test first (`add-harness-scenario`): it must fail on `main` with the report's own error text. An error the harness cannot reach (a game call it lacks) gets the call first (`add-game-api`). If neither can reproduce it in an hour of work, leave the issue open with what was tried, and go on.
- Then the fix (`fix-bug`, or `fix-visual-issue` for a look report), one branch and one PR per day's run (the few-PRs rule): every fix of the night in one PR, one commit per issue, each commit's body naming its issue.
- The PR body closes every issue it fixes with GitHub's own words, one line each: `Fixes #123`. The ledger (step 6) reads those lines; an issue named any other way never shows as fixed.

## 4. The gate, then low or high

- Bring `main` in, then `npm run quality` and `npm run coverage` (100%), and one `/code-review` of the diff (`ready-pr`).
- `node scripts/risk-tier.mjs` says the tier. **Low** (look, text, tests, or only modules asleep in fights): mark the PR ready and merge it on the gate. **High** (anything that can run in a fight, secure or protected code, hidden values, saved-variable migrations): mark it ready and put a merge card in front of Cliff; nothing high merges without his tap.

## 5. Into the beta lane

After the run's PR merged (low) or Cliff tapped it in (high), ask the release thread for a beta (`release` skill, lane `beta`: `v<version>-beta<N>`), never a release: a beta reaches only players who chose betas, and Test mode plays it. When the version's beta already went out today, the next one is `-beta<N+1>` tomorrow. Never push a tag from this run.

## 6. The ledger and the reply

- `node scripts/fixes-ledger.mjs --since <date> --summary` gives the night's sums (fixes, from the site, median hours to fix, shipped); `--out <file>` writes every line (issue, title, reported, pull, merged, hours, the first beta and release that carried it) for the site's Fixes page.
- Reply in one short message: what came in (counts by source), what became which issue, which PR fixes them and its tier, what could not be reproduced, and the ledger's sums. Save the run's date and one line of counts to the project's memory as `fixed-by-morning <date>: ...`.
- A night with nothing new says so in one line and opens nothing.

## Never

- Never close a report without a fix that merged, or a reason in the issue.
- Never merge a high-tier fix, push a tag, or post outside the repository without Cliff's card.
- Never quote a player's name, realm, guild or chat from a report in an issue title, a commit or the ledger.
