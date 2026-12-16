// Try the change (scripts/try-change.mjs, scripts/lib/try-change.mjs, scripts/lib/try-live.mjs) and the website's copy (scripts/live-copy.mjs): the picture
// comparison, the stated area, the report page and the live page's stand-ins for Node, with pictures and file lists
// made here. The live page's worker itself runs in scripts/tests/try-live.test.mjs, which loads the addon.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { areaWords, compare, crop, decodePng, encodePng, inArea, marked, MIN_CROP, padBox, reportPage } from "./lib/try-change.mjs";
import { LIVE_SCRIPTS, livePage, standIn } from "./lib/try-live.mjs";
import { liveInfo } from "./live-copy.mjs";
import pathShim from "./lib/try-live/path.mjs";

// A w x h picture of one colour, as decodePng gives it.
function picture(w, h, rgba = [10, 20, 30, 255]) {
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < px.length; i += 4) px.set(rgba, i);
  return { w, h, px };
}

// Paints one pixel of a picture.
function paint(img, x, y, rgba) {
  img.px.set(rgba, (y * img.w + x) * 4);
  return img;
}

it("a PNG it writes reads back pixel for pixel", () => {
  const img = paint(paint(picture(5, 3), 4, 2, [255, 0, 0, 128]), 0, 0, [1, 2, 3, 4]);
  const back = decodePng(encodePng(img));
  expect([back.w, back.h]).toEqual([5, 3]);
  expect(Array.from(back.px)).toEqual(Array.from(img.px));
});

it("only an 8-bit RGB or RGBA PNG is read; anything else says so", () => {
  expect(() => decodePng(Buffer.from("not a png at all"))).toThrow("not a PNG");
  const grey = encodePng(picture(1, 1));
  grey[8 + 8 + 9] = 0;
  expect(() => decodePng(grey)).toThrow("only 8-bit RGB or RGBA");
});

it("two pictures that differ by a few steps match; a pixel past the tolerance is changed, and boxed", () => {
  const before = picture(10, 8);
  const after = paint(paint(picture(10, 8, [14, 24, 34, 255]), 2, 3, [200, 20, 30, 255]), 6, 5, [10, 20, 90, 255]);
  const diff = compare(before, after);
  expect(diff.changed).toBe(2);
  expect(diff.box).toEqual({ x: 2, y: 3, w: 5, h: 3 });
  expect(compare(before, picture(10, 8, [16, 26, 36, 255])).box, "within the tolerance").toBeNull();
});

it("pictures of two sizes differ everywhere", () => {
  const diff = compare(picture(4, 4), picture(5, 4));
  expect(diff).toMatchObject({ changed: 20, total: 20, box: { x: 0, y: 0, w: 5, h: 4 } });
});

it("a crop shows at least MIN_CROP around the change and stays inside the picture", () => {
  expect(padBox({ x: 900, y: 500, w: 20, h: 10 }, 48, 1920, 1080)).toEqual({ x: 590, y: 325, w: MIN_CROP.w, h: MIN_CROP.h });
  expect(padBox({ x: 0, y: 1070, w: 10, h: 10 }, 48, 1920, 1080)).toEqual({ x: 0, y: 720, w: 640, h: 360 });
  expect(padBox({ x: 0, y: 0, w: 1900, h: 1000 }, 48, 1920, 1080)).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
});

it("crop cuts the box out; marked shows the change in magenta and the rest in dim grey", () => {
  const img = paint(picture(4, 4, [100, 100, 100, 255]), 2, 1, [9, 9, 9, 255]);
  expect(Array.from(crop(img, { x: 2, y: 1, w: 1, h: 1 }).px)).toEqual([9, 9, 9, 255]);
  const mask = new Uint8Array(16);
  mask[6] = 1;
  const out = marked(img, mask);
  expect(Array.from(out.px.subarray(24, 28))).toEqual([255, 0, 200, 255]);
  expect(Array.from(out.px.subarray(0, 4))).toEqual([35, 35, 35, 255]);
});

it("the stated area comes from the Modules files a change touches, without words every area shares", () => {
  expect(areaWords(["Modules/BagPouches.lua", "Modules/AuctionHelper.lua", "Core/Theme.lua", "scripts/x.mjs", "Modules/Bags.lua"])).toEqual(["bag", "pouches", "auction", "bags"]);
  expect(areaWords(["Core/OptionsWindow.lua", "docs/features/bags.md"])).toEqual([]);
});

it("a scene is in the area when its name or caption holds one of the words", () => {
  const scene = { name: "vanguard-auction-selling", caption: "The auction house's Posting tab" };
  expect(inArea(scene, ["auction"])).toBe(true);
  expect(inArea(scene, ["posting"])).toBe(true);
  expect(inArea(scene, ["raid", "bags"])).toBe(false);
});

// A report with one changed scene inside the area, one outside it and one new.
const REPORT = {
  title: "Try the change: work/x", base: "abc1234", head: "def5678", area: ["bags"], total: 5, gone: ["vanguard-old"], same: ["vanguard-default"],
  scenes: [
    { name: "vanguard-bags", caption: "Bags <open>", outside: false, changed: 20736, total: 2073600, before: "pictures/b-before.png", after: "pictures/b-after.png", marked: "pictures/b-changed.png" },
    { name: "vanguard-options", caption: "Options", outside: true, changed: 2073600, total: 2073600, before: "p/o-before.png", after: "p/o-after.png", marked: "p/o-changed.png" },
    { name: "vanguard-new", caption: "New", outside: false, after: "pictures/n-after.png" },
  ],
};

it("the report names the base and branch, opens the live page on the first changed scene and lists each scene", () => {
  const html = reportPage(REPORT);
  expect(html).toContain("3 of 5 preview scenes changed between the base, abc1234, and this branch at def5678.");
  expect(html).toContain('href="live.html#vanguard-bags"');
  expect(html).toContain("1% of the picture changed.");
  expect(html).toContain("100% of the picture changed.");
  expect(html).toContain("This scene is new.");
  expect(html).toContain("Bags &lt;open&gt;");
  expect(html).toContain("Gone from this branch: vanguard-old.");
  expect(html).toContain("1 scene did not change");
  expect(html).toMatch(/<title>Try the change: work\/x<\/title><meta name="claude:search"/);
});

it("a scene outside the stated area gets its own line at the top; with no area stated, none does", () => {
  expect(reportPage(REPORT)).toContain('<li class="warn"><a href="#vanguard-options">vanguard-options</a> changed outside the stated area.</li>');
  const unstated = reportPage({ ...REPORT, area: [] });
  expect(unstated).toContain("No area was stated");
  expect(unstated).not.toContain("changed outside the stated area");
});

it("the live page's bundle swaps Node's modules and fengari for the stand-ins, and leaves the rest alone", () => {
  expect(standIn("node:fs")).toMatch(/try-live\/fs\.mjs$/);
  expect(standIn("fengari/src/lvm.js")).toMatch(/try-live\/fengari\.mjs$/);
  expect(standIn("./lua-secret-ops.mjs")).toMatch(/try-live\/secret-ops\.mjs$/);
  expect(standIn("./lua-wasm.mjs")).toBeNull();
});

it("the live page lists the changed scenes for its picker and loads its scripts after the stage", () => {
  const html = livePage(["vanguard-bags"]);
  expect(html).toContain('window.VG_TRY = {"changed":["vanguard-bags"],"worker":"live/worker.js"}');
  expect(html.indexOf('id="stage"')).toBeLessThan(html.indexOf('<script type="module" src="live/page.js">'));
  expect(html).toContain('<meta name="viewport"');
});

it("the worker's path stand-in answers as Node's POSIX path does", () => {
  expect(pathShim.resolve("/vg/scripts/lib", "../..")).toBe("/vg");
  expect(pathShim.join("/vg", "Modules/./A.lua")).toBe("/vg/Modules/A.lua");
  expect(pathShim.dirname("/vg/scripts/lib/x.mjs")).toBe("/vg/scripts/lib");
  expect(pathShim.basename("/vg/Media/Fonts/A.ttf", ".ttf")).toBe("A");
  expect(pathShim.extname("a/b.lua")).toBe(".lua");
  expect(pathShim.relative("/vg/scripts", "/vg/Modules/A.lua")).toBe("../Modules/A.lua");
});

it("the website's copy keeps its scripts beside the page and tells the page where the worker is", () => {
  const html = livePage([], "");
  expect(html).toContain('<script src="media.js"></script>');
  expect(html).toContain('<script type="module" src="page.js"></script>');
  expect(html).toContain('"worker":"worker.js"');
  expect(livePage(["vanguard-bags"])).toContain('"worker":"live/worker.js"');
});

it("the website's copy lists the addon's version, every scene and each file's size for the site", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "live-copy-"));
  for (const f of ["index.html", ...LIVE_SCRIPTS]) fs.writeFileSync(path.join(dir, f), "1234");
  const info = liveInfo(dir, "9.9.9");
  expect(info.version).toBe("9.9.9");
  expect(info.scenes.find((s) => s.name === "vanguard-options").caption).toContain("Options window");
  expect(info.files).toEqual(Object.fromEntries(["index.html", ...LIVE_SCRIPTS].map((f) => [f, 4])));
});
