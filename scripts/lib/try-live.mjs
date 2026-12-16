// The live page of scripts/try-change.mjs: the real addon running in the test client in a browser, on any preview
// scene, answering taps. The harness (lua-harness.mjs with the Lua 5.1 WebAssembly engine) and the preview scenes
// are bundled into one worker script (rolldown, the bundler Vitest itself uses, pinned to the same version) with the files they read, and Node's
// modules swapped for the small stand-ins in scripts/lib/try-live/. The page draws with ui-preview-page.js.

import fs from "node:fs";
import path from "node:path";
import { rolldown } from "rolldown";
import { root } from "./lua-harness.mjs";
import { readToc, tocPaths } from "./toc.mjs";
import { advanceEms } from "./truetype.mjs";
import { mediaUris, pageHtml } from "./ui-preview.mjs";

const HERE = path.join(root, "scripts/lib/try-live");

// The stand-in for each module the harness imports that a browser lacks or the worker does not need.
const STAND_INS = {
  "node:fs": "fs.mjs",
  "node:path": "path.mjs",
  "node:url": "url.mjs",
  fengari: "fengari.mjs",
  "./lua-secret-ops.mjs": "secret-ops.mjs",
  "./lua-keep-frames.mjs": "keep-frames.mjs",
  "./truetype.mjs": "truetype.mjs",
};

// The stand-in file for an import, or null to resolve it as usual (every fengari/src module gets fengari's).
export function standIn(source) {
  const name = source.startsWith("fengari/") ? STAND_INS.fengari : STAND_INS[source];
  return name ? path.join(HERE, name) : null;
}

// The fonts in Media/Fonts, as paths from the repo's root.
const fontFiles = () => fs.readdirSync(path.join(root, "Media/Fonts")).filter((f) => f.endsWith(".ttf")).map((f) => `Media/Fonts/${f}`);

// Every file the harness reads to build a scene, from the repo's root: the TOC and what it lists, the test client's
// Lua, the Forever-only API list and the engine. The fonts are listed empty: the worker reads their widths from
// "vg:fonts" (truetype.mjs's stand-in) and only lists the folder.
export function liveFiles() {
  const lib = fs.readdirSync(path.join(root, "scripts/lib")).filter((f) => f.endsWith(".lua")).map((f) => `scripts/lib/${f}`);
  const textFiles = ["Vanguard.toc", ...tocPaths(readToc(root)), ...lib, "scripts/lib/forever-only-api.json"];
  const text = Object.fromEntries(textFiles.map((f) => [f, fs.readFileSync(path.join(root, f), "utf8")]));
  for (const f of fontFiles()) text[f] = "";
  const binary = { "tools/lua51/vg-lua51.wasm": fs.readFileSync(path.join(root, "tools/lua51/vg-lua51.wasm")).toString("base64") };
  return { text, binary };
}

// Each font's advance widths in ems, by file name, read here because the worker cannot read a font.
export const fontEms = () => Object.fromEntries(fontFiles().map((f) => [path.basename(f), advanceEms(path.join(root, f))]));

// The two modules the bundle makes up, by name: the files, and the fonts' widths.
const VIRTUAL = new Map([["vg:files", liveFiles], ["vg:fonts", fontEms]]);

// rolldown's id for an import: a made-up module's marked name, a stand-in's file, or null to resolve it as usual.
function resolveId(source) {
  return VIRTUAL.has(source) ? `\0${source}` : standIn(source);
}

// A made-up module's source, or null for a file rolldown reads itself.
function load(id) {
  const make = id.startsWith("\0") && VIRTUAL.get(id.slice(1));
  return make ? `export default ${JSON.stringify(make())};` : null;
}

// The rolldown plugin that puts the stand-ins and the made-up modules in place.
const standInPlugin = { name: "vanguard-try-live", resolveId, load };

// Bundles the worker (try-live/worker.mjs and all it imports) into one classic script at `file`.
export async function bundleWorker(file) {
  const bundle = await rolldown({ input: path.join(HERE, "worker.mjs"), platform: "browser", plugins: [standInPlugin], logLevel: "warn", transform: { define: { "import.meta.url": JSON.stringify("file:///vg/scripts/lib/live.mjs") } } });
  try {
    await bundle.write({ file, format: "iife" });
  } finally {
    await bundle.close();
  }
}

// The page's controls above the picture, and its typing bar for an edit box.
const CONTROLS = `<div id="bar"><select id="scene" aria-label="Scene"></select><button id="again">Start again</button><button id="zoom" aria-pressed="false">Full size</button><span id="status">Loading the addon…</span></div>
<div id="typing" hidden><input id="typed" aria-label="Text for the edit box" placeholder="Type, then Enter"></div>`;

const LIVE_CSS = `<style>[hidden]{display:none!important}#bar,#typing{position:sticky;top:0;z-index:2;display:flex;gap:8px;align-items:center;padding:8px;background:#141821;color:#d9d2bf;font:14px system-ui,sans-serif;flex-wrap:wrap}
#bar select,#bar button,#typing input{font:inherit;padding:6px 8px;border-radius:6px;border:1px solid #5b5340;background:#1d2230;color:inherit;max-width:100%}
#typing input{flex:1}#frame{overflow:auto}#fit{transform-origin:0 0;width:1920px}
#errors{white-space:pre-wrap;margin:8px;padding:8px;border-radius:6px;background:#3a1717;color:#f3c5c5;font:13px ui-monospace,monospace}</style>`;

// The live page: the preview's stage (ui-preview.mjs's page) inside a box that fits the window, the controls, then the
// scripts from `dir` (with its trailing slash; "" when they sit beside the page). `changed` names the scenes that
// changed, which the picker lists first.
export function livePage(changed, dir = "live/") {
  const page = pageHtml("Live · loading");
  const stage = page.slice(page.indexOf('<div id="stage"'), page.lastIndexOf("</body>"));
  const data = `<script>window.VG_TRY = ${JSON.stringify({ changed, worker: `${dir}worker.js` })};</script>`;
  const scripts = `${data}<script src="${dir}media.js"></script><script src="${dir}ui-preview-page.js"></script><script type="module" src="${dir}page.js"></script>`;
  const body = `${CONTROLS}<div id="frame"><div id="fit">${stage}</div></div><div id="errors" hidden></div>${scripts}`;
  return page.slice(0, page.indexOf("<body>")).replace("</head>", `${LIVE_CSS}<meta name="viewport" content="width=device-width,initial-scale=1"></head>`) + `<body>${body}</body></html>`;
}

// The live page's scripts, by the name each is written as.
export const LIVE_SCRIPTS = ["worker.js", "ui-preview-page.js", "page.js", "media.js"];

// Writes the live page's scripts (the worker, the drawing and page scripts, and Vanguard's art) into `dir`.
export async function writeLiveScripts(dir) {
  fs.mkdirSync(dir, { recursive: true });
  await bundleWorker(path.join(dir, "worker.js"));
  fs.copyFileSync(path.join(root, "scripts/lib/ui-preview-page.js"), path.join(dir, "ui-preview-page.js"));
  fs.copyFileSync(path.join(HERE, "page.js"), path.join(dir, "page.js"));
  fs.writeFileSync(path.join(dir, "media.js"), `window.VG_MEDIA = ${JSON.stringify(mediaUris())};\n`);
}

// Writes live.html and live/ into `out`; returns the paths written, relative to `out`.
export async function writeLive(out, changed) {
  await writeLiveScripts(path.join(out, "live"));
  fs.writeFileSync(path.join(out, "live.html"), livePage(changed));
  return ["live.html", ...LIVE_SCRIPTS.map((f) => `live/${f}`)];
}
