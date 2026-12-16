#!/usr/bin/env node
// The risk tier of the change on this branch, worked out by the scanner (scripts/lib/fight-core.mjs, riskTier):
// "high" when it touches a path CLAUDE.md always counts as high, "low" when every file it touches is words, tests,
// translations (string entries only) or a file of a module asleep in fights (before and after the change: making a
// module sleep is itself a change to what runs in a fight), else "judgement". The ready-pr skill puts its lines in the PR's Risk section.
//
//   node scripts/risk-tier.mjs [--base <ref>] [--json]
//
// The base defaults to origin/main; the change is everything from the merge base to the working tree, uncommitted
// files included. It exits 1 when it cannot read the base.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { SMOKE_TEST, fightMap, moduleCalls, riskTier, sleepingModulesIn, smokeGateTouched } from "./lib/fight-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// git's output for args, trimmed; "" when git fails (a file the base doesn't have).
function git(args) {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

// The value after a flag on the command line, else fallback.
function option(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

// The addon's Lua files of the working tree, Core/ and Modules/: [{ file, src }] (modules, and the code that calls them).
function moduleSources() {
  // One folder's Lua files.
  const read = (dir) => fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith(".lua")).map((f) => ({ file: `${dir}/${f}`, src: fs.readFileSync(path.join(root, dir, f), "utf8") }));
  return [...read("Modules"), ...read("Core")];
}

// The modules asleep in fights at the base: each module asleep now, read from its defining file as the base has it.
function sleptAt(base, sources, map) {
  const before = new Set();
  for (const { file, src } of sources) {
    const defined = moduleCalls(src).map((m) => m.name).filter((name) => map.sleeping.has(name));
    if (defined.length) sleepingModulesIn(git(["show", `${base}:${file}`])).forEach((name) => before.add(name));
  }
  return before;
}

// The files the change touches, from `from` (the merge base) to the working tree, untracked files included. A move
// names both its old and its new path (--no-renames): moving an always-high file away is a change to it (H84-R3-2).
function changedFiles(from) {
  const tracked = git(["diff", "--name-only", "--no-renames", from]).split("\n");
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split("\n");
  return [...new Set([...tracked, ...untracked])].filter(Boolean).sort();
}

// Each changed Locales/ file's changed lines, added and removed (a new file's every line), as a Map for riskTier.
function localeChanges(from, files) {
  const changed = new Map();
  for (const file of files.filter((f) => f.startsWith("Locales/"))) {
    const hunks = git(["diff", "-U0", "--no-renames", from, "--", file]).split("\n@@").slice(1).join("\n").split("\n");
    const lines = hunks.length > 1 ? hunks.filter((l) => /^[+-]/.test(l)).map((l) => l.slice(1)) : fs.readFileSync(path.join(root, file), "utf8").split("\n");
    changed.set(file, lines);
  }
  return changed;
}

// SMOKE-TEST.md's change as riskTier reads it, when the change touches it: [[file, { gate }]] (H84-R3-1).
function smokeChange(from, files) {
  if (!files.includes(SMOKE_TEST)) return [];
  const diff = git(["diff", "-U0", "--no-renames", from, "--", SMOKE_TEST]);
  const now = fs.existsSync(path.join(root, SMOKE_TEST)) ? fs.readFileSync(path.join(root, SMOKE_TEST), "utf8") : "";
  return [[SMOKE_TEST, { gate: smokeGateTouched(diff, git(["show", `${from}:${SMOKE_TEST}`]), now) }]];
}

// What the tier says, as the lines for the PR's Risk section.
function lines(result) {
  const head = { high: "High: it touches a path that is always high risk.", low: "Low by construction: nothing it changes can run in a fight.", judgement: "Judgement: it changes code that can run in a fight, or code the scanner doesn't read." };
  const rows = result.files.map((r) => `- ${r.file}: ${r.kind} (${r.why})`);
  return [`Risk tier (scripts/risk-tier.mjs): ${head[result.tier]}`, ...rows];
}

// Exits 1 naming the base when git cannot read it: an unread base would drop every committed change and tier the
// untracked files alone (H79-j-3), so the tier never guesses.
function requireBase(base) {
  if (git(["rev-parse", "--verify", "--quiet", `${base}^{commit}`])) return;
  console.error(`risk-tier: cannot read the base ${base}: fetch it (git fetch origin main) or name another with --base`);
  process.exit(1);
}

// Entry: work the tier out and print it.
function main() {
  const base = option("--base", "origin/main");
  requireBase(base);
  const sources = moduleSources();
  const map = fightMap(sources);
  const from = git(["merge-base", base, "HEAD"]) || base;
  const files = changedFiles(from);
  const result = riskTier(files, map, sleptAt(base, sources, map), new Map([...localeChanges(from, files), ...smokeChange(from, files)]));
  console.log(process.argv.includes("--json") ? JSON.stringify(result, null, 2) : lines(result).join("\n"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
