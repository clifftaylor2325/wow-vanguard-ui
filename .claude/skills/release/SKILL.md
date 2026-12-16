---
name: release
description: Cut a Vanguard release (a version bump, the in-game What's new notes, the tag and the GitHub release with the zip) and hand the site its notes. Use when Cliff says to tag or release a version, or to prepare one.
---

# Cut a release

A release is a version bump merged to `main`, then the `release` workflow. Nothing is published by hand, and the version is bumped only as part of this.

## Before the bump

1. **Everything that ships is merged**: `main` is green (`verify.yml` on the last merge, the latest hand-started full suite), and no open `ci-failure` issue. For now the release run does not run the tests (Cliff, 2026-11-10: the suite is out of CI until it is fast again; `release.yml` passes `tests: false` and runs the raid bench and the checks), so the gate is a hand-started full suite on `main` (*full suite* → *Run workflow*) or `scripts/release-local.mjs` before the bump; if Cliff ships without one, say so in the release thread. A PR still open waits for the next release; it does not get rushed.
2. **The notes exist in the addon**: `Core/WhatsNewNotes.lua` has an entry for this version at the top, one group per module or area, each line in player language with the options `page` and `row` a click opens. Lines are written from the merged PR titles since the last tag (`git log v<last>..main --merges`); a line never describes something that is not merged. A line names the fix a player sees, never a bug hunt, a round or a count. The window carries a short summary of the changelog section, one group per area: a line about something with a setting carries `page` and `row`, a line that opens nothing leaves them out. `docs/CHANGELOG.md` is the full list, and README's **Known issues** drops what this release fixes and adds what is new and confirmed. `/vg whatsnew` shows them; `scripts/tests` cover `Core/WhatsNew.lua`, so a malformed entry fails a test.
3. **The in-game check**: every SMOKE step the version's changelog section names (`steps 33.344 to 33.389`, single ids) has an entry for this version in `docs/smoke-results.json` (`pass`, `fail`, `partial` or `skip`, with a note of what Cliff saw). Record what Cliff pastes there, one entry per step; never write an entry he did not report. A step he chose not to run is `skip` with his reason. The local route refuses until each has one (the `release-local.mjs` preflight), and so does the workflow for a pushed tag and for the release lane (`node scripts/release-lane.mjs --check` in its version job); the beta lane does not ask, because the results come from playing the beta. This skill lists the missing steps too. A major version (1.0.0, 2.0.0) also needs a `pass` for it on every step of SMOKE-TEST.md's **Core path**; `fail`, `partial` and `skip` all block, and a step that can't pass leaves the list in a commit that says why (README's Known issues names it). Nothing in this repo can replace the check itself. A step whose Expect changes after a pass was recorded gets a new id, so the old entry is not read as a pass of the new text. The changelog section names its steps in an HTML comment under the version heading (`<!-- SMOKE steps 33.440 to 33.449 -->`), so the gate reads them and players don't; player notes carry no per-release disclaimer (`docs/CHANGELOG.md` has one trust line at the top), and a release that skipped the in-game check says so in its release PR.

## The bump

4. One commit on a branch `work/release-<version>`: `## Version` in `Vanguard.toc` to the new version (and the matching `## Interface` value, 16001 for Forever, if the interface number in the `/vg errors` header or on the second line of `/vg report` is different; keep the Retail one), nothing else. Subject `release: v<version>`. Open the PR (draft, then ready), let `verify.yml` pass, merge.

## The release

5. From the Actions tab on `main`, run **release** (`release.yml`) with the lane **beta** first: it refuses a version that is already released, a run off `main` and a pushed tag that is not on `main`, runs the content checks, runs the raid bench and the checks (`lua-suite.yml` with `tests: false`, preview off), builds `dist/Vanguard-<version>.zip` with `scripts/package.mjs` and publishes the GitHub pre-release `v<version>-beta<N>` with the changelog section as its notes; the stores get it as a beta file. When Cliff has played that beta with Test mode on and its results are merged (`node scripts/test-mode-results.mjs`; step 3), run it again with the lane **release**: it publishes `v<version>` for everyone, and is refused while no beta of the version has shipped, a file players get differs from the newest beta, no Test mode result for the version was recorded since that beta shipped, or a step failed on it (docs/RELEASING.md, The two lanes). Pushing a tag `v<version>` that matches the TOC skips the lanes and is for a fix that cannot wait (a version with a `-` in the TOC is a pre-release there and skips the stores). Never create the tag or the release by hand. When Actions can't run (billing block) or time is short, Cliff's local route is `node scripts/release-local.mjs` (a rehearsal; `--publish=v<version>` ships), described in `docs/RELEASING.md`; it needs the tag made locally with `git tag` and never pushes one itself.
6. When the run is green, read the release page once: the zip is attached and the tag is on the merge commit.

## After

7. **The site** (`clifftaylor2325/wow-vanguard-ui-site`): `scripts/lib/changelog-content.mjs` gets the release's lines in player language, each with the PR numbers it came from, and `site.config.json`'s `sourceRef` moves to the released commit when the site should show the new release as current. That is a PR on the site repo (its own `CLAUDE.md` applies: nothing hand-copied from the addon, `npm run check` before the PR).
8. **The stores**: the listings job sends the same tag to CurseForge and Wago (it fails while either key is missing: set the secret, upload the tag by hand and say so in the thread). Open both pages once.
9. **The frozen surface**: run `npm run freeze:update` on `main` after the release and commit `scripts/tests/frozen-surface.json` in the next PR, so every setting, `/vg` word and API function this release shipped stays frozen (docs/RELEASING.md, Version policy).
10. Reply in the thread with the release link, what was skipped, and the outcomes since the last release: reverts (`git log v<last>..v<version> --oneline --grep '^Revert'`), fix-forwards (merged PRs whose Risk line says "Fixes forward"), Cliff's in-game bug reports, and P1/P2 regressions. A count with links is enough; it is what the tiers and the reviewer are tuned on (CLAUDE.md, Risk and approval).

## Never

- Bump the version outside a release, or in a PR that changes anything else.
- Tag a commit the full suite has not passed on, unless Cliff says to ship without it (while the release run carries no tests, that is his call each time).
- Edit a published release's zip; a fix is a new patch version.
- Put a new feature or setting in a patch version, or remove a frozen name without a migration and a `retired` entry (docs/RELEASING.md, Version policy).
