# Releasing Vanguard when Actions can't (or time is short)

Two routes ship the same files. The normal one is the `release` workflow in GitHub Actions. The local one is `scripts/release-local.mjs`, which needs no Actions minutes and takes the same release-content checks, the same release zip (the same file names; the store packager rewrites line endings, so the bytes differ), the same release notes and the same CurseForge and Wago packager. Which version to cut and when is Cliff's call; nothing here tags, pushes or publishes until you say so.

**The tests are the author's to run before the tag.** No pull request runs a test in CI (Cliff, 2026-11-10): each one ran the whole suite on its branch before it merged (CLAUDE.md, Tests run locally). The workflow's `Suite` job (`lua-suite.yml` with `tests: false`: the raid benchmark's instruction caps, the quality scan, TOC check, luacheck, Lua 5.1 syntax, the media check and the zip, no test) must pass before its `Publish` job starts, so a red test does not stop the workflow. Before the tag, start a full suite on `main` (*full suite* → *Run workflow*: every test on both clients with the coverage floor) and read it, or run the local script, which runs every test before its first upload; if the release ships without either, say so in the release thread. A red test stops the release by the author's hand: fix it on a branch, merge, and start again.

## The two lanes

A hand-started run of the `release` workflow (Actions tab, on `main`) asks for a lane. Both read the version from `## Version` in `Vanguard.toc`, which stays a plain number (`1.3.0`); the lane decides the tag.

- **beta** (the default): tags the commit `v<version>-beta<N>`, the next number for that version, publishes a GitHub pre-release and uploads the same tag to CurseForge and Wago, where the packager files a tag with `beta` in it as a beta. Only players who chose beta files in their addon app get it. It asks for the changelog section and the What's new entry and for no in-game result: the beta is where the build is played. Run it after every merge wave; a second wave on the same version is `-beta2`.
- **release**: tags the same commit `v<version>`, for everyone. It is the newest beta promoted, so it is refused until all of these hold (`scripts/lib/release-lanes.mjs`; `node scripts/release-lane.mjs --lane=release --check` says which do not):
  - a beta of this version has shipped;
  - the files players get (what the release zip holds) are the same at `main` as at that beta's tag. A merge that changes one needs a new beta first; docs, tests and `docs/smoke-results.json` are not shipped, so recording results does not count;
  - `docs/smoke-results.json` has a Test mode result for this version that was recorded since that beta shipped (`node scripts/test-mode-results.mjs`, from a session played with Test mode on; the gate compares the ledger with the one at the beta's tag, because every beta of a version plays as that version), and no step's entry for it is `fail`;
  - everything a pushed tag is refused for (below).

A step that failed is fixed and shipped as a new beta, and the next Test mode results replace its entry. When the report itself was wrong, record the step by hand with what was really seen: an entry recorded by hand is never replaced by Test mode, and it is the one the gate reads.

A pushed tag `v<version>` and the local route below are not lanes. They are the way out for a fix that cannot wait a day, and they are checked as before the lanes: no beta is asked for.

A promoted release sits on the commit its beta tagged, and the packager uploads the tag at HEAD that sorts last by name, which would be the beta again. The workflow's store job drops the other tags from its own checkout first, and the local route refuses to publish while another tag points at HEAD (`git tag -d` it here; it stays on GitHub).

What the gate cannot tell: results from playing an older beta that are recorded only after a newer one shipped read as the newer one's. Record results before shipping the next beta.

## One-time setup (do it before launch day)

- Node 24 (`.nvmrc`, the version CI uses) and `gh` signed in as Cliff (`gh auth status`); `bash`, `git`.
- `lua5.1` (`luac5.1`) on the PATH, so the Lua 5.1 syntax check runs. Without it the script says it skipped it.
- `CF_API_KEY` (CurseForge, Account → API Tokens) and `WAGO_API_TOKEN` (Wago, Developer tools) in your shell environment. The script never prints them, writes them to a file or puts them on a command line.
- `npm install` once.
- Run a **rehearsal** now: `node scripts/release-local.mjs --fast`. It does every check and build and runs the packager with its upload switched off, so you learn about problems on a quiet day. It lists what would stop a publish (for example, "tag … does not exist here") without stopping.

## Launch-day hotfix, step by step

1. Merge the fix to `main` (a branch and a PR, never a direct commit). `git checkout main && git pull`.
2. The notes merge first, in their own PR: a released heading for the version at the top of `docs/CHANGELOG.md` and an entry for it at the top of `Core/WhatsNewNotes.lua`. Then bump the version in a release PR that changes only `## Version` in `Vanguard.toc` (the `release` skill). Merge it and pull `main` again.
3. Tag the release commit **here only**: `git tag v<version>`. Do not push the tag; the GitHub release step creates it on GitHub.
4. Rehearse once more: `node scripts/release-local.mjs`. Everything under "Would block a publish" must be empty. This runs `npm run quality`, `npm run test:quick`, `npm run coverage` (every test with the floor, 10 minutes or more), the raid bench with its instruction caps, luacheck when it is installed (the run says when it is not), the zip and its check, and the packager without uploading.
5. In a real hurry, add `--fast`: every test still runs, as `npm test` without coverage (about half the time). The run says so, and the PR or release notes should too.
6. Publish: `node scripts/release-local.mjs --publish=v<version>`. The value after `=` must be `v` plus the TOC version, so a stale command can't ship the wrong thing. It uploads to CurseForge and Wago, then creates the GitHub release (the zip attached, the tag created on GitHub at that commit). Each upload runs even if another fails, and the last line names any that failed.
7. Open the CurseForge and Wago pages and the GitHub release once.
8. Tell the site thread: release notes in `scripts/lib/changelog-content.mjs`, and `sourceRef` in the site's `site.config.json`.

Options: `--no-listings` (GitHub only), `--no-github` (stores only), `--fast`, `--help`.

## What it checks before it publishes

Clean working tree; `git fetch origin main` worked, and HEAD is on `main` and equal to `origin/main`; the tag exists locally and points at HEAD, and no other tag does; `origin` answered and the tag isn't already there (a published version is never replaced: fix it with a new version; a failed `git ls-remote` refuses too); the newest changelog heading is the TOC version and not "not released yet"; `Core/WhatsNewNotes.lua` has the version; every SMOKE step the version's changelog section names has an entry for it in `docs/smoke-results.json`; for a major version (1.0.0, 2.0.0), every step of SMOKE-TEST.md's core path has a `pass` for it; both tokens are set. Then the checks above. Any failure stops the run before anything is uploaded.

The `release` workflow refuses a tag that is not on `origin/main`, and runs the content half of this list (changelog heading, What's new entry, in-game results) with `node scripts/release-lane.mjs --check` on a pushed tag (the same refusals as `node scripts/release-local.mjs --check-content`) and on a manual run, where the lane takes the in-game results away (beta) or adds the promotion checks (release). The git, remote-tag and token checks are the local route's only. The workflow writes the same release notes as the local route (`--notes-only`): the GitHub release body is the changelog section, and the packager gets `-m dist/pkgmeta.yaml` so CurseForge and Wago show it as their changelog.

## Version policy

From 1.0.0 on, the version number tells players what an update can do to them:

- **Patch (1.0.1):** fixes only. Nothing new to set up, nothing renamed, nothing removed.
- **Minor (1.1.0):** new features and new settings. A new setting starts in a state that changes nothing a player already chose; nothing frozen is removed.
- **Major (2.0.0):** something saved or typed changes meaning in a way a migration can't carry over. A major release passes the whole core path in the game first, as 1.0.0 does.

**What is frozen** (`scripts/tests/frozen-surface.json`, checked by `scripts/tests/freeze.test.mjs` in the quick check): the settings a profile saves, the `/vg` words, and the functions other addons call on the global `Vanguard` table (`docs/API.md`). Profile strings follow the settings: a string from any earlier release still imports. Adding to any of these is free. Renaming or removing one needs a migration (`ns.MigrateProfile` or `ns.UpgradeDB`) or a reason, an entry under `retired` in the frozen file (`"settings:Module.key": "renamed to Module.other in 1.2.0, migrated"`), and a changelog line; removing one that can't be migrated needs a major version. The release skill runs `npm run freeze:update` after each release, so what a release shipped is what stays frozen.

**From a release candidate to its release** (`1.0.0-rc1`: a version with a `-` in it is a GitHub pre-release only. The workflow marks it `--prerelease` and skips the CurseForge and Wago job, whatever follows the `-`; the local route refuses it unless you add `--no-listings`): fixes only. Such a version takes no lane, its tag is pushed. A beta lane's beta is not one of these: its `-beta<N>` is in the tag alone, never in the TOC, and it does reach the stores, as a beta file.

## If the script itself fails

- **Packager download refused**: the file must match the SHA-256 pinned in `scripts/release-local.mjs` (the same packager version `release.yml` pins). A mismatch means the download isn't what we reviewed; don't override it.
- **Manual upload** (last resort): `node scripts/package.mjs` builds `dist/Vanguard-<version>.zip`, `node scripts/check-zip.mjs --zip dist/Vanguard-<version>.zip` checks it. Upload it on the CurseForge project (1743404) and Wago (jK8Wor6y) pages by hand, and `gh release create v<version> dist/Vanguard-<version>.zip --generate-notes` for GitHub.
- **Wrong release published**: never edit a published zip. Cut the next patch version.

## Needs an in-game check

Nothing in this route has run against the live CurseForge or Wago APIs: the rehearsal uploads nothing. The first real publish is the test, so rehearse early and read the result pages.

The two lanes have not run on Actions yet. The first beta is the test: read its CurseForge and Wago files once (each should say Beta, and an app set to release files should not offer it), and the first promotion after it.
