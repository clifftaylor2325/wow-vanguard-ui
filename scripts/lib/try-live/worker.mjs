// The live page's worker (scripts/try-change.mjs, page.js): the real addon in the test client, on the scene the
// page asks for, driven by the page's taps. try-live.mjs bundles it with the files the harness reads. The game's
// Lua 5.1 in WebAssembly runs here, off the page's thread, where a browser lets a large module compile at once.
/* global self */

import "./globals.mjs";
import { SCENES, buildScene, relayoutLua } from "../preview-scenes.mjs";
import { dumpFrames } from "../ui-preview-dump.mjs";

let addon = null;
let scene = null;

// Lua that walks up from widget `id` to the nearest frame with one of the scripts named, as the mouse finds the
// frame under it that takes the action; returns that frame or nil.
const TARGET = (id, scripts) => `local w = __wfgStub.frames[${Number(id)}]
  local function takes(f) for _, s in ipairs({ ${scripts.map((s) => `"${s}"`).join(", ")} }) do if f.__scripts[s] then return true end end end
  while w and not takes(w) do w = w.__parent end
  return w`;

// The errors the addon caught so far, as text.
function errors() {
  const list = addon.eval("local out = {} for i, e in ipairs(ns.errors) do out[i] = tostring(e.text) end return out");
  return Array.isArray(list) ? list : [];
}

// What the page draws: the frames, the scene's name and canvas, and the addon's errors.
const state = () => ({ scene: scene.name, screen: scene.screen, frames: dumpFrames(addon), errors: errors() });

// Lets the addon's timers and fades run a quarter second after an action, as buildScene does.
const settle = () => addon.update(0.25);

// The page's requests by kind. Each returns what the page draws next.
const ACTIONS = {
  // The scene list, for the page's picker.
  scenes: () => ({ scenes: SCENES.map((s) => ({ name: s.name, caption: s.caption })) }),
  // A fresh addon logged in to a scene.
  open: ({ name }) => {
    scene = SCENES.find((s) => s.name === name) || SCENES[0];
    addon = buildScene(scene);
    return state();
  },
  // The text heights the page measured; the first time, the scene's options page is built again from them.
  measured: ({ heights, first }) => {
    const entries = Object.entries(heights).map(([id, h]) => `[${Number(id)}]=${Number(h)}`).join(",");
    addon.eval(`__wfgStub.stringHeights = {${entries}}`);
    if (first && relayoutLua(scene)) addon.eval(relayoutLua(scene));
    return state();
  },
  // A tap: an edit box under it takes the typing, else the nearest frame that takes a click gets one.
  click: ({ id }) => {
    const box = addon.eval(`local w = __wfgStub.frames[${Number(id)}] while w and w.__kind ~= "EditBox" do w = w.__parent end return w and w.__id`);
    if (box) return { ...state(), edit: { id: box, text: addon.eval(`return __wfgStub.frames[${box}]:GetText() or ""`) } };
    addon.eval(`local w = (function() ${TARGET(id, ["OnClick", "OnMouseDown", "OnMouseUp"])} end)() if w then __wfgStub.click(w) end`);
    settle();
    return state();
  },
  // The mouse over a widget (null: over nothing): OnLeave and OnEnter, as the game runs them.
  hover: ({ id }) => {
    addon.eval(id == null ? "__wfgStub.hover(nil)" : `__wfgStub.hover((function() ${TARGET(id, ["OnEnter", "OnLeave"])} end)())`);
    settle();
    return state();
  },
  // The wheel over a widget; the stub finds the frame that takes it.
  wheel: ({ id, delta }) => {
    addon.eval(`__wfgStub.wheel(__wfgStub.frames[${Number(id)}], ${delta > 0 ? 1 : -1})`);
    settle();
    return state();
  },
  // Text typed into an edit box, then Enter.
  type: ({ id, text }) => {
    addon.eval(`__wfgStub.type(__wfgStub.frames[${Number(id)}], ${JSON.stringify(String(text))})`);
    addon.eval(`__wfgStub.enter(__wfgStub.frames[${Number(id)}])`);
    settle();
    return state();
  },
};

// Answers one request; an error goes back as text, so the page can show it.
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ seq: data.seq, ...ACTIONS[data.kind](data) });
  } catch (error) {
    self.postMessage({ seq: data.seq, failed: String(error?.message || error) });
  }
};
