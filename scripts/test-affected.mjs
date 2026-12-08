#!/usr/bin/env node
// npm run test:affected: the quick run, then only the Lua test files that enter the functions this branch changed
// (scripts/lib/test-map.mjs, from the map in scripts/test-map.json). It is the run while iterating on a fix; the
// full run before a merge (npm run coverage) stays as it is. A spike: docs/design/AGENTIC-CODING.md, D1.
//   --list           print the selection and what it would cost, and run nothing
//   --base <ref>     compare with this commit (default: the merge base with origin/main)
//   --build [dir]    run no test: write the map from a finished coverage run's hits (default dir: coverage/lua-hits)
// The diff is the working tree against the base, so commits on the branch and edits not yet committed both count.
// A file git does not track yet counts when it is a test file (it is run) and is named otherwise.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { hitsFilesUnder, testFileOf } from "./lib/coverage-shards.mjs";
import { FALLBACK_SECONDS, TIMES_FILE } from "./lib/shard-plan.mjs";
import { affected, buildMap, changedLines, MAP_FILE, mapText, secondsFor } from "./lib/test-map.mjs";
import { runInSlot } from "./lib/test-slot.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPTIONS = { list: { type: "boolean" }, base: { type: "string" }, build: { type: "boolean" } };

// Runs git in the repo and returns what it printed.
function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
}

// A repo file's text, or undefined when it is gone.
function read(file) {
  const full = path.join(root, file);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : undefined;
}

// The repo path of the test file a hits file came from ("chat.test.mjs-123.json").
function testPath(hitsFile) {
  const name = testFileOf(hitsFile);
  return fs.existsSync(path.join(root, "scripts/tests", name)) ? `scripts/tests/${name}` : `scripts/${name}`;
}

// Writes the map from the hits a coverage run left in `dir`, and says what it holds.
function build(dir) {
  const hits = hitsFilesUnder(dir).map((file) => ({ test: testPath(file), chunks: JSON.parse(fs.readFileSync(file, "utf8")) }));
  const addon = git("ls-files", "Core/*.lua", "Modules/*.lua").split("\n").filter(Boolean);
  const map = buildMap(hits, Object.fromEntries(addon.map((file) => [file, read(file)])));
  fs.writeFileSync(path.join(root, MAP_FILE), mapText(map));
  const functions = Object.values(map.files).reduce((n, entry) => n + Object.keys(entry.fns).length, 0);
  console.log(`${MAP_FILE}: ${map.tests.length} test files, ${addon.length} addon files, ${functions} functions entered`);
}

// The commit to compare with: the one asked for, else the merge base with origin/main, else HEAD.
function baseOf(asked) {
  if (asked) return asked;
  try {
    return git("merge-base", "HEAD", "origin/main").trim();
  } catch {
    return "HEAD";
  }
}

// Every change since `base`: the tracked files' changed lines, and each untracked file as one changed line.
function changesSince(base) {
  const changes = changedLines(git("diff", "-U0", "--no-color", "--no-renames", base, "--"));
  for (const file of git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean)) changes[file] = [1];
  return changes;
}

// Prints the selection: what runs, about how long against the whole suite, and what was only guessed.
function report(pick, times) {
  const every = Object.keys(times);
  const [some, whole] = [secondsFor(pick.files, times, FALLBACK_SECONDS), secondsFor(every, times, FALLBACK_SECONDS)];
  if (pick.all) console.log(`test:affected: ${pick.all} changed, which every test stands on: running every Lua test file`);
  else console.log(`test:affected: ${pick.files.length} Lua test files, about ${some} of the suite's ${whole} measured seconds`);
  for (const file of pick.all ? [] : pick.files) console.log(`  ${file}`);
  for (const guess of pick.guesses) console.log(`  guessed from the file's home tests: ${guess}`);
}

// The quick run, then the selected Lua test files (all of them when the harness changed); the first failure's status.
async function run(pick) {
  const quick = await runInSlot(["--project", "quick", "--project", "hooks"]);
  if (quick !== 0 || (!pick.all && pick.files.length === 0)) return quick;
  return runInSlot(["--project", "lua", ...(pick.all ? [] : pick.files)]);
}

const { values, positionals } = parseArgs({ options: OPTIONS, allowPositionals: true });
if (values.build) {
  build(path.resolve(root, positionals[0] ?? "coverage/lua-hits"));
  process.exit(0);
}
const map = JSON.parse(read(MAP_FILE));
const changes = changesSince(baseOf(values.base));
const sources = Object.fromEntries(Object.keys(changes).map((file) => [file, read(file)]));
const pick = affected(map, changes, sources);
report(pick, JSON.parse(read(TIMES_FILE)));
process.exit(values.list ? 0 : await run(pick));
