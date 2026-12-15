#!/usr/bin/env node
// Reads Test mode's results (Core/TestMode.lua) and grades them into docs/smoke-results.json entries.
//
//   node scripts/test-mode-results.mjs <Vanguard.lua>                 what the file holds, graded (nothing written)
//   node scripts/test-mode-results.mjs <Vanguard.lua> --write         and the entries added to docs/smoke-results.json
//   node scripts/test-mode-results.mjs <block.txt> --write --mine     a Copy my results block Cliff pasted himself
//
//   --build <version>   only that build (default: every build the file keeps)
//   --date <YYYY-MM-DD> the entries' date (default: today)
//
// The saved file is WTF/Account/<account>/SavedVariables/Vanguard.lua on the player's computer; the game writes it at
// logout or /reload. A block from another player never goes in the ledger (the release gate is Cliff's own play):
// --write takes a block only with --mine. An entry recorded by hand for the same step and build is never replaced.
// The .claude/skills/triage-game-report skill says how to read the file from Cliff's computer.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LEDGER, coreSteps, ledgerProblems, readLedger, smokeSteps } from "./lib/smoke-results.mjs";
import { coreLines, gradeBuild, mergeLedger, readBuilds, summaryLines, watchedSteps } from "./lib/test-mode.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The command line as { file, write, mine, build, date }; throws on a word it does not know.
export function parseArgs(argv) {
  const out = { write: false, mine: false, build: null, date: new Date().toISOString().slice(0, 10), file: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--write" || a === "--mine") out[a.slice(2)] = true;
    else if (a === "--build" || a === "--date") out[a.slice(2)] = argv[++i];
    else if (!a.startsWith("--") && !out.file) out.file = a;
    else throw new Error(`unknown argument ${a}`);
  }
  if (!out.file) throw new Error("name the saved file (Vanguard.lua) or a Copy my results block");
  return out;
}

// The checklist as the repo has it: every step id, the core path's in order, and the ids Test mode watches.
function checklist(repo) {
  const md = fs.readFileSync(path.join(repo, "docs/SMOKE-TEST.md"), "utf8");
  const watched = watchedSteps(fs.readFileSync(path.join(repo, "Core/TestModeSteps.lua"), "utf8"));
  return { steps: smokeSteps(md), core: [...coreSteps(md)], watched };
}

// Reads, grades and (with write) records; returns the lines to print. repo is the checkout whose ledger it writes.
export function run(argv, repo = root) {
  const args = parseArgs(argv);
  const { source, builds } = readBuilds(fs.readFileSync(args.file, "utf8"));
  if (args.write && source === "block" && !args.mine) throw new Error("a pasted block goes in the ledger only with --mine (Cliff's own play); others go to the site's tally");
  const { steps, core, watched } = checklist(repo);
  const graded = Object.entries(builds).filter(([b]) => !args.build || b === args.build).map(([b, record]) => [b, record, gradeBuild(b, record, args.date, steps)]);
  const entries = graded.flatMap(([, , list]) => list);
  const lines = graded.flatMap(([b, record, list]) => [...summaryLines(b, record), ...coreLines(core, list, watched)]);
  for (const e of entries) lines.push(`${e.step} ${e.build} ${e.result}: ${e.note}`);
  if (args.write) lines.push(writeLedger(repo, entries, steps));
  return lines;
}

// Adds the entries to the repo's ledger, after checking the result is still well formed; says what it did.
function writeLedger(repo, entries, steps) {
  const { ledger, added, kept } = mergeLedger(readLedger(repo), entries);
  const problems = ledgerProblems(ledger, steps);
  if (problems.length > 0) throw new Error(`the ledger would not be well formed:\n${problems.join("\n")}`);
  fs.writeFileSync(path.join(repo, LEDGER), JSON.stringify(ledger, null, 2) + "\n");
  return `${LEDGER}: ${added} entr${added === 1 ? "y" : "ies"} written, ${kept} left to the hand-recorded entry.`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    for (const line of run(process.argv.slice(2))) console.log(line);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
