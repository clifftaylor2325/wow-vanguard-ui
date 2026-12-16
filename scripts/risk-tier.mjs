#!/usr/bin/env node
// The risk tier of the change on this branch, worked out by the scanner (scripts/lib/fight-core.mjs, riskTier):
// "high" when it touches a path CLAUDE.md always counts as high, "low" when every file it touches is words, tests,
// translations or a file of a module asleep in fights (before and after the change: making a module sleep is itself
// a change to what runs in a fight), else "judgement". The ready-pr skill puts its lines in the PR's Risk section.
//
//   node scripts/risk-tier.mjs [--base <ref>] [--json]
//
// The base defaults to origin/main; the change is everything from the merge base to the working tree, uncommitted
// files included.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { fightMap, moduleCalls, riskTier, sleepingModulesIn } from "./lib/fight-core.mjs";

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

// The files the change touches, from the merge base with `base` to the working tree, untracked files included.
function changedFiles(base) {
  const from = git(["merge-base", base, "HEAD"]) || base;
  const tracked = git(["diff", "--name-only", from]).split("\n");
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split("\n");
  return [...new Set([...tracked, ...untracked])].filter(Boolean).sort();
}

// What the tier says, as the lines for the PR's Risk section.
function lines(result) {
  const head = { high: "High: it touches a path that is always high risk.", low: "Low by construction: nothing it changes can run in a fight.", judgement: "Judgement: it changes code that can run in a fight, or code the scanner doesn't read." };
  const rows = result.files.map((r) => `- ${r.file}: ${r.kind} (${r.why})`);
  return [`Risk tier (scripts/risk-tier.mjs): ${head[result.tier]}`, ...rows];
}

// Entry: work the tier out and print it.
function main() {
  const base = option("--base", "origin/main");
  const sources = moduleSources();
  const map = fightMap(sources);
  const result = riskTier(changedFiles(base), map, sleptAt(base, sources, map));
  console.log(process.argv.includes("--json") ? JSON.stringify(result, null, 2) : lines(result).join("\n"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
