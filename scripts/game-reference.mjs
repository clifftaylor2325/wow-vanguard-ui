#!/usr/bin/env node
// Holds the test client to the game. Test mode's reference run (Core/TestModeReference.lua) keeps the game's own
// answers in the saved file; this reads them, makes the same run in the test client and lists where the two differ
// (rules in scripts/lib/game-reference.mjs).
//
//   node scripts/game-reference.mjs                         the kept record against the test client; fails on a change
//   node scripts/game-reference.mjs <Vanguard.lua>          what a saved file's record would say (nothing written)
//   node scripts/game-reference.mjs <Vanguard.lua> --write  keeps that record and starts its list of differences
//   node scripts/game-reference.mjs --shrink                takes the differences no longer found off the list
//
// The saved file is WTF/Account/<account>/SavedVariables/Vanguard.lua on the player's computer; the game writes it at
// logout or /reload, after a login with Test mode on (Feedback -> Test mode). The record is kept as
// scripts/fixtures/game-reference.json and the differences as scripts/tests/reference-baseline.json under the
// record's name: a list that only shrinks (scripts/lib/baselines.mjs), until a newer record starts a new one.
// scripts/tests/reference.test.mjs runs the same comparison in the suite.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { BASELINE, FIXTURE, differences, fixtureOf, judged, savedReference, shown, stamp } from "./lib/game-reference.mjs";
import { createAddon, root } from "./lib/lua-harness.mjs";

// A finished-setup account with Test mode on, as the run needs it.
const TEST_MODE_ON = "VanguardDB = { version = 2, profiles = {}, setupDone = true, testMode = { on = true, shots = false } }\nVanguardCharDB = {}\n";

// The same run made in the test client, with the fonts' real widths: its record. `game` is the game record whose
// corrections the argument rules run under (null: the kept record's). Throws when the run leaves an error behind.
export function clientReference(game = null) {
  const addon = createAddon({ fontMetrics: true, savedVariables: TEST_MODE_ON, argRules: game ? fixtureOf(game) : true });
  addon.login();
  const record = addon.eval("return ns.TestMode.Reference.Run()");
  const errors = addon.eval("return #ns.errors");
  if (!record || errors > 0) throw new Error(`the reference run did not finish cleanly in the test client (${errors} error(s) kept)`);
  return record;
}

// The command line as { file, write, shrink }; throws on a word it does not know, a --write with no file to read and
// a --shrink with one (the list is the kept record's, so a file's record has none to shrink).
export function parseArgs(argv) {
  const out = { file: null, write: false, shrink: false };
  for (const a of argv) {
    if (a === "--write" || a === "--shrink") out[a.slice(2)] = true;
    else if (!a.startsWith("--") && !out.file) out.file = a;
    else throw new Error(`unknown argument ${a}`);
  }
  if (out.write && !out.file) throw new Error("name the saved file (Vanguard.lua) to keep its record");
  if (out.shrink && out.file) throw new Error("--shrink works on the kept record: leave the saved file out");
  return out;
}

// A JSON file under a repo, or `missing` when it is not there.
function readJson(repo, file, missing) {
  const full = path.join(repo, file);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, "utf8")) : missing;
}

// Writes a JSON file under a repo, one space a level, with the closing newline.
function writeJson(repo, file, value) {
  fs.writeFileSync(path.join(repo, file), `${JSON.stringify(value, null, 1)}\n`);
}

// The game record a run is about: a saved file's when one is named (throws when it holds none), else the kept one
// (null before the first).
function gameRecord(repo, file) {
  if (!file) return readJson(repo, FIXTURE, null)?.record ?? null;
  const record = savedReference(fs.readFileSync(file, "utf8"));
  if (!record) throw new Error(`${file} holds no reference record: log in with Test mode on, outside an instance, then log out or /reload`);
  return record;
}

// Keeps a record: the fixture, and its list of differences as the baseline's only record.
function keep(repo, game, found) {
  writeJson(repo, FIXTURE, fixtureOf(game));
  writeJson(repo, BASELINE, { [stamp(game)]: found.map((d) => d.line) });
  return [`kept ${FIXTURE} and ${found.length} difference(s) in ${BASELINE}`];
}

// Takes the lines no longer found off the kept record's list; says how many.
function shrink(repo, game, found, verdict) {
  const lines = found.map((d) => d.line);
  const known = readJson(repo, BASELINE, {})[stamp(game)] ?? [];
  writeJson(repo, BASELINE, { [stamp(game)]: known.filter((line) => lines.includes(line)) });
  return [`took ${verdict.fixed.length} fixed difference(s) off ${BASELINE}`];
}

// The report of one comparison: the record's name, how much differs, each new difference and each fixed one.
function report(game, found, verdict) {
  return [
    `${stamp(game)}: ${found.length} difference(s) between the game and the test client`,
    ...verdict.fresh.map((d) => `  new: ${shown(d)}`),
    ...verdict.fixed.map((line) => `  fixed: ${line}`),
  ];
}

// Compares, and keeps or shrinks when asked: { lines, changed }, changed when the list no longer matches what is
// found. repo is the checkout it reads and writes; client makes the test client's record for a game record.
export function run(argv, repo = root, client = clientReference) {
  const args = parseArgs(argv);
  const game = gameRecord(repo, args.file);
  if (!game) return { lines: [`no game record kept yet (${FIXTURE}): name a saved file to read one`], changed: false };
  const found = differences(game, client(game));
  const verdict = judged(readJson(repo, BASELINE, {})[stamp(game)] ?? [], found);
  const lines = report(game, found, verdict);
  if (args.write) return { lines: lines.concat(keep(repo, game, found)), changed: false };
  if (args.shrink) return { lines: lines.concat(shrink(repo, game, found, verdict)), changed: verdict.fresh.length > 0 };
  return { lines, changed: !args.file && verdict.fresh.length + verdict.fixed.length > 0 };
}

// Prints the run's lines; a list that no longer matches fails.
function main() {
  const { lines, changed } = run(process.argv.slice(2));
  console.log(lines.join("\n"));
  if (changed) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
