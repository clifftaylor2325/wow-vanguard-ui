// Tests for Patch watch (scripts/lib/patch-watch.mjs, scripts/patch-watch.mjs): what a new copy of the game's API
// docs changes for the addon, and the report. TEST-ONLY digests, sources and checkouts apart from the repo cases.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { digestText } from "./lib/api-docs.mjs";
import { changeCounts, patchFindings, patchReport, plain, usesOf } from "./lib/patch-watch.mjs";
import { DIGEST, DOCS, addonFiles, docTexts, outputLines, root, sourceOf, watch } from "./patch-watch.mjs";

// The digest before: three calls, two events and a structure.
const WAS = {
  source: { repo: "TEST-ONLY", branch: "b", commit: "a".repeat(40), build: "0.0.1 (1)" },
  functions: {
    "C_TestOnly.Gone": { args: "", returns: "n:number", marks: [] },
    "C_TestOnly.Hidden": { args: "unit:UnitToken", returns: "n:number, text:cstring", marks: [] },
    "C_TestOnly.Info": { args: "", returns: "info:TestOnlyInfo", marks: ["SecretArguments=AllowedWhenUntainted"] },
    "C_TestOnly.Same": { args: "", returns: "n:number", marks: [] },
    "C_TestOnly.Unused": { args: "", returns: "n:number", marks: [] },
  },
  events: { TEST_ONLY_HIT: { payload: "who:cstring, guid:WOWGUID", marks: [] }, TEST_ONLY_SAME: { payload: "", marks: [] } },
  structures: { TestOnlyInfo: "inner:TestOnlyInner", TestOnlyInner: "name:cstring" },
};
// The digest after: one call gone, one newly hidden (on the call and on one return), one restricted whose structure
// changed two levels down, an event with a new value in the middle of its payload, and an unused call changed.
const NOW = {
  source: { repo: "TEST-ONLY", branch: "b", commit: "b".repeat(40), build: "0.0.2 (2)" },
  functions: {
    "C_TestOnly.Hidden": { args: "unit:UnitToken", returns: "n:number, text:cstring[ConditionalSecret]", marks: ["SecretWhenUnitIdentityRestricted"] },
    "C_TestOnly.Info": { args: "", returns: "info:TestOnlyInfo", marks: ["HasRestrictions", "SecretArguments=AllowedWhenUntainted"] },
    "C_TestOnly.Same": { args: "", returns: "n:number", marks: [] },
    "C_TestOnly.Unused": { args: "x:number", returns: "n:number", marks: [] },
  },
  events: { TEST_ONLY_HIT: { payload: "who:cstring, far:bool, guid:WOWGUID", marks: [] }, TEST_ONLY_SAME: { payload: "", marks: [] } },
  structures: { TestOnlyInfo: "inner:TestOnlyInner", TestOnlyInner: "name:cstring, realm:cstring" },
};
// TEST-ONLY addon files that use all of them but C_TestOnly.Unused.
const FILES = [
  { file: "Core/TestOnly.lua", text: 'local n = C_TestOnly.Gone()\nlocal m = C_TestOnly.Hidden("player")\nns.On("TEST_ONLY_HIT", f)\nlocal c = constructor' },
  { file: "Modules/TestOnly.lua", text: "C_TestOnly.Same()\nC_TestOnly.Info() C_TestOnly.Hidden()\n-- C_TestOnly.Hidden\nC_TestOnly.Hidden()\nC_TestOnly.Hidden()\nns.On('TEST_ONLY_SAME', f)" },
];

it("the addon's uses of each name are listed by file and line, in order", () => {
  const uses = usesOf(FILES);
  expect(uses.functions.get("C_TestOnly.Gone")).toEqual(["Core/TestOnly.lua:1"]);
  expect(uses.functions.get("C_TestOnly.Hidden")).toEqual(["Core/TestOnly.lua:2", "Modules/TestOnly.lua:2", "Modules/TestOnly.lua:3", "Modules/TestOnly.lua:4", "Modules/TestOnly.lua:5"]);
  expect(uses.events.get("TEST_ONLY_HIT")).toEqual(["Core/TestOnly.lua:3"]);
  expect(uses.functions.has("C_TestOnly.Unused")).toBe(false);
});

it("a finding is a used call or event that went away, gained a mark or changed; an unused or unchanged one is none", () => {
  const findings = patchFindings(WAS, NOW, usesOf(FILES));
  expect(findings.map((f) => `${f.type} ${f.name}: ${f.notes.map((n) => n.kind).join("+")}`)).toEqual([
    "function C_TestOnly.Gone: gone",
    "function C_TestOnly.Hidden: hidden+changed",
    "function C_TestOnly.Info: restricted+changed",
    "event TEST_ONLY_HIT: changed",
  ]);
  expect(findings[1].notes[0].text).toBe("newly marked SecretWhenUnitIdentityRestricted, text:ConditionalSecret");
  expect(findings[2].notes.map((n) => n.text)).toEqual(["new mark HasRestrictions", "its structure TestOnlyInner changed"]);
  expect(findings[3].notes[0].text).toBe("was `(who:cstring, guid:WOWGUID)`, now `(who:cstring, far:bool, guid:WOWGUID)`");
  expect(patchFindings(WAS, WAS, usesOf(FILES))).toEqual([]);
});

it("a used call or event the last copy did not list is a finding when it arrives with a mark, and none without", () => {
  const arrived = {
    ...NOW,
    functions: { ...NOW.functions, "C_TestOnly.Gone": { args: "", returns: "n:number[ConditionalSecret]", marks: ["HasRestrictions", "SecretReturns"] } },
    events: { ...NOW.events, TEST_ONLY_NEW: { payload: "n:number", marks: [] }, TEST_ONLY_HIT: { payload: "", marks: ["SecretPayloads"] } },
  };
  const before = { ...WAS, functions: { "C_TestOnly.Same": WAS.functions["C_TestOnly.Same"] }, events: {} };
  const files = [...FILES, { file: "Core/TestOnlyNew.lua", text: 'ns.On("TEST_ONLY_NEW", f)' }];
  const findings = patchFindings(before, arrived, usesOf(files));
  expect(findings.map((f) => `${f.name}: ${f.notes.map((n) => n.text).join("; ")}`)).toEqual([
    "C_TestOnly.Gone: new in the docs, marked SecretReturns, n:ConditionalSecret; new in the docs, with HasRestrictions",
    "C_TestOnly.Hidden: new in the docs, marked SecretWhenUnitIdentityRestricted, text:ConditionalSecret",
    "C_TestOnly.Info: new in the docs, with HasRestrictions, SecretArguments=AllowedWhenUntainted",
    "TEST_ONLY_HIT: new in the docs, marked SecretPayloads",
  ]);
  expect(patchReport(before, arrived, findings).match(/^### .*$/gm)).toEqual(["### Newly hidden", "### Newly restricted"]);
});

it("words from the docs cannot close a code span, mention anyone, open a tag or make a link in the report", () => {
  expect(plain("1.2.3 (4) `x` @someone <img src=y> [a](b)")).toBe("1.2.3 (4) x someone img src=y> [a] (b)");
  const was = { ...WAS, source: { ...WAS.source, build: "0.0.1 @TEST-ONLY" } };
  const now = { ...NOW, source: { ...NOW.source, build: "<b>0.0.2`" }, events: { ...NOW.events, TEST_ONLY_HIT: { payload: "who:cstring`, @far:bool", marks: [] } } };
  const report = patchReport(was, now, patchFindings(was, now, usesOf(FILES)));
  expect(report.split("\n")[0]).toBe("Blizzard's API docs for the WoW Forever client changed: 0.0.1 TEST-ONLY (aaaaaaa) to b>0.0.2 (bbbbbbb).");
  expect(report).toContain("- `TEST_ONLY_HIT` (event): was `(who:cstring, guid:WOWGUID)`, now `(who:cstring, far:bool)`. Used at");
  expect(report).not.toMatch(/@|<b>/);
});

it("the report says which copies were compared and files each finding under its worst note, with where it is used", () => {
  const report = patchReport(WAS, NOW, patchFindings(WAS, NOW, usesOf(FILES)));
  expect(report.split("\n").slice(0, 2)).toEqual([
    "Blizzard's API docs for the WoW Forever client changed: 0.0.1 (1) (aaaaaaa) to 0.0.2 (2) (bbbbbbb).",
    "4 of the calls and events Vanguard uses are touched (4 functions, 1 events, 1 structures differ in all).",
  ]);
  expect(report.match(/^### .*$/gm)).toEqual(["### Gone", "### Newly hidden", "### Newly restricted", "### Changed"]);
  expect(report).toContain("- `C_TestOnly.Gone` (function): no longer in the docs. Used at Core/TestOnly.lua:1\n");
  expect(report, "three places, then the count of the rest").toContain("Used at Core/TestOnly.lua:2, Modules/TestOnly.lua:2, Modules/TestOnly.lua:3 (+2 more)\n");
  expect(report).toContain("node scripts/patch-watch.mjs --write");
});

it("with the same copy of the docs the report says unchanged, and with no finding it asks for nothing", () => {
  expect(patchReport(WAS, WAS, [])).toBe("Blizzard's API docs for the WoW Forever client are unchanged: 0.0.1 (1) (aaaaaaa).\n");
  const quiet = patchReport(WAS, NOW, []);
  expect(quiet).toContain("0 of the calls and events Vanguard uses are touched");
  expect(quiet).not.toContain("--write");
  expect(changeCounts(WAS, WAS)).toBe("0 functions, 0 events, 0 structures");
});

// Runs git in a folder, quietly, as a TEST-ONLY author.
function git(cwd, ...args) {
  const env = { ...process.env, GIT_AUTHOR_NAME: "TEST-ONLY", GIT_AUTHOR_EMAIL: "test-only@example.invalid", GIT_COMMITTER_NAME: "TEST-ONLY", GIT_COMMITTER_EMAIL: "test-only@example.invalid" };
  return execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
}

// A TEST-ONLY checkout of the docs: one doc file committed under the docs folder, the commit's subject the build.
function checkout(docText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-patch-watch-test-"));
  fs.mkdirSync(path.join(dir, DOCS), { recursive: true });
  fs.writeFileSync(path.join(dir, DOCS, "TestOnlyDocumentation.lua"), docText);
  fs.writeFileSync(path.join(dir, DOCS, "NotLua.toc"), "TEST-ONLY");
  git(dir, "init", "--quiet");
  git(dir, "add", "-A");
  git(dir, "commit", "--quiet", "-m", "9.9.9 (99999)");
  return dir;
}

// A TEST-ONLY repo folder holding a digest, a TOC and one addon file that uses UnitHealth and UNIT_AURA.
function repoWith(digest) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-patch-watch-repo-"));
  fs.mkdirSync(path.join(dir, path.dirname(DIGEST)), { recursive: true });
  fs.mkdirSync(path.join(dir, "Core"));
  fs.writeFileSync(path.join(dir, DIGEST), digestText(digest.source, digest));
  fs.writeFileSync(path.join(dir, "Vanguard.toc"), "## Interface: 16001\nLibs/TestOnly.lua\nCore/TestOnly.lua\n");
  fs.writeFileSync(path.join(dir, "Core/TestOnly.lua"), 'local hp = UnitHealth("player")\nns.On("UNIT_AURA", f)\n');
  return dir;
}

const DOC = `local TestOnly = { Name = "TestOnly", Type = "System",
  Functions = { { Name = "UnitHealth", Type = "Function", SecretWhenUnitHealthRestricted = true, Returns = { { Name = "health", Type = "number", Nilable = false } } } },
  Events = { { Name = "UnitAura", Type = "Event", LiteralName = "UNIT_AURA", Payload = { { Name = "unitTarget", Type = "UnitToken", Nilable = false } } } },
  Tables = {} }`;

it("a checkout of the docs is read against a repo's digest: its commit and build, the findings, the step outputs", () => {
  const docs = checkout(DOC);
  const was = { source: WAS.source, functions: { UnitHealth: { args: "", returns: "health:number", marks: [] } }, events: { UNIT_AURA: { payload: "unitTarget:UnitToken", marks: [] } }, structures: {} };
  const result = watch(docs, repoWith(was));
  expect(sourceOf(docs)).toMatchObject({ branch: "forever", build: "9.9.9 (99999)", commit: expect.stringMatching(/^[0-9a-f]{40}$/) });
  expect(docTexts(docs).length, "only the Lua files").toBe(1);
  expect(result.findings.map((f) => f.name)).toEqual(["UnitHealth"]);
  expect(result.report).toContain("- `UnitHealth` (function): newly marked SecretWhenUnitHealthRestricted. Used at Core/TestOnly.lua:1");
  expect(outputLines(result)).toBe(`touched=1\nchanged=true\ncommit=${result.now.source.commit}\n`);
  const same = watch(docs, repoWith({ ...result.now }));
  expect(outputLines(same)).toBe(`touched=0\nchanged=false\ncommit=${result.now.source.commit}\n`);
});

it("the addon's files are the TOC's Core and Modules files, and the committed digest names the mirror's forever branch", () => {
  const files = addonFiles(root).map((f) => f.file);
  expect(files).toContain("Modules/Probe.lua");
  expect(files.some((file) => file.startsWith("Libs/") || file.startsWith("Locales/"))).toBe(false);
  expect(JSON.parse(fs.readFileSync(path.join(root, DIGEST), "utf8")).source).toMatchObject({ repo: "https://github.com/Gethe/wow-ui-source", branch: "forever" });
});
