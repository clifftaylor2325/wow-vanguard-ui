#!/usr/bin/env node
// The fixes ledger on the command line (scripts/lib/fixes-ledger.mjs): every bug a merged pull request closed, with
// the hours it took and the first beta and release that carried the fix. Reads GitHub through gh (signed in).
//
//   node scripts/fixes-ledger.mjs [--since 2026-12-01] [--out fixes.json] [--summary]
//
// --since keeps fixes merged on or after a date; --out writes the JSON there instead of printing it; --summary prints
// the sums only (fixes, from the site's form, median hours to fix, shipped). The site's Fixes page and the daily run
// (.claude/skills/fixed-by-morning) read it.

import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fixesLedger, ledgerSummary } from "./lib/fixes-ledger.mjs";

const REPO = "clifftaylor2325/wow-vanguard-ui";
// The most pages of 100 read from one list (pull requests, releases).
const MAX_PAGES = 30;

// The value after a flag on the command line, or null.
const flag = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] ?? null : null);

// One gh api call's JSON.
function gh(route) {
  const run = spawnSync("gh", ["api", route], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`gh api ${route}: ${run.stderr.trim()}`);
  return JSON.parse(run.stdout);
}

// Every item of a list route, page by page (gh's --paginate can stop after the first page).
function all(route) {
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const items = gh(`${route}${route.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    out.push(...items);
    if (items.length < 100) break;
  }
  return out;
}

// The issues the pull requests close, by number, read once each.
function issuesFor(pulls, ledgerOf) {
  const wanted = new Set(pulls.flatMap((p) => ledgerOf(p.body)));
  return Object.fromEntries([...wanted].map((n) => [n, gh(`repos/${REPO}/issues/${n}`)]));
}

// Fetches, builds and prints (or writes) the ledger.
async function main() {
  const { closedIssues } = await import("./lib/fixes-ledger.mjs");
  const since = flag("--since");
  const pulls = all(`repos/${REPO}/pulls?state=closed&sort=updated&direction=desc`).filter((p) => p.merged_at && (!since || p.merged_at >= since));
  const ledger = fixesLedger({ pulls, issues: issuesFor(pulls, closedIssues), releases: all(`repos/${REPO}/releases`) });
  const text = `${JSON.stringify(process.argv.includes("--summary") ? ledgerSummary(ledger) : ledger, null, 2)}\n`;
  if (flag("--out")) fs.writeFileSync(flag("--out"), text);
  else process.stdout.write(text);
}

main();
