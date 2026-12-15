#!/usr/bin/env node
// The weekly download counts: fetches them and prints the report (rules in scripts/lib/download-counts.mjs).
// .github/workflows/patch-watch.yml runs it on Mondays and adds the report to one issue, so the numbers of each week
// stay readable in a row.
//
//   node scripts/download-counts.mjs [--report <file>]
//
// Reads from the environment: GITHUB_REPOSITORY and GITHUB_TOKEN (the releases; a public repository answers without a
// token), CURSEFORGE_API_KEY (a CurseForge API key, console.curseforge.com; without it the CurseForge rows are left
// out and the report says so) and WATCHED_CURSEFORGE_IDS (other project ids to count, by number). Vanguard's own
// project id is the TOC's X-Curse-Project-ID.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { countsReport, curseforgeRows, releaseRows, watchedIds } from "./lib/download-counts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CURSEFORGE = "https://api.curseforge.com/v1/mods";

// Fetches JSON, or throws with the status the server gave.
async function getJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}

// The most releases one request returns, and the most requests one run makes (the beta lane adds a release for
// every merge wave, so one page stops being all of them).
const PAGE = { size: 100, most: 20 };

// The repository's releases, newest first: every page, until one comes back short.
async function fetchReleases(env) {
  const headers = { accept: "application/vnd.github+json", ...(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}) };
  const all = [];
  for (let page = 1; page <= PAGE.most; page++) {
    const some = await getJson(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/releases?per_page=${PAGE.size}&page=${page}`, { headers });
    all.push(...some);
    if (some.length < PAGE.size) break;
  }
  return all;
}

// CurseForge's mod objects for some project ids (one POST for all of them).
async function fetchMods(key, ids) {
  const headers = { "x-api-key": key, "content-type": "application/json", accept: "application/json" };
  return (await getJson(CURSEFORGE, { method: "POST", headers, body: JSON.stringify({ modIds: ids }) })).data;
}

// Vanguard's CurseForge project id, from the TOC.
export function ownProjectId(dir = root) {
  return fs.readFileSync(path.join(dir, "Vanguard.toc"), "utf8").match(/^## X-Curse-Project-ID:\s*(\d+)\s*$/m)?.[1];
}

// One source's rows, or none and a note saying why when the fetch failed (a source that is down never fails the run).
async function attempt(what, notes, rows) {
  try {
    return await rows();
  } catch (error) {
    notes.push(`${what}: not read (${error.message}).`);
    return [];
  }
}

// The CurseForge rows, or none and a note when no key is set.
async function curseforgeCounts(env, notes) {
  if (!env.CURSEFORGE_API_KEY) return notes.push("CurseForge: not read (no CURSEFORGE_API_KEY secret is set).") && [];
  const ids = watchedIds(ownProjectId(), env.WATCHED_CURSEFORGE_IDS);
  return attempt("CurseForge", notes, async () => curseforgeRows(await fetchMods(env.CURSEFORGE_API_KEY, ids), ownProjectId()));
}

// Fetches every source and gives back the report.
export async function report(env = process.env, date = new Date().toISOString().slice(0, 10)) {
  const notes = [];
  const github = await attempt("GitHub releases", notes, async () => releaseRows(await fetchReleases(env)));
  const curseforge = await curseforgeCounts(env, notes);
  notes.push("Wago: not read (its public API documents no download count).");
  return countsReport(date, [...github, ...curseforge], notes);
}

// Prints the report and writes it where --report says.
async function main() {
  const { values } = parseArgs({ options: { report: { type: "string" } } });
  const text = await report();
  console.log(text);
  if (values.report) fs.writeFileSync(path.resolve(values.report), text);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
