#!/usr/bin/env node
// Wander: seeded random walks over Vanguard's UI in the test client (scripts/lib/wander.mjs). On demand only, never
// on a pull request: each walk logs in, takes up to --steps moves a restless player would, and stops at the first step
// that leaves an error. A failing walk shrinks to the fewest steps that still fail and prints them; --save writes it
// to scripts/tests/wander-cases/ as a case the suite replays (marked open until the bug is fixed).
//
//   npm run wander -- [--seed n] [--walks n] [--steps n] [--retail] [--locale deDE] [--without hide,language] [--save]
//                     [--budget n] [--no-shrink]
//
// --seed is the first walk's seed (default: from the clock, printed so a walk can be taken again); walk i uses seed+i.
// --without leaves moves out (scripts/lib/wander.mjs MOVES), to look past a bug already saved. --budget caps the replays
// one shrink may take (default 150). The exit code is 1 when any walk failed.

import fs from "node:fs";
import path from "node:path";
import { root } from "./lib/lua-harness.mjs";
import { CASES_DIR, describe, shrinkWalk, walk } from "./lib/wander.mjs";

// The value after --name, or the fallback.
function arg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

// Whether --name was given.
const flag = (name) => process.argv.includes(`--${name}`);

const first = Number(arg("seed", Date.now() % 1e9));
const without = arg("without", "").split(",").filter(Boolean);
const options = { steps: Number(arg("steps", 200)), client: flag("retail") ? "retail" : "forever", locale: arg("locale", "enUS"), without };

// The steps as numbered lines.
const listed = (steps) => steps.map((step, i) => `    ${i + 1}. ${describe(step)}`).join("\n");

// A case as JSON: two-space indents, with one step a line so a case reads as the walk it is.
function caseJson(entry) {
  const steps = entry.steps.map((step) => `    ${JSON.stringify(step)}`).join(",\n");
  return JSON.stringify({ ...entry, steps: "@steps" }, null, 2).replace('"@steps"', `[\n${steps}\n  ]`);
}

// Writes a shrunk failure as a case file the suite replays, open until the bug it shows is fixed; returns its path.
function save(record, shrunk) {
  const file = path.join(root, CASES_DIR, `seed-${record.seed}.json`);
  const found = `npm run wander -- --seed ${record.seed}${without.length ? ` --without ${without.join(",")}` : ""}: failed at step ${record.failure.at}, shrunk to ${shrunk.steps.length} (${new Date().toISOString().slice(0, 10)})`;
  const entry = { found, client: record.client, locale: record.locale, steps: shrunk.steps, errors: shrunk.errors, open: "not fixed yet: replace this with the issue or the reason, and delete the line once it is fixed" };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${caseJson(entry)}\n`);
  return path.relative(root, file);
}

// Prints a failed walk, shrinks it unless asked not to, and saves it when asked.
function report(record) {
  console.log(`seed ${record.seed}: failed at step ${record.failure.at}\n  ${record.failure.errors.map((e) => e.text).join("\n  ")}`);
  if (flag("no-shrink")) return console.log(listed(record.steps));
  const shrunk = shrinkWalk(record, { budget: Number(arg("budget", 150)) });
  const how = shrunk.shrunk ? `shrunk to ${shrunk.steps.length} step(s) in ${shrunk.replays} replays` : `did not shrink (the shrunk steps no longer failed): all ${shrunk.steps.length}`;
  console.log(`  ${how}:\n${listed(shrunk.steps)}`);
  if (flag("save")) console.log(`  saved as ${save(record, shrunk)}`);
}

let failed = 0;
for (let i = 0; i < Number(arg("walks", 1)); i++) {
  const started = Date.now();
  const record = walk({ seed: first + i, ...options });
  if (record.failure) {
    failed++;
    report(record);
  } else console.log(`seed ${record.seed}: clean, ${record.steps.length} steps in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
process.exitCode = failed ? 1 : 0;
