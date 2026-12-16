#!/usr/bin/env node
// The website's live copy of Vanguard (vanguardui.com/try/): the live page of `npm run try` (scripts/lib/try-live.mjs)
// on every preview scene, with nothing marked as changed, in one folder the site serves as it is. The site's build
// runs this from the release it documents, so the copy is always that release's own code in its own test client.
//
//   node scripts/live-copy.mjs --out <folder>
//
// The folder gets index.html (the page, its scripts beside it), the scripts (LIVE_SCRIPTS) and live.json: the
// addon's version, the scenes (name and caption) and each file's size, which the site reads for its own page.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENES, TOC_VERSION } from "./lib/preview-scenes.mjs";
import { LIVE_SCRIPTS, livePage, writeLiveScripts } from "./lib/try-live.mjs";

// The value after --name, or null.
function arg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
}

// What the site reads about the copy: the version, the scenes, and each file's size in bytes.
export function liveInfo(dir, version = TOC_VERSION) {
  const files = ["index.html", ...LIVE_SCRIPTS];
  const sizes = Object.fromEntries(files.map((f) => [f, fs.statSync(path.join(dir, f)).size]));
  return { version, scenes: SCENES.map((s) => ({ name: s.name, caption: s.caption })), files: sizes };
}

// Writes the copy into `dir`.
export async function writeLiveCopy(dir) {
  await writeLiveScripts(dir);
  fs.writeFileSync(path.join(dir, "index.html"), livePage([], ""));
  fs.writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(liveInfo(dir), null, 1)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = arg("out");
  if (!out) {
    console.error("live-copy: say where with --out <folder>");
    process.exit(1);
  }
  await writeLiveCopy(path.resolve(out));
  console.log(`live copy of Vanguard ${TOC_VERSION} written to ${out}`);
}
