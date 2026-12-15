#!/usr/bin/env node
// The release workflow's two questions about a lane (rules in scripts/lib/release-lanes.mjs):
//
//   node scripts/release-lane.mjs --lane=<beta|release|tag> --tag     prints the tag the lane releases
//   node scripts/release-lane.mjs --lane=<beta|release|tag> --check   prints the lane's refusals; exit 1 on any
//
// beta is v<version>-beta<N>, the next one for the TOC's version; release and tag are v<version>. The check reads
// the files (the changelog, the What's new entry, docs/smoke-results.json) and, for the release lane, git: the
// newest beta tag of this version and the files players get at that tag and at HEAD. It needs the tags fetched
// (the workflow checks out with fetch-depth 0).

import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { addonName, expectedEntries } from "./check-zip.mjs";
import { LANES, laneProblems, laneTag, newestBeta, shippedChanges } from "./lib/release-lanes.mjs";
import { LEDGER, readLedger } from "./lib/smoke-results.mjs";
import { contentState, releaseContentProblems, root } from "./release-local.mjs";

// What a git command prints, as lines.
const gitLines = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 }).split("\n").filter(Boolean);

// The files players get at a ref (what the release zip holds), as a Map of path -> blob id.
export function shippedBlobs(ref) {
  const shipped = new Set(expectedEntries(ref).map((entry) => entry.slice(addonName().length + 1)));
  const blobs = gitLines("ls-tree", "-r", ref).map((line) => line.match(/^\S+ \S+ (\S+)\t(.*)$/)).filter((m) => m && shipped.has(m[2]));
  return new Map(blobs.map((m) => [m[2], m[1]]));
}

// The in-game results ledger as a ref has it, empty when the ref has none.
export function ledgerAt(ref) {
  try {
    return JSON.parse(execFileSync("git", ["show", `${ref}:${LEDGER}`], { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return [];
  }
}

// How promoteState reads a ref: the files players get at it, and its ledger. A test passes its own.
const GIT = { blobs: shippedBlobs, ledger: ledgerAt };

// The promotion state for a version: its newest beta tag, the shipped files that differ from it, the ledger now and
// the ledger as that beta's tag has it.
export function promoteState(version, tags = gitLines("tag", "--list"), git = GIT) {
  const beta = newestBeta(version, tags);
  const changed = beta ? shippedChanges(git.blobs(beta), git.blobs("HEAD")) : [];
  return { version, beta, changed, ledger: readLedger(root), ledgerAtBeta: beta ? git.ledger(beta) : [] };
}

// The command line as { lane, tag, check }, lane null when it is not one of LANES.
export function parseLaneArgs(argv) {
  const lane = argv.find((arg) => arg.startsWith("--lane="))?.slice("--lane=".length) ?? "";
  return { lane: LANES.includes(lane) ? lane : null, tag: argv.includes("--tag"), check: argv.includes("--check") };
}

// Prints a lane's refusals; the exit code (1 on any).
function check(lane, content) {
  const promote = lane === "release" ? promoteState(content.tocVersion) : null;
  const problems = laneProblems(lane, content, releaseContentProblems, promote);
  if (problems.length) console.error(`The ${lane} lane refuses ${content.tocVersion}:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  return problems.length ? 1 : 0;
}

// Answers the question asked; the exit code (2 for a command line it cannot read).
export function main(argv) {
  const opts = parseLaneArgs(argv);
  if (!opts.lane || opts.tag === opts.check) {
    console.error(`usage: node scripts/release-lane.mjs --lane=<${LANES.join("|")}> --tag | --check`);
    return 2;
  }
  const content = contentState();
  if (opts.check) return check(opts.lane, content);
  console.log(laneTag(content.tocVersion, opts.lane, gitLines("tag", "--list")));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
