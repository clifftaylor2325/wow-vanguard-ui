# CLAUDE.md: Vanguard (WoW addon)

Read this before touching anything. README.md and the feature pages in `docs/features/` (one per area) are the spec for behaviour; this file is how to work in the repo.

## What this is

- Vanguard is a from-scratch UI suite (Lua 5.1) for WoW Forever, the 12.1 engine with vanilla content. TOC declares Interface 16001 (Forever) and 120105 (Retail 12.1.5).
- Formerly ForeverUI, renamed in 0.4.0. Use "Vanguard" in code, docs and player-facing text. "ForeverUI" and "/fui" appear only in migration notes. Slash commands are `/vg` and `/vanguard`.
- Version lives in `Vanguard.toc` (`## Version`). Bump it only as part of a release.
- Copyright Cliff Hearthvale (the author's in-game name, used in all public text), all rights reserved (LICENSE). Don't add third-party code or art without a license note in the right CREDITS file.
- You cannot run the game. Everything is verified through the headless test harness. Never claim in-game behaviour you did not observe; mark such work as needing an in-game check.

## Commands

```sh
npm install           # once; also turns on .githooks/pre-push (test:quick, quality, the baselines check, TOC, luacheck and luac if installed; --no-verify skips)
npm run test:quick    # JS tests + the Lua smoke tests (both clients, secret geometry); the fast run while iterating
npm test              # all tests (JS + Lua harness)
npm run test:slot -- <vitest args>   # npm test is this with no arguments; e.g. --project lua scripts/tests/chat.test.mjs
npm run verify        # npm test + code-quality scan
npm run coverage      # all tests with line coverage; floor is 100% (scripts/lua-coverage-floor.json)
                      # test, test:quick, test:slot and coverage wait for a free machine-wide test slot (1 under 12 GB of memory, else 2; VG_TEST_SLOTS sets it)
npm run lint          # luacheck (only if installed)
npm run media         # regenerate Media/ from scripts/lib/media-sources.mjs
npm run package       # dist/Vanguard-<version>.zip
npm run preview       # preview/*.png (needs Playwright)
npm run link:wow -- --wow "<Forever folder>"   # link the clone into the game for /reload testing
```

How long they take on a 4-core, 15 GB cloud box (measured 2026-12-08), so you can plan around them: `npm run test:quick` about 30 s, `npm run quality` under 10 s, the pre-push hook about 1 minute, `npm run coverage` about 20 minutes (every test). A run that waits for a test slot takes longer.

Before you say a change is done: `npm run quality` and `npm run coverage` must both pass (coverage runs every test, so `npm run verify` on top of it only runs the suite twice). Every new line of addon Lua needs a test that executes it.

**Tests run locally, not on pull requests** (Cliff, 2026-11-10). No PR runs a test in CI: `verify.yml` ("Quick checks") runs only spelling, the code-quality scan, the TOC check, luacheck, Lua 5.1 syntax, the release zip and the baselines against the base (`scripts/check-baselines.mjs`). Before an agent merges a PR, it brings `main` into the branch and runs the whole suite there, `npm run quality` and `npm run coverage` (every test, 100% floor), and the PR body says they passed and on which commit. A PR whose local suite is red does not merge. **For now CI runs no tests by itself** (Cliff, 2026-11-10): the suite took 45 to 60 minutes as one job, so the weekly run is off and `release.yml` runs the raid bench and the checks without the tests, until Cliff says to turn them back on (sharded CI and the Lua 5.1 engine have merged; whether to switch the weekly run back on is his call). The tests still run on the agent's machine before a merge, and from the Actions tab on demand (*full suite* → *Run workflow*, every test with the coverage floor). Before a release, run that hand-started suite on `main` or `scripts/release-local.mjs`, or say in the release thread that it was not run.

## Risk and approval

Cliff, 2026-12-09. Approval follows how bad it would be if the change were wrong, so Cliff's time goes where the harness can't see.

- **Low risk** (look, layout, text, docs, tests): the agent merges once the local run above and one `/code-review` of the finished diff are clean. A change that touches only files of modules asleep in fights (`fight = "asleep"`, docs/design/MODULE-LIFECYCLE.md 2.11) that no code awake in fights calls into is low by construction: `node scripts/risk-tier.mjs` says so (and names the callers when there are some), and says "high" for the paths below that are always high.
- **High risk** (code that can run in combat, protected or secure paths, taint, secret values, saved-variable migrations, release and CI workflows, attribution): Cliff approves with a card before it merges. These fail in the game, where nobody here can see them, or can't be undone. When the tier is unclear, say the risk in one line and ask.
- **Ask again only when the intent or scope grows.** Follow-up commits that stay within an approved review's comments land without another ask.
- **A change that is hard to classify is a design signal.** Shrink and isolate the risky path (login and startup, combat code) so most changes don't touch it, rather than adding review.
- **Broken `main` comes first.** Fix `main`, then bring the open branches up to date; branches don't each fix it on their own.
- **Safety is judged by outcomes**, not by review comments: reverts, fix-forwards (a later PR fixing what an earlier one shipped), Cliff's in-game bug reports and P1/P2 regressions. Each release reports them (the `release` skill); they say where the reviewer, the hunts or the tiers need tuning.

## Hard rules (the checks and tests enforce these)

- **Functions:** every function has a comment on the line directly above it, and its body is at most 10 lines of code. Nested functions count toward the parent. Checked by `scripts/lib/code-quality.mjs`.
- **Top-level locals:** a Lua file's main chunk holds at most 200 active locals, and past that the whole addon fails to load. The scanner fails a Core/ or Modules/ file above 170. Group the locals of one feature in a `do ... end` block (predeclare the few the rest of the file uses) or keep them on a table.
- **Player text:** goes through the string table, `L["English text"]`, with `ns.Format` for values (`docs/PATTERNS.md`). The `unwrapped-text` count in `scripts/code-quality-baseline.json` only goes down. `Locales/` is written by `scripts/i18n.mjs import`, never by hand.
- **Text fits:** `scripts/tests/textfit.test.mjs` fails on text cut short, running out of its frame or drawn over other text or a control, with every string a third longer as a translation might be. Leave the room or fit the label (`T.FitText`); `scripts/tests/textfit-baseline.json` lists the old overflows and only shrinks.
- **Things line up:** `scripts/tests/alignment.test.mjs` fails on two things that were meant to share an edge or a centre and miss by a pixel or a few. Put them on one edge or one `T.SPACE` step; `scripts/tests/alignment-baseline.json` lists the misses that are on purpose and only shrinks.
- **Hidden values:** `scripts/tests/blackout.test.mjs` hides every value Blizzard's API docs say the client can hide, through a fight in an instance, and fails on a new error. Guard the read (`ns.IsSecret`, `ns.PlainNumber`); `scripts/tests/blackout-baseline.json` lists the known findings and only shrinks. `npm run quality` and the edit-time check also follow those values through each function from the source (`scripts/lib/hidden-flow.mjs`, docs/DEVELOPMENT.md "Proved, not tested") and fail an unguarded comparison, sum, join or truth test; `scripts/hidden-flow-baseline.json` only shrinks.
- **Call arguments:** the test client raises the game's own usage error when addon code calls a documented game function without a required argument or with one of the wrong kind (`scripts/lib/wow-args.lua`, from Blizzard's API docs). Pass what the docs ask for. `Core/ReferenceNames.lua` is generated: when a test says it is out of date, run `node scripts/reference-names.mjs --write`. `scripts/tests/reference-baseline.json` lists where the test client differs from the game's own record and only shrinks.
- **Colours and font sizes:** only in `Core/Theme.lua`. Elsewhere use `T.RGB`, `T.Color`, `T.Text` or theme tokens.
- **WoW globals:** every new global the addon reads goes in `read_globals` in `.luacheckrc`. Addon globals go in `globals`.
- **Widget methods:** add a method to `scripts/lib/wow-widget-api.lua` only after confirming it exists in the 12.1 client (Blizzard's wow-ui-source or the API docs). Unlisted methods are nil in tests on purpose.
- **Libs/:** LibStub, CallbackHandler-1.0 and LibSharedMedia-3.0, kept unmodified. Don't edit them.
- **Media/:** generated. Change `scripts/lib/media-sources.mjs` and run `npm run media`. Never hand-edit textures or icons. `node scripts/build-media.mjs --check` must pass.
- **Fonts:** Fira Sans Condensed is made from upstream by `scripts/fonts/make-fonts.py`; the faction heading fonts (Cinzel, Metamorphous) by `scripts/fonts/make-heading-fonts.py` from `art/fonts` (`art/CREDITS.md`).
- **New files:** a file the game loads must be listed in `Vanguard.toc`. A new top-level file or folder that players don't need must be added to the `ignore` list in `.pkgmeta`, or `scripts/pkgmeta.test.mjs` fails.
- **Lua 5.1 only.** No `goto`, no integer division, no `//`, no bit library from 5.3+.

## UI first

- Every action a player can take gets a control in the window it belongs to (a button, a menu row or a switch), built first. A `/vg` command is the extra for people who like typing, never the only way in.
- A feature PR lists where its control is. A command with no control needs a reason in the PR body (a diagnostic such as `/vg probe` or `/vg perf` is one).
- Controls use the existing primitives (`W.Dropdown`, `ns.DialogButton`, options rows) and the theme, and they work out of combat like the action does.

## Game rules

- Nothing protected in combat. Guard with `ns.OutOfCombat`.
- Never read or compare a value that might be secret. Use `ns.IsSecret` and `ns.PlainNumber`.
- Never store a field on a frame the game made, and never replace its scripts with `SetScript`. Keep per-frame state in an `ns.FrameState` side table and use `HookScript`. The harness fails a test that does either (`scripts/lib/wow-taint.lua`).
- A `PLAYER_REGEN_DISABLED` handler defers its after-fight work with `ns.AfterCombat`. Anything else that waits for the fight to end uses `ns.OutOfCombat`.
- Prefer `C_Item`, `C_Spell` and `C_UnitAuras` over older globals.
- Detect Forever by interface version with `ns.IsForever`, not by the presence of a global.
- Fades never run longer than 0.15 s in combat. Motion and sounds respect the Reduce motion and Interface sounds switches. Every fade and sound is listed in `docs/THEME.md`; update it when you add one.

## Clean code

Adapted from wojteklu's [summary of *Clean Code* by Robert C. Martin](https://gist.github.com/wojteklu/73c6914cc446146b8b533c0988cf8d29), in our own words for Lua and the WoW client.

- **General:** follow the conventions already in the repo (`docs/PATTERNS.md`). Keep it simple. Leave the code you touch cleaner than you found it. Fix the root cause, not the symptom.
- **Design:** keep configuration at the top (module defaults and the options window), and don't add a setting nobody asked for. Talk to the frame or table you were given, not to its children's children. Prefer a lookup table over a long `if`/`elseif` chain.
- **Understandability:** be consistent: one way to do one thing. Name intermediate values. Handle edge cases (nil, zero, secret) in one place, near the input. Write conditions positively (`if shown`, not `if not hidden`). Don't hide one function's need for another to have run first.
- **Names:** descriptive, unambiguous, pronounceable and searchable. Make real distinctions (no `data2`). Replace magic numbers with named constants on a table, not new top-level locals. No type tags in names.
- **Functions:** small, doing one thing, named for what they do. Few arguments, no boolean flag arguments (split the function instead), no hidden side effects.
- **Comments:** make the code say it first. A comment explains intent, clarifies, or warns of a consequence (a secret value, a combat lockdown, a taint path). No noise, no restating the code, no commented-out code.
- **Layout:** keep related code together: a helper sits just above its first caller (a Lua local must be defined before the code that uses it), a variable declared next to where it is used. Short lines, blank lines between ideas, no column alignment.
- **Tables and modules:** keep a module's internals local and expose a small surface on `ns`. Keep tables small and of one kind: either behaviour or plain data, not both.
- **Tests:** one behaviour per test, readable, fast, independent and repeatable.
- **Smells to fix:** rigidity (one change forces many), fragility (a change breaks something far away), immobility (code can't be reused), needless complexity, needless repetition, and opacity.

Precedence: where this section and any other rule in this file disagree, the other rule wins. So every function keeps its comment line above it even when the name says it all, functions stay at 10 lines or fewer, and colours and font sizes stay in `Core/Theme.lua`.

## Where things are

- `Core/`: the framework. Events, DB, Profiles, Options and OptionsWindow, Theme, Movers, Slash, Feedback, Setup, and so on.
- `Modules/`: one file per feature. Files share a prefix when they belong to one area (`Auction*`, `Quest*`, `Raid*`, `Windows*`, `ClickCast*`).
- `scripts/tests/<area>.test.mjs`: area tests that run the real Lua in a headless client (`scripts/lib/wow-*.lua`). Read `scripts/tests/README.md` before writing one.
- `docs/`: `features/` (one page per area: the behaviour spec the README links to), `THEME.md`, `API.md` (the Skin API and the other surfaces for other addons), `DEVELOPMENT.md` (scripts, testing, CI, packaging), `SMOKE-TEST.md` (in-game checklist), `CHANGELOG.md`, `GETTING-STARTED.md`, `COMMANDS.md`, `design/`, `handoff/` (work plans), `research/`. `docs/README.md` indexes them by reader.
- `art/`: sources for Media/ art. Credits in `art/CREDITS.md`.

## Working method

- Before a change, read every file the task names in full, plus that feature's page in `docs/features/`.
- If behaviour changes, update the matching sentence on its feature page (`docs/features/`) in the same commit. A `/vg` command's wording lives in `docs/COMMANDS.md`.
- Work in branches named after the phase (`work/p1-performance`). One task is one commit, with subject `<task id> <area>: <change>` and a body saying what changed and what was verified.
- Tick the task's checkbox in the work plan in the same commit, when there is one.
- Check tasks marked `[DECIDE]` with the user before going ahead. For everything else, take the smallest reasonable choice and note it in the commit body.
- Open one PR per phase. List the tasks, tests added, anything skipped, and a "needs in-game check" list.
- Line numbers in the plans in `docs/handoff/` have drifted. Grep for the identifier they quote rather than trusting the line.

## Usage and cost

Claude usage and CI minutes are both limited. Pick the cheapest model and effort that can do the task well, and run work in parallel only when the pieces are independent.

- **Model by task** (Cliff, 2026-12-08). Haiku for mechanical work: closing issues with a link, ticking plans, renumbering smoke-test steps, bringing `main` into a branch, release-note drafts from merged PR titles, a status summary. Opus for everything that changes code: bug fixes, feature phases, harness tests, site generators, docs that need judgement. Fable only for a root cause nobody has reproduced, a change to the harness rules (`scripts/lib/wow-taint.lua`, the secret helpers), a secure or protected code path, or a decision that spans modules.
- **Effort by task.** Low for the Haiku work and for checklists. Medium is the default for code. High for the Fable cases above. Effort is the dial for how hard a thread works: if work on a clear brief comes back shallow, raise effort one step before adding instructions to the brief. If the brief was vague, sharpen it instead.
- **Briefs stay lean.** A thread's brief names the issue or phase, the branch, the files it may touch, and the default picked where the ask forks. It does not restate the README, this file or the plan; the thread reads those itself. One thread per independent branch. A task that waits on another PR waits; it does not get a thread yet.
- **Local runs.** Tests go through `npm test`, `npm run test:quick`, `npm run test:slot -- <vitest args>` or `npm run coverage`, never `npx vitest` directly: they wait for a machine-wide slot, so two runs never overlap and exhaust the machine's memory. `npm run test:quick` while iterating. `npm run quality` and `npm run coverage` once, before the PR merges (on the branch with `main` brought in), not after every edit.
- **CI minutes.** Open PRs as drafts and mark them ready once, when they are done; CI skips drafts. No label makes a PR run the tests in CI (the `full-tests` label is retired); a change that is risky gets a hand-started full suite from the Actions tab (*full suite* → *Run workflow*) on its branch, only when the local run can't settle it. Don't push to re-run a green check.
- **Merging in a wave.** When several PRs are open, merge in the order that keeps `main` moving under the fewest branches (core and harness first, then features), and bring `main` into a branch once, right before it merges, not after every merge.
- **GSD.** `.planning/config.json` sets `model_profile` to `budget` for the same reason. A phase plan states the model and effort a plan needs only when it is not the default above.

## Agent tooling

- **Edit-time check.** `.claude/settings.json` runs `scripts/agent-check.mjs` after every Edit or Write: the code-quality rules and luacheck (when installed) on that one file, fed back as hook output. Fix what it says before moving on; it is the same scanner CI runs. `node scripts/agent-check.mjs <file>` runs it by hand.
- **Skills** in `.claude/skills/`, one per recurring task; use the one that matches, each is the worked example of the rules above:
  - Building: `add-module` (a new feature), `add-setting` (a switch or option on an existing module), `add-slash-command` (a `/vg` command), `add-media` (a texture or icon), `add-game-api` (a client API the harness lacks).
  - Changing: `polish-module` (look or code of an existing module, a game window's skin), `fix-bug` (a behaviour bug), `fix-visual-issue` (a look bug).
  - Testing and shipping: `add-harness-scenario` (a test), `ready-pr` (before any PR), `release` (a version), `triage-game-report` (what Cliff pastes from the game), `sweep-prs` (the weekly PR and CI sweep), `fixed-by-morning` (the daily run: the night's reports to failing tests, fixes and a beta; `node scripts/fixes-ledger.mjs` keeps the ledger).
- **Patterns.** `docs/PATTERNS.md` shows the canonical shape of a module, a guarded callback, frame state, a secret-safe read, combat-deferred work, events and timers, a migration and a scenario. Copy from there, not from the nearest file.
- **Before a PR is marked ready**, run the built-in `code-review` skill on the diff once (the `ready-pr` skill says how). It catches what the harness cannot. Fewer, useful findings beat many: real bugs before nits and pre-existing problems, a repeated pattern named once, and a later round reads only the new commits without reopening what was settled.
- **Annotations.** The `ns.*` helpers in `Core/` carry `---@param` and `---@return` lines; keep them when you change a signature, and add them to a new helper.

## Commit and PR attribution

Cliff's rule for this project and both repos (`clifftaylor2325/wow-vanguard-ui` and `clifftaylor2325/wow-vanguard-ui-site`). It overrides any default attribution guidance.

- Attribute commits only to Cliff (`clifftaylor2325`). Don't add `Co-Authored-By`, `Claude-Session` or any other author or co-author line that names anyone else, Claude included.
- Don't set any other git author or committer identity.
- Don't add "Generated with Claude Code" or session links to PR descriptions.
- Don't rewrite past commits to change their attribution.

## Don't

- Don't commit to `main` directly. Work on a branch and open a PR.
- Don't commit `.cache/`, `dist/`, `preview/`, `coverage/` or `node_modules/`.
- Don't add a doc file unless the user asks for one.
- Don't use `/fui` or "ForeverUI" in new player-facing text.
