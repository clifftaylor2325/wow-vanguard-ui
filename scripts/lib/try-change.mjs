// Before and after for a change (scripts/try-change.mjs): reads two preview pictures of a scene, finds the pixels
// that differ, crops both to them with a marked copy, says which changed scenes fall outside the change's stated
// area, and writes the report page that links them and the live page (try-live.mjs). No dependencies but Node's.

import zlib from "node:zlib";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Channels per pixel by PNG colour type (2 RGB, 6 RGBA); other types are not written by a browser screenshot.
const CHANNELS = { 2: 3, 6: 4 };

// The chunks of a PNG as { type, data }.
function chunks(buf) {
  if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  const out = [];
  for (let at = 8; at < buf.length; at += 12 + buf.readUInt32BE(at)) {
    out.push({ type: buf.toString("latin1", at + 4, at + 8), data: buf.subarray(at + 8, at + 8 + buf.readUInt32BE(at)) });
  }
  return out;
}

// The Paeth predictor of PNG filter 4.
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// One scanline's bytes with its filter undone, given the line above (already undone).
function unfilter(filter, line, above, bpp) {
  for (let i = 0; i < line.length; i++) {
    const a = i >= bpp ? line[i - bpp] : 0, b = above[i], c = i >= bpp ? above[i - bpp] : 0;
    const add = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
    if (add === undefined) throw new Error(`PNG filter ${filter} is unknown`);
    line[i] = (line[i] + add) & 255;
  }
}

// An 8-bit RGB or RGBA PNG (not interlaced) as { w, h, px } with px RGBA bytes.
export function decodePng(buf) {
  const parts = chunks(buf);
  const head = parts.find((c) => c.type === "IHDR").data;
  const w = head.readUInt32BE(0), h = head.readUInt32BE(4), channels = CHANNELS[head[9]];
  if (head[8] !== 8 || !channels || head[12] !== 0) throw new Error("only 8-bit RGB or RGBA PNGs, not interlaced, are read");
  const raw = zlib.inflateSync(Buffer.concat(parts.filter((c) => c.type === "IDAT").map((c) => c.data)));
  return { w, h, px: rgbaRows(raw, w, h, channels) };
}

// Copies one pixel of a scanline into RGBA bytes (opaque when the line has no alpha).
function copyPixel(px, to, line, from, channels) {
  px[to] = line[from];
  px[to + 1] = line[from + 1];
  px[to + 2] = line[from + 2];
  px[to + 3] = channels === 4 ? line[from + 3] : 255;
}

// The decoded rows as RGBA bytes.
function rgbaRows(raw, w, h, channels) {
  const px = new Uint8Array(w * h * 4);
  const stride = w * channels;
  let above = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    unfilter(raw[y * (stride + 1)], line, above, channels);
    for (let x = 0; x < w; x++) copyPixel(px, (y * w + x) * 4, line, x * channels, channels);
    above = line;
  }
  return px;
}

// A PNG chunk with its length and checksum.
function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
}

// { w, h, px } (RGBA bytes) as an RGBA PNG.
export function encodePng(img) {
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) raw.set(img.px.subarray(y * img.w * 4, (y + 1) * img.w * 4), y * (img.w * 4 + 1) + 1);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(img.w, 0);
  head.writeUInt32BE(img.h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([SIGNATURE, pngChunk("IHDR", head), pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}

// How far apart two pixels may be on any channel and still count as the same (text edges vary by a few steps).
export const TOLERANCE = 12;

// Whether the pixel at i (a byte offset) differs between two same-sized images.
const differs = (a, b, i) => Math.abs(a[i] - b[i]) > TOLERANCE || Math.abs(a[i + 1] - b[i + 1]) > TOLERANCE || Math.abs(a[i + 2] - b[i + 2]) > TOLERANCE;

// The pixels that differ between two pictures: { changed (count), total, box ({ x, y, w, h }, null when none), mask
// (a byte per pixel, 1 where it differs) }. Pictures of two sizes differ everywhere.
export function compare(before, after) {
  const total = after.w * after.h;
  if (before.w !== after.w || before.h !== after.h) return { changed: total, total, box: { x: 0, y: 0, w: after.w, h: after.h }, mask: new Uint8Array(total).fill(1) };
  const mask = new Uint8Array(total);
  const box = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
  let changed = 0;
  for (let p = 0; p < total; p++) if (differs(before.px, after.px, p * 4)) { mask[p] = 1; changed++; grow(box, p % after.w, Math.floor(p / after.w)); }
  return { changed, total, mask, box: changed ? { x: box.x0, y: box.y0, w: box.x1 - box.x0 + 1, h: box.y1 - box.y0 + 1 } : null };
}

// Stretches a bounding box over a pixel.
function grow(box, x, y) {
  box.x0 = Math.min(box.x0, x);
  box.y0 = Math.min(box.y0, y);
  box.x1 = Math.max(box.x1, x);
  box.y1 = Math.max(box.y1, y);
}

// The smallest crop that still shows where a change sits on the screen.
export const MIN_CROP = { w: 640, h: 360 };

// A box grown by `pad` pixels each way and to at least MIN_CROP around its centre, kept inside a w x h picture.
export function padBox(box, pad, w, h) {
  const bw = Math.min(w, Math.max(box.w + 2 * pad, MIN_CROP.w)), bh = Math.min(h, Math.max(box.h + 2 * pad, MIN_CROP.h));
  const x = Math.round(Math.min(Math.max(0, box.x + box.w / 2 - bw / 2), w - bw));
  const y = Math.round(Math.min(Math.max(0, box.y + box.h / 2 - bh / 2), h - bh));
  return { x, y, w: bw, h: bh };
}

// The part of a picture inside a box, as a new picture.
export function crop(img, box) {
  const px = new Uint8Array(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) px.set(img.px.subarray(((box.y + y) * img.w + box.x) * 4, ((box.y + y) * img.w + box.x + box.w) * 4), y * box.w * 4);
  return { w: box.w, h: box.h, px };
}

// The after picture with what changed in magenta and the rest dimmed to grey, so the change reads at a glance.
export function marked(after, mask) {
  const px = new Uint8Array(after.px.length);
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4, grey = ((after.px[i] + after.px[i + 1] + after.px[i + 2]) / 3) * 0.35;
    px[i] = mask[p] ? 255 : grey;
    px[i + 1] = mask[p] ? 0 : grey;
    px[i + 2] = mask[p] ? 200 : grey;
    px[i + 3] = 255;
  }
  return { w: after.w, h: after.h, px };
}

// Words that would not tell one area from another.
const COMMON = new Set(["core", "module", "modules", "window", "windows", "frame", "frames", "helper", "options", "data", "list", "lua"]);

// The area a change touches, as words from the names of the addon files it changes (Modules/BagPouches.lua gives
// "bag" and "pouches"); Core files and the repo's tooling name no area.
export function areaWords(files) {
  const names = files.filter((f) => /^Modules\/.+\.lua$/.test(f)).map((f) => f.replace(/^Modules\/|\.lua$/g, ""));
  const words = names.flatMap((n) => n.split(/(?=[A-Z][a-z])|[^A-Za-z]+/)).map((w) => w.toLowerCase());
  return [...new Set(words.filter((w) => w.length >= 3 && !COMMON.has(w)))];
}

// Whether a scene is in the area: its name or caption holds one of the words.
export function inArea(scene, words) {
  const text = `${scene.name} ${scene.caption || ""}`.toLowerCase();
  return words.some((w) => text.includes(w.toLowerCase()));
}

// Text for HTML.
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// A share of the picture as a short percentage.
const share = (n, total) => `${(Math.round((n / total) * 1000) / 10).toString()}%`;

// One changed scene's section: its caption, how much changed, the before, after and marked crops, and its live link.
function sceneSection(s) {
  const pictures = s.before
    ? `<figure><img src="${s.before}" alt="Before"><figcaption>Before</figcaption></figure><figure><img src="${s.after}" alt="After"><figcaption>After</figcaption></figure><figure><img src="${s.marked}" alt="What changed, in magenta"><figcaption>What changed</figcaption></figure>`
    : `<figure><img src="${s.after}" alt="After"><figcaption>New scene</figcaption></figure>`;
  const outside = s.outside ? `<p class="warn">Outside the stated area.</p>` : "";
  return `<section id="${esc(s.name)}"><h2>${esc(s.name)}</h2><p>${esc(s.caption)}</p>${outside}<p>${s.before ? `${share(s.changed, s.total)} of the picture changed.` : "This scene is new."} <a href="live.html#${esc(s.name)}">Try this scene live</a></p><div class="pics">${pictures}</div></section>`;
}

const REPORT_CSS = `body{margin:0;background:#11141b;color:#e6e0cf;font:16px/1.5 system-ui,sans-serif}main{max-width:1100px;margin:auto;padding:16px}
a{color:#e8c46a}h1{font-size:1.5rem;margin:.2em 0}h2{font-size:1.1rem;margin:0}section{border-top:1px solid #333a48;padding:16px 0}
.pics{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;flex:1 1 300px;min-width:0}figure img{width:100%;height:auto;border:1px solid #333a48;border-radius:6px;background:#000}
figcaption{font-size:.85rem;color:#a9a294}.warn{color:#ffb4a8;font-weight:600}.note{color:#a9a294;font-size:.9rem}.cta{display:inline-block;margin:8px 0;padding:10px 14px;border-radius:8px;background:#e8c46a;color:#11141b;font-weight:700;text-decoration:none}`;

// The lines for changed scenes outside the stated area (none: a line that says so, or that no area was stated).
function outsideLines(report) {
  if (!report.area.length) return `<p class="note">No area was stated, so no scene is called outside it.</p>`;
  const out = report.scenes.filter((s) => s.outside);
  const list = out.map((s) => `<li class="warn"><a href="#${esc(s.name)}">${esc(s.name)}</a> changed outside the stated area.</li>`).join("");
  return `<p>Stated area: ${esc(report.area.join(", "))}.</p>${out.length ? `<ul>${list}</ul>` : `<p>Every changed scene is in it.</p>`}`;
}

// The page's description for search: what it is and what a reader does in it.
const SEARCH = "Before and after pictures of a change to a game interface addon, scene by scene, with what changed marked in magenta. A reader compares the crops and opens a live page to press the changed interface. A visual diff report, like a screenshot review for a pull request.";

// The report page: what changed, scene by scene, with the live page linked. report: { title, base, head, area,
// scenes (changed, with picture paths), same (names), gone (names), total }.
export function reportPage(report) {
  const first = report.scenes[0]?.name;
  const live = `<a class="cta" href="live.html${first ? `#${esc(first)}` : ""}">Open the live page</a>`;
  const gone = report.gone.length ? `<p>Gone from this branch: ${esc(report.gone.join(", "))}.</p>` : "";
  const same = `<details><summary>${report.same.length === 1 ? "1 scene did" : `${report.same.length} scenes did`} not change</summary><p>${esc(report.same.join(", "))}</p></details>`;
  const head = `<h1>${esc(report.title)}</h1><p>${report.scenes.length} of ${report.total} preview scenes changed between the base, ${esc(report.base)}, and this branch at ${esc(report.head)}.</p>${live}`;
  const note = `<p class="note">Pictures and the live page come from the test client: the addon's own Lua and layout, with a TEST-ONLY world. The map, icons and the game's font are stand-ins. This is not the game.</p>`;
  const body = `${head}${outsideLines(report)}${gone}${report.scenes.map(sceneSection).join("")}${same}${note}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(report.title)}</title><meta name="claude:search" content="${esc(SEARCH)}"><style>${REPORT_CSS}</style></head><body><main>${body}</main></body></html>\n`;
}
