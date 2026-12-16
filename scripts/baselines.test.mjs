// The "only goes down" baselines and the "only goes up" coverage floor against the base branch (scripts/lib/baselines.mjs,
// scripts/check-baselines.mjs).

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { BASELINE_FILES, CHECKED_FILES, LIST_FILES, RECORD_FILES, baselineRises, budgetWritten, checkBaselines, floorFalls, listRises } from "./lib/baselines.mjs";
import { root } from "./check-zip.mjs";

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vg-baselines-"));
afterAll(() => fs.rmSync(scratch, { recursive: true, force: true }));
const FILE = "scripts/code-quality-baseline.json";

// Runs git in the scratch repo.
const git = (...args) => execFileSync("git", args, { cwd: scratch, stdio: "pipe" });

// Writes the baseline file in the scratch repo.
const write = (data) => {
  fs.mkdirSync(path.join(scratch, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(scratch, FILE), JSON.stringify(data));
};

it("a number that rose and a list line that is new under an existing key are named; a drop and a new key pass", () => {
  expect(baselineRises("f.json", { a: 2, b: 5, c: ["x", "y"], d: [] }, { a: 3, b: 4, c: ["x", "z"], d: [], e: 99, f: ["new"] })).toEqual(["f.json: a: 2 -> 3", "f.json: c: new line: z"]);
  expect(baselineRises("f.json", { a: 2, c: ["x", "y"] }, { a: 2, c: ["y"] })).toEqual([]);
});

it("against a commit, a raised number fails, an unchanged or lowered one passes, and a file new since the base passes", () => {
  git("init", "-q");
  git("config", "user.name", "t");
  git("config", "user.email", "t@example.com");
  write({ rule: 5 });
  git("add", FILE);
  git("commit", "-q", "-m", "base");
  expect(checkBaselines(scratch, "HEAD", [FILE])).toEqual([]);
  write({ rule: 6, other: 1 });
  expect(checkBaselines(scratch, "HEAD", [FILE])).toEqual([`${FILE}: rule: 5 -> 6`]);
  write({ rule: 4 });
  expect(checkBaselines(scratch, "HEAD", [FILE])).toEqual([]);
  fs.writeFileSync(path.join(scratch, "scripts/new-baseline.json"), JSON.stringify({ rule: 99 }));
  expect(checkBaselines(scratch, "HEAD", ["scripts/new-baseline.json"]), "a file the base does not have yet").toEqual([]);
});

it("a base that cannot be read fails loudly instead of skipping", () => {
  expect(() => checkBaselines(scratch, "no-such-ref", [FILE])).toThrow(/cannot read the base no-such-ref.*never skips/);
  const run = spawnSync(process.execPath, [path.join(root, "scripts/check-baselines.mjs"), "--base", "no-such-ref"], { encoding: "utf8" });
  expect([run.status, run.stderr]).toEqual([1, expect.stringContaining("cannot read the base no-such-ref")]);
});

it("a number main lowered after the branch forked fails against main's tip, and passes against the merge base", () => {
  const dir = fs.mkdtempSync(path.join(scratch, "fork-"));
  // Runs git in the fork repo, its output trimmed.
  const run = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: "pipe" }).trim();
  // Writes the baseline file in the fork repo.
  const put = (data) => (fs.mkdirSync(path.join(dir, "scripts"), { recursive: true }), fs.writeFileSync(path.join(dir, FILE), JSON.stringify(data)));
  run("init", "-q", "-b", "main");
  run("config", "user.name", "t");
  run("config", "user.email", "t@example.com");
  put({ rule: 12 });
  run("add", FILE);
  run("commit", "-q", "-m", "fork point");
  run("checkout", "-q", "-b", "work");
  run("commit", "-q", "--allow-empty", "-m", "the branch raises nothing");
  run("checkout", "-q", "main");
  put({ rule: 11 });
  run("commit", "-q", "-am", "main lowers the rule");
  run("checkout", "-q", "work");
  expect(checkBaselines(dir, "main", [FILE]), "against the tip the old number reads as a rise").toEqual([`${FILE}: rule: 11 -> 12`]);
  expect(checkBaselines(dir, run("merge-base", "HEAD", "main"), [FILE]), "against the merge base nothing rose").toEqual([]);
});

it("H44-G3-8 a count moved under a new key while it rose is named; a rename that keeps or lowers it, and a new audit key alone, pass", () => {
  expect(baselineRises("f.json", { "long-line": 457, other: 2 }, { "long-lines": 458, other: 2 }), "a renamed number that rose").toEqual(["f.json: long-lines in place of long-line: 457 -> 458"]);
  expect(baselineRises("f.json", { dialogs: ["x"] }, { "dialog boxes": ["x", "y"] }), "a renamed list with a new line").toEqual(["f.json: dialog boxes (dialog boxes in place of dialogs): new line: y"]);
  expect(baselineRises("f.json", { "long-line": 457, dialogs: ["x", "y"] }, { "long-lines": 450, "dialog boxes": ["y"] }), "renamed and lowered").toEqual([]);
  expect(baselineRises("f.json", { "long-line": 457 }, { "long-line": 457, "new-audit": 30, "new-scene": ["z"] }), "a new audit's starting record").toEqual([]);
});

it("a key whose value changed kind fails with a sentence, never a throw", () => {
  expect(baselineRises("f.json", { a: 2, b: ["x"] }, { a: ["x"], b: 3 })).toEqual([
    "f.json: a: was a number, now a list; a baseline keeps its kind, so put the new kind under a new key",
    "f.json: b: was a list, now a number; a baseline keeps its kind, so put the new kind under a new key",
  ]);
});

const BUDGET_FILE = "scripts/tests/options-budget-baseline.json";

it("H45-2-55 a new key in the options budget file is a new overflow and fails; in the other two it is a new audit and passes", () => {
  expect(baselineRises(BUDGET_FILE, { "chat / Chat": 9 }, { "chat / Chat": 9, "bags / New tab": 14 })).toEqual([
    `${BUDGET_FILE}: bags / New tab: a new key (14); every key here is a tab over the budget, so a new one is a new overflow`,
  ]);
  for (const file of ["scripts/code-quality-baseline.json", "scripts/tests/textfit-baseline.json"]) {
    expect(baselineRises(file, { a: 9 }, { a: 9, b: 14 }), file).toEqual([]);
  }
  expect(baselineRises(BUDGET_FILE, { "chat / Chat tabs": 15 }, { "chat / Tabs": 15 }), "a renamed tab at the same number").toEqual([]);
});

it("H45-2-55 the options budget write keeps only the tabs already listed, and refuses a new one by name", () => {
  expect(budgetWritten({ "chat / Chat": 9, "chat / Old": 12 }, { "chat / Chat": 8 })).toEqual({ "chat / Chat": 8 });
  expect(() => budgetWritten({ "chat / Chat": 9 }, { "chat / Chat": 9, "bags / New tab": 14 })).toThrow(/refuses 1 new tab.*bags \/ New tab \(14\)/s);
});

it("a file that keeps one record under the record's own name takes a new record's lines; under the same name a new line still fails", () => {
  const file = "scripts/tests/reference-baseline.json";
  expect([RECORD_FILES.has(file), BASELINE_FILES.includes(file)]).toEqual([true, true]);
  expect(baselineRises(file, { "1.0 on build 1": ["x"] }, { "1.1 on build 2": ["x", "y", "z"] }), "a new record read from the game").toEqual([]);
  expect(baselineRises("f.json", { "1.0 on build 1": ["x"] }, { "1.1 on build 2": ["x", "y"] }), "any other file reads that as a rename").toHaveLength(1);
  expect(baselineRises(file, { "1.0 on build 1": ["x"] }, { "1.0 on build 1": ["x", "y"] })).toEqual([`${file}: 1.0 on build 1: new line: y`]);
  expect(baselineRises(file, {}, { "1.0 on build 1": ["x"] }), "the first record").toEqual([]);
  expect(baselineRises(file, { "1.0 on build 1": ["x", "y"] }, { "1.0 on build 1": ["y"] }), "a shrink").toEqual([]);
});

it("H45-2-56 a renamed count that rose fails though another dropped key keeps the total down; a split passes on its total", () => {
  const hint = "(a rename carries one key's count; if two keys were merged, land the merge at the larger number or lower it first)";
  expect(baselineRises("f.json", { "chat / Chat tabs": 15, "chat / Old": 9, "x / y": 10 }, { "chat / Tabs": 20, "x / y": 10 }), "15 and 9 -> 20")
    .toEqual([`f.json: chat / Tabs in place of chat / Chat tabs, chat / Old: 15 -> 20 ${hint}`]);
  expect(baselineRises("f.json", { a: 15, b: 9 }, { c: 14, d: 10 }), "15 and 9 -> 14 and 10").toEqual([`f.json: c, d in place of a, b: 9 -> 10 ${hint}`]);
  expect(baselineRises("f.json", { a: 15, b: 9 }, { c: 15, d: 8 }), "renamed at the same or a lower number").toEqual([]);
  expect(baselineRises("f.json", { a: 10 }, { b: 5, c: 5 }), "a split").toEqual([]);
  expect(baselineRises("f.json", { a: 5, b: 7 }, { c: 12 }), "a merge").toEqual([`f.json: c in place of a, b: 7 -> 12 ${hint}`]);
});

const FLOOR = "scripts/lua-coverage-floor.json";

it("H46-36-R1 a coverage floor number that fell, went missing or changed kind is named; a raised, unchanged or new one passes", () => {
  const base = { lines: 100, withoutRetail: 99.86 };
  expect(floorFalls(FLOOR, base, { lines: 90, withoutRetail: 99.86 })).toEqual([`${FLOOR}: lines: 100 -> 90; the floor only goes up`]);
  expect(floorFalls(FLOOR, base, { lines: 100 })).toEqual([`${FLOOR}: withoutRetail: 99.86 -> gone; the floor only goes up`]);
  expect(floorFalls(FLOOR, base, { lines: "100", withoutRetail: 99.86 })).toEqual([`${FLOOR}: lines: was a number, now a string; the floor only goes up`]);
  expect(floorFalls(FLOOR, base, { lines: 100, withoutRetail: 99.9, forever: 98 }), "raised, unchanged and new").toEqual([]);
});

it("H46-36-R1 the default check reads the coverage floor, so a commit that lowers it fails, and a floor new since the base passes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-floor-"));
  // Runs git in this test's own scratch repo.
  const run = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, stdio: "pipe" });
  // Writes one checked file there as JSON.
  const put = (file, data) => (fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }), fs.writeFileSync(path.join(dir, file), JSON.stringify(data)));
  try {
    for (const file of CHECKED_FILES) put(file, LIST_FILES.includes(file) ? [] : {});
    run("init", "-q");
    run("add", "-A");
    run("commit", "-q", "-m", "base without a floor");
    put(FLOOR, { lines: 100, withoutRetail: 99.86 });
    expect(checkBaselines(dir, "HEAD"), "a floor the base had as {}").toEqual([]);
    run("commit", "-qam", "the floor");
    put(FLOOR, { lines: 90, withoutRetail: 80 });
    expect(checkBaselines(dir, "HEAD")).toEqual([`${FLOOR}: lines: 100 -> 90; the floor only goes up`, `${FLOOR}: withoutRetail: 99.86 -> 80; the floor only goes up`]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const FLOW = "scripts/hidden-flow-baseline.json";

it("H79-j-1 a hidden-flow finding written into its list fails against the base; one taken out passes", () => {
  expect(CHECKED_FILES).toContain(FLOW);
  expect(listRises(FLOW, ["a"], ["a", "b"])).toEqual([`${FLOW}: new line: b; the list only shrinks`]);
  expect(listRises(FLOW, ["a", "b"], ["b"]), "a line gone").toEqual([]);
  expect(listRises(FLOW, [], {})).toEqual([`${FLOW}: was a list, now a object; the list only shrinks`]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-list-"));
  // Runs git in this test's own scratch repo.
  const run = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, stdio: "pipe" });
  try {
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.writeFileSync(path.join(dir, FLOW), "[]");
    run("init", "-q");
    run("add", "-A");
    run("commit", "-q", "-m", "base");
    fs.writeFileSync(path.join(dir, FLOW), JSON.stringify(["Modules/Rolls.lua|f|UnitHealth|UnitHealth()|compare"]));
    expect(checkBaselines(dir, "HEAD", [FLOW])).toEqual([`${FLOW}: new line: Modules/Rolls.lua|f|UnitHealth|UnitHealth()|compare; the list only shrinks`]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
