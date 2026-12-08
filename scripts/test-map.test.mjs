// Checks the test map (scripts/lib/test-map.mjs): which test files enter which function, from a coverage run's hits,
// and the test files a diff selects from it. No Lua runs here; the hits and the diffs are written by hand.

import { expect, it } from "vitest";
import { affected, buildMap, changedLines, entered, mapText, secondsFor, WIDE } from "./lib/test-map.mjs";

// A small addon file: line 1 a local, lines 3-5 and 7-9 two functions, line 11 a one-line function.
const SRC = ["local x = 1", "-- Adds one.", "local function add(n)", "  return n + x", "end", "-- Doubles.", "function M.Double(n)", "  return n * 2", "end", "-- Nothing.", "local function noop() end", ""].join("\n");
// Three test files: a.test enters add, b.test enters M.Double and the one-liner, c.test only loads the file.
const HITS = [
  { test: "scripts/tests/a.test.mjs", chunks: { "@Core/X.lua": [1, 3, 5, 7, 11, 4] } },
  { test: "scripts/tests/b.test.mjs", chunks: { "@Core/X.lua": [1, 3, 5, 7, 11, 8, -11] } },
  { test: "scripts/tests/c.test.mjs", chunks: { "@Core/X.lua": [1, 3, 5, 7, 11], "@Core/Y.lua": [1] } },
];
const MAP = buildMap(HITS, { "Core/X.lua": SRC });

it("a function is entered by a line inside it or the one-liner mark, never by the lines that only define it", () => {
  expect(entered({ start: 3, end: 5 }, new Set([3, 5]))).toBe(false);
  expect(entered({ start: 3, end: 5 }, new Set([4]))).toBe(true);
  expect(entered({ start: 11, end: 11 }, new Set([11]))).toBe(false);
  expect(entered({ start: 11, end: 11 }, new Set([-11]))).toBe(true);
});

it("the map lists, per function, the test files that enter it, and the file's home tests", () => {
  expect(MAP.tests).toEqual(["scripts/tests/a.test.mjs", "scripts/tests/b.test.mjs", "scripts/tests/c.test.mjs"]);
  expect(MAP.files["Core/X.lua"].fns).toEqual({ add: [0], "M.Double": [1], noop: [1] });
  expect(MAP.files["Core/X.lua"].home, "b enters two functions and a one; c enters none and is no home").toEqual([0, 1]);
});

it("a Lua function named like one of JavaScript's own object members is mapped and looked up like any other", () => {
  const src = ["-- Builds.", "local function constructor(n)", "  return n", "end", "-- Prints.", "local function toString(n)", "  return n", "end", ""].join("\n");
  const map = JSON.parse(mapText(buildMap([{ test: "scripts/tests/a.test.mjs", chunks: { "@Core/Z.lua": [2, 3, 4, 6, 8] } }], { "Core/Z.lua": src })));
  expect(map.files["Core/Z.lua"].fns).toEqual({ constructor: [0] });
  expect(affected(map, { "Core/Z.lua": [7] }, { "Core/Z.lua": src }).guesses).toEqual(["Core/Z.lua: toString is not in the map"]);
});

it("a function that runs in more than WIDE test files keeps its count, and a change to it picks the home tests and says so", () => {
  const logins = Array.from({ length: WIDE + 1 }, (_, i) => ({ test: `scripts/tests/t${i}.test.mjs`, chunks: { "@Core/X.lua": i === 0 ? [4, 8] : [4] } }));
  const map = buildMap(logins, { "Core/X.lua": SRC });
  expect(map.files["Core/X.lua"]).toEqual({ home: [0], fns: { add: WIDE + 1, "M.Double": [0] } });
  const pick = affected(map, { "Core/X.lua": [4] }, { "Core/X.lua": SRC });
  expect(pick).toEqual({ all: null, files: ["scripts/tests/t0.test.mjs"], guesses: [`Core/X.lua: add runs in ${WIDE + 1} test files`] });
});

it("a zero-context diff gives the changed lines of each file; a pure deletion touches both sides of the cut", () => {
  const diff = ["diff --git a/Core/X.lua b/Core/X.lua", "@@ -4 +4 @@ local function add(n)", "@@ -8,2 +7,0 @@", "@@ -20,0 +19,3 @@", "diff --git a/docs/a.md b/docs/a.md", "@@ -1 +1 @@"].join("\n");
  expect(changedLines(diff)).toEqual({ "Core/X.lua": [4, 7, 8, 19, 20, 21], "docs/a.md": [1] });
});

it("a changed function selects the test files that enter it, and a changed test file selects itself", () => {
  const pick = affected(MAP, { "Core/X.lua": [4], "scripts/tests/c.test.mjs": [10], "docs/a.md": [1] }, { "Core/X.lua": SRC });
  expect(pick).toEqual({ all: null, files: ["scripts/tests/a.test.mjs", "scripts/tests/c.test.mjs"], guesses: [] });
});

it("a changed comment or blank line selects nothing: only a line of code has something to test", () => {
  expect(affected(MAP, { "Core/X.lua": [2, 6, 10, 12, 40] }, { "Core/X.lua": SRC })).toEqual({ all: null, files: [], guesses: [] });
});

it("a line outside every function, a function the map lacks and a file it lacks fall back to home tests and say so", () => {
  const outside = affected(MAP, { "Core/X.lua": [1] }, { "Core/X.lua": SRC });
  expect(outside.files).toEqual(["scripts/tests/a.test.mjs", "scripts/tests/b.test.mjs"]);
  expect(outside.guesses).toEqual(["Core/X.lua: a line outside every function"]);
  const renamed = affected(MAP, { "Core/X.lua": [4] }, { "Core/X.lua": SRC.replace("add(n)", "plus(n)") });
  expect(renamed.guesses).toEqual(["Core/X.lua: plus is not in the map"]);
  const unknown = affected(MAP, { "Core/New.lua": [1] }, { "Core/New.lua": SRC });
  expect(unknown).toEqual({ all: null, files: [], guesses: ["Core/New.lua: a line outside every function"] });
});

it("a change to the harness, the TOC or a library runs everything; a deleted addon file selects nothing of its own", () => {
  for (const file of ["scripts/lib/wow-stub.lua", "scripts/tests/helpers.mjs", "Vanguard.toc", "Libs/LibStub/LibStub.lua", "package.json"]) {
    expect(affected(MAP, { [file]: [1] }, {}).all, file).toBe(file);
  }
  expect(affected(MAP, { "Core/X.lua": [] }, {})).toEqual({ all: null, files: [], guesses: [] });
});

it("the cost is the measured seconds of the files, and the text has one addon file per line", () => {
  expect(secondsFor(["a", "b"], { a: 1.4, c: 9 }, 10)).toBe(11);
  const text = mapText(MAP);
  expect(JSON.parse(text).files).toEqual(MAP.files);
  expect(text.split("\n").filter((line) => line.includes('"Core/X.lua"'))).toHaveLength(1);
});
