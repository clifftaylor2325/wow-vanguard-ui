// alignment: what Vanguard meant to line up and missed by a pixel or a few, in the TEST-ONLY headless client with the
// addon's real font widths and the English as written (createAddon's fontMetrics; the audit is scripts/lib/wow-align.lua).
// Each case opens one scene (every preview scene, and every page and tab of the options window) and audits what draws:
// two things side by side whose centres miss, two things stacked whose left edges miss, three controls in a column
// whose gaps differ. The game's own windows are laid out only roughly here, so a miss on one is a hint, not proof.
//
// Misses found before this check existed are listed in alignment-baseline.json, by case (decisions in docs/design/
// PLAYER-NEEDS.md, A1). A case fails on one not listed there, and on a listed one that no longer happens, so the list
// only gets shorter: line the two up (a shared edge, a T.SPACE step), then take its line out. VG_ALIGN_WRITE=1 rewrites
// the list from what the cases find; use it only to take out what a change fixed: it refuses a new line under an
// existing key (scripts/lib/textfit-baseline.mjs) and only starts a list under a new key.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, it } from "vitest";
import { SCENES, buildScene } from "../lib/preview-scenes.mjs";
import { mergeWritten } from "../lib/textfit-baseline.mjs";

const BASELINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "alignment-baseline.json");
const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, "utf8")) : {};
const written = {};
const WRITE = { env: "VG_ALIGN_WRITE", what: "alignment", fix: "line the two up" };

// One finding as a baseline line: the window, the rule, the two things and how far they miss (units).
const line = (f) => [f.window, f.rule, f.a, f.b, f.off].join(" | ");

// Checks a case's findings against its baseline lines (or records them, under VG_ALIGN_WRITE).
function expectAligned(name, findings) {
  const found = [...new Set(findings.map(line))].sort();
  if (process.env.VG_ALIGN_WRITE) return void (written[name] = found);
  const known = new Set(baseline[name] ?? []);
  expect(found.filter((l) => !known.has(l)), `${name}: a new near miss (line the two up; see the top of this file)`).toEqual([]);
  expect([...known].filter((l) => !found.includes(l)), `${name}: fixed, so take these out of alignment-baseline.json`).toEqual([]);
}

afterAll(() => {
  if (!process.env.VG_ALIGN_WRITE) return;
  fs.writeFileSync(BASELINE, `${JSON.stringify(mergeWritten(baseline, written, WRITE), null, 2)}\n`);
});

for (const scene of SCENES) {
  it(`alignment: the ${scene.name} preview scene`, () => {
    expectAligned(`scene ${scene.name}`, buildScene(scene, { fontMetrics: true }).align());
  });
}

// The options window's pages and their tabs, each shown in turn, as [case name, findings] pairs.
function optionsCases(addon) {
  const pages = addon.eval("local keys = {} for i, p in ipairs(ns.Options.PAGES) do keys[i] = p.key end return keys");
  return pages.flatMap((key) => {
    addon.eval(`ns.Options.Show(${JSON.stringify(key)})`);
    const cases = [];
    for (let tab = 1; tab === 1 || addon.eval(`return ns.Options.ShowTab(${tab})`); tab++) {
      cases.push([`options ${key} tab ${tab}`, addon.align("Vanguard_Options")]);
    }
    return cases;
  });
}

it("alignment: every page and tab of the options window", () => {
  const addon = buildScene({ name: "options" }, { fontMetrics: true });
  for (const [name, findings] of optionsCases(addon)) expectAligned(name, findings);
});

it("alignment: every case has its key in alignment-baseline.json, so a new case's list is recorded on purpose", () => {
  if (process.env.VG_ALIGN_WRITE) return;
  const addon = buildScene({ name: "options" }, { fontMetrics: true });
  const names = [...SCENES.map((s) => `scene ${s.name}`), ...optionsCases(addon).map(([name]) => name)];
  expect(names.filter((name) => !(name in baseline)), "a case with no key would take any miss it finds as its starting list").toEqual([]);
});

it("alignment: the audit finds a miss it is shown, and none once the two line up", () => {
  const addon = buildScene({ name: "audit" }, { fontMetrics: true });
  // The audit's findings for a probe frame with two stacked bars, the second's left edge at x.
  const findings = (x) => addon.eval(`local f = Vanguard_AlignProbe or CreateFrame("Frame", "Vanguard_AlignProbe", UIParent)
    f:SetSize(300, 200) f:SetPoint("CENTER")
    local a = Vanguard_AlignA or CreateFrame("StatusBar", "Vanguard_AlignA", f) a:SetSize(80, 20) a:SetPoint("TOPLEFT", 10, -10)
    local b = Vanguard_AlignB or CreateFrame("StatusBar", "Vanguard_AlignB", f) b:SetSize(80, 20) b:ClearAllPoints() b:SetPoint("TOPLEFT", ${x}, -34)
    return __wfgAlign(f)`);
  // A Lua list as JS (an empty table comes back as an object).
  const list = (x) => (Array.isArray(x) ? x : []);
  expect(list(findings(12)).map(line), "two stacked bars 2 units apart").toEqual(["Vanguard_AlignProbe | column edge | Vanguard_AlignA | Vanguard_AlignB | -2"]);
  expect(list(findings(10)), "the same two on one edge").toEqual([]);
  expect(list(findings(30)), "an indent past the near-miss band is a choice").toEqual([]);
});
