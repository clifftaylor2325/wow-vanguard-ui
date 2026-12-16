// Tests for reading Test mode's results outside the game (scripts/lib/test-mode.mjs, scripts/test-mode-results.mjs):
// the saved file and the Copy my results block read alike, the grades never round up, and the ledger keeps what was
// recorded by hand. scripts/tests/testmode.test.mjs reads a saved file the addon itself wrote.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { coreLines, gradeStep, mergeLedger, parseBlock, readBuilds, savedGlobal, summaryLines, watchedSteps } from "./lib/test-mode.mjs";
import { parseArgs, run } from "./test-mode-results.mjs";
import { root } from "./check-zip.mjs";

// A saved file as the game writes it, with two builds.
const SAVED = `
VanguardDB = {
	["testMode"] = {
		["on"] = true,
		["builds"] = {
			["1.1.0"] = {
				["client"] = "1.16.0 (65000) WoW Forever",
				["steps"] = {
					["1.4"] = { ["seen"] = 2, ["checked"] = 2, ["whole"] = true, ["sessions"] = 1, ["clean"] = 1, ["first"] = "2026-12-14 20:01:00" },
					["9.2"] = { ["seen"] = 1, ["problems"] = 1, ["why"] = "gray \\"items\\" stayed", ["sessions"] = 1, ["clean"] = 0 },
					["6.6"] = { ["seen"] = 9, ["checked"] = 9, ["hidden"] = 4, ["fights"] = 9, ["sessions"] = 2, ["clean"] = 2, ["whole"] = false },
					["99.1"] = { ["seen"] = 1 },
				},
				["readings"] = { ["city"] = { { ["startKB"] = 2048, ["endKB"] = 2100 }, -- [1]
				}, },
				["selftest"] = { ["views"] = 31, ["problems"] = 1, ["lines"] = { "General: \\"x\\" is cut short", -- [1]
				}, },
			},
			["1.0.1"] = { ["client"] = "c", ["steps"] = { ["1.4"] = { ["seen"] = 1, ["checked"] = 1, ["whole"] = true, ["sessions"] = 0, ["clean"] = 0 } } },
		},
	},
	["other"] = { 1, 2.5, -3, nil, false, 'single', },
}
VanguardCharDB = nil
`;

it("reads a saved file's tables: keys, arrays, strings with escapes, numbers, booleans and comments", () => {
  const db = savedGlobal(SAVED, "VanguardDB");
  expect(db.other).toEqual([1, 2.5, -3, null, false, "single"]);
  expect(db.testMode.builds["1.1.0"].steps["9.2"].why).toBe('gray "items" stayed');
  expect(db.testMode.builds["1.1.0"].selftest.lines).toEqual(['General: "x" is cut short']);
  expect(savedGlobal(SAVED, "Missing")).toBeUndefined();
  expect(() => savedGlobal('VanguardDB = { "open', "VanguardDB")).toThrow(/runs to the end/);
  expect(() => savedGlobal("VanguardDB = @", "VanguardDB")).toThrow(/does not know/);
  expect(savedGlobal("VanguardDB = { a = 1, b = 'it''s' }", "VanguardDB").a).toBe(1);
  expect(savedGlobal('VanguardDB = { "a\\nb\\tc\\rd" }', "VanguardDB")).toEqual(["a\nb\tc\rd"]);
});

it("grades: a problem fails, a whole check with a clean session passes, anything else is partial", () => {
  const steps = readBuilds(SAVED).builds["1.1.0"].steps;
  expect(gradeStep("9.2", steps["9.2"], "1.1.0", "c", "2026-12-14")).toMatchObject({ result: "fail", note: 'Test mode, played on c: a check came out wrong 1 time (gray "items" stayed); seen 1 time, in 1 session(s), 0 with no error caught.' });
  expect(gradeStep("1.4", steps["1.4"], "1.1.0", "c", "2026-12-14")).toMatchObject({ result: "pass", note: "Test mode, played on c: seen 2 times, checked 2 times, in 1 session(s), 1 with no error caught; its check is the whole step. First 2026-12-14 20:01:00, last 2026-12-14 20:01:00." });
  expect(gradeStep("6.6", steps["6.6"], "1.1.0", "", "2026-12-14").note).toBe("Test mode, played on an unnamed client: seen 9 times, checked 9 times, the game hid the value 4 times, 9 in a fight, in 2 session(s), 2 with no error caught; seen in play, not the whole step.");
  expect(gradeStep("1.4", { seen: 1, checked: 1, whole: true }, "1.0.1", "c", "d"), "a session not yet closed can't say it was clean").toMatchObject({ result: "partial", note: expect.stringContaining("not yet closed") });
  expect(gradeStep("9.2", { problems: 2, seen: 2, sessions: 1 }, "1", "c", "d").note).toContain("(no words)");
});

it("the block Copy my results gives reads as the saved file does", () => {
  const block = ["junk before", "### Vanguard test mode v1 ###", "Build 1.1.0 · 1.16.0 (65000) WoW Forever", "3 of 38 watched steps seen on this build.",
    "6.6  seen=1  checked=1  hidden=1  whole=no  first=2026-12-14T20:01:00", "9.2  seen=1  problems=1  why=TEST-ONLY gray  items=stayed",
    "notseen  7.3  8.4", "session  steps=3  caught=0",
    "reading city  at=2026-12-14T20:01:00  endKB=2100  rate=0.87", "reading city  startKB=1", "selftest-problem  General: x", "selftest  at=2026-12-14T20:01:00  views=31  problems=1", "selftest-problem  General: y", "an unknown line"].join("\r\n");
  const record = parseBlock(block)["1.1.0"];
  expect(record.client).toBe("1.16.0 (65000) WoW Forever");
  expect(record.steps["6.6"]).toEqual({ seen: 1, checked: 1, hidden: 1, whole: false, first: "2026-12-14 20:01:00" });
  expect(record.steps["9.2"].why, "why takes the rest of the line").toBe("TEST-ONLY gray  items=stayed");
  expect(record.readings.city).toEqual([{ at: "2026-12-14 20:01:00", endKB: 2100, rate: 0.87 }, { startKB: 1 }]);
  expect(record.selftest).toEqual({ at: "2026-12-14 20:01:00", views: 31, problems: 1, lines: ["General: x", "General: y"] });
  expect([record.notSeen, record.session], "the steps not seen yet and the session it was copied in").toEqual([["7.3", "8.4"], { steps: 3, caught: 0 }]);
  expect(readBuilds(block).source).toBe("block");
  expect(() => parseBlock("nothing")).toThrow(/not a Test mode block/);
  expect(() => parseBlock("### Vanguard test mode v1 ###\nno build")).toThrow(/no Build line/);
  expect(() => readBuilds("VanguardDB = {}")).toThrow(/no Test mode results/);
  expect(summaryLines("1.1.0", record)).toEqual(["Build 1.1.0 (1.16.0 (65000) WoW Forever)", "  city: at 2026-12-14 20:01:00, endKB 2100, rate 0.87", "  city: startKB 1",
    "  self-test 2026-12-14 20:01:00: 31 views, 1 problem(s)", "    General: x", "    General: y",
    "  copied in a session that saw 3 step(s) and caught 0 error(s)", "  not seen yet: 7.3 8.4"]);
  expect(summaryLines("1", { selftest: {}, session: {} })).toEqual(["Build 1 (?)", "  self-test ?: ? views, 0 problem(s)", "  copied in a session that saw ? step(s) and caught ? error(s)"]);
  const stopped = parseBlock("### Vanguard test mode v1 ###\nBuild 1 · c\nselftest  at=x  views=4  problems=0  stopped=fight")["1"];
  expect(summaryLines("1", stopped)[1], "a run that stopped early says why").toBe("  self-test x: 4 views, 0 problem(s), stopped: a fight started");
});

it("the summary reads an empty list in a saved file, which the game writes as {}", () => {
  const { builds } = readBuilds('VanguardDB = { ["testMode"] = { ["builds"] = { ["1.3.0"] = { ["selftest"] = { ["at"] = "x", ["lines"] = {}, ["views"] = 42, ["problems"] = 0 }, ["readings"] = { ["city"] = {} }, ["notSeen"] = {} } } } }');
  expect(summaryLines("1.3.0", builds["1.3.0"])).toEqual(["Build 1.3.0 (?)", "  self-test x: 42 views, 0 problem(s)"]);
});

it("the ledger: a Test mode entry replaces an earlier one for its step and build, never one recorded by hand", () => {
  const hand = { step: "1.4", build: "1.1.0", date: "d", result: "pass", note: "Cliff: fine" };
  const old = { step: "6.6", build: "1.1.0", date: "d", result: "partial", note: "Test mode, older" };
  const { ledger, added, kept } = mergeLedger([hand, old], [{ ...hand, note: "Test mode, new" }, { ...old, note: "Test mode, newer" }, { ...old, build: "1.1.1" }]);
  expect([ledger, added, kept]).toEqual([[hand, { ...old, note: "Test mode, newer" }, { ...old, build: "1.1.1" }], 2, 1]);
});

it("the ledger keeps a Test mode entry a person added words to after its own ending", () => {
  const note = "Test mode, played on c: seen 1 time; seen in play, not the whole step. First 2026-12-15 08:33:34, last 2026-12-15 08:33:34.";
  const annotated = { step: "2.1", build: "1.2.1", date: "d", result: "fail", note: `${note} A false report.` };
  const plain = { ...annotated, step: "3.2", note };
  const { ledger, kept } = mergeLedger([annotated, plain], [{ ...annotated, note: "Test mode, new" }, { ...plain, note: "Test mode, new" }]);
  expect([ledger, kept]).toEqual([[annotated, { ...plain, note: "Test mode, new" }], 1]);
});

it("the command: reads a file, grades each build (or one), and writes the ledger only when asked, a block only with --mine", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "vg-testmode-"));
  fs.mkdirSync(path.join(repo, "docs"));
  fs.copyFileSync(path.join(root, "docs/SMOKE-TEST.md"), path.join(repo, "docs/SMOKE-TEST.md"));
  fs.writeFileSync(path.join(repo, "docs/smoke-results.json"), "[]\n");
  fs.mkdirSync(path.join(repo, "Core"));
  fs.copyFileSync(path.join(root, "Core/TestModeSteps.lua"), path.join(repo, "Core/TestModeSteps.lua"));
  const file = path.join(repo, "Vanguard.lua");
  fs.writeFileSync(file, SAVED);
  const lines = run([file, "--build", "1.1.0", "--date", "2026-12-14"], repo);
  expect(lines.filter((l) => /^\d/.test(l)), "the unknown step 99.1 is left out").toEqual([expect.stringMatching(/^1\.4 1\.1\.0 pass: /), expect.stringMatching(/^6\.6 1\.1\.0 partial: /), expect.stringMatching(/^9\.2 1\.1\.0 fail: /)]);
  expect(lines.find((l) => l.startsWith("  core path")), "the core path's state").toMatch(/^ {2}core path \(\d+ steps\): 1 pass, 0 partial, 1 fail, \d+ watched but not seen yet, \d+ need a person$/);
  expect(fs.readFileSync(path.join(repo, "docs/smoke-results.json"), "utf8"), "nothing written without --write").toBe("[]\n");
  expect(run([file, "--write", "--date", "2026-12-14"], repo).at(-1)).toBe("docs/smoke-results.json: 4 entries written, 0 left to the hand-recorded entry.");
  expect(JSON.parse(fs.readFileSync(path.join(repo, "docs/smoke-results.json"), "utf8")).map((e) => `${e.step}@${e.build}`)).toEqual(["1.4@1.1.0", "6.6@1.1.0", "9.2@1.1.0", "1.4@1.0.1"]);
  const block = path.join(repo, "block.txt");
  fs.writeFileSync(block, "### Vanguard test mode v1 ###\nBuild 1.1.0 · c\n1.4  seen=1\n");
  expect(() => run([block, "--write"], repo)).toThrow(/only with --mine/);
  expect(run([block, "--write", "--mine", "--date", "2026-12-14"], repo).at(-1)).toBe("docs/smoke-results.json: 1 entry written, 0 left to the hand-recorded entry.");
  fs.writeFileSync(block, "### Vanguard test mode v1 ###\nBuild next · c\n1.4  seen=1\n");
  expect(() => run([block, "--write", "--mine"], repo)).toThrow(/would not be well formed/);
  expect(() => parseArgs([])).toThrow(/name the saved file/);
  expect(() => parseArgs(["a", "--nope"])).toThrow(/unknown argument --nope/);
  expect(parseArgs(["a"]).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

it("the core path's state: graded steps by result, watched steps still to play, and the ones that need a person", () => {
  const entries = [{ step: "1.4", result: "pass" }, { step: "7.2", result: "partial" }, { step: "9.2", result: "fail" }];
  const watched = new Set(["1.4", "7.2", "9.2", "8.3"]);
  expect(coreLines(["1.4", "7.2", "9.2", "8.3", "2.3", "99.9"], entries, watched)).toEqual([
    "  core path (6 steps): 1 pass, 1 partial, 1 fail, 1 watched but not seen yet, 2 need a person", "  core steps to play: 8.3"]);
  expect(coreLines(["1.4"], entries, watched)).toEqual(["  core path (1 steps): 1 pass, 0 partial, 0 fail, 0 watched but not seen yet, 0 need a person"]);
  const lua = fs.readFileSync(path.join(root, "Core/TestModeSteps.lua"), "utf8");
  expect([...watchedSteps(lua)]).toEqual(expect.arrayContaining(["7.2", "33.1204", "3.7"]));
});
