# Design: a repo that agents can work in (ADR)

An architecture decision record for how this repo is shaped for the agents that write nearly all of it: how fast and how safely an agent can find the code for a task, change it, and know the change is right. Written 2026-12-08 against `main` at `0d352cb` (0.9.14), from a spike: `node scripts/agent-inventory.mjs` reproduces the size and churn numbers below, and `npm run test:affected` is the spike's prototype. No addon Lua changes here, so there is nothing to check in a game client.

- **Status:** Proposed. Cliff parked the plan on 2026-12-08, so phases A1 to A4 are not started and the calls in §6 are still open. A0 (this record, the inventory script and the `test:affected` prototype) lands by itself, after 1.0.0 shipped on 2026-12-10.
- **Deciders:** Cliff.
- **Relation to earlier work:** [engineering-review.md](../research/engineering-review.md) (2026-10-13) gave the repo its edit-time check, its skills and [PATTERNS.md](../PATTERNS.md); they stay. The readability review of 2026-12-04 (a proposal for human readers, its seven findings listed in §8, its eight calls still open) proposed splitting the long files and adding maps; this record adopts both (D2, D6), gives them a threshold an agent sets, and covers what that review did not measure: what a task costs to read, how a change is verified, where two threads collide, and where the rules live.

## 1. The problem in one line

An agent that fixes one function in Chat reads about 130,000 tokens before it writes a line, cannot tell which of the 222 test files run that function short of a 17-minute full run, edits a checklist and a spec page that every other open branch is also editing, and follows a dozen rules that are written only in the project's memory and its briefs.

## 2. What the spike measured

"One read" below is what an agent's file reader takes in a single call: 2,000 lines or about 25,000 tokens, whichever comes first. Tokens are estimated at 3.5 characters each, so they are round numbers.

### 2.1 Reading

| | Files | Lines | About (tokens) | Over one read |
|---|---|---|---|---|
| Addon Lua (`Core/`, `Modules/`) | 225 | 100,500 | 1.36 million | 5 |
| Area tests (`scripts/tests/*.test.mjs`) | 182 | 89,742 | 1.95 million | 15 |
| Harness (`scripts/lib/`) | 61 | 17,368 | 0.26 million | 1 |
| Feature pages (`docs/features/`) | 12 | 518 | 0.12 million | 0 |
| Other docs | 31 | 22,913 | 0.69 million | 7 |
| Agent rules (CLAUDE.md, 13 skills, PATTERNS.md, the tests README) | 16 | 1,156 | 39,000 | 0 |

- **Five addon files do not fit one read:** `Core/Theme.lua` (5,000 lines, about 71,000 tokens: three reads), `Modules/Windows.lua` (2,973 lines, 43,000), `Modules/WindowsSocial.lua`, `Core/OptionsWindow.lua` and `Modules/UnitFrames.lua` (26,000 to 27,000 each, just over). The median addon file is 315 lines.
- **The tests are the bigger read.** They hold more text than the addon. Fifteen area tests are over one read and three are over three: `chat.test.mjs` (82,000 tokens), `options.test.mjs` and `quests.test.mjs` (78,000 each). `scripts/lib/wow-world.lua`, the game world every test stands on, is 48,000.
- **The checklist cannot be read at all.** `docs/SMOKE-TEST.md` is 8,703 lines and 965 KB, about 282,000 tokens; its section 33 alone is 5,900 lines. No agent reads it whole, so no agent knows what it already says.
- **A search hit in the spec is a chapter.** The feature pages are one paragraph per line: 518 lines hold 410 KB, 108 lines are over 1,000 characters, and the longest is 19,009 (about 5,000 tokens for one `grep` match). THEME.md is the same shape.
- **What a fix reads before it writes,** for an agent that follows CLAUDE.md ("read every file the task names in full, plus that feature's page") and adds a test: the rules every task reads (CLAUDE.md, PATTERNS.md, the tests README: about 24,000), the file, its feature page and its area test.

| A fix in | File | Feature page | Area test | With the rules |
|---|---|---|---|---|
| Chat | 20,000 | 7,000 | 82,000 | 133,000 |
| The options window | 26,000 | 14,000 | 78,000 | 142,000 |
| The theme | 71,000 | 15,000 | 50,000 | 159,000 |
| Unit frames | 26,000 | 10,000 | 31,000 | 90,000 |
| Game windows | 43,000 | 19,000 | 54,000 | 141,000 |
| The quest tracker's view | 9,000 | 8,000 | 78,000 | 118,000 |

The last row is the telling one: a 684-line file costs 118,000 tokens to work on, because of what stands around it.

### 2.2 Changing

- Since 2026-11-01: 2,550 commits and 375 merges. A commit touches 3 files at the median and 7 or more one time in ten. One new player-facing string can touch 18: the Lua, ten locale files, the feature page, the checklist, the tests.
- **Two files sit exactly on the scan's cap for top-level locals** (170; Lua stops loading the addon at 200): `Core/Theme.lua` and `Core/OptionsWindow.lua`. `Modules/Windows.lua` is at 167, `WindowsSocial.lua` at 159, `ClickCastOptions.lua` at 158. The next local in either of the first two fails the scan, so every change there starts by finding a table to hang it on.
- The addon holds 10,795 functions, each with its comment line and at most ten lines of body. That rule is what makes a function cheap to read and to test alone; it stays.

### 2.3 Verifying

| Run | Wall time here (4 cores, 15 GB) | What it runs |
|---|---|---|
| The edit-time check (one file) | under 1 s | the scan's rules on the file just edited |
| `npm run quality` | 6 s | the whole scan |
| `npm run test:quick` | 24 s | 41 files, 623 tests: the JS tests and the smoke, snapshot and freeze tests |
| The pre-push hook | about 1 min | quick, quality, baselines, TOC, luacheck, Lua 5.1 syntax |
| `npm run coverage` | 17 min 5 s (51 CPU-minutes, 3 workers) | 221 files, 6,438 tests, 89,170 lines at 100% |

- Between 24 seconds and 17 minutes there is nothing. `test:quick` logs in on each client, which reaches about half of the lines in `Core/` and `Modules/` (52%), and runs none of the area tests, so an agent iterating on a fix either guesses which area tests matter or pays for the suite. Hunt 67's note records the cost of guessing: a fix passed the quick run and broke `profiles-machine` and `core`, which only the full run showed.
- The full run is the merge gate (no pull request runs a test in CI): since 2026-11-10 every merge is preceded by at least one, and there have been 234 merges since.
- Editing a Lua file while coverage runs shifts line numbers under it and reports lines as missed that were not; the run does not notice. Agents are told not to touch the tree for those 17 minutes.
- A coverage run's hits files could not say which test file ran what: a worker runs several test files in a row and each one's file repeated every earlier one's lines (of the 38,134 lines in one worker's first file, all 38,134 were in its second). The prototype fixes that (§5, D1).
- **What no agent can do:** `docs/SMOKE-TEST.md` holds 1,399 in-game steps; `docs/smoke-results.json` holds a pass for 12 of them, a skip for 652 and a partial or a fail for 32. Agents write steps far faster than one person can play them. Nothing in this record changes that; §7 says what would.

### 2.4 Colliding

The files most commits touched since 2026-11-01:

| Commits | File | Why everyone meets there |
|---|---|---|
| 377 | `docs/SMOKE-TEST.md` | every change appends its steps to the end of section 33 |
| 132, 122, 99, 96 | four feature pages (game windows, look and layout, town and gear, unit frames) | a paragraph is one line, so two edits to one paragraph always conflict |
| 148, 89, 82 | the `options`, `quests` and `chat` tests | one test file per area, over 3,000 lines each |
| 112, 73 | `Core/Theme.lua`, `Core/OptionsWindow.lua` | the two largest Core files |
| 105 to 116 | each of the ten `Locales/` files | one line per new string, in ten files |
| 99 | `scripts/tests/login-scope.json` | written by a probe, changed with most new test cases |
| 98 | `scripts/lib/wow-world.lua` | the one test world, 3,081 lines |

- **Step ids are handed out through the project's memory.** A thread reads "next 33.1084" from a note, takes a range, and writes the new "next" back; two threads that start together take the same range. The skills say something else again (a sub-step in the step's own section, `9.4a`), which is not what anyone does.
- Git treats two appends at the same place as a conflict, so the tail of section 33 conflicts between any two open branches that add a step.

### 2.5 Where the rules live

| Rule | Written in | Checked by |
|---|---|---|
| Commits carry only Cliff's identity, no co-author or session lines | CLAUDE.md, project instructions, memory, every brief | nothing. A cloud container's default identity is `Claude <noreply@anthropic.com>` and its harness asks for the trailers, so each agent overrides both by hand on every commit, rebase and stash pop. It nearly holds: of the 2,920 commits Cliff and the agents made since 2026-11-01, none has another author and one (2026-11-08) carries the trailers. |
| Never push from a linked worktree | memory, every brief | stale. The hook has cleared git's environment since 2026-11-12 and a test holds it; the spike pushed from a linked worktree through the whole hook and the repo came out whole. |
| No new top-level local in `Core/Theme.lua` | memory, every brief | the scan (170), so the brief line is spare |
| Run coverage once, at the end; touch nothing while it runs | memory | nothing |
| Run suites one at a time on a small machine | CLAUDE.md | the test slot (`scripts/lib/test-slot.mjs`): checked |
| Set up the container: `apt-get update` first, then Lua 5.1, luarocks, luacheck 1.2.0, typos | memory | nothing. Without the update the install fails; the spike hit it. |
| `npm install` | CLAUDE.md | it rewrites `package-lock.json` under npm 10 (30 lines; `.nvmrc` asks for Node 24, the container has 22), which then rides along in a commit made with `git add -A`. `npm ci` does not. |
| Reserve smoke step ids | memory | nothing |
| Branch names | CLAUDE.md says `work/<phase>`; a cloud thread is given `claude/project-thread-…` and may push nowhere else | the two disagree |
| What "done" is, where the spec is | CLAUDE.md says `quality` and `coverage`, and `docs/features/`; the project's topic text still says `verify` and `coverage`, README.md, and a `full-tests` label that is retired | the two disagree |
| Which model does what | CLAUDE.md (Haiku, Sonnet, Opus by task); the coordinator's notes (one default for every thread) | the two disagree |
| No "Generated with" footer in a PR body | CLAUDE.md, project instructions | cannot be: the cloud tool adds it after the body is sent, and a repo cannot stop that |

A bug hunt is the workflow run most often (72 so far) and has no skill: each hunt copies the last one's plan and its hunter, reviewer and fixer prompts (about 23 KB) from one project folder to the next.

### 2.6 What already works and stays

The edit-time check after every edit; the thirteen skills; PATTERNS.md; the headless client with its secret and taint rules; the 100% line floor; the test slot; the scan's ratchets, which only go down; one feature page per area as the spec; the local gate before a merge; and the rule that a function is ten lines with a comment. These are why unreviewed agent code is safe to merge here, and nothing below weakens one.

## 3. What "made for agents" means here

Targets a test can hold:

1. **One read.** Every file an agent is told to read whole fits one read. Today 21 do not (5 addon files, 15 area tests, the test world).
2. **A search hit is a sentence.** No line of a spec page or a checklist is longer than a sentence, so `grep` returns the fact and a diff shows what changed.
3. **Minutes, not a suite.** A change inside functions gets an answer from the tests that run those functions in under three minutes. The full run stays the gate before a merge.
4. **No shared tail.** Two threads working in different areas never edit the same line, and no id is handed out by hand or through memory.
5. **A rule is checked, or written once.** Every standing rule is held by a hook or the scan, or it is in CLAUDE.md. None lives only in memory or a brief, and no two places disagree.
6. **One command to start.** A fresh container goes from clone to a green quick run with one command that leaves the tree clean.

## 4. Options considered

| Option | What it is | Why not on its own |
|---|---|---|
| Leave it; lean on larger context and more review waves | Models read more each year, and the hunts catch what slips. | The cost is per token and per run: every hunt lot rereads the same long files, and every merge pays 17 minutes. Collisions and rules outside the repo do not shrink with context at all. |
| A folder per area: its Lua, tests, spec and steps together | The best locality an agent could have. | 157 script files and 23 site files name addon paths (the readability review counted them), and the TOC's load order is the layout. Worth another look once D2's splits have shown where the seams are. |
| Split everything small now | No file over 500 lines. | 225 files become several hundred, each split turns file locals into `ns` fields, and the files under one read cost an agent nothing today. Splitting the 21 over the line gets the gain. |
| Relax the rules that cost effort (ten lines, 100% coverage) | Fewer hoops per change. | They are what let agent code merge without a human reading it. The readability review deals with how the ten lines are counted; that is its call, not this record's. |
| More prose: a longer CLAUDE.md, longer briefs | Write every trap down. | Prose rules are the ones that drifted (§2.5). A rule should cost a reader nothing until it is broken. |
| Tools around the layout as it is (adopted) | Pick tests from coverage, hold files to one read, break lines at sentences, give each PR its own steps file, turn rules into checks, generate the map. | Six small mechanisms. Phased in §7 so each lands alone, at a quiet moment, by script where files move. |

## 5. Decision

Adopt the six targets, each with the smallest mechanism that holds it. D1 is built as the spike's prototype; the rest are specified here and built after 1.0.0.

### D1. Tests picked by what the change touches

**What it is.** `npm run test:affected` runs the quick run, then only the area tests that enter the functions the branch changed. `--list` prints the choice and runs nothing.

**Mechanics.**

- A coverage run already leaves one hits file per test file. `scripts/tests/setup.mjs` now clears the worker's record after each dump (`forgetHits`), so a hits file holds that test file's own lines. The merged total is the same union: the prototype's own full run reached 89,170 of 89,170 lines with the same 17 one-line functions never entered, in 16 min 10 s, and its hits folder is 25 MB where the run before it left 56 MB.
- `node scripts/test-affected.mjs --build` turns the hits into `scripts/test-map.json`: for each addon file, the test files that enter each named function, and the file's three "home" tests (the ones that enter the most of it). A function counts as entered when a line strictly inside it ran, or, for a one-line function, when the Lua 5.1 engine marked it entered; the lines that only define a function run in every test and count for nothing.
- The map is keyed by function name, so it survives the line drift between two releases. It is about 290 KB, one addon file per line, and holds 9,447 functions over 222 test files. The median function is entered by 7 test files and 1,738 by exactly one. (The map committed with this record was rebuilt on 2026-12-13 from a full run with `main` at `e03e5f8` (1.1.0) brought in: about 310 KB, 9,957 functions over 235 test files and 242 addon files, the median still 7.)
- A third of the functions (3,025) are **wide**: more than 25 test files enter them, because they run at nearly every login. For those the map keeps the count, not the list, and a change to one selects its file's home tests and says so ("`SI.Refresh` runs in 178 test files").
- A diff against the merge base with `origin/main` (commits and uncommitted edits both) gives the changed lines; a line inside a function selects the tests that enter it. A changed test file selects itself. A change to the harness, a helper or baseline beside the tests, the TOC, a string table or a library selects everything.
- A changed comment or blank line selects nothing, but a hunk that takes code away and leaves none (a statement deleted or commented out) counts where it was. A new addon file, which the map cannot know, is named and selects nothing. What it cannot attribute it says: a line of code outside every function (a table at file scope) or a function the map does not know (new or renamed) falls back to the file's home tests and is printed as a guess, like a wide function.

**What the replay showed.** Run on 2026-12-08 over the 1,865 commits since 2026-11-01 that changed addon Lua, with that day's map and this machine's time for each test file (before the review of 2026-12-13 added the removed-code rule and widened what selects everything, so the shares below are a little low):

| | Test files selected (of 180 area tests) | Share of the suite's test time |
|---|---|---|
| The median commit | 4 | 5.5% |
| Three commits in four | 14 or fewer | 14% or less |
| Nine in ten | 31 or fewer | 29% or less |
| The mean | | 15% |

- Two of them run for real: a 4-file selection took 40 seconds and a 13-file one 1 minute 36, each after the 24-second quick run, against 16 to 17 minutes for the suite. End to end, a one-line edit to a width helper in `Modules/Chat.lua` selected the 19 test files that enter it, and the quick run plus those took 2 minutes 8 seconds.
- 716 commits (38%) mapped every changed line of code to a list of tests. 800 (43%) touched at least one wide function, 641 (34%) a line of code outside every function, and 163 (9%) the TOC or the harness, which runs everything.
- The replay flatters one case: a function that was new in its commit is in today's map, so "not in the map" shows for 87 commits where a live run would show it for every new function.

**Where it is used.** While iterating, in place of "guess the area test": the `fix-bug`, `fix-visual-issue`, `polish-module` and `add-setting` skills say `npm run test:affected` where they say `npm run test:quick` today, and a hunt's fixer runs it before handing a fix back. The release route (`scripts/release-local.mjs`) rebuilds the map from its own coverage run and commits it with the release, so no branch ever edits the map and it is never more than one release old.

**What it does not do.** It does not replace the full run before a merge: a map from the last release cannot know a test added since, a change at file scope is a guess, and a wide function gets its home tests, not everything that runs it. §7's last phase says how to find out how far it could.

### D2. One read per file

**The rule.** A file an agent is told to read whole is at most 2,000 lines and 88 KB. The scan counts the files over it as a report-only rule (`over-one-read`, baseline 21) that only goes down, like its other ratchets.

**The order,** by what each costs today: `Core/Theme.lua` first (three reads, and on the locals cap), then `Modules/Windows.lua`, then `Core/OptionsWindow.lua` (on the cap), `Modules/WindowsSocial.lua` and `Modules/UnitFrames.lua`. This is the readability review's second finding with an agent's threshold on it: its sixth and seventh files (Nameplates, Chat) already fit one read and can wait.

**Tests split with their file.** When a file splits along its section markers, its area test splits along the same seams in the same PR, and the map says which cases enter which section. The three tests over three reads (`chat`, `options`, `quests`) split by sub-area on their own, as pure moves; each split also thins a file that 82 to 148 commits met in.

**What stays as that review left it:** pure moves, `Core/Theme.lua` keeps the colour and font tokens, no folders, no renames beyond the split. A split relieves the locals cap in the two files that sit on it.

### D3. A search hit is a sentence

**The rule.** In `docs/features/`, `docs/THEME.md` and the checklist, a line holds one sentence. Markdown joins the lines of a paragraph, so the rendered page does not change by a character. A list item's later sentences are indented under it.

**Why.** A `grep` for a setting returns its sentence, not 19,000 characters around it. A diff shows the sentence that changed. Two threads that edit different sentences of one paragraph merge cleanly, where today any two edits to a paragraph conflict; after the checklist and the options test, these pages are the most-edited files in the repo.

**Mechanics.** A script does it (`scripts/reflow-docs.mjs`): deterministic, splitting only at a sentence end outside code spans, links and brackets, and checked by rendering each page before and after to the same text. A branch open across the reflow settles its conflict by taking its own version of a page and running the script again. The lint's note on MD013 changes from "one paragraph per line" to "one sentence per line", and the scan gets a report-only count of doc lines over 500 characters.

**One thing first.** The site checks that phrases it quotes are still in these pages with a plain substring match (`readmeSays` in the site's `scripts/lib/features-content.mjs`), so a phrase that crosses a sentence end would stop matching. The site folds runs of white space to one space before it compares (one line, its own small PR), and the reflow merges only after the site's `npm run check` passes against the reflowed pages.

### D4. No shared tails

**The rule.** A pull request's in-game steps live in their own file, `docs/smoke/<PR number>.md`, with ids `<PR number>.<n>` (`941.1`, `941.2`). The number is the id's first part, so no two threads can take the same id and nothing is reserved anywhere.

**Mechanics.**

- The existing checklist is split by script into one file per section under `docs/smoke/` (section 33 into files of a hundred steps), every id unchanged. `docs/SMOKE-TEST.md` stays as the front page: how to run it, the probe, the core path, and a generated table of the files with how many steps each holds and how many have a result.
- `smokeSteps` in `scripts/lib/smoke-results.mjs` reads the folder; the id pattern already admits `941.1`; the ledger, the release check and the `triage-game-report` skill follow. The skills that say "a sub-step like `9.4a`" say this instead.
- A thread opens its draft PR before it writes a step, which CLAUDE.md already asks for (drafts cost no CI), so the number exists when it is needed.

**Left alone for now:** `docs/CHANGELOG.md` and `Core/WhatsNewNotes.lua` (29 and 36 commits in five weeks), the locale files (sorted inserts, which rarely conflict), and `login-scope.json` (generated; a conflict is settled by running its probe again).

### D5. A rule is checked, or written once

| Rule today | Becomes |
|---|---|
| Cliff's identity only, no trailers | `.githooks/commit-msg` refuses a commit whose author or committer is not the identity CLAUDE.md's attribution section names, or whose message carries a `Co-Authored-By` or `Claude-Session` line, and says how to fix it. `npm run setup` sets that identity in the clone's own git config, so no command needs `-c user.name=…` again. |
| Container setup | `npm run setup`: `apt-get update`, Lua 5.1, luarocks, luacheck at the version CI pins, typos, `npm ci` (never `npm install`), the identity, then `npm run test:quick`. One command, a clean tree. CLAUDE.md's "Commands" opens with it. |
| Coverage: touch nothing while it runs | `scripts/coverage-lua.mjs` fingerprints `Core/` and `Modules/` when it starts and when it ends, and a run whose tree changed says so and fails, instead of reporting lines as missed. |
| Never push from a worktree; no new Theme local | retired from the briefs and the project's memory: the hook and the scan hold them. |
| Branch names; what "done" is; where the spec is; which model | CLAUDE.md's Working method says "the branch your session was given, otherwise `work/<phase>`". The project's topic text is Cliff's to edit; §6 has the wording. The model table in CLAUDE.md is the one source and the coordinator's default follows it, or CLAUDE.md is changed to say what is really done. |
| The PR footer | a "Traps" list of at most ten lines at the end of CLAUDE.md, for what no check can hold: this one, and `gh api` being the only GitHub route in a cloud thread. |
| The tests README (14,000 tokens before a first test) | `scripts/tests/CLAUDE.md`: one page of the rules for writing a case, which an agent's tooling loads when it works in that folder; the README stays as the reference it links into. |
| Bug hunts and spikes | two skills: `bug-hunt` (lots, lenses, the proof rule, the ledger, the game sheet, the decisions file, written once from hunt 67's folder) and `spike-adr` (measure with a script the record names, options, calls, phases; this record's own shape). |

After this a brief is what CLAUDE.md already says a brief is: the issue or phase, the branch, the files, the default picked. Its checklist of traps is gone because the traps are.

### D6. A map that cannot drift

**What it is.** `docs/AREAS.md`, written by a test from the repo the way `RESKIN-COVERAGE.md` is: for each area, its Lua files (from the TOC's order and the file prefixes), its feature page, its home tests (from D1's map), its options page and its steps files. A brief says "area: Chat" and the agent has the six paths.

**Why generated.** The readability review's fourth finding asked for four maps written by hand. The hand-written plans under `docs/handoff/` are the repo's own example of what happens to those: they carry the old repo name and line numbers that have moved. A map a test writes fails the quick run when it is out of date.

## 6. Calls for Cliff [DECIDE]

Each has a recommendation, and each stands on it unless Cliff says otherwise before its phase starts (§7).

1. **Keep `npm run test:affected` and commit its map (D1).** Recommended: yes. It is the one piece already built, it changes no addon code, and the merge gate stays as it is.
2. **Hold commits to Cliff's identity with a hook, and let `npm run setup` set it (D5).** Recommended: yes. It affects Cliff's own machine only if he commits there under another name or address; then that identity is added to the hook's list.
3. **One sentence per line in the feature pages, THEME.md and the checklist (D3).** Recommended: yes, by script, right after a release when the fewest branches are open. It reverses "the docs never hard-wrap" for those files only; the pages render the same.
4. **Steps in a file per PR, ids by PR number; the checklist split by section (D4).** Recommended: yes. Cliff reads steps per PR and per section instead of one 965 KB page, and the front page links them.
5. **Split the five files over one read, Theme first (D2).** Recommended: yes, after 1.0. This is the readability review's call to lift the no-splits stance; its other seven calls are not needed for this record and stay open there.
6. **The project's topic text.** Recommended wording, replacing the "How work is done" list: "Follow CLAUDE.md exactly; the spec is `docs/features/`. A change is done when `npm run quality` and `npm run coverage` pass on the branch with main brought in. Nobody can run the game: every PR lists what needs an in-game check. Ask me before any [DECIDE] task, a new top-level folder, or third-party code or art." The lines about `work/<phase>` branches, `npm run verify` and the `full-tests` label go: CLAUDE.md covers the first two differently now and the label is retired.

## 7. Build order, cost and the stop rule

| Phase | What | Touches | Size |
|---|---|---|---|
| A0 (this PR) | This record, `scripts/agent-inventory.mjs`, the `test:affected` prototype with its map | `scripts/`, `docs/`; no addon Lua | built |
| A1 | D5 whole (the hook, `npm run setup`, the coverage fingerprint, CLAUDE.md's edits and Traps, `scripts/tests/CLAUDE.md`, the two skills), D6's map, D2's report-only count, the release route rebuilding D1's map, the skills naming `test:affected` | `scripts/`, `.githooks/`, `.claude/`, docs; no addon Lua | one PR, small |
| A2 | D3 and D4: the site's white-space fold first, then the reflow and the checklist split, both by script, in the hour after a release | docs, `scripts/lib/smoke-results.mjs`, the release check, three skills; one site PR | one addon PR, one site PR |
| A3 | D2: Theme as the pilot, then the other four with their tests; the three long tests | addon Lua (pure moves), tests, the site's and scripts' paths | the readability review's steps 3 and 4, one PR per file family |
| A4 | Measure D1: for every full run that fails before a merge, record whether `test:affected` had selected the failing file | a line in the PR body | no code |

**Order.** A1 touches nothing a player or another branch sees and can start the day 1.0.0 is out. A2 moves the most-edited docs, so it runs when the fewest branches are open and is done by script so that a late branch can repeat it. A3 waits for A1 (the map and the count) and for call 5.

**The stop rule.** A4 decides whether the gate can change. If, over the next 50 merges, no full-run failure falls outside what `test:affected` selected, a later call can make the gate "affected on every merge, the full run nightly and before a release". As a gate a wide function would have to select everything, and 43% of commits touch one, so the most that could save is about half of the full runs. If failures do fall outside it, the gate stays and the selection stays an iteration tool, which is all this record claims for it.

**What this does not do.** It does not make in-game checking faster: 1,399 steps with 12 recorded passes is a limit on what can be called verified, and only a person playing, or the agent-run UI checks through computer use that started on 2026-12-07, moves it. It does not change the ten-line rule, the coverage floor or any game rule. It does not remove the PR footer. It does not touch the project's memory beyond retiring two stale cautions; trimming that is the coordinator's job and outside the repo.

## 8. Earlier findings and where they stand

The readability review (2026-12-04), finding by finding:

| Finding | Here |
|---|---|
| R1. The ten-line rule counts physical lines, so lines get packed | not this record's; stays open there |
| R2. Seven files over 1,400 lines | adopted as D2 with the one-read threshold: five files now, their tests with them |
| R3. Module-table functions used only in their own file | not this record's |
| R4. No map from a feature to its files | adopted as D6, generated instead of hand-written |
| R5. Colliding module aliases | not this record's |
| R6. Enable at the bottom, no contents line | not this record's; a split under D2 follows whatever is decided there |
| R7. History in comments, PATTERNS.md as prose | not this record's |

The engineering review's section "Tools and practices that help agents write better code" is built (the hook, the skills, PATTERNS.md, annotations). Its F5 (the ten-line rule rewards long lines) is R1 above; its F10 (Theme's local count) is D2.

## 9. Appendix: the 21 files over one read

| File | Lines | KB | About (tokens) |
|---|---|---|---|
| `Core/Theme.lua` | 5,000 | 244 | 71,000 |
| `Modules/Windows.lua` | 2,973 | 148 | 43,000 |
| `Modules/WindowsSocial.lua` | 1,842 | 92 | 27,000 |
| `Core/OptionsWindow.lua` | 2,028 | 89 | 26,000 |
| `Modules/UnitFrames.lua` | 1,948 | 87 | 26,000 |
| `scripts/tests/chat.test.mjs` | 3,175 | 280 | 82,000 |
| `scripts/tests/options.test.mjs` | 3,410 | 268 | 78,000 |
| `scripts/tests/quests.test.mjs` | 3,365 | 266 | 78,000 |
| `scripts/tests/windows-social.test.mjs` | 2,089 | 186 | 54,000 |
| `scripts/tests/theme.test.mjs` | 2,260 | 170 | 50,000 |
| `scripts/tests/profiles.test.mjs` | 1,717 | 141 | 41,000 |
| `scripts/tests/windows-map.test.mjs` | 1,446 | 135 | 39,000 |
| `scripts/tests/windows-tabs.test.mjs` | 1,634 | 133 | 39,000 |
| `scripts/tests/strips.test.mjs` | 1,475 | 129 | 38,000 |
| `scripts/tests/windows-system.test.mjs` | 1,504 | 121 | 35,000 |
| `scripts/tests/auras.test.mjs` | 1,474 | 114 | 33,000 |
| `scripts/tests/windows-later.test.mjs` | 1,372 | 114 | 33,000 |
| `scripts/tests/units.test.mjs` | 1,364 | 105 | 31,000 |
| `scripts/tests/bars.test.mjs` | 1,453 | 104 | 30,000 |
| `scripts/tests/extras.test.mjs` | 1,204 | 96 | 28,000 |
| `scripts/lib/wow-world.lua` | 3,081 | 165 | 48,000 |

The docs over one read are the checklist (D4 splits it), `docs/smoke-results.json` (a ledger, read by script), two finished handoff plans, THEME.md and DESIGN-PRINCIPLES.md (D3's shorter lines make them searchable; they are reference, read by section), and the changelog.
