#!/usr/bin/env node
// Fails on a blocking problem (rules in scripts/lib/code-quality.mjs): a
// function over the length limit or undocumented; in addon Lua, color numbers,
// font sizes or spacing off the scale, a hook, click or timer callback that is
// not an ns.Guard(...) call, syntax newer than Lua 5.1, too many top-level
// locals, a secure call outside a combat guard, a file-scope subscription past
// FILE_SCOPE_ALLOWED, or a live module's bare subscription; and a file the TOC
// loads that luac5.1 cannot compile, when it is installed.
//
// Then prints the counts of the report-only rules (REPORT_RULES). Each fails
// the run when its count is above or below its baseline in
// scripts/code-quality-baseline.json, a ratchet like the coverage floor: when
// a count drops, lower the baseline in the same commit.
//
//   node scripts/check-code-quality.mjs [--summary] [--report] [--write-proof]
//
// --summary prints a per-file count instead of every problem; --report also
// lists every report-only finding. Proved, not tested (scripts/lib/hidden-flow.mjs)
// fails on a hidden-value flow or a protected call in a fight handler that
// scripts/hidden-flow-baseline.json does not list, or one it lists that is
// gone; --write-proof writes the list as the run finds it (to take a fixed one off).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { REPORT_RULES, checkSource, compareToBaseline, ratchetFailures, reportSource, sourceFiles as listSources } from "./lib/code-quality.mjs";
import { readToc, tocPaths } from "./lib/toc.mjs";
import { fightCoreProblems } from "./lib/fight-core.mjs";
import { FLOW_BASELINE, flowKey, proofAt } from "./lib/hidden-flow.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASELINE = "scripts/code-quality-baseline.json";

// Vendored code is kept as upstream wrote it: the shared libraries in Libs/.
const EXCLUDE = new Set();
const VENDORED = "Libs/";

// The Lua and JS files this repo owns, new ones included.
function sourceFiles() {
  return listSources(root).filter((f) => !EXCLUDE.has(f) && !f.startsWith(VENDORED));
}

// The text of each source file, read once: [{ file, src }].
const sources = sourceFiles().map((file) => ({ file, src: fs.readFileSync(path.join(root, file), "utf8") }));

// Prints problems (or a per-file summary) and returns how many there were.
function report(summary) {
  let total = 0;
  for (const { file, src } of sources) {
    const problems = checkSource(file, src);
    total += problems.length;
    if (summary && problems.length) console.log(`${String(problems.length).padStart(4)}  ${file}`);
    if (!summary) for (const p of problems) console.log(`${file}:${p.line}: ${p.message}`);
  }
  return total;
}

// The fight core's rule (scripts/lib/fight-core.mjs): the files of a module asleep in fights hold no fight-time work. It
// reads across files (a module's other files belong to it), so it runs here over every source, not in checkSource.
// Prints what it found and returns how many.
function fightCore() {
  const problems = fightCoreProblems(sources);
  for (const p of problems) console.log(`${p.file}:${p.line}: ${p.message}`);
  return problems.length;
}

// Each report-only rule's count (listing every finding with --report).
function reportOnlyCounts(list) {
  const counts = Object.fromEntries(REPORT_RULES.map((r) => [r, 0]));
  for (const { file, src } of sources) {
    for (const f of reportSource(file, src)) {
      counts[f.rule] += 1;
      if (list) console.log(`${file}:${f.line}: [${f.rule}] ${f.message}`);
    }
  }
  return counts;
}

// What each row says when its count is not at its baseline.
const NOTES = { above: "  ABOVE the baseline: fix the new finding (--report lists them)", below: "  BELOW the baseline: lower it in this commit", at: "" };

// Prints each report-only count against its baseline; returns the rules that are above it or below it.
function ratchet(counts, baseline) {
  console.log(`\nReport-only rules (fail above or below ${BASELINE}):`);
  const rows = compareToBaseline(counts, baseline);
  for (const r of rows) console.log(`  ${r.rule.padEnd(30)} ${String(r.count).padStart(4)}  (baseline ${r.baseline})${NOTES[r.status]}`);
  return ratchetFailures(rows);
}

// The files Vanguard.toc loads on any client (Lua only), as repo-relative paths without their tags.
function tocLuaFiles() {
  return tocPaths(readToc(root)).filter((f) => f.endsWith(".lua"));
}

// Compiles each TOC file with the real Lua 5.1 compiler when it is installed (the token rule knows only
// the newer syntax it lists, and the optional fengari engine parses Lua 5.3, so luac5.1, the game's own
// compiler, is the check that sees every error); prints what failed, or a note when luac5.1 is missing.
function luacProblems() {
  if (spawnSync("luac5.1", ["-v"]).error) {
    console.log("luac5.1 not installed: only the token rule judges Lua 5.1 syntax (apt-get install lua5.1)");
    return 0;
  }
  const bad = tocLuaFiles().filter((f) => spawnSync("luac5.1", ["-p", f], { cwd: root, stdio: "inherit" }).status !== 0);
  console.log(bad.length ? `\n${bad.length} file(s) do not compile under Lua 5.1.` : "OK  every file the TOC loads compiles under luac5.1");
  return bad.length;
}

// Proved, not tested: prints what is new and what is gone against the baseline, and how many flows leave a function
// unfollowed (unknown, never counted as safe); returns how many findings fail.
function proof() {
  const run = proofAt(root);
  if (process.argv.includes("--write-proof")) fs.writeFileSync(path.join(root, FLOW_BASELINE), `${JSON.stringify(run.found, null, 2)}\n`);
  const fresh = run.findings.filter((f) => run.fresh.includes(flowKey(f)));
  for (const f of fresh) console.log(`${f.file}:${f.line}: [${f.rule}] ${f.name} (${f.source}) reaches a ${f.use} unguarded in ${f.fn}`);
  for (const key of run.fixed) console.log(`${FLOW_BASELINE}: ${key} is gone: take it off the list (--write-proof)`);
  const unknown = Object.values(run.unknown).reduce((a, b) => a + b, 0);
  console.log(`Proved, not tested: ${run.found.length} known finding(s), ${unknown} flow(s) leave their function unfollowed`);
  return process.argv.includes("--write-proof") ? 0 : run.fresh.length + run.fixed.length;
}

const total = report(process.argv.includes("--summary")) + fightCore() + proof();
console.log(total ? `\n${total} code-quality problem(s).` : "OK  every function is documented and at most 10 lines; colors and text sizes come from the theme; hooks, clicks and timers run under ns.Guard");
const risen = ratchet(reportOnlyCounts(process.argv.includes("--report")), JSON.parse(fs.readFileSync(path.join(root, BASELINE), "utf8")));
const luac = luacProblems();
process.exit(total || luac || risen.length ? 1 : 0);
