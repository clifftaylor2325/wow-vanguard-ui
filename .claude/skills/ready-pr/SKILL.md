---
name: ready-pr
description: Take a Vanguard branch from "code done" to a pull request that is ready for review, including the self-review pass, the two required checks and the PR body. Use before opening or un-drafting any PR on wow-vanguard-ui.
---

# Ready a PR

No pull request runs a test in CI, so the local run here is the only test a change gets before it merges (CLAUDE.md, Tests run locally). Do these in order, once.

1. **Self-review the diff adversarially** with the built-in `/code-review` skill (`Skill: code-review`, level medium) on the branch. Fix what it finds that is real; answer in the PR body what you chose not to fix and why. It catches what the harness cannot: a guard that runs but is wrong, a secret compared after a `type()` check, a handler registered twice, a setting whose type changed. Once on the finished diff, not per commit; if a later round is needed, it reads only the new commits.
2. **Docs in the same commits**: feature page sentence, `/vg help` line, `docs/SMOKE-TEST.md` step, `docs/THEME.md` for fades and sounds, the work plan's checkbox under `docs/handoff/` or `.planning/`.
3. **Run once**, on the branch with `main` brought in: `npm run quality` and `npm run coverage`. Both pass; coverage is 100%. `npm run lint` if luacheck is installed. Do not run the suite again after each edit; `npm run test:quick` is for iterating. If `main` moves before the merge, bring it in and run the suite again.
4. **The PR body** follows `.github/PULL_REQUEST_TEMPLATE.md`: Risk (low or high, by CLAUDE.md's Risk and approval, with the reason in one line, and the PR it fixes forward if it repairs something already merged), Tasks (one line per commit subject; for a new player action, where its control is: the window and the row or button, or why a diagnostic has none), Tests added (which test covers which code, and the local `quality` and `coverage` results with the commit they ran on), Skipped ("None" or why), Needs in-game check (never empty for a change the player can see; nothing here was seen in game).
5. **Open as a draft**, then mark ready once. CI runs the Quick checks (spelling, scan, baselines, TOC, luacheck, syntax, zip) and, on a PR that changes Markdown, the Markdown lint (`markdown.yml`, not required, settings in `.markdownlint-cli2.jsonc`); there is no label that adds the tests. A red Markdown lint is fixed, not ignored.
6. **Watch it**: subscribe to the PR, fix CI and review findings yourself, and reply in the thread only when it is green or blocked.
7. **Merge by tier**: a low-risk PR merges once CI and the local run are green and the review is settled. A high-risk one waits for Cliff's card; ask once, and again only if its intent or scope grows. When `main` is red, the fix for `main` merges first, then this branch brings it in.
