// The live page's worker (scripts/lib/try-live.mjs, scripts/lib/try-live/worker.mjs), bundled as the page gets it
// and run in a bare context with only what a browser's worker has: no process, Buffer, require or file system. It
// must find every file the harness reads in its own copy, build a scene and answer a tap as the addon does.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { beforeAll, expect, it } from "vitest";
import { bundleWorker } from "../lib/try-live.mjs";

let ask;


// The bundled worker in a context of its own; returns a function that sends it a request and gives its answer.
async function startWorker() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "try-live-")), "worker.js");
  await bundleWorker(file);
  const replies = [];
  const self = { postMessage: replies.push.bind(replies) };
  const quiet = { log: Function.prototype, error: Function.prototype };
  const context = vm.createContext({ self, console: quiet, TextEncoder, TextDecoder, atob, performance, URL });
  vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: "worker.js" });
  return (kind, data = {}) => { self.onmessage({ data: { ...data, kind, seq: 1 } }); return replies.pop(); };
}

beforeAll(async () => {
  ask = await startWorker();
}, 120_000);

it("lists the preview scenes", () => {
  const { scenes } = ask("scenes");
  expect(scenes.length).toBeGreaterThan(10);
  expect(scenes.find((s) => s.name === "vanguard-options").caption).toContain("Options window");
});

it("opens a scene in the addon with no caught error, and takes the measured text heights", () => {
  const opened = ask("open", { name: "vanguard-options" });
  expect(opened.failed).toBeUndefined();
  expect(opened.scene).toBe("vanguard-options");
  expect(opened.errors).toEqual([]);
  const title = opened.frames.find((f) => f.kind === "FontString" && f.text === "Modules" && f.shown);
  expect(title).toBeTruthy();
  expect(ask("measured", { heights: { [title.id]: 14 }, first: true }).failed).toBeUndefined();
});

it("a tap on a label reaches the button it sits on: Modules opens the Modules page", () => {
  const opened = ask("open", { name: "vanguard-options" });
  const label = opened.frames.find((f) => f.kind === "FontString" && f.text === "Modules");
  const after = ask("click", { id: label.id });
  expect(after.errors).toEqual([]);
  expect(after.frames.filter((f) => f.kind === "FontString" && f.text === "Modules").length, "the nav row and the page's heading").toBeGreaterThan(1);
});

it("a tap on an edit box asks for typing; the typed line goes in as the player's", () => {
  const opened = ask("open", { name: "vanguard-options" });
  const search = opened.frames.find((f) => f.kind === "EditBox");
  const tapped = ask("click", { id: search.id });
  expect(tapped.edit).toEqual({ id: search.id, text: expect.any(String) });
  const typed = ask("type", { id: search.id, text: "raid" });
  expect(typed.errors).toEqual([]);
});

it("a request that fails comes back as text, not a thrown error", () => {
  expect(ask("nonsense").failed).toBeTruthy();
});
