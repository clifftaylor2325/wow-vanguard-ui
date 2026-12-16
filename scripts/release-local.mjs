#!/usr/bin/env node
// Local release route, for when GitHub Actions cannot run release.yml (billing block, outage) or
// a fix has to ship in minutes. It does the same job as the workflow: the checks, the release zip,
// CurseForge and Wago (through the pinned release packager, which reads the project IDs from
// Vanguard.toc) and the GitHub release.
//
//   node scripts/release-local.mjs                      rehearsal: every check and build, nothing uploaded
//   node scripts/release-local.mjs --publish=v0.6.1     publish; the value must be v<## Version in the TOC>
//
//   --fast          the whole suite without coverage (`npm test`, about half the time); the output says so
//   --no-listings   leave out CurseForge and Wago
//   --no-github     leave out the GitHub release
//   --check-content only check the release content (changelog, What's new, in-game results); exit 1 on a problem
//   --notes-only    only write dist/release-notes.md and dist/pkgmeta.yaml (the workflow does, for the stores)
//
// A version with a "-" in it (1.0.0-rc1) is a pre-release: a GitHub pre-release, never the stores.
//
// CF_API_KEY and WAGO_API_TOKEN are read from the environment by the packager. They are never
// printed, written to a file or passed on a command line. The script never creates or pushes a
// tag: you tag HEAD yourself (`git tag v<version>`), which is the decision to release. Runbook:
// docs/RELEASING.md.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tocPaths } from "./lib/toc.mjs";
import { coreSteps, readLedger, smokeSteps, unpassedCore, unrecordedSteps } from "./lib/smoke-results.mjs";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The packager release.yml pins (BigWigsMods/packager v2.6.1), fetched at run time, never committed.
export const PACKAGER = {
  url: "https://raw.githubusercontent.com/BigWigsMods/packager/e50a250f8705041e40f2fa1ddcb280a686d65aa0/release.sh",
  sha256: "59b15a8d851b09e6d0fdec702aec91331b9b49d84dbe778da6c621b48f268703",
};
const KNOWN = ["--fast", "--no-listings", "--no-github", "--help", "--check-content", "--notes-only"];

// Whether a version is a pre-release (1.0.0-rc1): GitHub only, never the stores.
export const isPreRelease = (version) => version.includes("-");

// The command line as options: publish is the tag typed after --publish= (or null).
export function parseArgs(argv) {
  const publish = argv.find((a) => a.startsWith("--publish="))?.slice("--publish=".length) ?? null;
  const rest = argv.filter((a) => !a.startsWith("--publish="));
  // Whether a flag is among the arguments.
  const has = (f) => rest.includes(f);
  return { publish, fast: has("--fast"), listings: !has("--no-listings"), github: !has("--no-github"), help: has("--help"), checkContent: has("--check-content"), notesOnly: has("--notes-only"), unknown: rest.filter((a) => !KNOWN.includes(a)) };
}

// The ## Version value of a TOC, or null.
export const tocVersion = (toc) => toc.match(/^## Version:\s*(\S+)/m)?.[1] ?? null;

// The newest changelog heading as { version, rest } ("## 0.6.0 (not released yet)"), or null.
export function changelogHeading(md) {
  const m = md.match(/^## (\S+)(.*)$/m);
  return m ? { version: m[1], rest: m[2].trim() } : null;
}

// The body of the changelog section for a version, up to the next "## " heading.
export function changelogSection(md, version) {
  const start = md.split("\n").findIndex((l) => l.startsWith(`## ${version}`));
  if (start < 0) return "";
  const lines = md.split("\n").slice(start + 1);
  const end = lines.findIndex((l) => l.startsWith("## "));
  return lines.slice(0, end < 0 ? lines.length : end).join("\n").trim();
}

// Whether Core/WhatsNewNotes.lua has an entry for the version.
export const hasWhatsNew = (lua, version) => lua.includes(`version = "${version}"`);

// The packager uploads the tag at HEAD that sorts last by name, so a beta tag on the release commit (v1.3.0-beta1
// beside v1.3.0) would go to the stores in the release's place: any other tag at HEAD stops the publish.
function otherTagProblems(s, tag) {
  const others = (s.headTags ?? []).filter((name) => name !== tag);
  if (!others.length) return [];
  return [`${others.join(", ")} also point${others.length > 1 ? "" : "s"} at HEAD, and the packager would upload one of them: delete them here with git tag -d (they stay on GitHub)`];
}

// Problems that stop a publish: strings, empty when the release is ready. A rehearsal prints them
// as "would block a publish". `s` is the state main() collects.
export function preflightProblems(s) {
  const tag = `v${s.tocVersion}`;
  const out = [];
  if (s.dirty) out.push("the working tree has uncommitted changes");
  if (s.branch !== "main") out.push(`on ${s.branch || "a detached HEAD"}, not main`);
  if (!s.fetched) out.push("git fetch origin main failed: origin/main may be stale, so HEAD can't be checked against it");
  if (s.head !== s.originMain) out.push("HEAD is not origin/main (run git fetch origin main and update main)");
  if (!s.tagCommit) out.push(`tag ${tag} does not exist here: create it with git tag ${tag} on the release commit`);
  else if (s.tagCommit !== s.head) out.push(`tag ${tag} points at ${s.tagCommit.slice(0, 7)}, not at HEAD`);
  return out.concat(otherTagProblems(s, tag), contentProblems(s, tag));
}

// The release-content half of the refusals: changelog, What's new entry and in-game results. The
// release workflow runs this half too (--check-content), so both routes refuse the same releases.
export function releaseContentProblems(s) {
  const out = [];
  if (s.changelog?.version !== s.tocVersion || /not released yet/i.test(s.changelog?.rest ?? "")) out.push(`docs/CHANGELOG.md does not start with a released ${s.tocVersion} section`);
  if (!s.whatsNew) out.push(`Core/WhatsNewNotes.lua has no ${s.tocVersion} entry`);
  if (s.unrecorded?.length) out.push(`docs/smoke-results.json has no ${s.tocVersion} result for SMOKE steps ${s.unrecorded.join(", ")} (record pass, fail, partial or skip for each)`);
  if (s.coreUnpassed?.length) out.push(`${s.tocVersion} is a major release: core path steps ${s.coreUnpassed.join(", ")} have no pass for it in docs/smoke-results.json`);
  return out;
}

// The local-only half: remote tag and tokens, which the workflow's own checkout cannot ask.
function contentProblems(s, tag) {
  const out = [];
  if (s.remoteTag) out.push(`tag ${tag} is already on origin; a published version is never replaced, bump ## Version`);
  if (s.remoteTag === null) out.push(`cannot ask origin whether ${tag} exists (git ls-remote failed); a published version is never replaced`);
  if (s.listings && !(s.tokens.cf && s.tokens.wago)) out.push("CF_API_KEY and WAGO_API_TOKEN must both be set in the environment");
  if (s.listings && isPreRelease(s.tocVersion)) out.push(`${s.tocVersion} is a pre-release: the stores never get one, run with --no-listings`);
  return [...releaseContentProblems(s), ...out];
}

// The checks and builds, in order. Each step: { name, cmd, args }.
export function buildSteps(opts, ctx) {
  // An `npm run` step.
  const npm = (script) => ({ name: `npm run ${script}`, cmd: "npm", args: ["run", script] });
  // Every test runs before a publish, since no pull request runs them in CI; --fast only drops the coverage floor.
  const gates = [npm("quality"), npm("test:quick"), npm(opts.fast ? "test" : "coverage")];
  // The release workflow's other two gates: the raid bench's instruction caps, and luacheck when installed.
  const bench = { name: "npm run bench (instruction caps)", cmd: "npm", args: ["run", "bench", "--", "--instr-budget", "scripts/bench-budget.json"] };
  const lint = { name: "luacheck", cmd: "luacheck", args: ["--no-color", "."] };
  const zip = path.join("dist", `Vanguard-${ctx.version}.zip`);
  const build = [
    { name: "build the zip", cmd: "node", args: ["scripts/package.mjs", "--ref", "HEAD"] },
    { name: "check the zip", cmd: "node", args: ["scripts/check-zip.mjs", "--zip", zip] },
  ];
  return [...(ctx.luac ? [luacStep(ctx.tocFiles)] : []), ...gates, bench, ...(ctx.luacheck ? [lint] : []), ...build];
}

// The Lua 5.1 syntax check over every file the TOC loads.
function luacStep(files) {
  return { name: "luac5.1 -p (Lua 5.1 syntax)", cmd: "luac5.1", args: ["-p", ...files] };
}

// The packager command: a rehearsal adds -d, which builds the package and skips the upload.
export function packagerStep(opts, ctx) {
  const args = [ctx.script, "-t", root, "-r", path.join(root, "dist", "release"), "-m", path.join(root, "dist", "pkgmeta.yaml")];
  return { name: `packager: CurseForge and Wago${opts.publish ? "" : " (rehearsal, no upload)"}`, cmd: "bash", args: opts.publish ? args : [...args, "-d"] };
}

// The GitHub release command (publish only).
export function githubStep(ctx) {
  const tag = `v${ctx.version}`;
  const args = ["release", "create", tag, path.join("dist", `Vanguard-${ctx.version}.zip`), "--title", tag, "--target", ctx.head, "--notes-file", path.join("dist", "release-notes.md")];
  if (isPreRelease(ctx.version)) args.push("--prerelease");
  return { name: "GitHub release", cmd: "gh", args };
}

// The .pkgmeta text with the release notes as the CurseForge and Wago changelog.
export function pkgmetaWithNotes(pkgmeta) {
  return `${pkgmeta.trimEnd()}\n\nmanual-changelog:\n  filename: dist/release-notes.md\n  markup-type: markdown\n`;
}

// Runs a command, output straight to the terminal; true when it exits 0.
function exec(step) {
  console.log(`\n==> ${step.name}\n    $ ${step.cmd} ${step.args.join(" ")}`);
  return spawnSync(step.cmd, step.args, { cwd: root, stdio: "inherit" }).status === 0;
}

// Runs a command quietly for its output: { status, out }.
function sh(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: "utf8" });
  return { status: r.status, out: (r.stdout ?? "").trim() };
}

// Whether a program is installed.
const has = (cmd) => sh("sh", ["-c", `command -v ${cmd}`]).status === 0;

// Downloads the pinned packager into dist/ and checks its SHA-256; returns the script path.
export async function fetchPackager(fetchFn = fetch, dir = path.join(root, "dist")) {
  const body = Buffer.from(await (await fetchFn(PACKAGER.url)).arrayBuffer());
  const digest = crypto.createHash("sha256").update(body).digest("hex");
  if (digest !== PACKAGER.sha256) throw new Error(`packager download has SHA-256 ${digest}, expected ${PACKAGER.sha256}; not running it`);
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, "packager-release.sh");
  fs.writeFileSync(script, body);
  return script;
}

// A repo file's text.
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

// Whether the tag is on origin: true or false, null when git ls-remote fails (no answer is never "not there", H79-j-8).
function remoteTagState(tag) {
  const remote = sh("git", ["ls-remote", "--tags", "origin", `refs/tags/${tag}`]);
  return remote.status === 0 ? remote.out !== "" : null;
}

// The git half of the preflight state: branch, HEAD, origin/main, dirty tree, the tag here and on origin.
function gitState(tag) {
  const tagCommit = sh("git", ["rev-list", "-n1", `refs/tags/${tag}`]);
  return {
    dirty: sh("git", ["status", "--porcelain"]).out !== "",
    branch: sh("git", ["branch", "--show-current"]).out,
    head: sh("git", ["rev-parse", "HEAD"]).out,
    originMain: sh("git", ["rev-parse", "origin/main"]).out,
    tagCommit: tagCommit.status === 0 ? tagCommit.out : null,
    headTags: sh("git", ["tag", "--points-at", "HEAD"]).out.split("\n").filter(Boolean),
    remoteTag: remoteTagState(tag),
  };
}

// The release-content state, read from the files alone (no git, no environment).
export function contentState() {
  const toc = read("Vanguard.toc");
  const version = tocVersion(toc);
  return {
    tocVersion: version, toc,
    changelog: changelogHeading(read("docs/CHANGELOG.md")),
    whatsNew: hasWhatsNew(read("Core/WhatsNewNotes.lua"), version),
    unrecorded: unrecordedSteps(readLedger(root), changelogSection(read("docs/CHANGELOG.md"), version), version, smokeSteps(read("docs/SMOKE-TEST.md"))),
    coreUnpassed: unpassedCore(readLedger(root), coreSteps(read("docs/SMOKE-TEST.md")), version),
  };
}

// Everything the preflight needs, read from git, the files and the environment.
function collectState(opts) {
  const content = contentState();
  const tokens = { cf: Boolean(process.env.CF_API_KEY), wago: Boolean(process.env.WAGO_API_TOKEN) };
  return { ...gitState(`v${content.tocVersion}`), ...content, listings: opts.listings, tokens };
}

// The files the TOC loads on any client, in order, without their game-type tags (scripts/lib/toc.mjs).
export const tocFiles = (toc) => tocPaths(toc);

// Writes dist/release-notes.md and dist/pkgmeta.yaml for the packager and the GitHub release.
export function writeNotes(version) {
  const md = read("docs/CHANGELOG.md");
  fs.mkdirSync(path.join(root, "dist"), { recursive: true });
  fs.writeFileSync(path.join(root, "dist/release-notes.md"), `${changelogSection(md, version) || `Vanguard ${version}`}\n`);
  fs.writeFileSync(path.join(root, "dist/pkgmeta.yaml"), pkgmetaWithNotes(read(".pkgmeta")));
}

// Prints the problems; true when there are none.
function report(problems, publish) {
  const head = publish ? "BLOCKED, fix these and run again:" : "Would block a publish (fine for a rehearsal):";
  if (problems.length) console.log(`\n${head}\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return problems.length === 0;
}

// Runs one step list, stopping at the first failure; true when all passed.
const runAll = (steps) => steps.every(exec);

// Publishing steps (listings, GitHub); each runs even if the other failed. Names of failures.
function publishAll(opts, ctx) {
  const jobs = [];
  if (opts.listings) jobs.push(packagerStep(opts, ctx));
  if (opts.github && opts.publish) jobs.push(githubStep(ctx));
  return jobs.filter((j) => !exec(j)).map((j) => j.name);
}

// The whole run: preflight, checks, build, listings, GitHub. Returns the exit code.
export async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help || opts.unknown.length) return usage(opts.unknown);
  if (opts.checkContent || opts.notesOnly) return onlyMode(opts);
  const fetched = sh("git", ["fetch", "origin", "main"]).status === 0;
  const state = { ...collectState(opts), fetched };
  if (opts.publish && opts.publish !== `v${state.tocVersion}`) return fail(`--publish=${opts.publish} does not match v${state.tocVersion} (## Version in Vanguard.toc)`);
  const ok = report(preflightProblems(state), Boolean(opts.publish));
  if (opts.publish && !ok) return 1;
  return finish(opts, state);
}

// The two modes that read the files only, which the release workflow runs on a tag checkout:
// --check-content prints the release-content problems (exit 1 on any), --notes-only writes
// dist/release-notes.md and dist/pkgmeta.yaml.
function onlyMode(opts) {
  const state = contentState();
  if (opts.notesOnly) writeNotes(state.tocVersion);
  if (!opts.checkContent) return 0;
  const problems = releaseContentProblems(state);
  if (problems.length) console.error(`Not a releasable ${state.tocVersion}:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return problems.length ? 1 : 0;
}

// The checks, build and uploads once the preflight allows it.
async function finish(opts, state) {
  const ctx = { version: state.tocVersion, head: state.head, luac: has("luac5.1"), luacheck: has("luacheck"), tocFiles: tocFiles(state.toc) };
  if (!ctx.luacheck) console.log("\nluacheck is not installed: luacheck NOT checked (the release workflow runs it)");
  if (!ctx.luac) console.log("\nluac5.1 is not installed: Lua 5.1 syntax NOT checked (apt-get install lua5.1)");
  if (opts.fast) console.log("\n--fast: every test ran, without coverage (npm test, not npm run coverage)");
  if (!runAll(buildSteps(opts, ctx))) return fail("a check failed; nothing was uploaded");
  writeNotes(ctx.version);
  if (opts.listings) ctx.script = await fetchPackager();
  const failed = publishAll(opts, ctx);
  console.log(summary(opts, failed));
  return failed.length ? 1 : 0;
}

// The closing line of a run.
function summary(opts, failed) {
  if (failed.length) return `\nFAILED: ${failed.join(", ")}`;
  return opts.publish ? "\nPublished." : "\nRehearsal done: nothing was uploaded.";
}

// Prints a failure line; the exit code 1.
function fail(msg) {
  console.error(`\n${msg}`);
  return 1;
}

// Prints the usage; 0 for --help, 2 for an unknown option.
function usage(unknown) {
  if (unknown.length) console.error(`unknown option: ${unknown.join(" ")}`);
  console.log("usage: node scripts/release-local.mjs [--publish=v<version>] [--fast] [--no-listings] [--no-github] [--check-content] [--notes-only]\nRehearsal by default. See docs/RELEASING.md.");
  return unknown.length ? 2 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
