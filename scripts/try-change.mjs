#!/usr/bin/env node
// Try the change: before and after pictures of every preview scene, and a live page where the changed addon runs
// in the browser, for a branch that changes what is on screen. An agent publishes the folder as a private page and
// links it in the PR and on Cliff's card (.claude/skills/ready-pr/SKILL.md).
//
//   npm run try -- [--base origin/main] [--area "bag,pouches"] [--scenes name,name] [--out .cache/try]
//
// The base is the commit this branch forked from --base. Its preview (scripts/preview-ui.mjs, from that commit) and
// this checkout's, uncommitted edits included, render side by side; a scene whose pictures differ is "changed".
// --area names the change's area (default: words from the Modules files it changes); a changed scene outside it
// gets its own line. The folder holds index.html (the report), live.html with live/, and pictures/; publish.json
// lists them for the publishing tool. Needs Playwright, as the preview does.

import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { root } from "./lib/lua-harness.mjs";
import { SCENES } from "./lib/preview-scenes.mjs";
import { areaWords, compare, crop, decodePng, encodePng, inArea, marked, padBox, reportPage } from "./lib/try-change.mjs";
import { writeLive } from "./lib/try-live.mjs";

// The value after --name, or the fallback.
function arg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

// git's answer, trimmed.
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

const out = path.resolve(arg("out", path.join(root, ".cache/try")));
const raw = path.join(out, ".raw");
const baseRef = git("merge-base", arg("base", "origin/main"), "HEAD");
const only = arg("scenes", "");
const area = arg("area", "") ? arg("area", "").split(",").map((w) => w.trim()).filter(Boolean) : areaWords(git("diff", "--name-only", baseRef).split("\n"));

// The base commit's files in a folder of their own, sharing this checkout's packages.
function exportBase(dir) {
  fs.mkdirSync(dir, { recursive: true });
  execFileSync("sh", ["-c", `git archive ${baseRef} | tar -x -C "${dir}"`], { cwd: root });
  fs.symlinkSync(path.join(root, "node_modules"), path.join(dir, "node_modules"));
}

// Renders one checkout's preview into a folder; resolves when its process ends, rejects when it fails.
function render(checkout, dir) {
  const args = [path.join(checkout, "scripts/preview-ui.mjs"), "--out", dir, ...(only ? ["--scenes", only] : [])];
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { cwd: checkout, stdio: ["ignore", "ignore", "inherit"] });
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error(`the preview in ${checkout} failed (exit ${code})`))));
  });
}

// A side's picture cropped to the change; whole when the two sides differ in size (one box cannot fit both).
function cropped(img, diff, sameSize) {
  return sameSize ? crop(img, padBox(diff.box, 48, img.w, img.h)) : img;
}

// The scene's pictures written to pictures/<scene>/: before, after and the marked change, cropped to what changed.
function writePictures(name, before, after, diff) {
  const sameSize = before.w === after.w && before.h === after.h;
  const files = { before: `pictures/${name}/before.png`, after: `pictures/${name}/after.png`, marked: `pictures/${name}/changed.png` };
  fs.mkdirSync(path.join(out, "pictures", name), { recursive: true });
  fs.writeFileSync(path.join(out, files.before), encodePng(cropped(before, diff, sameSize)));
  fs.writeFileSync(path.join(out, files.after), encodePng(cropped(after, diff, sameSize)));
  fs.writeFileSync(path.join(out, files.marked), encodePng(cropped(marked(after, diff.mask), diff, sameSize)));
  return files;
}

// A scene's picture from one side's render, or null when that side has none.
function readPicture(side, name) {
  const file = path.join(raw, side, `${name}.png`);
  return fs.existsSync(file) ? decodePng(fs.readFileSync(file)) : null;
}

// One scene compared: null when its pictures match, else its report entry (a scene new on this branch has only after).
function compareScene(scene) {
  const before = readPicture("before", scene.name), after = readPicture("after", scene.name);
  const entry = { name: scene.name, caption: scene.caption, outside: area.length > 0 && !inArea(scene, area) };
  if (!before) return { ...entry, after: path.relative(out, writeNew(scene.name, after)) };
  const diff = compare(before, after);
  return diff.changed ? { ...entry, changed: diff.changed, total: diff.total, ...writePictures(scene.name, before, after, diff) } : null;
}

// A new scene's whole picture, in pictures/<scene>/.
function writeNew(name, after) {
  const file = path.join(out, `pictures/${name}/after.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, encodePng(after));
  return file;
}

// The scenes this run rendered on this branch.
const scenes = () => SCENES.filter((s) => !only || only.split(",").includes(s.name));

// Every file to publish, as the publishing tool takes them ({ as, path }).
function publishList(liveFiles) {
  const pictures = fs.readdirSync(path.join(out, "pictures"), { recursive: true }).filter((f) => f.endsWith(".png")).map((f) => `pictures/${f}`);
  return ["index.html", ...liveFiles, ...pictures].map((as) => ({ as, path: path.join(out, as) }));
}

// What a run writes in its folder, and all it deletes there before the next run: never the folder itself.
const WRITES = [".raw", "pictures", "live", "index.html", "live.html", "publish.json"];

// Refuses a folder that holds the clone (it would hold the run's work among the clone's files), then clears what an
// earlier run wrote there.
function clearOut() {
  if (!path.relative(out, root).startsWith("..")) throw new Error(`--out ${out} holds the clone itself: name a folder of its own, such as .cache/try`);
  for (const name of WRITES) fs.rmSync(path.join(out, name), { recursive: true, force: true });
}

// Clears the folder and renders the base and this checkout side by side.
async function renderBoth() {
  clearOut();
  fs.mkdirSync(path.join(out, "pictures"), { recursive: true });
  exportBase(path.join(raw, "base"));
  console.log(`Rendering ${baseRef.slice(0, 7)} and this checkout…`);
  await Promise.all([render(path.join(raw, "base"), path.join(raw, "before")), render(root, path.join(raw, "after"))]);
}

// What the report page shows, from the changed scenes' entries.
function reportOf(changed) {
  const gone = fs.readdirSync(path.join(raw, "before")).map((f) => f.replace(/\.png$/, "")).filter((n) => !SCENES.some((s) => s.name === n));
  const same = scenes().filter((s) => !changed.some((c) => c.name === s.name)).map((s) => s.name);
  const head = `${git("rev-parse", "--short", "HEAD")}${git("status", "--porcelain", "--untracked-files=no") ? " with uncommitted edits" : ""}`;
  return { title: `Try the change: ${git("rev-parse", "--abbrev-ref", "HEAD")}`, base: baseRef.slice(0, 7), head, area, scenes: changed, gone, same, total: scenes().length };
}

// Renders both sides, compares them, then writes the report, the live page and publish.json.
async function main() {
  await renderBoth();
  const changed = scenes().map(compareScene).filter(Boolean);
  const report = reportOf(changed);
  fs.writeFileSync(path.join(out, "index.html"), reportPage(report));
  const live = await writeLive(out, changed.map((c) => c.name));
  fs.writeFileSync(path.join(out, "publish.json"), `${JSON.stringify(publishList(live), null, 2)}\n`);
  const outside = changed.filter((c) => c.outside).length;
  console.log(`${changed.length} of ${report.total} scenes changed${outside ? `, ${outside} outside the stated area` : ""}. Report: ${path.relative(process.cwd(), path.join(out, "index.html"))}`);
}

await main();
