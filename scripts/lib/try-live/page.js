// The live page of scripts/try-change.mjs: draws what the addon built (ui-preview-page.js's wfgLayoutAndDraw) and
// sends each tap, hover, wheel turn and typed line to the worker (worker.mjs), where the real addon runs in the
// test client. The page sets window.VG_MEDIA (Vanguard's art) and window.VG_TRY (the scenes that changed, and where
// the worker is: live.html's live/ folder, or beside the page on the website's copy, scripts/live-copy.mjs).
// It loads as a module, so its names stay out of ui-preview-page.js's (both are plain scripts otherwise).
/* global document, window, Worker */

const SCREEN = { width: 1920, height: 1080 };
const worker = new Worker(window.VG_TRY.worker || "live/worker.js");
const pending = new Map();
let seq = 0;
let busy = false;
let queue = Promise.resolve();
let hovered = null;
let editing = null;

// An element of the page by id.
const $ = (id) => document.getElementById(id);

// Sends a request to the worker; resolves with its answer.
function ask(kind, data = {}) {
  seq += 1;
  worker.postMessage({ ...data, kind, seq });
  return new Promise((done) => pending.set(seq, done));
}

worker.onmessage = ({ data }) => {
  pending.get(data.seq)?.(data);
  pending.delete(data.seq);
};

// A line in the status bar.
const status = (text) => { $("status").textContent = text; };

// Sizes the stage for a scene's canvas (a UI scale 1.0 scene is zoomed to fill the picture, as the preview does).
function stageFor(screen = SCREEN) {
  const zoom = SCREEN.width / screen.width;
  Object.assign($("stage").style, { width: `${screen.width}px`, height: `${screen.height}px`, transform: `scale(${zoom})`, transformOrigin: "0 0" });
}

// Fits the 1920 x 1080 picture to the window's width, or shows it at full size to scroll (the Full size button).
function fit() {
  const full = $("zoom").getAttribute("aria-pressed") === "true";
  const scale = full ? 1 : Math.min(1, document.documentElement.clientWidth / SCREEN.width);
  $("fit").style.transform = `scale(${scale})`;
  $("frame").style.height = `${SCREEN.height * scale}px`;
}

// Draws the frames at full size (so the text measures as in the preview), then fits; returns the text heights.
function draw(reply) {
  for (const el of [...$("stage").children]) if (el.id !== "caption") el.remove();
  stageFor(reply.screen);
  $("fit").style.transform = "none";
  const heights = window.wfgLayoutAndDraw({ frames: reply.frames, screen: reply.screen || SCREEN, media: window.VG_MEDIA });
  fit();
  return heights;
}

// Lists the addon's caught errors under the picture (none: the box hides).
function showErrors(errors) {
  $("errors").hidden = errors.length === 0;
  $("errors").textContent = errors.length ? `The addon caught ${errors.length} error(s):\n${errors.join("\n")}` : "";
}

// Draws an answer, sends back the text heights and draws again with the addon's second layout, as the preview does.
async function show(reply, first = false) {
  if (reply.failed) return status(`Failed: ${reply.failed}`);
  const second = await ask("measured", { heights: draw(reply), first });
  if (second.failed) return status(`Failed: ${second.failed}`);
  draw({ ...second, screen: reply.screen });
  showErrors(second.errors);
  openEditor(reply.edit);
  status(`${label(reply.scene)}: tap anything. The addon's own Lua answers.`);
}

// Runs a request after the ones before it and draws its answer, so a tap made while the last one draws still lands.
function act(kind, data, first = false) {
  queue = queue.then(async () => {
    busy = true;
    status("Working…");
    await show(await ask(kind, data), first);
  }).catch((error) => status(`Failed: ${error.message}`)).finally(() => { busy = false; });
}

// Moves the mouse onto a widget when nothing else is running; a hover is skipped rather than queued.
function hover(id) {
  if (busy || id === hovered) return;
  hovered = id;
  act("hover", { id });
}

// Shows the typing bar for an edit box the tap found (null: hides it).
function openEditor(edit) {
  editing = edit || null;
  $("typing").hidden = !edit;
  if (edit) { $("typed").value = edit.text; $("typed").focus(); }
}

// The widget id under an event, from the drawn node (ui-preview-page.js's data-id).
const widgetAt = (event) => Number(event.target.closest("[data-id]")?.dataset.id) || null;

// Opens a scene in a fresh addon.
function open(name) {
  window.location.hash = name;
  const scene = window.VG_SCENES.find((s) => s.name === name);
  $("caption").textContent = `Live · ${scene ? scene.caption : name} · the addon's Lua in a test client; TEST-ONLY world; map, icons and font approximated, not the game`;
  act("open", { name }, true);
}

// A scene's name as the picker shows it: "vanguard-options-bars" reads "Options bars".
const label = (name) => name.replace(/^vanguard-/, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

// The scene picker: the scenes that changed first, marked.
function fillPicker(scenes) {
  const changed = new Set(window.VG_TRY.changed);
  const ordered = [...scenes.filter((s) => changed.has(s.name)), ...scenes.filter((s) => !changed.has(s.name))];
  $("scene").innerHTML = ordered.map((s) => `<option value="${s.name}">${changed.has(s.name) ? "Changed · " : ""}${label(s.name)}</option>`).join("");
  return ordered;
}

// A scene named after the # (a link to one scene, or the page holding this one in a frame) opens it.
function followHash() {
  const wanted = decodeURIComponent(window.location.hash.slice(1));
  if (wanted === $("scene").value || !window.VG_SCENES.some((s) => s.name === wanted)) return;
  $("scene").value = wanted;
  open(wanted);
}

// Wires the controls and opens the scene the link names, else the first that changed.
async function start() {
  window.VG_SCENES = (await ask("scenes")).scenes;
  const ordered = fillPicker(window.VG_SCENES);
  const wanted = decodeURIComponent(window.location.hash.slice(1));
  const name = ordered.some((s) => s.name === wanted) ? wanted : ordered[0].name;
  $("scene").value = name;
  open(name);
}

$("scene").onchange = () => open($("scene").value);
window.onhashchange = () => { if (window.VG_SCENES) followHash(); };
$("again").onclick = () => open($("scene").value);
$("stage").onclick = (event) => { const id = widgetAt(event); if (id) act("click", { id }); };
$("stage").onwheel = (event) => { event.preventDefault(); const id = widgetAt(event); if (id) act("wheel", { id, delta: -Math.sign(event.deltaY) }); };
$("stage").onpointermove = (event) => { if (event.pointerType === "mouse") hover(widgetAt(event)); };
$("typed").onkeydown = (event) => { if (event.key === "Enter" && editing) act("type", { id: editing.id, text: $("typed").value }); };
$("zoom").onclick = () => { $("zoom").setAttribute("aria-pressed", String($("zoom").getAttribute("aria-pressed") !== "true")); fit(); };
window.onresize = fit;
fit();
start();
