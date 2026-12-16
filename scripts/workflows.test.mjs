// The shuffled run (D-05) is wired through three workflow files:
// lua-suite.yml takes a shuffle input and picks and prints the seed,
// full-suite.yml turns it on for the schedule event or when a hand-started run asks, and release.yml
// never shuffles. The files are read as text with small readers (no YAML
// parser is installed), the way scripts/pkgmeta.test.mjs reads .pkgmeta.
// No pull request runs a test in CI (Cliff, 2026-11-10): a workflow a pull
// request triggers runs no test command and never calls lua-suite.yml, and
// full-suite.yml runs only by hand (weekly once its cron is back). Its concurrency group is
// checked by evaluating it for each event, with a small evaluator for the
// part of the expression syntax it uses (anything else throws). The hosted run itself cannot be
// checked here. The file also checks the toolchain pins (D-05): the luacheck
// release binary's digest, Node's version in .nvmrc and what reads it, and the
// exact fengari version.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";
import { root } from "./check-zip.mjs";

// The text of one workflow file.
function workflow(name) {
  return fs.readFileSync(path.join(root, ".github", "workflows", name), "utf8");
}

// The lines after `start` that are indented deeper than `indent` (blank lines included).
function deeperLines(lines, start, indent) {
  const out = [];
  for (let i = start; i < lines.length; i += 1) {
    if (lines[i].trim() && lines[i].search(/\S/) <= indent) break;
    out.push(lines[i]);
  }
  return out;
}

// The text of every `run:` in a workflow: a block script or an inline command.
function runBlocks(text) {
  const lines = text.split("\n");
  const blocks = [];
  lines.forEach((line, i) => {
    const m = line.match(/^(\s*(?:-\s+)?)run:\s*(.*)$/);
    if (!m) return;
    blocks.push(/^[|>][+-]?$/.test(m[2]) ? deeperLines(lines, i + 1, m[1].length).join("\n") : m[2]);
  });
  return blocks;
}

// The text of the step with this name (from its `- name:` line to the next step).
function stepNamed(text, name) {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => l.trim() === `- name: ${name}`);
  if (at < 0) return "";
  return [lines[at], ...deeperLines(lines, at + 1, lines[at].indexOf("-"))].join("\n");
}

it("lua-suite takes a boolean shuffle input that defaults to off", () => {
  const input = workflow("lua-suite.yml").match(/^ {6}shuffle:\n((?: {8}.*\n)+)/m)?.[1] ?? "";
  expect(input).toMatch(/^ {8}type: boolean$/m);
  expect(input).toMatch(/^ {8}default: false$/m);
});

it("the seed step is conditional, outputs the seed and prints both replay forms", () => {
  const step = stepNamed(workflow("lua-suite.yml"), "Pick and print the shuffle seed");
  expect(step).toMatch(/^\s+if: inputs\.shuffle$/m);
  expect(step).toMatch(/^\s+id: seed$/m);
  expect(step).toMatch(/echo "seed=\$seed" >> "\$GITHUB_OUTPUT"/);
  expect(step).toContain("Replay: VG_SHUFFLE_SEED=");
  expect(step).toContain("$env:VG_SHUFFLE_SEED=");
  expect(step).toContain('tee -a "$GITHUB_STEP_SUMMARY"');
});

it("one seed is picked in the plan job and every shard gets it, so the whole run shares one order", () => {
  const text = workflow("lua-suite.yml");
  const plan = jobText(text, "plan");
  expect(plan).toContain("- name: Pick and print the shuffle seed");
  expect(plan).toMatch(/^ {6}seed: \$\{\{ steps\.seed\.outputs\.seed \}\}$/m);
  const shards = jobText(text, "shards");
  expect(shards).toMatch(/^ {6}VG_SHUFFLE_SEED: \$\{\{ needs\.plan\.outputs\.seed \}\}$/m);
  expect(shards).toMatch(/^ {4}needs: plan$/m);
  expect(shards, "no shard picks a seed of its own").not.toContain("date +%s");
});

it("the raid bench appends to the job summary, budgets instructions not time, and keeps its JSON", () => {
  const text = workflow("lua-suite.yml");
  const step = stepNamed(text, "Raid benchmark (harness measurement)");
  expect(runBlocks(step)).toEqual(['npm run bench -- --summary "$GITHUB_STEP_SUMMARY" --instr-budget scripts/bench-budget.json']);
  expect(step, "a slowdown in time never fails the run").not.toMatch(/--budget /);
  expect(text).toMatch(/^ {10}path: coverage\/bench\/\*\.json$/m);
});

it("full-suite shuffles for the schedule event or when a hand-started run asks, and a hand start defaults to the written order", () => {
  const text = workflow("full-suite.yml");
  expect(text).toContain("shuffle: ${{ github.event_name == 'schedule' || inputs.shuffle == true }}");
  expect(text).toMatch(/^ {6}shuffle:\n {8}description: .*\n {8}type: boolean\n {8}default: false$/m);
});

it("release never shuffles", () => {
  expect(workflow("release.yml")).not.toMatch(/shuffle/i);
});

it("no run script holds an input expression", () => {
  const all = ["lua-suite.yml", "full-suite.yml", "release.yml"].map((f) => runBlocks(workflow(f)));
  expect(all[0].some((b) => b.includes("GITHUB_OUTPUT")), "the reader finds the seed script").toBe(true);
  for (const blocks of all) for (const b of blocks) expect(b).not.toContain("${{ inputs.");
});

// The lua-suite steps that check more than the tests: the release and weekly runs keep every one.
const CHECK_STEPS = [
  "luacheck 1.2.0 and Lua 5.1",
  "Code quality",
  "The TOC against the files on disk",
  "luacheck",
  "Lua 5.1 syntax of every file the TOC loads",
  "Media files match their sources",
  "Release zip builds and holds every file it should",
];

it("the media check runs build-media.mjs --check in the quick job's checks, ahead of the tests", () => {
  const quick = jobText(workflow("lua-suite.yml"), "quick");
  expect(runBlocks(stepNamed(quick, "Media files match their sources"))).toEqual(["node scripts/build-media.mjs --check"]);
  expect(quick.indexOf("- name: Media files match"), "before the tests").toBeLessThan(quick.indexOf("- run: npm run coverage"));
});

it("every check step runs on every lua-suite run, and no input can turn the checks off", () => {
  const text = workflow("lua-suite.yml");
  for (const name of CHECK_STEPS) {
    const step = stepNamed(text, name);
    expect(step, `lua-suite has a step named "${name}"`).not.toBe("");
    expect(step, name).not.toContain("if:");
  }
  expect(text).not.toMatch(/^ {6}checks:$/m);
  expect(stepNamed(text, "Raid benchmark (harness measurement)")).not.toContain("if:");
});

it("release keeps the checks and skips the preview", () => {
  const text = workflow("release.yml");
  expect(text).toContain("preview: false");
  expect(text).not.toMatch(/^\s+checks:/m);
});

it("lua-suite takes a boolean tests input that defaults to on, and only the test jobs and the quick job's test run depend on it", () => {
  const text = workflow("lua-suite.yml");
  expect(text).toMatch(/^ {6}tests:\n {8}description: .*\n {8}type: boolean\n {8}default: true$/m);
  expect(jobText(text, "shards")).toMatch(/^ {4}if: inputs\.tests$/m);
  expect(jobText(text, "coverage")).toMatch(/^ {4}if: inputs\.tests$/m);
  expect(jobText(text, "quick")).toContain("      - run: npm run coverage -- --project quick --project hooks\n        if: inputs.tests\n");
  expect(jobText(text, "bench"), "the bench and the checks never depend on it").not.toContain("inputs.tests");
  expect(text.match(/if: inputs\.tests/g)).toHaveLength(3);
});

it("for now the release runs the suite without the tests, and a hand-started full suite runs them", () => {
  expect(workflow("release.yml")).toMatch(/^ {6}tests: false$/m);
  expect(workflow("full-suite.yml")).not.toMatch(/^\s+tests:/m);
});

it("a pushed tag must be on main, and both release events run the shared content check", () => {
  const version = jobText(workflow("release.yml"), "version");
  expect(version).toContain('git merge-base --is-ancestor HEAD origin/main || { echo "tag $GITHUB_REF_NAME is not on main"; exit 1; }');
  expect(version).toMatch(/^ {10}fetch-depth: 0$/m);
  expect(runBlocks(stepNamed(version, "Release content"))).toEqual(['node scripts/release-lane.mjs --lane="$LANE" --check']);
  expect(version.indexOf("is-ancestor"), "the ancestry test sits in the push branch").toBeLessThan(version.indexOf("else"));
});

it("two lanes: a hand-started release picks beta (the default) or release, and a pushed tag is the tag lane", () => {
  const text = workflow("release.yml");
  expect(text).toMatch(/^ {6}lane:\n(?: {8}.*\n)*? {8}type: choice\n {8}options:\n {10}- beta\n {10}- release\n {8}default: beta$/m);
  const version = jobText(text, "version");
  expect(version.match(/^ {10}LANE: \$\{\{ inputs\.lane \|\| 'tag' \}\}$/gm), "the tag step and the content step").toHaveLength(2);
  expect(runBlocks(version).join("\n"), "the lane never sits inside a script's text").not.toContain("inputs.");
});

it("two lanes: the tag comes from the lane script, after the version job's own refusals and Node's setup", () => {
  const version = jobText(workflow("release.yml"), "version");
  const check = runBlocks(version)[0];
  expect(check).toContain('tag=$(node scripts/release-lane.mjs --lane="$LANE" --tag)');
  expect(check).toContain('echo "tag=$tag" >> "$GITHUB_OUTPUT"');
  expect(check.indexOf("already exists"), "a released version is refused before a tag is worked out").toBeLessThan(check.indexOf("--tag"));
  expect(version.indexOf("actions/setup-node")).toBeLessThan(version.indexOf("- id: check"));
});

it("a tag with a hyphen is a GitHub pre-release: Publish adds --prerelease, and of those only a beta reaches the stores", () => {
  const text = workflow("release.yml");
  const stores = "    if: ${{ !contains(needs.version.outputs.tag, '-') || inputs.lane == 'beta' }}";
  expect(jobText(text, "listings").split("\n")).toContain(stores);
  const publish = runBlocks(stepNamed(jobText(text, "release"), "Publish")).join("\n");
  expect(publish).toContain('case "$RELEASE_TAG" in *-*) pre="--prerelease"');
  expect(publish).toContain("--notes-file dist/release-notes.md $pre");
  expect(publish).not.toContain("--generate-notes");
});

it("two lanes: before the packager runs, every tag at the commit but the one being released is dropped from the checkout", () => {
  const listings = jobText(workflow("release.yml"), "listings");
  const only = stepNamed(listings, "Leave the packager only the tag being released");
  expect(only).toContain("RELEASE_TAG: ${{ needs.version.outputs.tag }}");
  const [run] = runBlocks(only);
  expect(run).toContain('[ "$tag" = "$RELEASE_TAG" ] || git tag -d "$tag"');
  expect(run).toContain('test "$(git tag --points-at HEAD)" = "$RELEASE_TAG"');
  expect(run, "a tag is only ever dropped here, never pushed").not.toMatch(/push|--delete/);
  expect(listings.indexOf("Leave the packager only")).toBeLessThan(listings.indexOf("Upload with the packager"));
});

it("the store upload gets the local route's release notes through -m dist/pkgmeta.yaml", () => {
  const listings = jobText(workflow("release.yml"), "listings");
  expect(runBlocks(listings)).toContain("node scripts/release-local.mjs --notes-only");
  expect(listings).toMatch(/^ {10}args: -m dist\/pkgmeta\.yaml$/m);
  expect(jobText(workflow("release.yml"), "release")).toContain("- run: node scripts/release-local.mjs --notes-only");
});

it("H79-j-7 a missing store key fails the listings job before the packager, which would skip it and pass", () => {
  const listings = jobText(workflow("release.yml"), "listings");
  const [run] = runBlocks(stepNamed(listings, "Require the store keys"));
  expect(run).toContain("for key in CF_API_KEY WAGO_API_TOKEN; do");
  expect(run).toMatch(/\[ -n "\$\{!key\}" \] \|\| \{ echo "::error::.*"; exit 1; \}/);
  expect(run, "env only, no expression in the script").not.toContain("${{");
  expect(stepNamed(listings, "Upload with the packager"), "the upload never skips itself").not.toMatch(/^\s+if:/m);
  expect(listings.indexOf("Require the store keys")).toBeLessThan(listings.indexOf("Upload with the packager"));
  for (const [keys, status] of [["CF_API_KEY=a WAGO_API_TOKEN=b", 0], ["CF_API_KEY=a", 1], ["WAGO_API_TOKEN=b", 1]]) {
    const env = Object.fromEntries(keys.split(" ").map((kv) => kv.split("=")));
    expect(spawnSync("bash", ["-c", run], { env: { PATH: process.env.PATH, ...env } }).status, keys).toBe(status);
  }
});

it("lua-suite keeps read-only permissions", () => {
  expect(workflow("lua-suite.yml")).toMatch(/^permissions:\n {2}contents: read\n/m);
});

// Expression evaluator ------------------------------------------------------------------

// The token that starts at `pos` (after any spaces) and the position after it.
function nextToken(src, pos) {
  const re = /\s*(?:('[^']*')|(==|!=|&&|\|\||[!(),])|([A-Za-z_][\w.*-]*))/y;
  re.lastIndex = pos;
  const m = re.exec(src);
  if (!m) throw new Error(`unsupported expression syntax at ${pos}: ${src}`);
  return [m[1] ?? m[2] ?? m[3], re.lastIndex];
}

// The tokens of an expression: strings, operators, parentheses and names.
function tokens(src) {
  const out = [];
  let pos = 0;
  while (src.slice(pos).trim()) {
    const [tok, next] = nextToken(src, pos);
    out.push(tok);
    pos = next;
  }
  return out;
}

// One token as JavaScript: strict comparisons, `github.` names as context lookups.
function jsToken(tok) {
  if (tok === "==") return "===";
  if (tok === "!=") return "!==";
  if (/^(&&|\|\||[!(),]|'[^']*'|contains)$/.test(tok)) return tok;
  if (tok.startsWith("github.")) return `lookup(${JSON.stringify(tok.split(".").slice(1))})`;
  throw new Error(`unsupported name in expression: ${tok}`);
}

// The value at a property path; "*" maps over a list; a missing property reads as undefined.
function walkPath(value, parts) {
  if (!parts.length) return value;
  const [head, ...rest] = parts;
  if (head === "*") return (Array.isArray(value) ? value : []).map((item) => walkPath(item, rest));
  return value == null ? undefined : walkPath(value[head], rest);
}

// contains(list-or-text, x), the one function the workflows call.
function contains(haystack, needle) {
  return (Array.isArray(haystack) || typeof haystack === "string") && haystack.includes(needle);
}

// An expression's value over a github context. && and || return their operands, as in JS.
function evaluate(src, github) {
  const js = tokens(src).map(jsToken).join(" ");
  // The value of a `github.` name, given as its path below `github`.
  const lookup = (parts) => walkPath(github, parts);
  return new Function("lookup", "contains", `return (${js});`)(lookup, contains);
}

// Text with each ${{ }} segment replaced by its value (null reads as empty text).
function expandText(text, github) {
  return text.replace(/\$\{\{\s*([\s\S]*?)\s*\}\}/g, (_, expr) => String(evaluate(expr, github) ?? ""));
}

// The `if` of a job, from a folded block or a single line, as one line of text.
function jobCondition(text, job) {
  const lines = text.split("\n");
  const body = deeperLines(lines, lines.indexOf(`  ${job}:`) + 1, 2);
  const at = body.findIndex((l) => /^ {4}if:/.test(l));
  if (at < 0) return "";
  const first = body[at].replace(/^ {4}if:\s*/, "");
  if (!/^>-?$/.test(first)) return first.trim();
  return deeperLines(body, at + 1, 4).map((l) => l.trim()).join(" ");
}

// The text after `group:` in a workflow's concurrency block.
function concurrencyGroup(text) {
  return text.match(/^concurrency:\n\s+group: (.*)$/m)?.[1] ?? "";
}

// A github context for a pull request event (or, with `name`, another event).
function ghContext(action, opts = {}) {
  const { name = "pull_request", number = 7, draft = false, labels = [], label } = opts;
  const pr = name === "pull_request" ? { number, draft, labels: labels.map((n) => ({ name: n })) } : undefined;
  return { event_name: name, ref: "refs/heads/main", event: { action, label: label && { name: label }, pull_request: pr } };
}

// The concurrency group full-suite.yml puts a run in.
function groupFor(action, opts) {
  return expandText(concurrencyGroup(workflow("full-suite.yml")), ghContext(action, opts));
}

// Every workflow file in .github/workflows, as { name, text }.
function allWorkflows() {
  const dir = path.join(root, ".github", "workflows");
  return fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).map((name) => ({ name, text: workflow(name) }));
}

const FULL = "full-tests";

// The text before `permissions:`: a workflow's name, header and `on:` block.
function triggers(text) {
  return text.split(/^permissions:/m)[0];
}

// True when a workflow's `on:` block names the pull_request event.
function runsOnPullRequests(text) {
  return /^ {2}pull_request:/m.test(triggers(text));
}

it("full-suite runs by hand only for now (no weekly run until the suite is fast again), never for a pull request", () => {
  const on = triggers(workflow("full-suite.yml"));
  expect(on).not.toMatch(/^ {2}schedule:$/m);
  expect(on).toMatch(/^ {2}workflow_dispatch:$/m);
  expect(runsOnPullRequests(workflow("full-suite.yml"))).toBe(false);
  expect(workflow("full-suite.yml")).not.toContain("pull_request");
});

it("no workflow a pull request triggers runs a test or the suite", () => {
  const onPr = allWorkflows().filter(({ text }) => runsOnPullRequests(text));
  expect(onPr.map((w) => w.name).sort(), "the pull-request workflows").toEqual(["markdown.yml", "verify.yml"]);
  for (const { name, text } of onPr) {
    for (const b of runBlocks(text)) expect(b, name).not.toMatch(/npm (test|run (test|coverage|verify|bench))|vitest/);
    expect(text, name).not.toContain("lua-suite.yml");
  }
});

it("concurrency: the weekly and the hand-started runs get their own groups", () => {
  expect(groupFor(undefined, { name: "schedule" })).toBe("full-suite-schedule-refs/heads/main");
  expect(groupFor(undefined, { name: "workflow_dispatch" })).toBe("full-suite-workflow_dispatch-refs/heads/main");
});

it("full-suite keeps its hand start, inputs, report job and cancel setting, and the weekly cron waits in a comment", () => {
  const text = workflow("full-suite.yml");
  expect(text).toContain('#     - cron: "23 10 * * 0"');
  expect(text).toMatch(/^ {2}workflow_dispatch:\n {4}inputs:\n {6}preview:/m);
  expect(text).toContain("preview: ${{ github.event_name == 'schedule' || inputs.preview == true }}");
  expect(text).toContain("if: always() && needs.suite.result != 'cancelled' && github.ref == 'refs/heads/main'");
  expect(text).toMatch(/^ {2}cancel-in-progress: true$/m);
});

it("full-suite keeps its permissions and no workflow uses the privileged pull request event", () => {
  expect(workflow("full-suite.yml")).toMatch(/^permissions:\n {2}contents: read\n {2}issues: write\n/m);
  for (const { name, text } of allWorkflows()) expect(text, name).not.toContain("pull_request_target");
});

it("verify keeps its types and draft check and does not depend on the label", () => {
  const text = workflow("verify.yml");
  expect(text).toContain("types: [opened, synchronize, reopened, ready_for_review]");
  expect(text).toContain("if: ${{ !github.event.pull_request.draft }}");
  const code = text.split("\n").filter((l) => !l.trim().startsWith("#"));
  expect(code.join("\n")).not.toContain(FULL);
});

// Docs-only pull requests (#262) -------------------------------------------------------

const DOCS_ONLY_IF = "if: steps.changes.outputs.docs_only != 'true'";

// The steps of verify.yml's quick job, each as its text (from its `- ` line to the next step).
function verifySteps() {
  const lines = workflow("verify.yml").split("\n");
  const starts = lines.flatMap((l, i) => (/^ {6}- /.test(l) ? [i] : []));
  return starts.map((at) => [lines[at], ...deeperLines(lines, at + 1, 6)].join("\n"));
}

it("verify has no path filter, so the required check reports on every pull request", () => {
  const on = workflow("verify.yml").split(/^permissions:/m)[0];
  expect(on).toMatch(/^on:\n {2}pull_request:\n/m);
  expect(on).not.toMatch(/^\s+paths(-ignore)?:/m);
});

it("verify fetches two deep, then its first check works out whether only docs changed", () => {
  const [checkout, changes] = verifySteps();
  expect(checkout).toMatch(/^ {6}- uses: actions\/checkout@/);
  expect(checkout).toMatch(/^ {10}fetch-depth: 2$/m);
  expect(changes).toMatch(/^ {6}- name: Docs-only change$/m);
  expect(changes).toMatch(/^ {8}id: changes$/m);
  expect(runBlocks(changes)).toEqual(["node scripts/docs-only.mjs"]);
  expect(changes).not.toContain("if:");
});

it("every verify step after the spelling check is skipped for a docs-only change, and the job still reports", () => {
  const [spelling, ...later] = verifySteps().slice(2);
  expect(spelling).toMatch(/^ {6}- name: Spelling$/m);
  expect(spelling, "spelling also reads docs-only changes").not.toContain("if:");
  expect(later.length).toBeGreaterThanOrEqual(7);
  for (const step of later) expect(step.split("\n").map((l) => l.trim()), step.split("\n")[0]).toContain(DOCS_ONLY_IF);
  expect(jobCondition(workflow("verify.yml"), "quick")).toBe("${{ !github.event.pull_request.draft }}");
});

it("verify's header says why there is no path filter", () => {
  const header = workflow("verify.yml").split(/^on:/m)[0];
  expect(header).toContain("#262");
  expect(header).toContain("scripts/docs-only.mjs");
});

it("no workflow sets the local login scope override, so CI runs the committed scope data", () => {
  const all = allWorkflows();
  expect(all.length).toBeGreaterThanOrEqual(4);
  for (const { name, text } of all) expect(text, name).not.toContain("VG_LOGIN_SCOPE");
});

it("no run script in any workflow holds an event or input expression", () => {
  const all = allWorkflows().map(({ text }) => runBlocks(text));
  expect(all.flat().length, "the reader finds run scripts").toBeGreaterThan(8);
  for (const b of all.flat()) expect(b).not.toMatch(/\$\{\{\s*(github\.event|inputs\.)/);
});

it("the evaluator reads a missing property as undefined and rejects syntax it does not know", () => {
  const github = ghContext("opened");
  expect(evaluate("github.event.nothing.deeper == 'x'", github)).toBe(false);
  expect(evaluate("github.event.pull_request.labels.*.name", github)).toEqual([]);
  expect(() => evaluate("github.event.action > 1", github)).toThrow(/unsupported expression syntax/);
  expect(() => evaluate("fromJSON('1')", github)).toThrow(/unsupported name/);
});

// Toolchain pins (D-05) ------------------------------------------------------------------

// The SHA-256 of the luacheck 1.2.0 release binary (the Linux x86-64 build) that verify.yml and
// lua-suite.yml install. Confirmed in commit 3-05-01 on 2026-10-10: a fresh download matched
// research's digest under `sha256sum -c`, the release is 835048 bytes, and the release's .asc
// signature verified (Good signature, primary key 9F377DDB6D3153A48EB3EB1E63CC496475267693,
// fetched from keys.openpgp.org and from github.com/alerque.gpg). The release API publishes no
// digest field. Both workflows must hold exactly this value: to change it, verify the new
// digest a second way first, then change this constant and both workflows together.
const LUACHECK_SHA256 = "d68da17fca0697d9e2fb04201f3884abd259fa558b3a449bccaed47f1390defc";
const LUACHECK_URL = "https://github.com/lunarmodules/luacheck/releases/download/v1.2.0/luacheck";
const LUACHECK_STEPS = [
  ["verify.yml", "npm ci, with luacheck 1.2.0 and Lua 5.1 installing alongside"],
  ["lua-suite.yml", "luacheck 1.2.0 and Lua 5.1"],
];

// The run script of the named step in a workflow (the step must exist).
function stepScript(file, name) {
  const step = stepNamed(workflow(file), name);
  expect(step, `${file} has a step named "${name}"`).not.toBe("");
  return runBlocks(step).join("\n");
}

it("both workflows pin the verified luacheck digest and the v1.2.0 release URL in a step env", () => {
  expect(LUACHECK_SHA256).toMatch(/^[0-9a-f]{64}$/);
  for (const [file, name] of LUACHECK_STEPS) {
    const lines = stepNamed(workflow(file), name).split("\n").map((l) => l.trim());
    expect(lines, file).toContain(`LUACHECK_SHA256: ${LUACHECK_SHA256}`);
    expect(lines, file).toContain(`LUACHECK_URL: ${LUACHECK_URL}`);
  }
});

it("each luacheck step installs the binary only after sha256sum -c accepts it", () => {
  for (const [file, name] of LUACHECK_STEPS) {
    const script = stepScript(file, name);
    expect(script, file).toMatch(/"\$LUACHECK_URL"\s*&&\s*echo "\$LUACHECK_SHA256 {2}\$RUNNER_TEMP\/luacheck" \| sha256sum -c -\s*&&/);
    expect(script, file).toMatch(/sha256sum -c -\s*&&\s*sudo install -m 0755 "\$RUNNER_TEMP\/luacheck" \/usr\/local\/bin\/luacheck/);
    expect(script, file).not.toContain("${{");
  }
});

it("the foreground luacheck step ends on the install, so a failed check fails the step", () => {
  const script = stepScript("lua-suite.yml", LUACHECK_STEPS[1][1]).trim();
  expect(script.endsWith("sudo install -m 0755 \"$RUNNER_TEMP/luacheck\" /usr/local/bin/luacheck")).toBe(true);
});

it("verify runs the check in the background tools group, and its wait fails the step", () => {
  const script = stepScript("verify.yml", LUACHECK_STEPS[0][1]);
  expect(script).toMatch(/\) > tools\.log 2>&1 &\n\s*tools_pid=\$!\n\s*npm ci\n/);
  expect(script).toMatch(/wait "\$tools_pid" \|\| \{ cat tools\.log; exit 1; \}/);
  expect(script.indexOf("sha256sum -c")).toBeLessThan(script.indexOf("tools_pid=$!"));
});

// The text of a file in the repository, by its path from the root.
function repoText(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

it(".nvmrc is one plain major version of at least 24 and .pkgmeta leaves it out of the zip", () => {
  const nvmrc = repoText(".nvmrc");
  expect(nvmrc).toMatch(/^\d+\r?\n?$/);
  expect(Number(nvmrc.trim())).toBeGreaterThanOrEqual(24);
  const ignore = repoText(".pkgmeta").split(/^ignore:\s*$/m)[1] ?? "";
  expect([...ignore.matchAll(/^\s+-\s+(\S+)\s*$/gm)].map((m) => m[1])).toContain(".nvmrc");
});

it("fengari is exactly 0.1.5 in package.json, the lock's root entry and the lock's resolved entry", () => {
  const pkg = JSON.parse(repoText("package.json")).devDependencies;
  const lock = JSON.parse(repoText("package-lock.json")).packages;
  expect(pkg.fengari).toBe("0.1.5");
  expect(lock[""].devDependencies.fengari).toBe("0.1.5");
  expect(lock["node_modules/fengari"].version).toBe("0.1.5");
  expect(pkg.vitest, "vitest stays exact").toMatch(/^\d+\.\d+\.\d+$/);
  expect(lock[""].devDependencies.vitest).toBe(pkg.vitest);
});

// The text of each `- uses: actions/setup-node` step in a workflow (the step line and what is under it).
function setupNodeSteps(text) {
  const lines = text.split("\n");
  const found = [];
  lines.forEach((line, i) => {
    if (/^\s*-\s+uses:\s+actions\/setup-node@/.test(line)) found.push([line, ...deeperLines(lines, i + 1, line.indexOf("-"))].join("\n"));
  });
  return found;
}

// The text of each job in a workflow: its two-space-indented key line and everything under it.
function jobTexts(text) {
  return text.split(/^(?=  [\w-]+:\s*$)/m);
}

it("H45-36-R1 the release job that holds contents: write installs no npm dependencies", () => {
  const job = jobTexts(workflow("release.yml")).find((j) => /^\s+contents: write$/m.test(j));
  expect(job, "a job with contents: write").toBeTruthy();
  expect(job).not.toMatch(/\bnpm ci\b/);
});

it("every setup-node step reads .nvmrc, and has cache: npm only in a job that runs npm ci", () => {
  const counts = { "verify.yml": 1, "lua-suite.yml": 5, "release.yml": 3, "full-suite.yml": 0 };
  for (const [file, count] of Object.entries(counts)) {
    const text = workflow(file);
    expect(setupNodeSteps(text).length, `${file} setup-node steps`).toBe(count);
    for (const job of jobTexts(text)) {
      const runsCi = /^\s*-?\s*(?:run:\s+)?npm ci\b/m.test(job);
      for (const step of setupNodeSteps(job)) {
        expect(step, file).toMatch(/^\s+node-version-file: \.nvmrc$/m);
        expect(/^\s+cache: npm$/m.test(step), `${file}: cache: npm exactly when the job runs npm ci`).toBe(runsCi);
      }
    }
  }
});

it("no workflow names a Node version of its own", () => {
  for (const { name, text } of allWorkflows()) {
    const code = text.split("\n").filter((l) => !l.trim().startsWith("#"));
    expect(code.join("\n"), name).not.toMatch(/^\s*node-version:/m);
  }
});

it("verify and lua-suite both run the TOC check right after the code-quality scan", () => {
  for (const file of ["verify.yml", "lua-suite.yml"]) {
    const text = workflow(file);
    expect(stepScript(file, "The TOC against the files on disk").trim(), file).toBe("node scripts/check-toc.mjs");
    expect(text.indexOf("- name: The TOC against the files on disk"), file).toBeGreaterThan(text.indexOf("run: npm run quality"));
  }
});

it("neither workflow installs luacheck from apt; lua5.1 stays; luacheck prints its version first", () => {
  for (const [file] of LUACHECK_STEPS) {
    const text = workflow(file);
    expect(text, file).not.toContain("lua-check");
    expect(text, file).toContain("sudo apt-get install -y -qq lua5.1");
    const scripts = runBlocks(text).map((b) => b.split("\n").map((l) => l.trim()).join("\n").trim());
    expect(scripts, file).toContain("luacheck --version\nluacheck --no-color .");
  }
});

// Hygiene (#265) -------------------------------------------------------------------------

// Every `uses:` line in the workflows, as { file, ref, comment } (ref is what follows `uses:`).
function usesLines() {
  return allWorkflows().flatMap(({ name, text }) =>
    [...text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(?:\s+#\s*(.*))?$/gm)].map((m) => ({ file: name, ref: m[1], comment: m[2] ?? "" })),
  );
}

it("every action is pinned to a full commit SHA with its version in a comment; local workflows are exempt", () => {
  const all = usesLines();
  const remote = all.filter((u) => !u.ref.startsWith("./"));
  expect(remote.length, "the reader finds the actions").toBeGreaterThanOrEqual(14);
  expect(all.some((u) => u.ref === "./.github/workflows/lua-suite.yml"), "local workflows are read too").toBe(true);
  for (const u of remote) {
    expect(u.ref, `${u.file}: ${u.ref}`).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/);
    expect(u.comment, `${u.file}: ${u.ref}`).toMatch(/^v\d+\.\d+\.\d+$/);
  }
});

it("one action is pinned to one SHA and one version everywhere it is used", () => {
  const seen = new Map();
  for (const u of usesLines().filter((x) => !x.ref.startsWith("./"))) {
    const [name, sha] = u.ref.split("@");
    const pin = `${sha} ${u.comment}`;
    expect(seen.get(name) ?? pin, `${u.file}: ${name}`).toBe(pin);
    seen.set(name, pin);
  }
});

it("verify spell-checks with the pinned typos action, configured to skip vendored and generated files", () => {
  expect(verifySteps()[2]).toMatch(/^ {8}uses: crate-ci\/typos@[0-9a-f]{40} # v\d+\.\d+\.\d+$/m);
  const typos = repoText("_typos.toml");
  const exclude = typos.match(/^extend-exclude = \[(.*)\]$/m)?.[1] ?? "";
  for (const dir of ["Libs/", "Media/", "art/"]) expect(exclude).toContain(`"${dir}"`);
  for (const word of ["defensives", "hander", "varian"]) expect(typos).toMatch(new RegExp(`^${word} = "${word}" # `, "m"));
});

it("markdown lint is its own non-required workflow, filtered to Markdown, drafts skipped", () => {
  const text = workflow("markdown.yml");
  const paths = text.match(/^ {4}paths:\n((?: {6}- .*\n)+)/m)?.[1] ?? "";
  expect(paths).toContain('- "docs/**"');
  expect(paths).toContain('- "**.md"');
  expect(text).toMatch(/^ {4}name: Markdown lint$/m);
  expect(text).not.toContain("name: Quick checks");
  expect(jobCondition(text, "lint")).toBe("${{ !github.event.pull_request.draft }}");
  expect(text).toMatch(/uses: DavidAnson\/markdownlint-cli2-action@[0-9a-f]{40} # v/);
  expect(text).toMatch(/^permissions:\n {2}contents: read\n/m);
});

it("the markdownlint settings keep the defaults on and say why each rule is off", () => {
  const text = repoText(".markdownlint-cli2.jsonc");
  expect(text).toContain('"default": true');
  const lines = text.split("\n");
  // True for a line that turns one rule off.
  const isOff = (l) => /^\s+"MD\d+": false,?$/.test(l);
  const off = lines.flatMap((l, i) => (isOff(l) ? [i] : []));
  expect(off.length).toBeGreaterThan(0);
  for (const i of off) expect(lines.slice(0, i).reverse().find((l) => !isOff(l)), lines[i]).toMatch(/^\s+\/\/ /);
  expect(text).toContain('".planning/**"');
});

it("the pull request template has the sections CLAUDE.md asks a pull request for", () => {
  const headings = repoText(".github/PULL_REQUEST_TEMPLATE.md").split("\n").filter((l) => l.startsWith("## "));
  expect(headings).toEqual(["## Risk", "## Tasks", "## Tests added", "## Try the change", "## Skipped", "## Needs in-game check"]);
});

it("every lua-suite run keeps the Retail-only tests and the coverage floor", () => {
  const text = workflow("lua-suite.yml");
  expect(text, "no input leaves out the Retail-only test files").not.toContain("VG_SKIP_RETAIL");
  expect(text).not.toMatch(/^ {6}(retail|coverage):$/m);
  expect(runBlocks(jobText(text, "shards"))).toContain('npm run coverage -- --balanced "$SHARD/$COUNT"');
  expect(runBlocks(jobText(text, "quick"))).toContain("npm run coverage -- --project quick --project hooks");
  expect(runBlocks(jobText(text, "coverage"))).toContain('npm run coverage -- --merge coverage/shards --shards "$((COUNT + 1))" --plan "$COUNT"');
  expect(runBlocks(jobText(text, "shards")).join("\n"), "the shards run planned file lists, not Vitest's own split").not.toContain("--shard ");
  expect(runBlocks(text), "never the plain suite instead").not.toContain("npm test");
  expect(runBlocks(text), "no job runs one whole unsharded coverage run").not.toContain("npm run coverage");
});

// Sharding (the suite split over parallel jobs, its coverage merged and judged once) --------------------

// The text of one job of a workflow: from its `  <name>:` line to the next job.
function jobText(text, name) {
  const lines = text.split("\n");
  const at = lines.indexOf(`  ${name}:`);
  expect(at, `the workflow has a job named ${name}`).toBeGreaterThan(-1);
  return [lines[at], ...deeperLines(lines, at + 1, 2)].join("\n");
}

it("lua-suite takes a shards input, a number defaulting to 12 (the count scripts/shard-times.json was balanced for)", () => {
  const input = workflow("lua-suite.yml").match(/^ {6}shards:\n((?: {8}.*\n)+)/m)?.[1] ?? "";
  expect(input).toMatch(/^ {8}type: number$/m);
  expect(input).toMatch(/^ {8}default: 12$/m);
});

// Runs the plan step's script with SHARDS as given: { status, output } (what it wrote to GITHUB_OUTPUT).
function planShards(value) {
  const script = stepScript("lua-suite.yml", "Plan the shards");
  const outFile = path.join(os.tmpdir(), `vg-plan-${process.pid}-${Math.abs(hashOf(value))}.txt`);
  fs.writeFileSync(outFile, "");
  const run = spawnSync("sh", ["-c", script], { env: { PATH: process.env.PATH, SHARDS: value, GITHUB_OUTPUT: outFile }, encoding: "utf8" });
  const output = fs.readFileSync(outFile, "utf8");
  fs.rmSync(outFile, { force: true });
  return { status: run.status, output };
}

// A small number from a text (only to keep scratch file names apart).
function hashOf(text) {
  return [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
}

it("the plan step turns the shards input into a count and a matrix list, and refuses anything else", () => {
  if (process.platform === "win32") return;
  expect(planShards("4")).toEqual({ status: 0, output: "count=4\nshards=[1,2,3,4]\n" });
  expect(planShards("1").output).toBe("count=1\nshards=[1]\n");
  expect(planShards("16").output).toContain("shards=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]");
  for (const bad of ["0", "17", "", "x", "4; echo hi", "-1", "2.5"]) expect(planShards(bad), bad).toEqual({ status: 1, output: "" });
});

it("the shards input reaches the plan step through its environment, never inside a script", () => {
  const step = stepNamed(workflow("lua-suite.yml"), "Plan the shards");
  expect(step).toMatch(/^\s+SHARDS: \$\{\{ inputs\.shards \}\}$/m);
  expect(runBlocks(step).join("\n")).not.toContain("${{");
});

it("the shards job runs one matrix job per shard, never stops the others, and judges no floor", () => {
  const text = jobText(workflow("lua-suite.yml"), "shards");
  expect(text).toMatch(/^ {6}fail-fast: false$/m);
  expect(text).toMatch(/^ {8}shard: \$\{\{ fromJSON\(needs\.plan\.outputs\.shards\) \}\}$/m);
  expect(text).not.toMatch(/^ {4}continue-on-error:/m);
  expect(text).not.toContain("--merge");
  for (const noCheck of ["npm run bench", "npm run quality", "package.mjs"]) expect(text, noCheck).not.toContain(noCheck);
  expect(text, "every shard has the tools some tests use when installed").toContain("- name: luacheck 1.2.0 and Lua 5.1");
});

it("each shard uploads its hits and JUnit file even when its tests fail", () => {
  const text = jobText(workflow("lua-suite.yml"), "shards");
  const upload = text.split("- uses: actions/upload-artifact")[1] ?? "";
  expect(upload).toMatch(/^ {8}if: always\(\)$/m);
  expect(upload).toMatch(/^ {10}name: lua-shard-\$\{\{ matrix\.shard \}\}$/m);
  expect(upload).toMatch(/^ {12}coverage\/lua-hits\/\*\.json$/m);
  expect(upload).toMatch(/^ {12}coverage\/junit\.xml$/m);
});

it("the merge job needs every test job, downloads their hits and applies the floor once", () => {
  const coverage = jobText(workflow("lua-suite.yml"), "coverage");
  expect(coverage).toMatch(/^ {4}needs: \[plan, shards, quick\]$/m);
  expect(coverage).toMatch(/^ {6}- uses: actions\/download-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+$/m);
  expect(coverage).toMatch(/^ {10}pattern: lua-shard-\*$/m);
  expect(coverage).toMatch(/^ {10}path: coverage\/shards$/m);
  expect(coverage).not.toMatch(/continue-on-error|^\s+if: (?!always\(\)|inputs\.tests$)/m);
});

it("the quick job runs the checks before its tests and uploads its hits as a shard; the bench runs in a job of its own", () => {
  const quick = jobText(workflow("lua-suite.yml"), "quick");
  const order = ["- name: Code quality", "- name: Release zip", "- run: npm run coverage"].map((n) => quick.indexOf(n));
  expect(order.every((at, i) => at > (order[i - 1] ?? -1))).toBe(true);
  expect(quick).toMatch(/^ {10}name: lua-shard-quick$/m);
  expect(quick).not.toMatch(/^ {4}needs: .*shards/m);
  const bench = jobText(workflow("lua-suite.yml"), "bench");
  expect(bench).toContain("--instr-budget scripts/bench-budget.json");
  expect(bench).not.toMatch(/^ {4}needs:/m);
});

it("full-suite and release both run the sharded lua-suite and neither turns sharding down", () => {
  for (const file of ["full-suite.yml", "release.yml"]) {
    const text = workflow(file);
    expect(text, file).toContain("uses: ./.github/workflows/lua-suite.yml");
    expect(text, file).not.toMatch(/^\s+shards:/m);
  }
});

it("the UI preview job can fail without failing the run", () => {
  expect(workflow("lua-suite.yml").split(/^ {2}preview:$/m)[1]).toMatch(/^ {4}continue-on-error: true$/m);
});

// Patch watch (.github/workflows/patch-watch.yml) ---------------------------------------------

it("patch watch runs on its two schedules or by hand, reads only, and lets each job write issues and nothing else", () => {
  const text = workflow("patch-watch.yml");
  expect(text.match(/^ {4}- cron: .*$/gm)).toEqual(['    - cron: "17 6 * * *"', '    - cron: "47 6 * * 1"']);
  expect(text).toMatch(/^permissions:\n {2}contents: read\n\n/m);
  expect(text.match(/^ {4}permissions:\n {6}contents: read\n {6}issues: write$/gm)?.length, "both jobs").toBe(2);
  expect(text).toContain("if: github.event_name == 'workflow_dispatch' || github.event.schedule == '17 6 * * *'");
  expect(text).toContain("if: inputs.counts == true || github.event.schedule == '47 6 * * 1'");
  const code = text.split("\n").filter((line) => !line.trim().startsWith("#")).join("\n");
  for (const word of ["pull_request", "push:", "contents: write", "npm ", "git push"]) expect(code, word).not.toContain(word);
});

it("patch watch hands the docs' words to its issue step as a file and through the environment, never inside the script", () => {
  const text = workflow("patch-watch.yml");
  expect(runBlocks(text)).toEqual([
    'node scripts/patch-watch.mjs --report "$RUNNER_TEMP/patch-watch.md" >> "$GITHUB_STEP_SUMMARY"',
    'node scripts/download-counts.mjs --report "$RUNNER_TEMP/download-counts.md" >> "$GITHUB_STEP_SUMMARY"',
  ]);
  const issue = stepNamed(text, "Keep the patch-watch issue");
  expect(issue).toContain("TOUCHED: ${{ steps.watch.outputs.touched }}");
  expect(issue.split("script: |")[1], "no expression inside the script").not.toContain("${{");
  expect(issue, "the issue is rewritten when the findings differ, not when the mirror has a new commit").toContain('createHash("sha256").update(report)');
  expect(issue).not.toContain("COMMIT");
  expect(stepNamed(text, "Add them to the download-counts issue")).not.toContain("${{");
});

it("only the counts step sees the CurseForge key, and the docs job is given no secret", () => {
  const text = workflow("patch-watch.yml");
  const [docs, counts] = text.split(/^ {2}counts:$/m);
  expect(docs).not.toContain("secrets.");
  expect(counts.match(/secrets\.\w+/g)).toEqual(["secrets.CURSEFORGE_API_KEY"]);
  expect(stepNamed(text, "Read the counts")).toContain("CURSEFORGE_API_KEY: ${{ secrets.CURSEFORGE_API_KEY }}");
});
