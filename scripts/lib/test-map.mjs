// Which test files run which addon function, and from that the test files a change needs (npm run test:affected).
//
// A coverage run leaves one hits file per test file (coverage/lua-hits, scripts/tests/setup.mjs), each holding the
// lines that test file ran. buildMap turns them into the map committed as scripts/test-map.json: for every addon Lua
// file, the test files that enter each of its named functions, and the file's "home" tests (the few that enter the
// most of it). affected reads a diff against that map: a changed line inside a function selects the tests that enter
// it; a changed line outside every function, in a function the map does not know (a new one, a renamed one) or in one
// that runs in more than WIDE test files selects the file's home tests and is reported as a guess; a hunk that only
// takes code away counts as a change where it was; a change to the harness selects everything.
//
// It is a spike (docs/design/AGENTIC-CODING.md, D1): it picks what to run while iterating and never replaces the
// full run before a merge. Everything here is a pure function; scripts/test-affected.mjs does the reading and running.

import { luaFunctions } from "./code-quality.mjs";

export const MAP_FILE = "scripts/test-map.json";
// A file's home tests: this many of the test files that enter the most of its functions.
export const HOME_TESTS = 3;
// A function more test files than this enter is "wide" (it runs at nearly every login): the map keeps the count, not
// the list, and a change to it selects its file's home tests and says so. The full run before a merge covers the rest.
export const WIDE = 25;
// A change to one of these runs every test file: the harness, the helpers and baselines beside the tests, the
// libraries, the string tables and the load order all of them stand on.
export const RUNS_ALL = /^(scripts\/lib\/|scripts\/tests\/(?![^/]*\.test\.mjs$)[^/]+\.(mjs|json)$|Libs\/|Locales\/|tools\/lua51\/|Vanguard\.toc$|vitest\.config\.mjs$|package(-lock)?\.json$)/;
const ADDON_LUA = /^(Core|Modules)\/.+\.lua$/;
const TEST_FILE = /^scripts\/(tests\/[^/]+|lua-engine)\.test\.mjs$/;
// The test files under scripts/tests that the quick project runs and the lua project leaves out (vitest.config.mjs).
const QUICK_ONLY = /^scripts\/tests\/(smoke|snapshot|freeze)\.test\.mjs$/;

// Whether the lines a test file ran show it entered fn: a line strictly inside a function of several lines (its first
// and last lines also run when the file only defines it), or the engine's mark for a one-line function, minus its line.
export function entered(fn, lines) {
  if (fn.start === fn.end) return lines.has(-fn.start);
  for (let l = fn.start + 1; l < fn.end; l++) if (lines.has(l)) return true;
  return false;
}

// The names, each once, of those of a source's functions that the lines entered.
function enteredNames(functions, lines) {
  return [...new Set(functions.filter((fn) => entered(fn, lines)).map((fn) => fn.name))];
}

// The index list of the home tests from { test index: functions entered }: the HOME_TESTS that enter the most.
function homeOf(counts) {
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return ranked.slice(0, HOME_TESTS).map(([index]) => Number(index)).sort((a, b) => a - b);
}

// The test indexes that enter each named function of a source: { name: [indexes] }. The table has no prototype: a Lua
// function may be called `constructor` or `toString`.
function entrants(src, linesByTest) {
  const lists = Object.create(null);
  const functions = luaFunctions(src).filter((fn) => fn.name);
  linesByTest.forEach((lines, index) => {
    for (const name of lines ? enteredNames(functions, lines) : []) (lists[name] ??= []).push(index);
  });
  return lists;
}

// How many of the listed functions each test index enters: { index: count }.
function tally(lists) {
  const counts = {};
  for (const list of lists) for (const index of list) counts[index] = (counts[index] ?? 0) + 1;
  return counts;
}

// One addon file's entry in the map from every test's hit lines of it: { home, fns }. A function more than WIDE test
// files enter is kept as that number in place of the list. The home tests are the ones that enter the most of the
// other functions (of all of them, when every function is wide), so a test that only logs in is nobody's home.
function fileEntry(src, linesByTest) {
  const fns = entrants(src, linesByTest);
  const narrow = Object.values(fns).filter((list) => list.length <= WIDE);
  const home = homeOf(tally(narrow.length ? narrow : Object.values(fns)));
  for (const name of Object.keys(fns)) if (fns[name].length > WIDE) fns[name] = fns[name].length;
  return { home, fns };
}

// The map from the hits of a coverage run. `hits` is [{ test, chunks: { "@Core/X.lua": [lines] } }], one per test
// file; `sources` is { "Core/X.lua": source text } for the addon files to map.
export function buildMap(hits, sources) {
  const tests = hits.map((h) => h.test);
  const files = {};
  for (const file of Object.keys(sources).sort()) {
    const linesByTest = hits.map((h) => (h.chunks[`@${file}`] ? new Set(h.chunks[`@${file}`]) : null));
    files[file] = fileEntry(sources[file], linesByTest);
  }
  return { tests, files };
}

// The new-file lines one hunk header of a zero-context diff touches ("@@ -a,b +c,d @@"). A hunk that only deletes
// (d = 0) touches the lines on both sides of the cut.
function hunkLines(header) {
  const [, start, count] = header.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/).map(Number);
  if (count === 0) return [Math.max(start, 1), start + 1];
  return Array.from({ length: Number.isNaN(count) ? 1 : count }, (_, i) => start + i);
}

// Whether a line of Lua source holds code: not blank, and not only a `--` comment. A changed comment or blank line
// (the comment above a function, the gap between two) has nothing to test.
function holdsCode(text) {
  const trimmed = (text ?? "").trim();
  return trimmed !== "" && !trimmed.startsWith("--");
}

// Opens a hunk on the file being read, from its header, and returns it.
function openHunk(state, header) {
  const hunk = { lines: hunkLines(header), cut: false };
  state.found[state.file].push(hunk);
  return hunk;
}

// Reads one line of a diff into `state` ({ found, file, hunk }): a file header opens the file's list (a path it cannot
// read opens none), a hunk header opens a hunk, and a removed line of code marks the open hunk as a cut.
function readDiffLine(state, line) {
  if (line.startsWith("diff --git ")) Object.assign(state, { file: line.match(/ b\/(.+)$/)?.[1] ?? null, hunk: null });
  if (line.startsWith("diff --git ") && state.file) state.found[state.file] = [];
  if (line.startsWith("@@ ") && state.file) state.hunk = openHunk(state, line);
  else if (state.hunk && line.startsWith("-") && holdsCode(line.slice(1))) state.hunk.cut = true;
}

// The hunks of each file in a `git diff -U0` whose paths carry the a/ and b/ prefixes: { file: [{ lines, cut }] },
// `lines` the new-file lines a hunk touches and `cut` whether it took away a line of code. A deleted file is one cut.
export function changedLines(diffText) {
  const state = { found: {}, file: null, hunk: null };
  for (const line of diffText.split("\n")) readDiffLine(state, line);
  return state.found;
}

// What one changed line of an addon file selects: the names of the functions around it, or null when it is outside all of them.
function namesAt(functions, line) {
  const around = functions.filter((fn) => fn.name && fn.start <= line && line <= fn.end);
  return around.length ? around.map((fn) => fn.name) : null;
}

// Why a changed line could only be matched to its file's home tests: it is outside every function (name is null), its
// function runs in too many test files to list (known is that number), or the map does not know the function.
function guessReason(name, known) {
  if (!name) return "a line outside every function";
  return typeof known === "number" ? `${name} runs in ${known} test files` : `${name} is not in the map`;
}

// The lines of one hunk that have something to test: those that hold code, or every line it touches when it took code
// away and left none (a statement deleted or commented out).
function codeLines(hunk, text) {
  const code = hunk.lines.filter((line) => holdsCode(text[line - 1]));
  return code.length === 0 && hunk.cut ? hunk.lines : code;
}

// Adds what the changed functions of one addon file select to `pick`: the tests that enter each named one, and the
// file's home tests (with the reason) where the map holds no list (null is a line outside every function).
function pickNames(pick, entry, file, names) {
  for (const name of names) {
    const known = name && Object.hasOwn(entry.fns, name) ? entry.fns[name] : null;
    for (const index of Array.isArray(known) ? known : entry.home) pick.tests.add(index);
    if (!Array.isArray(known)) pick.guesses.push(`${file}: ${guessReason(name, known)}`);
  }
}

// Adds what a changed addon file selects to `pick` ({ tests: Set of indexes, guesses: [] }), from its hunks. A file
// the map does not hold (a new one) selects nothing and is reported.
function pickAddonFile(pick, entry, file, src, hunks) {
  const text = src.split("\n");
  const lines = hunks.flatMap((hunk) => codeLines(hunk, text));
  if (lines.length && !entry) pick.guesses.push(`${file}: the map does not know this file, so it selects nothing`);
  if (!entry) return;
  const functions = luaFunctions(src);
  pickNames(pick, entry, file, new Set(lines.flatMap((line) => namesAt(functions, line) ?? [null])));
}

// Whether a path is a test file the lua project runs. The quick run, which always comes first, holds the others.
function inLuaProject(file) {
  return TEST_FILE.test(file) && !QUICK_ONLY.test(file);
}

// What a set of changes needs run. `changes` is changedLines' result; `sources` is { file: text now } for the changed
// addon files that still exist. Returns { all, files, guesses }: `all` names the change that runs every test file (or
// null), `files` the lua project's test files selected (the changed ones among them), `guesses` the changes it could
// only match to a file's home tests, or to nothing.
export function affected(map, changes, sources) {
  const changed = Object.keys(changes);
  const all = changed.find((file) => RUNS_ALL.test(file)) ?? null;
  const pick = { tests: new Set(), guesses: [] };
  for (const file of changed.filter((f) => ADDON_LUA.test(f) && sources[f] !== undefined)) pickAddonFile(pick, map.files[file], file, sources[file], changes[file]);
  const files = new Set([...pick.tests].map((index) => map.tests[index]));
  for (const file of changed.filter((f) => changes[f].length)) files.add(file);
  return { all, files: [...files].filter(inLuaProject).sort(), guesses: [...new Set(pick.guesses)] };
}

// The seconds the listed test files took in the measured run (scripts/shard-times.json), a missing one counted as `fallback`.
export function secondsFor(files, times, fallback) {
  return Math.round(files.reduce((sum, file) => sum + (times[file] ?? fallback), 0));
}

// The map as the text committed to the repository: one addon file per line, so a diff of it is readable.
export function mapText(map) {
  const about = "Which test files enter which addon function; written by node scripts/test-affected.mjs --build after npm run coverage, never by hand (scripts/lib/test-map.mjs).";
  const lines = Object.keys(map.files).sort().map((file) => `    ${JSON.stringify(file)}: ${JSON.stringify(map.files[file])}`);
  return `{\n  "about": ${JSON.stringify(about)},\n  "tests": ${JSON.stringify(map.tests)},\n  "files": {\n${lines.join(",\n")}\n  }\n}\n`;
}
