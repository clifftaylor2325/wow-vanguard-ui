// Checks Vanguard's media: generated art matches its sources, the fonts
// have tabular digits and the scripts the addon promises, the font license
// ships next to them, and every Media file the Lua names exists.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { orphanMedia, staleMedia, unlistedMedia } from "./build-media.mjs";
import { advanceEms, fontFacts } from "./lib/truetype.mjs";
import { crest, crestNames } from "./lib/media-crests.mjs";
import { FIXED_MEDIA, ICONS, ICON_SIZES, MEDIA, POINT_DEPTHS, SILHOUETTES, SIZED_ICONS } from "./lib/media-sources.mjs";
import { SURFACES, SURFACE_MAX_ALPHA } from "./lib/media-surfaces.mjs";
import { SCENES, readPng, scene } from "./lib/media-scenes.mjs";
import { paintedArt } from "./lib/media-painted.mjs";
import { TONES, image, fill, png } from "./lib/media-art.mjs";
import { tonedBracket } from "./fixtures/toned-bracket.mjs";
import { ORNAMENT_CORNERS, ORNAMENT_ROUND, ORNAMENT_RULES } from "./lib/media-ornament.mjs";
import os from "node:os";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Path of one bundled Fira Sans Condensed file.
function fontPath(weight) {
  return path.join(root, `Media/Fonts/FiraSansCondensed-${weight}.ttf`);
}

// Digits 0-9 of one weight share a single advance width.
function expectDigits(weight) {
  const facts = fontFacts(fontPath(weight));
  const msg = `${weight}: digits 0-9 must share one width (got ${facts.digits})`;
  expect(new Set(facts.digits).size, msg).toBe(1);
}

// Sample letters of one weight (Latin, Greek, Cyrillic, euro) have glyphs.
function expectGlyphs(weight) {
  const facts = fontFacts(fontPath(weight));
  const msg = `${weight}: missing Latin, Greek, Cyrillic or euro glyphs (${facts.letters})`;
  expect(facts.letters.every((g) => g > 0), msg).toBe(true);
}

// Every generated file is committed and current.
function artIsCurrent() {
  const stale = staleMedia();
  const msg = `generated art out of date: ${stale.map((s) => s.file).join(", ")} (run node scripts/build-media.mjs)`;
  expect(stale.length, msg).toBe(0);
}

// No committed image is left over from a source that was removed.
function noOrphanArt() {
  expect(orphanMedia(), "images no source makes (run node scripts/build-media.mjs to delete them)").toEqual([]);
}

// No file under Media/ ships unlisted: every one is a generated image or named in FIXED_MEDIA, which names only files that exist.
function noUnlistedMedia() {
  expect(unlistedMedia(), "files in Media/ no source makes and FIXED_MEDIA does not name (scripts/lib/media-sources.mjs)").toEqual([]);
  expect(FIXED_MEDIA.filter((f) => !fs.existsSync(path.join(root, f))), "FIXED_MEDIA names files that are gone").toEqual([]);
}

// A stray file of any name or depth is seen, whatever its extension, and a stray image is an orphan to delete (in a scratch folder).
function strayFilesAreSeen() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-media-"));
  try {
    fs.mkdirSync(path.join(dir, "Textures", "deep"), { recursive: true });
    fs.mkdirSync(path.join(dir, "Fonts"));
    for (const rel of ["stray.txt", "Fonts/stray.ttf", "Textures/deep/stray.tga", ".DS_Store", "Fonts/OFL.txt"]) fs.writeFileSync(path.join(dir, rel), "x");
    expect(unlistedMedia(dir).sort()).toEqual(["Media/Fonts/stray.ttf", "Media/stray.txt"]);
    expect(orphanMedia(dir)).toEqual(["Media/Textures/deep/stray.tga"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Medium digits 0-9 share one width.
function mediumDigits() {
  expectDigits("Medium");
}

// Medium has Latin, Greek, Cyrillic and euro glyphs.
function mediumGlyphs() {
  expectGlyphs("Medium");
}

// SemiBold digits 0-9 share one width.
function semiBoldDigits() {
  expectDigits("SemiBold");
}

// SemiBold has Latin, Greek, Cyrillic and euro glyphs.
function semiBoldGlyphs() {
  expectGlyphs("SemiBold");
}

// The SIL Open Font License ships beside the fonts.
function oflLicense() {
  const text = fs.readFileSync(path.join(root, "Media/Fonts/OFL.txt"), "utf8");
  expect(text, "Media/Fonts/OFL.txt must hold the font license").toMatch(/SIL Open Font License/);
}

// The Media/Textures a control's art() or pillParts() call names (Core/Controls.lua: the switch and slider parts).
function controlArt(src) {
  return [...src.matchAll(/\b(?:art|pillParts)\([\w.]+, "\w+", "(\w+)"/g)].map((m) => `Media/Textures/${m[1]}.tga`);
}

// The capsule textures a source names (T.CapsuleArt's third argument, the edge option).
function capsuleArt(src) {
  return [...src.matchAll(/\b(?:CapsuleArt\([^,]+, [^,]+, |edge = |opts\.edge or )"(\w*(?:Pill|Line))"/g)].map((m) => `Media/Textures/${m[1]}.tga`);
}

// Media files one Lua or TOC source names, as repo paths: T.Texture/T.Icon calls, capsule art (T.CapsuleArt and the edge option), control art, an options
// page's icon or a minimap slot's, Media paths, fonts and crests.
function mediaIn(src) {
  const files = [...controlArt(src), ...capsuleArt(src)];
  for (const m of src.matchAll(/T\.(Texture|Icon)\("(\w+)"\)/g)) files.push(`Media/${m[1] === "Icon" ? "Icons" : "Textures"}/${m[2]}.tga`);
  for (const m of src.matchAll(/T\.Icon\(\w+ and "(\w+)" or "(\w+)"\)/g)) files.push(`Media/Icons/${m[1]}.tga`, `Media/Icons/${m[2]}.tga`);
  for (const m of src.matchAll(/\b(?:icon|IconTexture|WindowControl)\(\w+, "(\w+)"/g)) files.push(`Media/Icons/${m[1]}.tga`);
  for (const m of src.matchAll(/\b(?:icon|slot) = "(\w+)"/g)) files.push(`Media/Icons/${m[1]}.tga`);
  for (const m of src.matchAll(/MicroButton = "(\w+)"/g)) files.push(`Media/Icons/${m[1]}.tga`);
  for (const m of src.matchAll(/Media\\+(Textures|Icons)\\+(\w+)/g)) files.push(`Media/${m[1]}/${m[2]}.tga`);
  for (const m of src.matchAll(/Fonts\\+([\w-]+\.ttf)/g)) files.push(`Media/Fonts/${m[1]}`);
  for (const m of src.matchAll(/"((?:lorc|delapouite|sbed|afk|banner)-[\w-]+)"/g)) files.push(`Media/Art/${m[1]}.tga`);
  return files;
}

// Media files named in the addon's Lua and TOC, as repo paths.
function namedMedia() {
  const lua = ["Vanguard.toc", ...fs.readdirSync(path.join(root, "Core")).map((f) => `Core/${f}`), ...fs.readdirSync(path.join(root, "Modules")).map((f) => `Modules/${f}`)];
  return [...new Set(lua.flatMap((f) => mediaIn(fs.readFileSync(path.join(root, f), "utf8"))))];
}

// The scan finds at least one Media path.
function scanFindsMedia() {
  expect(namedMedia().length, "found no Media paths in the addon (the scan is broken)").toBeGreaterThan(0);
}

// Media images the addon builds a name for at run time, so the scan can't see them: the shadow and glow
// rings (ring(frame, { texture = ... })), the rounded-corner arcs and discs and the shield's cut lines
// and fills (T.CORNER_ART, by corner look) and
// the window controls' glyphs (Modules/Windows.lua maxMinButton), the dispel badge letters
// (Core/Auras.lua A.DISPEL_GLYPHS), the warn state's glyph (Core/Theme.lua T.STATE_GLYPHS) and the
// quest marks for the quest dialog and quest log lines (F17; QuestBang, QuestQuery, Modules/QuestDialogParts.lua QP.ICONS).
// The sized copies of the line and menu icons (#232), named by T.Icon(name, size) in the Lua.
const SIZED_NAMES = SIZED_ICONS.flatMap((n) => ICON_SIZES.map((s) => `Media/Icons/${n}${s}.tga`));
// The window-corner brackets (A1): four corners at the 1 x and 2 x bakes, picked by T.PixelsPerUnit() in Core/Theme.lua.
const ORNAMENT_NAMES = [32, 64].flatMap((size) => ["TL", "TR", "BL", "BR"].map((key) => `Media/Textures/OrnamentCorner${size}${key}.tga`));
// The rule motif (A2) and the ornate ring (A3), each at two bakes, and the plain ring the ornate one replaces while ornaments are on (all picked by name in the Lua).
const RULE_RING_NAMES = [...Object.keys(ORNAMENT_RULES), ...Object.keys(ORNAMENT_ROUND), "RoundRing"].map((n) => `Media/Textures/${n}.tga`);
// The shield points (Core/HudLook.lua): the line at each baked depth, picked by T.PointLine, and the fill and masks.
const POINT_NAMES = [...POINT_DEPTHS.map((d) => `Media/Textures/PointLine${d}.tga`), ...["PointFill", "PointMask", "PointMaskTR", "PointMaskBL", "PointMaskBR"].map((n) => `Media/Textures/${n}.tga`)];
const BUILT_NAMES = ["Media/Textures/Shadow.tga", "Media/Textures/Glow.tga", "Media/Textures/CornerLine.tga", "Media/Textures/CornerLine6.tga", "Media/Textures/CornerLine8.tga", ...[10, 12, 14, 16].map((n) => `Media/Textures/CornerLine${n}.tga`), "Media/Textures/CornerFill.tga", "Media/Textures/CornerWedge.tga", "Media/Textures/CornerCutLine.tga", "Media/Textures/CornerCutFill.tga", "Media/Textures/CornerCutMask.tga", "Media/Textures/CornerCutMaskTR.tga", "Media/Textures/CornerCutMaskBL.tga", "Media/Textures/CornerCutMaskBR.tga", "Media/Textures/CornerRoundMask.tga", "Media/Textures/CornerRoundMaskTR.tga", "Media/Textures/CornerRoundMaskBL.tga", "Media/Textures/CornerRoundMaskBR.tga", "Media/Textures/IconRoundMask.tga", "Media/Textures/MeterCapLeft.tga", "Media/Textures/MeterCapRight.tga", "Media/Icons/Maximize.tga", "Media/Icons/Minimize.tga",
  ...["Magic", "Curse", "Disease", "Poison"].map((t) => `Media/Icons/Dispel${t}.tga`), "Media/Icons/Warn.tga", "Media/Icons/QuestBang.tga", "Media/Icons/QuestQuery.tga", "Media/Icons/Pin.tga"];

// The images in Media/ (not the fonts and license texts), as repo paths.
function mediaImages() {
  const dirs = ["Art", "Icons", "Textures"];
  return dirs.flatMap((d) => fs.readdirSync(path.join(root, "Media", d)).filter((f) => f.endsWith(".tga")).map((f) => `Media/${d}/${f}`));
}

// Every image in Media/ is named by the addon (or built by name), so none ships unused.
function noUnusedMedia() {
  const used = new Set([...namedMedia(), ...BUILT_NAMES, ...ORNAMENT_NAMES, ...RULE_RING_NAMES, ...SIZED_NAMES, ...POINT_NAMES]);
  expect(mediaImages().filter((f) => !used.has(f)), "Media images the addon never uses (remove them in scripts/lib/media-sources.mjs)").toEqual([]);
}

// One named Media file is on disk.
function fileExists(file) {
  expect(fs.existsSync(path.join(root, file)), `${file} is used by the addon but missing`).toBe(true);
}

// Every crest source rasterizes to a white glyph on transparency (its black square dropped).
function crestsRasterize() {
  for (const name of crestNames()) {
    const img = crest(name);
    let covered = 0;
    for (let i = 3; i < img.px.length; i += 4) covered += img.px[i] > 0.5 ? 1 : 0;
    const share = covered / (img.w * img.h);
    expect([img.w, img.h, img.px[3], img.px[0], share > 0.1 && share < 0.7], `${name}: 64x64, clear corner, white, a glyph not a square`).toEqual([64, 64, 0, 1, true]);
  }
}

// Every crest source is credited, with its author, in art/CREDITS.md.
function crestsCredited() {
  const credits = fs.readFileSync(path.join(root, "art/CREDITS.md"), "utf8");
  for (const name of crestNames()) expect(credits, `${name}.svg needs a credit line`).toContain(`\`${name}.svg\``);
}

// Every silhouette names an SVG that is on disk under art/game-icons.
function silhouetteSourcesExist() {
  const names = crestNames();
  for (const [icon, svg] of Object.entries(SILHOUETTES)) expect(names, `${icon}: art/game-icons/${svg}.svg is missing`).toContain(svg);
}

// A silhouette's alpha at 16 px: the share of its pixels over half covered, and the most alpha on its outer ring.
function silhouetteFacts(name) {
  const a = at16(name);
  const ring = a.filter((_, i) => i < 16 || i >= 240 || i % 16 === 0 || i % 16 === 15);
  return { share: a.filter((v) => v > 0.5).length / 256, ring: Math.max(...ring) };
}

// Every silhouette is a 32 px white image, clear at the corner, with a clear unit of air at 16 px
// around a glyph that covers between a tenth and half of it (an empty or mis-sized SVG fails).
function silhouettesReadable() {
  for (const name of Object.keys(SILHOUETTES)) {
    const img = ICONS[name]();
    const { share, ring } = silhouetteFacts(name);
    expect([img.w, img.h, img.px[0], img.px[3], ring, share > 0.1 && share < 0.5], `${name}: 32x32, white, clear corner, clear ring, a glyph (${share})`).toEqual([32, 32, 1, 0, 0, true]);
  }
}

// Every silhouette's SVG is credited in the CREDITS.txt that ships beside the icons, under its license.
function iconsCredited() {
  const credits = fs.readFileSync(path.join(root, "Media/Icons/CREDITS.txt"), "utf8");
  expect(credits, "Media/Icons/CREDITS.txt must name the license").toMatch(/Creative Commons Attribution 3\.0/);
  for (const [icon, svg] of Object.entries(SILHOUETTES)) expect(credits, `${icon}.tga (${svg}) needs a credit line`).toMatch(new RegExp(`^${icon}\\.tga .*\\(${svg}\\)`, "m"));
}

// Line icons made only of level and upright strokes: at 16 px every pixel
// they touch must be fully covered, none half (P4.2).
const SQUARE_ICONS = ["Spellbook", "Professions", "Quests", "Collections", "QuestBang", "Copy"];

// An icon's alpha at 16 px: the 32 px image averaged over 2 x 2 blocks, as the GPU draws it at half size.
function at16(name) {
  const img = ICONS[name]();
  return Array.from({ length: 256 }, (_, i) => {
    const x = (i % 16) * 2;
    const y = Math.floor(i / 16) * 2;
    return [0, 1, 32, 33].reduce((sum, d) => sum + img.px[(y * 32 + x + d) * 4 + 3], 0) / 4;
  });
}

// Icons that are all straight strokes have no half-covered pixels at 16 px.
function squareIconsCrisp() {
  const soft = SQUARE_ICONS.map((name) => [name, at16(name).filter((a) => a > 0.02 && a < 0.98).length]);
  expect(soft.filter(([, n]) => n > 0)).toEqual([]);
}

// A straight stroke is two pixels wide at 16 px: the Quests icon's upright stroke is columns 7 and 8.
function strokeIsTwoPixels() {
  const a = at16("Quests");
  expect([6, 7, 8, 9].map((col) => Math.round(a[4 * 16 + col] * 100) / 100)).toEqual([0, 1, 1, 0]);
}

// A 16 px row's alpha, rounded to two places, for the columns given.
function rowAt16(a, row, cols) {
  return cols.map((col) => Math.round(a[row * 16 + col] * 100) / 100);
}

// The quest marks (F17) at 16 px: the bang's stem is columns 7 and 8 from row 1 down to row 9, two
// clear rows sit above its dot (rows 12 and 13), and the query's hook is round (soft pixels on its
// curve, a clear hole inside it) with its stem and dot on the same columns and rows as the bang's.
function questMarksDrawn() {
  const bang = at16("QuestBang"), query = at16("QuestQuery");
  expect([1, 9, 12, 13].map((row) => rowAt16(bang, row, [6, 7, 8, 9]))).toEqual([[0, 1, 1, 0], [0, 1, 1, 0], [0, 1, 1, 0], [0, 1, 1, 0]]);
  expect([10, 11].map((row) => rowAt16(bang, row, [7, 8]))).toEqual([[0, 0], [0, 0]]);
  expect(query.filter((v) => v > 0.02 && v < 0.98).length, "the query's hook has curved edges").toBeGreaterThan(8);
  expect([rowAt16(query, 4, [7, 8]), rowAt16(query, 9, [6, 7, 8, 9]), rowAt16(query, 13, [6, 7, 8, 9])]).toEqual([[0, 0], [0, 1, 1, 0], [0, 1, 1, 0]]);
}

// Generated files that are not tinted white shapes: the pre-colored addons-list icon, the black
// shadow (one color throughout), the two opaque grayscale bars and the scenes. Drawn art in toned
// grey (leonardo-art-plan §3.7 step 8) is listed here as "toned".
const NOT_TINTED = {
  ...Object.fromEntries(Object.keys({ ...ORNAMENT_CORNERS, ...ORNAMENT_RULES, ...ORNAMENT_ROUND }).map((n) => [`Textures/${n}.tga`, "toned"])),
  "Textures/Icon.tga": "colored", "Art/banner-crest.tga": "colored", "Textures/Shadow.tga": "one color", "Textures/CornerWedge.tga": "one color", "Textures/Bar.tga": "opaque", "Textures/BarSoft.tga": "opaque",
  ...Object.fromEntries([...SCENES, ...Object.keys(paintedArt())].map((n) => [`Art/${n}.tga`, "opaque"])),
};

// How many pixels of an image fail a test on (r, g, b, a).
function countPixels(img, bad) {
  let n = 0;
  for (let i = 0; i < img.px.length; i += 4) if (bad(img.px[i], img.px[i + 1], img.px[i + 2], img.px[i + 3])) n++;
  return n;
}

// Whether n is a power of two.
const pow2 = (n) => n > 0 && (n & (n - 1)) === 0;

// The alphas of the up to eight pixels around (x, y).
function neighbourAlphas(img, x, y) {
  const out = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if ((dx || dy) && nx >= 0 && ny >= 0 && nx < img.w && ny < img.h) out.push(img.px[(ny * img.w + nx) * 4 + 3]);
  }
  return out;
}

// Whether a partly covered pixel is the one anti-aliased texel of an edge: it has a clear and a solid neighbour.
function edgeTexel(img, x, y) {
  const around = neighbourAlphas(img, x, y);
  return around.includes(0) && around.includes(1);
}

// What breaks the toned kind's rules in one image (§3.7 step 8, §4.2): a size that is not a power of
// two, any alpha on the outer ring, a clear pixel not the outline grey (edge bleed: a filtered edge
// blends toward the dark outline, never a light fringe), or a soft pixel that is not an edge texel.
function tonedFaults(img, outline = TONES.outline) {
  const faults = [pow2(img.w) && pow2(img.h) ? null : "size", edgePixels(img) ? "border" : null];
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const i = (y * img.w + x) * 4, a = img.px[i + 3];
    if (a === 0 && [0, 1, 2].some((c) => img.px[i + c] !== outline)) faults.push(`bleed ${x},${y}`);
    if (a > 0 && a < 1 && !edgeTexel(img, x, y)) faults.push(`soft ${x},${y}`);
  }
  return faults.filter(Boolean);
}

// Kind -> how many pixels break its rule. Tinted glyphs (no kind) are white in every pixel, clear ones
// included, so filtering never pulls a dark fringe into a tinted edge (#228); the shadow is one colour
// throughout, the bars and scenes are opaque, and toned art follows tonedFaults.
const KIND_FAULTS = {
  // Pre-coloured: anything goes.
  colored: () => 0,
  // Opaque: no pixel lets the world through.
  opaque: (img) => countPixels(img, (r, g, b, a) => a < 1),
  // One colour: every pixel the first pixel's colour.
  "one color": (img) => countPixels(img, (r, g, b) => r !== img.px[0] || g !== img.px[1] || b !== img.px[2]),
  // Toned: the toned rules.
  toned: (img) => tonedFaults(img).length,
  // Tinted glyphs: white in every pixel.
  white: (img) => countPixels(img, (r, g, b) => r < 1 || g < 1 || b < 1),
};

// Every generated image keeps its kind's rule under its clear pixels.
function clearPixelsWhite() {
  const out = Object.entries(MEDIA).map(([file, make]) => [file, KIND_FAULTS[NOT_TINTED[file] || "white"](make())]);
  expect(out.filter(([, n]) => n > 0)).toEqual([]);
}

// The toned fixture bracket keeps the toned rules at its 1 x and 2 x bakes, and its clear pixels are the outline grey, not white.
function tonedFixturePasses() {
  expect([16, 32].map((size) => tonedFaults(tonedBracket(size)))).toEqual([[], []]);
  expect(Array.from(tonedBracket(16).px.slice(0, 4)), "a clear corner pixel").toEqual([TONES.outline, TONES.outline, TONES.outline, 0]);
}

// Each toned rule catches its fault: a white clear pixel, a soft pixel inside a bar, alpha on the border, a size that is not a power of two.
function tonedFaultsCaught() {
  // The faults of the 16 px bracket after one edit.
  const broken = (edit) => tonedFaults(edit(tonedBracket(16)));
  expect(broken((img) => (img.px.set([1, 1, 1], 0), img))).toEqual(["bleed 0,0"]);
  expect(broken((img) => (img.px[(3 * 16 + 3) * 4 + 3] = 0.5, img))).toEqual(["soft 3,3"]);
  expect(broken((img) => (img.px[(0 * 16 + 8) * 4 + 3] = 1, img))).toContain("border");
  expect(tonedFaults(fill(image(12, 16), () => [TONES.outline, TONES.outline, TONES.outline, 0]))).toEqual(["size"]);
}

// Every MEDIA maker is memoised: asking twice gives the same image, drawn or decoded once.
function makersMemoised() {
  expect(MEDIA["Textures/Icon.tga"]()).toBe(MEDIA["Textures/Icon.tga"]());
}

// Every panel texture is faint (its written alpha bytes at most SURFACE_MAX_ALPHA, 12/255, so text stays readable
// on it) but not empty.
function surfacesFaint() {
  const out = Object.entries(SURFACES).map(([name, make]) => {
    const img = make();
    let max = 0;
    for (let i = 3; i < img.px.length; i += 4) max = Math.max(max, Math.round(img.px[i] * 255));
    return [name, max <= Math.round(SURFACE_MAX_ALPHA * 255) && max >= 5];
  });
  expect(out).toEqual(Object.keys(SURFACES).map((name) => [name, true]));
}

// The addons-list icon is the crest, pre-coloured (the painted shield, scripts/lib/media-painted.mjs): hundreds of solid
// brass pixels (the rim and the V), a navy field around the V, and clear air beside the shield.
function iconIsCrest() {
  const img = MEDIA["Textures/Icon.tga"]();
  const brass = countPixels(img, (r, g, b, a) => a > 0.99 && r > 0.5 && r > b + 0.2 && g > b);
  const navy = countPixels(img, (r, g, b, a) => a > 0.99 && b > r + 0.08 && b < 0.6);
  const clear = countPixels(img, (r, g, b, a) => a === 0);
  expect({ brass: brass > 250, navy: navy > 400, clear: clear > 1500 }).toEqual({ brass: true, navy: true, clear: true });
}

// Pixels with any alpha along an image's outer ring.
function edgePixels(img) {
  let n = 0;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if ((x === 0 || y === 0 || x === img.w - 1 || y === img.h - 1) && img.px[(y * img.w + x) * 4 + 3] > 0) n++;
  return n;
}

// Icons and the stand-alone shapes (diamond, classification diamond, crest, the knob and its shade and outline) keep a clear pixel
// inside their canvas edge, so clamped sampling never smears an edge (#228). Tiled and stretched textures are exempt.
function shapesPadded() {
  const shapes = Object.keys(MEDIA).filter((f) => f.startsWith("Icons/") || /^Textures\/(Diamond|LogoLeft|Icon|Knob|KnobLine|KnobShade)\.tga$/.test(f));
  expect(shapes.map((f) => [f, edgePixels(MEDIA[f]())]).filter(([, n]) => n > 0)).toEqual([]);
}

// The text-fit harness measures the arrow, the dashes and the curly quotes at the font's own widths, not wow-text.lua's
// 0.6 em guess for a glyph it has no advance for (H46-36-202): Medium's hmtx gives these.
function punctuationMeasured() {
  const ems = advanceEms(fontPath("Medium"));
  const widths = [0x2192, 0x2014, 0x2013, 0x2019, 0x201c, 0x2026, 0x2212].map((code) => Math.round((ems[code] ?? 0) * 1000) / 1000);
  expect(widths, "→ — – ’ “ … − (0 is a glyph left unmeasured)").toEqual([0.9, 0.722, 0.475, 0.222, 0.415, 0.682, 0.462]);
}

describe(
  "media",
  // Generated art, then digits, glyphs and the license for each weight.
  () => {
    it("committed art is current", artIsCurrent);
    it("Medium: digits 0-9 must share one width", mediumDigits);
    it("Medium: Latin, Greek, Cyrillic and euro glyphs", mediumGlyphs);
    it("SemiBold: digits 0-9 must share one width", semiBoldDigits);
    it("SemiBold: Latin, Greek, Cyrillic and euro glyphs", semiBoldGlyphs);
    it("Media/Fonts/OFL.txt must hold the font license", oflLicense);
    it("Medium: the arrow, dashes, curly quotes and minus are measured at their own widths", punctuationMeasured);
    it("game-icons sources rasterize from their SVGs", crestsRasterize);
    it("game-icons sources are credited", crestsCredited);
  },
);

// The pill outlines land on one screen pixel at the heights capsules are drawn at (18 a switch, 14 the error badge, 12 a thumb):
// a ring of r texels on the 32-texel canvas is r * height / 32 pixels.
function capsuleOutlinesOnePixel() {
  // The outline's thickness in texels: the alpha down the middle column, half of it (top and bottom).
  const ring = (img) => {
    let sum = 0;
    for (let y = 0; y < img.h; y++) sum += img.px[(y * img.w + 32) * 4 + 3];
    return sum / 2;
  };
  const px = ring(MEDIA["Textures/PillLine.tga"]());
  for (const h of [18, 14, 12]) expect(Math.abs((px * h) / 32 - 1) <= 0.3, `PillLine at ${h}: ${((px * h) / 32).toFixed(2)} px`).toBe(true);
}

describe(
  "media icons",
  // How icons and tinted shapes sit on the pixel grid and under their clear pixels.
  () => {
    it("icons of straight strokes are crisp at 16 px", squareIconsCrisp);
    it("icon strokes are two pixels wide at 16 px", strokeIsTwoPixels);
    it("the quest marks (F17) are a crisp bang and a round query", questMarksDrawn);
    it("tinted art is white under its clear pixels", clearPixelsWhite);
    it("icons and shapes keep a clear pixel inside their edge", shapesPadded);
    it("the pill outline is about one screen pixel at 18, 14 and 12 high", capsuleOutlinesOnePixel);
    it("the addons-list icon is the pre-coloured crest", iconIsCrest);
    it("the panel textures are faint", surfacesFaint);
  },
);

// The grey of a corner bracket's texel (x, y) at its 2 x bake, and its alpha.
const cornerTexel = (key, x, y) => {
  const img = ORNAMENT_CORNERS[`OrnamentCorner32${key}`](), i = (y * img.w + x) * 4;
  return [img.px[i], img.px[i + 3]];
};

// Light comes from the top left at every corner: a bar's top edge or left edge is its lit facet (grey 1) and the
// opposite edge its recess line (0.45), so the lit strip is on the inner side of a bar at the far corners.
function bracketsLitFromTopLeft() {
  const lit = TONES.lit, recess = TONES.recess;
  expect([cornerTexel("TL", 4, 20), cornerTexel("TL", 7, 20), cornerTexel("TL", 20, 4), cornerTexel("TL", 20, 7)].map(([g]) => g), "top left: left and top edges lit, inner edges recess").toEqual([lit, recess, lit, recess]);
  expect([cornerTexel("TR", 24, 20), cornerTexel("TR", 27, 20), cornerTexel("TR", 12, 4), cornerTexel("TR", 12, 7)].map(([g]) => g), "top right: the vertical bar's inner (left) edge is lit, its outer edge recess; the top edge is lit").toEqual([lit, recess, lit, recess]);
  expect([cornerTexel("BL", 4, 12), cornerTexel("BL", 7, 12), cornerTexel("BL", 20, 24), cornerTexel("BL", 20, 27)].map(([g]) => g), "bottom left: the horizontal bar's inner (top) edge is lit, its bottom edge recess").toEqual([lit, recess, lit, recess]);
  expect([cornerTexel("BR", 24, 12), cornerTexel("BR", 27, 12), cornerTexel("BR", 12, 24), cornerTexel("BR", 12, 27)].map(([g]) => g), "bottom right: both lit edges are the inner ones").toEqual([lit, recess, lit, recess]);
}

// Each corner's bracket is a mirror of the top left's silhouette (same alpha) with its own light, at both bakes.
function bracketsMirrorTheSilhouette() {
  for (const size of [32, 64]) {
    // A corner's alpha channel.
    const alphas = (key) => Array.from(ORNAMENT_CORNERS[`OrnamentCorner${size}${key}`]().px).filter((_, i) => i % 4 === 3);
    // An alpha channel mirrored across x and/or y.
    const flip = (a, fx, fy) => a.map((_, i) => a[((fy ? size - 1 - Math.floor(i / size) : Math.floor(i / size)) * size) + (fx ? size - 1 - (i % size) : i % size)]);
    const tl = alphas("TL");
    expect([alphas("TR"), alphas("BL"), alphas("BR")], `${size} texels`).toEqual([flip(tl, true, false), flip(tl, false, true), flip(tl, true, true)]);
  }
}

describe(
  "toned art (leonardo-art-plan M0.2)",
  // The drawn kind's rules on the test-only fixture bracket, and the memoised makers.
  () => {
    it("the toned fixture bracket keeps the toned rules (hard alpha, edge bleed to its outline, clear border, power of two)", tonedFixturePasses);
    it("the toned rules each catch their fault", tonedFaultsCaught);
    it("media makers are memoised", makersMemoised);
    it("the window-corner brackets are lit from the top left at every corner (A1)", bracketsLitFromTopLeft);
    it("the four corners share one silhouette at both bakes (A1)", bracketsMirrorTheSilhouette);
  },
);

describe(
  "silhouettes",
  // The options nav's and minimap's game-icons silhouettes: sourced, legible, credited.
  () => {
    it("every silhouette has its SVG", silhouetteSourcesExist);
    it("options nav and minimap silhouettes are 32 px, inset and legible", silhouettesReadable);
    it("the silhouettes are credited beside the icons", iconsCredited);
  },
);

describe(
  "named media",
  // Every Media path the addon names must exist.
  () => {
    it("the addon names at least one Media file", scanFindsMedia);
    it("every image in Media/ is used by the addon", noUnusedMedia);
    it("no image is left over from a removed source", noOrphanArt);
    it("no file under Media/ ships unlisted", noUnlistedMedia);
    it("a stray file at any depth is seen", strayFilesAreSeen);
    for (const file of namedMedia()) it(`${file} exists`, () => fileExists(file));
  },
);

// Core/Theme.lua lists the same icons and sizes the generator draws.
function sizedListsMatch() {
  const theme = fs.readFileSync(path.join(root, "Core/Theme.lua"), "utf8");
  const sizes = theme.match(/T\.ICON_SIZES = \{([^}]*)\}/)[1].split(",").map(Number);
  const names = [...theme.match(/T\.SIZED_ICONS = \{([^}]*)\}/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  expect([sizes, [...names].sort()]).toEqual([ICON_SIZES, [...SIZED_ICONS].sort()]);
}

// A sized icon file's width and height from its TGA header.
function tgaSize(name, size) {
  const buf = fs.readFileSync(path.join(root, `Media/Icons/${name}${size}.tga`));
  return [buf.readUInt16LE(12), buf.readUInt16LE(14)];
}

// Every icon has a file at every size, each the size it says.
function sizedFilesFit() {
  for (const name of SIZED_ICONS) for (const size of ICON_SIZES) expect(tgaSize(name, size), `${name}${size}`).toEqual([size, size]);
}

describe(
  "sized icons (#232)",
  // The Lua's icon list and sizes match the generated files.
  () => {
    it("Core/Theme.lua lists the same icons and sizes the generator draws", sizedListsMatch);
    it("every icon has a file at every size", sizedFilesFit);
  },
);

// Each AFK scene is 1024 x 512, the 2:1 shape the AFK screen crops to the screen (opaque: clearPixelsWhite).
function scenesSized() {
  for (const name of SCENES) expect([scene(name).w, scene(name).h], name).toEqual([1024, 512]);
}

// The PNG reader gives back what the repo's own PNG writer wrote, alpha included.
function pngRoundTrip() {
  const img = fill(image(5, 3), (x, y) => [x / 4, y / 2, 0.2, (x + y) % 2 ? 1 : 0.4]);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vg-png-")), "t.png");
  fs.writeFileSync(file, png(img));
  const back = readPng(file);
  expect([back.w, back.h, [...back.px].map((v) => Math.round(v * 255))]).toEqual([5, 3, [...img.px].map((v) => Math.round(v * 255))]);
}

// Core/Theme.lua's T.AFK_SCENES names exactly the scenes the build writes.
function themeNamesScenes() {
  const theme = fs.readFileSync(path.join(root, "Core/Theme.lua"), "utf8");
  const names = [...theme.match(/T\.AFK_SCENES = \{([^}]*)\}/)[1].matchAll(/"([\w-]+)"/g)].map((m) => m[1]);
  expect(names.sort()).toEqual([...SCENES].sort());
}

describe(
  "AFK scenes",
  // The painted scenes: their size, the PNG reader the build uses, and the theme's list.
  () => {
    it("each scene is 1024 x 512", scenesSized);
    it("the PNG reader reads back what the PNG writer wrote", pngRoundTrip);
    it("Core/Theme.lua names the scenes the build writes", themeNamesScenes);
  },
);
