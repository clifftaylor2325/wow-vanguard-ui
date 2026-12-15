#!/usr/bin/env node
// Patch watch: reads Blizzard's generated API docs for the WoW Forever client again and says what changed for
// Vanguard since the copy in scripts/fixtures/forever-api-docs.json (rules in scripts/lib/patch-watch.mjs).
// .github/workflows/patch-watch.yml runs it daily and keeps one issue open while a change touches the addon.
//
//   node scripts/patch-watch.mjs                    fetch the docs and print the report
//   node scripts/patch-watch.mjs --docs <checkout>  read them from a wow-ui-source checkout instead of fetching
//   node scripts/patch-watch.mjs --report <file>    also write the report there (Markdown)
//   node scripts/patch-watch.mjs --write            write the digest from the docs read (after the fixes are in)
//
// The docs are the forever branch of the public wow-ui-source mirror, fetched with git as a sparse checkout of the
// one folder. On GitHub Actions the run also sets the step outputs touched (how many findings), changed (whether
// the docs differ from the digest at all) and commit (the docs' commit).

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { digestText, docDigest } from "./lib/api-docs.mjs";
import { patchFindings, patchReport, usesOf } from "./lib/patch-watch.mjs";
import { readToc, tocPaths } from "./lib/toc.mjs";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIGEST = "scripts/fixtures/forever-api-docs.json";
export const REPO = "https://github.com/Gethe/wow-ui-source";
export const BRANCH = "forever";
export const DOCS = "Interface/AddOns/Blizzard_APIDocumentationGenerated";
const OPTIONS = { docs: { type: "string" }, report: { type: "string" }, write: { type: "boolean", default: false } };

// Runs git in a folder and gives back what it printed, trimmed.
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();

// Fetches the docs folder of the forever branch into a new temporary folder and gives back that checkout's path.
function fetchDocs() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-patch-watch-"));
  git(dir, "clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", "-b", BRANCH, `${REPO}.git`, "src");
  git(path.join(dir, "src"), "sparse-checkout", "set", DOCS);
  return path.join(dir, "src");
}

// Where a checkout's docs came from: { repo, branch, commit, build } (the mirror's commit subject is the build).
export function sourceOf(checkout) {
  return { repo: REPO, branch: BRANCH, commit: git(checkout, "rev-parse", "HEAD"), build: git(checkout, "log", "-1", "--format=%s") };
}

// The text of every doc file in a checkout, in name order.
export function docTexts(checkout) {
  const dir = path.join(checkout, DOCS);
  return fs.readdirSync(dir).filter((name) => name.endsWith(".lua")).sort().map((name) => fs.readFileSync(path.join(dir, name), "utf8"));
}

// The addon's own Lua (every Core/ and Modules/ file the TOC lists) as [{ file, text }].
export function addonFiles(dir = root) {
  const files = tocPaths(readToc(dir)).filter((file) => /^(Core|Modules)\//.test(file));
  return files.map((file) => ({ file, text: fs.readFileSync(path.join(dir, file), "utf8") }));
}

// A checkout's docs against the committed digest: { was, now, findings, report }.
export function watch(checkout, dir = root) {
  const was = JSON.parse(fs.readFileSync(path.join(dir, DIGEST), "utf8"));
  const now = { source: sourceOf(checkout), ...docDigest(docTexts(checkout)) };
  const findings = patchFindings(was, now, usesOf(addonFiles(dir)));
  return { was, now, findings, report: patchReport(was, now, findings) };
}

// The step outputs of a run, as the lines GitHub Actions reads.
export function outputLines({ was, now, findings }) {
  const changed = digestText(was.source, was) !== digestText(was.source, now);
  return `touched=${findings.length}\nchanged=${changed}\ncommit=${now.source.commit}\n`;
}

// Reads the docs (fetched, or from --docs), prints the report, and writes what the options ask for.
function main() {
  const { values } = parseArgs({ options: OPTIONS });
  const result = watch(values.docs ? path.resolve(values.docs) : fetchDocs());
  console.log(result.report);
  if (values.report) fs.writeFileSync(path.resolve(values.report), result.report);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, outputLines(result));
  if (!values.write) return;
  fs.writeFileSync(path.join(root, DIGEST), digestText(result.now.source, result.now));
  console.log(`wrote ${DIGEST}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
