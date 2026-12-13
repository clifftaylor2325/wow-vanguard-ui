#!/usr/bin/env node
// An inventory of what the repo costs an agent to read, change and collide on. The numbers in
// docs/design/AGENTIC-CODING.md come from here. Run: node scripts/agent-inventory.mjs [--since <date>]
// (the date bounds the churn tables; default 2026-11-01). It reads files and git history, and runs no test.
//
// "One read" is what an agent's file reader takes in a single call: 2,000 lines or about 25,000 tokens,
// whichever comes first. Tokens are estimated at 3.5 characters each, so treat them as round numbers.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { luaFunctions, MAX_TOP_LOCALS, topLocalPeak } from "./lib/code-quality.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ONE_READ = { lines: 2000, tokens: 25000 };
const CHARS_PER_TOKEN = 3.5;
const ADDON = /^(Core|Modules)\/.+\.lua$/;
const FEATURE_PAGE = /^docs\/features\/.+\.md$/;
// The groups of files an agent reads, by path; a file belongs to the first group that matches it.
const GROUPS = [
  ["addon Lua", ADDON],
  ["area tests", /^scripts\/tests\/.+\.test\.mjs$/],
  ["harness", /^scripts\/lib\//],
  ["agent rules", /^(CLAUDE\.md|\.claude\/.+\.md|docs\/PATTERNS\.md|scripts\/tests\/README\.md)$/],
  ["feature pages", FEATURE_PAGE],
  ["other docs", /^docs\/.+\.(md|json)$/],
];
// What a fix in one area has an agent read first: [area, addon file, feature page, area test].
const AREAS = [
  ["Chat", "Modules/Chat.lua", "docs/features/chat.md", "scripts/tests/chat.test.mjs"],
  ["Options window", "Core/OptionsWindow.lua", "docs/features/options-and-setup.md", "scripts/tests/options.test.mjs"],
  ["Theme", "Core/Theme.lua", "docs/features/look-and-layout.md", "scripts/tests/theme.test.mjs"],
  ["Unit frames", "Modules/UnitFrames.lua", "docs/features/unit-frames.md", "scripts/tests/units.test.mjs"],
  ["Game windows", "Modules/Windows.lua", "docs/features/game-windows.md", "scripts/tests/windows-social.test.mjs"],
  ["Quest tracker", "Modules/QuestTrackerView.lua", "docs/features/quests.md", "scripts/tests/quests.test.mjs"],
];
const ALWAYS = ["CLAUDE.md", "docs/PATTERNS.md", "scripts/tests/README.md"];

// Runs git in the repo and returns its output lines.
function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\n");
}

// One tracked file's size: { file, lines, kb, tokens, longest } (longest is its longest line, in characters).
function measure(file) {
  const text = fs.readFileSync(path.join(root, file), "utf8");
  const lines = text.split("\n");
  return { file, lines: lines.length - 1, kb: Math.round(Buffer.byteLength(text) / 1024), tokens: Math.round(text.length / CHARS_PER_TOKEN), longest: Math.max(...lines.map((l) => l.length)) };
}

// Whether a file is more than one read.
function overOneRead(m) {
  return m.lines > ONE_READ.lines || m.tokens > ONE_READ.tokens;
}

// A token count in thousands, for a table.
function k(tokens) {
  return `${Math.round(tokens / 1000)}k`;
}

// Prints one group's totals and its files over one read.
function printGroup(name, list) {
  const over = list.filter(overOneRead).sort((a, b) => b.tokens - a.tokens);
  const tokens = list.reduce((n, m) => n + m.tokens, 0);
  console.log(`\n${name}: ${list.length} files, ${list.reduce((n, m) => n + m.lines, 0)} lines, about ${k(tokens)} tokens; ${over.length} over one read`);
  for (const m of over) console.log(`  ${m.file.padEnd(46)} ${String(m.lines).padStart(5)} lines ${String(m.kb).padStart(4)} KB  about ${k(m.tokens)}`);
}

// Prints the size of every group of files.
function printSizes(sizes) {
  console.log("== What there is to read (one read = 2,000 lines or about 25,000 tokens)");
  for (const [name] of GROUPS) printGroup(name, sizes.filter((m) => GROUPS.find(([, pattern]) => pattern.test(m.file))?.[0] === name));
}

// Prints what a fix in each sample area reads before a line is written: the rules, the file, its spec page, its tests.
function printAreas(sizes) {
  const tokens = Object.fromEntries(sizes.map((m) => [m.file, m.tokens]));
  const always = ALWAYS.reduce((n, file) => n + tokens[file], 0);
  console.log(`\n== Read before a fix (the rules every task reads: about ${k(always)})`);
  for (const [area, lua, page, test] of AREAS) {
    const parts = [lua, page, test].map((file) => tokens[file]);
    console.log(`  ${area.padEnd(15)} file ${k(parts[0]).padStart(4)}  page ${k(parts[1]).padStart(4)}  tests ${k(parts[2]).padStart(4)}  total about ${k(always + parts[0] + parts[1] + parts[2])}`);
  }
}

// Prints the addon files nearest Lua's limit of 200 locals in a main chunk, and how many functions the addon holds.
function printLocals(sizes) {
  const addon = sizes.filter((m) => ADDON.test(m.file)).map((m) => {
    const src = fs.readFileSync(path.join(root, m.file), "utf8");
    return { ...m, peak: topLocalPeak(src).peak, functions: luaFunctions(src).length };
  });
  console.log(`\n== Top-level locals (the scan fails above ${MAX_TOP_LOCALS}; Lua stops loading the addon at 200)`);
  for (const m of addon.filter((a) => a.peak >= 150).sort((a, b) => b.peak - a.peak)) console.log(`  ${m.file.padEnd(30)} ${m.peak} locals, ${m.functions} functions`);
  console.log(`  functions in the addon: ${addon.reduce((n, a) => n + a.functions, 0)}`);
}

// Prints how long the lines of the feature pages are: a search hit returns the whole line.
function printLongLines(sizes) {
  console.log("\n== Feature pages: one paragraph per line (a search hit returns the line)");
  for (const m of sizes.filter((s) => FEATURE_PAGE.test(s.file))) {
    const lines = fs.readFileSync(path.join(root, m.file), "utf8").split("\n");
    console.log(`  ${m.file.padEnd(36)} ${String(m.lines).padStart(3)} lines ${String(m.kb).padStart(3)} KB  longest ${String(m.longest).padStart(6)} chars  over 1,000 chars: ${lines.filter((l) => l.length > 1000).length}`);
  }
}

// The files each commit since `since` touched (merges left out): one list per commit.
function commitFiles(since) {
  const commits = [];
  for (const line of git("log", `--since=${since}`, "--no-merges", "--name-only", "--format=format:@@")) {
    if (line === "@@") commits.push([]);
    else if (line) commits.at(-1).push(line);
  }
  return commits.filter((files) => files.length);
}

// Prints where commits meet: the files most commits touch, and how many files one commit touches.
function printChurn(since) {
  const commits = commitFiles(since);
  const counts = {};
  for (const files of commits) for (const file of files) counts[file] = (counts[file] ?? 0) + 1;
  const sizes = commits.map((files) => files.length).sort((a, b) => a - b);
  console.log(`\n== Where commits meet since ${since}: ${commits.length} commits, ${git("log", `--since=${since}`, "--merges", "--oneline").filter(Boolean).length} merges`);
  console.log(`  files per commit: median ${sizes[Math.floor(sizes.length / 2)]}, 9 in 10 at most ${sizes[Math.floor(sizes.length * 0.9)]}`);
  for (const [file, n] of Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${String(n).padStart(4)}  ${file}`);
}

const { values } = parseArgs({ options: { since: { type: "string", default: "2026-11-01" } } });
const tracked = git("ls-files").filter((f) => /\.(lua|mjs|js|md|json)$/.test(f) && fs.existsSync(path.join(root, f)));
const sizes = tracked.map(measure);
printSizes(sizes);
printAreas(sizes);
printLocals(sizes);
printLongLines(sizes);
printChurn(values.since);
