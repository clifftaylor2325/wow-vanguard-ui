// textfit: text that doesn't fit where Vanguard put it, in the TEST-ONLY headless client with the addon's real font
// widths and every string a third longer, as a translation might run (createAddon's textFit: scripts/lib/wow-text.lua
// and scripts/lib/wow-textfit.lua). Each case opens one set of windows and audits them: text cut short in its box,
// text running out over an edge of its frame, and text drawn over other text or a control.
//
// Overflows found before this check existed are listed in textfit-baseline.json, by case. A case fails on one not
// listed there, and on a listed one that no longer happens, so the list only gets shorter: fix the text's room (the
// shared fit for a button label is ns.Theme.FitText), then take its line out. VG_TEXTFIT_WRITE=1 rewrites the list
// from what the cases find; use it only to take out what a change fixed: it refuses a new line under an existing key
// (scripts/lib/textfit-baseline.mjs) and only starts a list under a new key. The "@130" keys are the same audits at the
// largest Text size (130%), recorded once as a starting list (H44-25-1); the German one is the shipped translation.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { GAME_CLICKS_LUA, SETUP_DONE, expectErrors } from "./helpers.mjs";
import { SCENES, buildScene } from "../lib/preview-scenes.mjs";
import { mergeWritten } from "../lib/textfit-baseline.mjs";

const BASELINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "textfit-baseline.json");
const baseline = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
const written = {};

// One finding as a baseline line: what, where, the text (as written in English) and what it ran into.
const line = (f) => [f.kind, f.place, f.text, f.other].filter(Boolean).join(" | ");

// An addon in the text-fit client, logged in on a finished-setup account (a brand-new one when firstRun).
function fitClient(firstRun = false) {
  const addon = createAddon({ savedVariables: firstRun ? "" : SETUP_DONE, textFit: true });
  addon.login();
  return addon;
}

// Sets the client's Text size to its largest (130%), the size where a label has the least room (H44-25-1).
function atLargestText(addon) {
  addon.eval("ns.Theme.Settings().textScale = ns.Theme.TEXT_SCALE.max ns.Theme.Refresh()");
  return addon;
}

// What one audit pass finds, as sorted unique baseline lines.
const lines = (findings) => [...new Set(findings.map(line))].sort();

// Checks a case's findings against its baseline lines (or records them, under VG_TEXTFIT_WRITE).
function expectFits(name, findings) {
  const found = lines(findings);
  if (process.env.VG_TEXTFIT_WRITE) return void (written[name] = found);
  const known = new Set(baseline[name] ?? []);
  expect(found.filter((l) => !known.has(l)), `${name}: new text overflow (give the text room or fit it; see the top of this file)`).toEqual([]);
  expect([...known].filter((l) => !found.includes(l)), `${name}: fixed, so take these out of textfit-baseline.json`).toEqual([]);
}

afterAll(() => {
  if (!process.env.VG_TEXTFIT_WRITE) return;
  fs.writeFileSync(BASELINE, `${JSON.stringify(mergeWritten(baseline, written), null, 2)}\n`);
});

it("text fits: every audit in this file has its key in textfit-baseline.json, so a new audit's list is recorded on purpose (H46-35-2)", () => {
  const src = fs.readFileSync(fileURLToPath(import.meta.url), "utf8");
  const calls = src.match(/(?<!function )expectFits\(/g);
  const names = [...src.matchAll(/expectFits\("([^"]+)"/g)].map((m) => m[1]);
  expect(names.length, "every audit names its case with a plain string").toBe(calls.length);
  expect(names.filter((name) => !(name in baseline)), "a case with no key would take any overflow it finds as its starting list").toEqual([]);
});

// Audits the setup wizard on each step in a client, as a list of findings. The screen step is left on Keep my current
// sizes (a first run opens on this screen's preset, whose text size would undo the client's), so every step is measured
// at the client's Text size.
function wizardSteps(addon) {
  const findings = [];
  addon.eval("local c = Vanguard_Setup.pages.screen.choices local b = c[#c] b:GetScript('OnClick')(b)");
  for (let step = 1; step <= 10 && addon.eval("return Vanguard_Setup:IsShown()"); step++) {
    findings.push(...addon.textFit("Vanguard_Setup"));
    addon.eval("ns.Setup.Next()");
  }
  return findings;
}

it("text fits: the setup wizard, every step", () => {
  expectFits("setup wizard", wizardSteps(fitClient(true)));
});

it("text fits: the setup wizard's audit builds every guided row, so each is measured (H47-3-104)", () => {
  const addon = fitClient(true);
  wizardSteps(addon);
  const built = addon.eval(`local out = {} for _, k in ipairs({ "comfort", "game", "helpers", "combat" }) do out[#out + 1] = #Vanguard_Setup.pages[k].rows end return out`);
  expect(built, "comfort, game, helpers and combat build all their rows under the pseudo-locale, as in a real client").toEqual([5, 3, 6, 6]);
});

// Audits the options window on each of its pages from first to last (1-based, inclusive), each tab of a page in
// turn (a page shows one card at a time), in one client.
function optionsPages(first, last, addon = fitClient()) {
  const pages = addon.eval("local out = {} for _, p in ipairs(ns.Options.PAGES) do out[#out + 1] = p.key end return out");
  const findings = [];
  for (const page of pages.slice(first - 1, last)) {
    addon.eval(`ns.Options.Show(${JSON.stringify(page)})`);
    findings.push(...addon.textFit("Vanguard_Options"));
    for (let tab = 2; addon.eval(`return ns.Options.ShowTab(${tab})`); tab++) findings.push(...addon.textFit("Vanguard_Options"));
  }
  return findings;
}

it("text fits: the options window, the first ten pages", () => {
  expectFits("options window, pages 1-10", optionsPages(1, 10));
});

it("text fits: the options window, the pages after the tenth", () => {
  expectFits("options window, pages 11 on", optionsPages(11, Infinity));
});

it("text fits: the options search list, in German at 130%", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: '__wfgWorld.locale = "deDE"' });
  addon.login();
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()");
  addon.slash("");
  addon.eval('ns.Options.Search("e")');
  addon.eval('ns.Options.Search("Stadt")');
  addon.eval("for _, line in ipairs(Vanguard_Options.results.lines) do if line:IsShown() then line.page:SetText('Stadt und Ausrüstung') end end");
  // Whether the page title of the first line stays on one line, inside its slot (H44-13-82: it wrapped to two in a 110-wide slot).
  const onOneLine = addon.eval("local p = Vanguard_Options.results.lines[1].page return p:GetStringHeight() <= p:GetLineHeight() * 1.01 and p:GetStringWidth() <= p:GetWidth()");
  expect(onOneLine, "a long page name stays on one line and inside its slot").toBe(true);
  addon.eval('ns.Options.Search("e")');
  expectFits("options search list, German at 130%", addon.textFit("Vanguard_Options.results"));
});

// Audits the screen at login and then unlock mode's handles in a client, as a list of findings.
function screenFindings(addon) {
  addon.world.setUnit("target", { name: "Defias Pillager", hp: 640, maxhp: 800, reaction: 2, level: 18 });
  const findings = addon.textFit();
  addon.slash("unlock");
  findings.push(...addon.textFit());
  return findings;
}

it("text fits: the screen at login, and unlock mode's handles", () => {
  expectFits("screen", screenFindings(fitClient()));
});

// The largest Text size (130%) with every string a third longer: the audits above again, under keys of their own (H44-25-1).
// Their lists are what overflows today (a starting list for the fits, which each take their line out), not a promise.
it("text fits at the largest Text size: the setup wizard, every step", () => {
  expectFits("setup wizard @130", wizardSteps(atLargestText(fitClient(true))));
});

it("text fits at the largest Text size: the options window, the first ten pages", () => {
  expectFits("options window, pages 1-10 @130", optionsPages(1, 10, atLargestText(fitClient())));
});

it("text fits at the largest Text size: the options window, the pages after the tenth", () => {
  expectFits("options window, pages 11 on @130", optionsPages(11, Infinity, atLargestText(fitClient())));
});

it("text fits at the largest Text size: the dialogs", () => {
  expectFits("dialogs @130", dialogFindings(atLargestText(fitClient())));
});

it("text fits at the largest Text size: the screen at login, and unlock mode's handles", () => {
  expectFits("screen @130", screenFindings(atLargestText(fitClient())));
});

it("text fits at the largest Text size: the options window in German, the shipped translation", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: '__wfgWorld.locale = "deDE"' });
  addon.login();
  expectFits("options window, German @130", optionsPages(1, Infinity, atLargestText(addon)));
});

it("H44-25-1 text fits: the unlock bar's buttons at Text size 130%", () => {
  const addon = fitClient();
  addon.eval("ns.Theme.Settings().textScale = ns.Theme.TEXT_SCALE.max ns.Theme.Refresh()");
  addon.slash("unlock");
  expect(lines(addon.textFit("Vanguard_UnlockBar")), "Save and lock and Exit without saving show whole").toEqual([]);
});

it("H45-7-1 text fits: the unlock bar built at 100%, then unlocked again at 130%", () => {
  const addon = fitClient();
  addon.slash("unlock");
  addon.slash("lock");
  atLargestText(addon);
  addon.slash("unlock");
  expect(lines(addon.textFit("Vanguard_UnlockBar")), "the buttons widened for the larger text").toEqual([]);
});

it("H45-7-1 text fits: the unlock bar's buttons when Text size is raised while the bar is shown", () => {
  const addon = fitClient();
  addon.slash("unlock");
  atLargestText(addon);
  expect(lines(addon.textFit("Vanguard_UnlockBar")), "the bar fits again at once").toEqual([]);
});

it("text fits: unlock mode's handles while a situation records", () => {
  const addon = fitClient();
  addon.slash("situation record raid");
  addon.slash("unlock");
  expectFits("handles while recording", addon.textFit());
});

// Opens each dialog by Lua and audits the frame it shows in, as a list of findings.
function dialogFindings(addon) {
  const findings = [];
  // Opens a dialog by Lua and audits the frame it shows in.
  const open = (lua, frame) => { addon.eval(lua); findings.push(...addon.textFit(frame)); };
  open('ns.Ask(ns.L["Reset this page?"], ns.L["Reset"], function() end)', "Vanguard_Question");
  open('ns.OfferReload(ns.L["Some changes take effect after a reload."])', "Vanguard_Reload");
  open('ns.ShowText(ns.L["Export profile"], "Vanguard:1:abc")', "Vanguard_TextDialog");
  open('ns.ShowFind(ns.L["Find"], function() return {} end)', "Vanguard_FindDialog");
  return findings;
}

it("text fits: the dialogs", () => {
  expectFits("dialogs", dialogFindings(fitClient()));
});

it("the text-fit check flags a label squeezed to no width, or hung on a frame whose right edge is left of its left (H46-2-R1)", () => {
  const addon = fitClient();
  // TEST-ONLY labels in a 300-wide host. Squeezed: pinned LEFT and RIGHT to one x; pinned with its right 20 left of its
  // left; hung on a button pinned that way (the crushed options footer line of H46-4-5); pinned with its bottom 10 above
  // its top. Hidden, so no finding: hung on a 0 x 0 frame, which the client gives no rect (scripts/lib/wow-layout.lua
  // laidOut), or on a frame stretched over an unanchored one (no rect up the chain, not a squeeze). How the client draws
  // an inverted rect is game-only; none of these has room either way.
  addon.eval(`local host = CreateFrame("Frame", "TEST_SqueezeHost", UIParent) host:SetSize(300, 40) host:SetPoint("CENTER")
    local function label(parent, text) local fs = parent:CreateFontString(nil, "OVERLAY", "GameFontNormal") fs:SetText(text) return fs end
    local flat = label(host, "TEST-ONLY flat label") flat:SetPoint("LEFT", host, "LEFT", 100, 0) flat:SetPoint("RIGHT", host, "LEFT", 100, 0)
    local inverted = label(host, "TEST-ONLY inverted label") inverted:SetPoint("TOPLEFT", host, "TOPLEFT", 200, 0) inverted:SetPoint("TOPRIGHT", host, "TOPLEFT", 180, 0)
    local button = CreateFrame("Button", nil, host) button:SetHeight(20) button:SetPoint("LEFT", host, "LEFT", 60, 0) button:SetPoint("RIGHT", host, "LEFT", 40, 0)
    label(button, "TEST-ONLY label on an inverted button"):SetAllPoints()
    local low = label(host, "TEST-ONLY low label") low:SetPoint("TOPLEFT", host, "BOTTOMLEFT", 0, 0) low:SetPoint("BOTTOMRIGHT", host, "BOTTOMLEFT", 80, 10)
    local hidden = CreateFrame("Frame", nil, host) hidden:SetSize(0, 0) hidden:SetPoint("BOTTOMLEFT")
    label(hidden, "TEST-ONLY label on a 0 x 0 frame"):SetPoint("LEFT", hidden, "LEFT")
    local over = CreateFrame("Frame", nil, host) over:SetAllPoints(CreateFrame("Frame", nil, host))
    label(over, "TEST-ONLY label over an unanchored frame"):SetPoint("BOTTOM", over, "BOTTOM")`);
  expect(lines(addon.textFit("TEST_SqueezeHost")), "the four squeezed labels are cut whole; the two hidden ones are no finding").toEqual([
    "cut | TEST_SqueezeHost | TEST-ONLY flat label | squeezed to no width",
    "cut | TEST_SqueezeHost | TEST-ONLY inverted label | squeezed to no width",
    "cut | TEST_SqueezeHost | TEST-ONLY label on an inverted button | squeezed to no width",
    "cut | TEST_SqueezeHost | TEST-ONLY low label | squeezed to no height",
  ]);
});

it("text fits: key setup, every step, with a change listed, a key that stays and the shared-keys choice", () => {
  const addon = fitClient();
  addon.eval(`__wfgWorld.setUnit("player", { class = "WARRIOR", className = "Warrior", level = 12 })
    for _, id in ipairs({ 78, 72, 1715, 2687, 100, 6673, 2457 }) do __wfgWorld.learn(id, { name = "TEST-ONLY spell " .. id }) end
    __wfgWorld.setStances({ { spellID = 2457, icon = 1 } }) __wfgWorld.setAction(63, { type = "macro", id = 3 })`);
  const findings = [];
  for (const step of [1, 2, 3]) {
    addon.eval(step === 1 ? "ns.KeybindsWizard.Open()" : "ns.KeybindsWizard.Next()");
    findings.push(...addon.textFit("Vanguard_KeysWizard"));
  }
  expectFits("key setup", findings);
});

it("text fits: the Click casting page's menu-click notice and its buttons (KB1-3)", () => {
  // TEST-ONLY saved list in the old layouts' shape: a spell on Right click, the Unit menu on Middle click.
  const old = 'VanguardCharDB = { clickcast = { [0] = { { key = "BUTTON2", action = "spell", value = "Flash Heal" }, { key = "BUTTON3", action = "menu" } } } }';
  const addon = createAddon({ savedVariables: SETUP_DONE + old, textFit: true, client: `${GAME_CLICKS_LUA} __wfgWorld.specGroup = 1` });
  addon.login();
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.eval('return #ns.GetModule("ClickCast").MenuFixKeys()'), "both talent groups have the shape: the longer notice is the one audited").toBe(2);
  expect(addon.frames('w.fix ~= nil and w.dismiss ~= nil and w:IsVisible()').length, "the notice row is on the page").toBe(1);
  expect(addon.textFit("Vanguard_Options"), "its text and both buttons fit, with every string a third longer").toEqual([]);
});

it("text fits: the Click casting page's starter layout rows: Click to heal's guide, Undo and an offer (KB2a)", () => {
  const addon = fitClient();
  addon.eval('__wfgWorld.units.player.class = "PRIEST"');
  addon.world.learn(2050, { name: "Lesser Heal", rank: 1, helpful: true });
  addon.eval('ns.ClickCastPresets.Apply("select")');
  addon.world.learn(2054, { name: "Heal", rank: 1, helpful: true });
  addon.eval('ns.Options.Show("clickcast") ns.ClickCastPresets.Pick("heal")');
  // The rows shown: the guide (Click to heal before the game binds its clicks), Undo, and the offer of Heal for Middle.
  const rows = addon.eval('local out = { "" } for _, row in ipairs(ns.ClickCastPresets.PageRows()) do out[#out + 1] = row[1] end return out').slice(1);
  expect(rows, "all three kinds are on the page").toEqual(["bindguide", "bindundo", "bindupgrade"]);
  // A seven-column grid cell cuts its name to two lines on purpose (H47-19-101: the tooltip names the spell), and the
  // pseudo-locale's longer "Unit menu" on the starter layout's Middle click is the one name that runs over.
  const cutCellName = (f) => f.kind === "cut" && f.text === "Unit menu";
  expect(addon.textFit("Vanguard_Options").filter((f) => !cutCellName(f)), "their texts and buttons fit, with every string a third longer").toEqual([]);
});

it("text fits: a hover-key row's key name, the longest a row lists (Alt + Ctrl + Shift + a mouse button, H46-19-55)", () => {
  const addon = fitClient();
  // TEST-ONLY saved binding from before Import's key check, on modifiers the grid has no column for.
  addon.eval(`table.insert(ns.GetModule("ClickCast").Bindings(), { key = "alt-ctrl-shift-BUTTON4", action = "spell", value = "Renew", spellID = 139 })
    ns.Options.Show("clickcast") ns.Options.ShowTab(ns.L["Keys while hovering a frame"])`);
  expect(addon.frames('w.remove ~= nil and w.key == "alt-ctrl-shift-BUTTON4" and w:IsVisible()').length, "the row is on the page").toBe(1);
  expect(addon.textFit("Vanguard_Options"), "the key name stays short of the icon, with every string a third longer").toEqual([]);
});

// The audit's overlap and spill findings (a long name ends in an ellipsis on purpose, which it reports as a cut).
const drawnOver = (addon, root) => addon.textFit(root).filter((f) => f.kind !== "cut");

it("text fits: a hover key's long macro ends before its note and Remove (H47-19-1)", () => {
  const addon = fitClient();
  addon.eval('__wfgWorld.units.player.class = "PRIEST"');
  addon.eval(`local CC = ns.GetModule("ClickCast") CC.Add("1", "macro", "/cast [@mouseover,help,nodead] Flash Heal")
    ns.Options.Show("clickcast") ns.Options.ShowTab(ns.L["Keys while hovering a frame"])`);
  addon.eval('__wfgWorld.bindings.ACTIONBUTTON1 = { "1" }');
  addon.eval("ns.Options.Refresh()");
  expect(addon.frames('w.key == "1" and w.remove ~= nil and w:IsVisible()').length, "the row is on the page").toBe(1);
  expect(drawnOver(addon, "Vanguard_Options"), "the text stays off the note and the button").toEqual([]);
});

it("text fits: the spell picker's Ranks button shows its label whole, open and closed (H47-19-2)", () => {
  const addon = fitClient();
  addon.eval('__wfgWorld.units.player.class = "PRIEST"');
  addon.world.learn(2061, { name: "Flash Heal", rank: 1, helpful: true });
  addon.world.learn(9472, { name: "Flash Heal", rank: 2, helpful: true });
  addon.eval('ns.Options.Show("clickcast")');
  const cell = addon.frames('w.key == "BUTTON3" and w.iconFrame ~= nil and w.empty ~= nil')[0].id;
  addon.eval(`local c = __wfgStub.frames[${cell}] c:GetScript("OnClick")(c, "LeftButton")`);
  expect(addon.eval('for _, r in ipairs(Vanguard_SpellPicker.rows) do if r.chevron:IsShown() then return true end end return false'), "a ranked spell shows its button").toBe(true);
  expect(addon.textFit("Vanguard_SpellPicker"), "closed").toEqual([]);
  addon.eval('Vanguard_SpellPicker.open["Flash Heal"] = true Vanguard_SpellPicker:Refresh()');
  expect(addon.textFit("Vanguard_SpellPicker"), "open").toEqual([]);
});

it("text fits: a long ranked spell's name ends short of the Ranks button at the largest Text size (H47-22-52)", () => {
  const addon = atLargestText(fitClient());
  addon.eval('__wfgWorld.units.player.class = "PRIEST"');
  addon.world.learn(1243, { name: "Machtwort: Seelenstärke", rank: 1, helpful: true });
  addon.world.learn(1244, { name: "Machtwort: Seelenstärke", rank: 2, helpful: true });
  addon.eval('ns.Options.Show("clickcast")');
  const cell = addon.frames('w.key == "BUTTON3" and w.iconFrame ~= nil and w.empty ~= nil')[0].id;
  addon.eval(`local c = __wfgStub.frames[${cell}] c:GetScript("OnClick")(c, "LeftButton")`);
  expect(drawnOver(addon, "Vanguard_SpellPicker"), "the name ends in an ellipsis, never under the button").toEqual([]);
});

it("text fits: grid cells with the extra modifier columns keep a long name inside the cell (H47-19-101)", () => {
  const addon = fitClient();
  addon.eval('__wfgWorld.units.player.class = "PRIEST"');
  addon.eval(`local CC = ns.GetModule("ClickCast")
    CC.Add("ctrl-shift-BUTTON2", "spell", "Prayer of Healing") CC.Add("alt-shift-BUTTON3", "macro", "/cast [@mouseover] Greater Heal")
    CC.Add("ctrl-BUTTON2", "spell", "Renew") ns.Options.Show("clickcast")`);
  expect(addon.frames('w.key == "ctrl-shift-BUTTON2" and w.name ~= nil and w:IsVisible()').length, "the seven-column grid is shown").toBe(1);
  expect(drawnOver(addon, "Vanguard_Options"), "no name runs over the cells around it").toEqual([]);
});

it("text fits: the key-capture prompt on a French client is not cut short (P1-4)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "frFR" end' });
  addon.login();
  addon.eval(`TEST_KeyCapture = ns.Widgets.KeyCapture(UIParent, ns.L["Add key"], function() end)
    TEST_KeyCapture:SetPoint("CENTER") TEST_KeyCapture.__scripts.OnClick(TEST_KeyCapture)`);
  expect(addon.eval("return TEST_KeyCapture.text:GetText()"), "the French prompt shows").not.toBe("Press a key, click or scroll...");
  expect(addon.textFit("TEST_KeyCapture"), "the prompt fits its 220-wide button").toEqual([]);
});

it("text fits: the key-capture prompt is not cut short in any language at the largest Text size (B1-5)", () => {
  for (const locale of ["deDE", "esES", "esMX", "ruRU"]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `GetLocale = function() return "${locale}" end` });
    addon.login();
    addon.eval(`ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()
      TEST_KeyCapture = ns.Widgets.KeyCapture(UIParent, ns.L["Add key"], function() end)
      TEST_KeyCapture:SetPoint("CENTER") TEST_KeyCapture.__scripts.OnClick(TEST_KeyCapture)`);
    expect(addon.textFit("TEST_KeyCapture"), `${locale}: the prompt fits its 220-wide button at Text size 130%`).toEqual([]);
  }
});

it("text fits: the find box after a search with a long query keeps its title on one line above the query (P1-2, P8-5)", () => {
  const addon = fitClient();
  const query = "the dungeon group is looking for a healer tonight at eight";
  addon.eval(`ns.ShowFind(ns.L["Find"], function(q) return 'Chat: 9 lines with "' .. q .. '"', "text" end)
    Vanguard_FindDialog.query:SetText("${query}") Vanguard_FindDialog.go.__scripts.OnClick(Vanguard_FindDialog.go)`);
  expect(addon.eval("return Vanguard_FindDialog.title:GetText()")).toContain(query);
  expect(addon.eval("return Vanguard_FindDialog.title:GetMaxLines()"), "the title is one line").toBe(1);
  // A long summary is cut short on purpose (an ellipsis); what must not happen is drawing over the query row.
  const kinds = addon.textFit("Vanguard_FindDialog").map((finding) => finding.kind);
  expect(kinds.filter((kind) => kind !== "cut"), "the title overlaps nothing in the find box").toEqual([]);
});

// The preview's scenes (scripts/lib/preview-scenes.mjs) that open a window, and the frames each one audits.
const SCENE_WINDOWS = [
  ["vanguard-stock-list", ["Vanguard_StockList"]],
  ["vanguard-errands", ["ClassTrainerFrame", "Vanguard_FlightTimer"]],
  ["vanguard-quest-gossip", ["Vanguard_QuestDialog"]],
  ["vanguard-quest-detail", ["Vanguard_QuestDialog"]],
  ["vanguard-auction", ["Vanguard_AuctionShopping"]],
  ["vanguard-auction-selling", ["Vanguard_AuctionSelling"]],
  ["vanguard-auction-alert", ["Vanguard_AuctionFilters"]],
  ["vanguard-bosses", ["Vanguard_RaidTools"]],
  ["vanguard-strip", ["Vanguard_InfoStrip"]],
];

it("text fits: the town, quest, auction and group windows of the preview's scenes", () => {
  const findings = [];
  for (const [name, frames] of SCENE_WINDOWS) {
    const addon = buildScene(SCENES.find((s) => s.name === name), { textFit: true });
    for (const frame of frames) findings.push(...addon.textFit(frame));
  }
  expectFits("preview scenes' windows", findings);
});

it("text fits: the auction house's page row (Search, Posting, Ledger) with every string a third longer, at the largest Text size, with either page shown", () => {
  const addon = atLargestText(fitClient());
  addon.world.openAuctionHouse();
  addon.update(0);
  const findings = [];
  for (const page of [1, 2, 3]) {
    addon.eval(`ns.GetModule("AuctionHelper").ShowPage(${page})`);
    findings.push(...addon.textFit("Vanguard_AuctionPages"));
  }
  expect(findings, "the row's three tabs show their names whole").toEqual([]);
  const labels = addon.eval(`local AH, texts = ns.GetModule("AuctionHelper"), {}
    for i, t in ipairs(AH.tabs) do texts[i] = t.label:GetText() end
    return texts`);
  expect(labels.map((t, i) => t.length > ["Search", "Posting", "Ledger"][i].length), "the names are the pseudo-locale's longer ones").toEqual([true, true, true]);
});

it("text fits: the errors window's Report a bug button is as wide as its label, and Import gets the usual width back (B1-6)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "ruRU" end' });
  addon.login();
  addon.eval(`ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh() ns.ShowErrors("Errors", "none")`);
  const label = addon.eval('return ns.L["Report a bug"]');
  const cut = addon.textFit("Vanguard_TextDialog").filter((finding) => finding.text === label);
  expect(cut, "the label of Report a bug is whole at Text size 130%").toEqual([]);
  expect(addon.eval("return Vanguard_TextDialog.primary:GetWidth()"), "the button grew past the usual 120").toBeGreaterThan(120);
  addon.eval(`ns.AskText("Import", function() end)`);
  expect(addon.eval("return Vanguard_TextDialog.primary:GetWidth()"), "the next use of the box has the usual width").toBe(120);
});

it("text fits: the question's Yes grows to a long translated label and No keeps its room, plain and danger, at Text size 130% (H47-1-101)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "deDE" end' });
  addon.login();
  atLargestText(addon);
  for (const [label, kind] of [["Cancel auction", '"danger"'], ["Paste a string", "nil"]]) {
    addon.eval(`ns.Ask("Question?", ns.L["${label}"], function() end, nil, ${kind})`);
    const cut = addon.textFit("Vanguard_Question").filter((finding) => finding.kind === "cut");
    const [noRight, yesLeft, yesWidth] = addon.eval("local q = Vanguard_Question return { q.no:GetRight(), q.confirm:GetLeft(), q.confirm:GetWidth() }");
    expect([label, cut, noRight < yesLeft, yesWidth <= 240], "no label cut, No left of Yes, Yes at most 240 wide").toEqual([label, [], true, true]);
  }
});

it("text fits: the text dialog's title shows whole in three lines at Text size 130% (H47-1-102)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "deDE" end' });
  addon.login();
  atLargestText(addon);
  addon.eval(`ns.AskText(ns.L["New preset: a name, the character, then words in the items' names (none: every item)"], function() end, ns.L["Add"])`);
  const title = addon.eval("return Vanguard_TextDialog.title:GetText()");
  const found = addon.textFit("Vanguard_TextDialog").filter((finding) => finding.text === title);
  expect(found, "the title is cut by nothing, runs over nothing and has no more lines than it may draw").toEqual([]);
});

it("text fits: a dialog's long title stays on one line instead of wrapping over its content (B1-8)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "ruRU" end' });
  addon.login();
  addon.world.setUnit("player", { class: "WARRIOR", level: 25 });
  addon.eval(`ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()`);
  addon.slash("prep setup");
  expect(addon.eval("return Vanguard_PrepWizard.title:GetMaxLines()"), "the title is one line").toBe(1);
  const title = addon.eval("return Vanguard_PrepWizard.title:GetText()");
  const over = addon.textFit("Vanguard_PrepWizard").filter((finding) => finding.text === title && finding.kind !== "cut");
  expect(over, "the title is cut with an ellipsis at worst, and draws over nothing").toEqual([]);
  addon.eval('ns.Ask("Reset this page?", "Reset", function() end)');
  expect(addon.eval("return Vanguard_Question.title:GetMaxLines()"), "a hung title (question, reload) is not limited").toBe(0);
});

it("text fits: the quest log's Untrack button is whole in Portuguese and Russian at the default Text size (B9-3)", () => {
  for (const locale of ["ptBR", "ruRU"]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `GetLocale = function() return "${locale}" end` });
    addon.login();
    addon.eval(`local f = CreateFrame("Frame", "TEST_UntrackHost", UIParent) f:SetSize(400, 40)
      local b = ns.DialogButton(f, ns.L["Track"], ns.GetModule("QuestLog").BUTTON_W) b:SetPoint("LEFT", f, "LEFT", 0, 0)
      b.text:SetText(ns.L["Untrack"]) __fit = { b.text:GetStringWidth(), b:GetWidth() - 2 * ns.Theme.SPACE.gap }`);
    const [width, room] = addon.eval("return __fit");
    expect(width, `${locale}: the label of a quest log details button fits the room between its insets (${room})`).toBeLessThanOrEqual(room);
  }
});

// The options footer with 12 caught errors and a reload waiting, in a language at Text size 130%:
// [error line's right edge, notice's left edge, the error text's right edge, reload button's whole-label cuts].
function footerAt(locale, replaced) {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `GetLocale = function() return "${locale}" end` });
  addon.login();
  addon.eval(`ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()
    for i = 1, 12 do ns.Report("TEST-ONLY site", "failure " .. i) end`);
  addon.advance(0.5);
  addon.eval(`ns.Options.${replaced ? "ProfileReplaced" : "NeedReload"}() ns.Options.Show()`);
  const label = addon.eval('return ns.L["Reload now"]');
  const cuts = addon.textFit("Vanguard_Options").filter((finding) => finding.text === label);
  return addon.eval("return { Vanguard_OptionsErrors:GetRight(), Vanguard_Options.notice:GetLeft(), Vanguard_OptionsErrors.text:GetRight(), Vanguard_Options.reload:GetLeft() }").concat([cuts.length]);
}

it("text fits: the options footer's error line stops short of the reload notice, and Reload now shows whole (B1-7, B2-2)", () => {
  expectErrors(/^TEST-ONLY site: failure \d+$/);
  for (const [locale, replaced] of [["enUS", true], ["deDE", false], ["deDE", true], ["frFR", true], ["ruRU", false]]) {
    const [errorsRight, noticeLeft, textRight, reloadLeft, cuts] = footerAt(locale, replaced);
    expect(errorsRight, `${locale}: the error line ends before the notice`).toBeLessThanOrEqual(noticeLeft + 1e-6);
    expect(textRight, `${locale}: and its text stays inside its click area`).toBeLessThanOrEqual(errorsRight + 1e-6);
    expect(noticeLeft, `${locale}: the notice ends at the Reload now button`).toBeLessThan(reloadLeft);
    expect(cuts, `${locale}: Reload now is not cut`).toBe(0);
  }
});

it("H46-4-5 text fits: a long reload notice and the errors line share the footer, the notice shrinking and the line showing its count", () => {
  expectErrors(/^TEST-ONLY site: failure \d+$/);
  let counts = 0;
  for (const [locale, scale] of [["enUS", 1], ["deDE", 1], ["deDE", 1.3], ["frFR", 1.3]]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `GetLocale = function() return "${locale}" end` });
    addon.login();
    addon.eval(`ns.Theme.Settings().textScale = ${scale} ns.Theme.Refresh() for i = 1, 3 do ns.Report("TEST-ONLY site", "failure " .. i) end`);
    addon.advance(0.5);
    addon.eval('ns.Options.Show("general") ns.SetModuleEnabled("UnitFrames", false) ns.SetModuleEnabled("Minimap", false) ns.SetModuleEnabled("Chat", false)');
    const [errLeft, errRight, textRight, noticeLeft, versionRight, shown, text, tip] = addon.eval(`local b = Vanguard_OptionsErrors
      return { b:GetLeft(), b:GetRight(), b.text:GetRight(), Vanguard_Options.notice:GetLeft(), Vanguard_Options.version:GetRight(), b:IsShown(), b.text:GetText(), b.short == true }`);
    const where = `${locale} at ${scale * 100}%`;
    expect(shown, `${where}: the errors line stays`).toBe(true);
    expect(errRight, `${where}: its room is not inverted`).toBeGreaterThan(errLeft);
    expect(errRight, `${where}: it ends before the notice`).toBeLessThanOrEqual(noticeLeft + 1e-6);
    expect(textRight, `${where}: its text stays inside its click area`).toBeLessThanOrEqual(errRight + 1e-6);
    expect(noticeLeft, `${where}: the notice starts right of the version line`).toBeGreaterThanOrEqual(versionRight - 1e-6);
    counts += tip ? 1 : 0;
    if (tip) expect(text, `${where}: a line too narrow for the sentence shows the count`).toBe("3");
    expect(addon.textFit("Vanguard_Options").filter((finding) => finding.text === text), `${where}: the errors line is not cut`).toEqual([]);
  }
  expect(counts, "at least one of the long-notice cases is too narrow for the sentence and shows the count").toBeGreaterThan(0);
});

it("H46-4-5 the errors line shows its count when the notice takes the room, with the sentence as its tooltip, and the sentence again when the notice goes", () => {
  expectErrors(/^TEST-ONLY site: failure \d+$/);
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "deDE" end' });
  addon.login();
  addon.eval('ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh() ns.Report("TEST-ONLY site", "failure 1") ns.Report("TEST-ONLY site", "failure 2")');
  addon.advance(0.5);
  addon.eval('ns.Options.Show("general") ns.SetModuleEnabled("UnitFrames", false) ns.SetModuleEnabled("Minimap", false) ns.SetModuleEnabled("Chat", false)');
  const hover = 'local b = Vanguard_OptionsErrors b:GetScript("OnEnter")(b) local shown, line = GameTooltip:IsShown(), (GameTooltip.__lines[1] or {}).text b:GetScript("OnLeave")(b) return { shown, line or false, b.text:GetText(), GameTooltip:IsShown() }';
  const full = addon.eval('return ns.L["{count} errors caught this session: click to list them"]').replace("{count}", "2");
  expect(addon.eval(hover), "the count, the sentence as its tooltip, gone on leaving").toEqual([true, full, "2", false]);
  addon.eval('ns.SetModuleEnabled("UnitFrames", true) ns.SetModuleEnabled("Minimap", true) ns.SetModuleEnabled("Chat", true)');
  expect(addon.eval(hover), "with no notice the whole sentence shows and the tooltip stays hidden").toEqual([false, full, full, false]);
  addon.eval("GameTooltip = nil Vanguard_OptionsErrors.short = true");
  expect(addon.eval('local b = Vanguard_OptionsErrors b:GetScript("OnEnter")(b) b:GetScript("OnLeave")(b) return true'), "a client without the tooltip shows none").toBe(true);
  addon.eval("ns.ClearErrors()");
  addon.advance(0.5);
  expect(addon.eval("return { Vanguard_OptionsErrors:IsShown(), ns.ErrorBadge.FooterRoom() }"), "no errors: no line and no room kept").toEqual([false, 0]);
});

it("H46-A-G1 the errors line keeps its count through a lone notice fit, which does not put the sentence back into the squeezed room", () => {
  expectErrors(/^TEST-ONLY site: failure \d+$/);
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "deDE" end' });
  addon.login();
  addon.eval('ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh() ns.Report("TEST-ONLY site", "failure 1") ns.Report("TEST-ONLY site", "failure 2")');
  addon.advance(0.5);
  addon.eval('ns.Options.Show("general") ns.SetModuleEnabled("UnitFrames", false) ns.SetModuleEnabled("Minimap", false) ns.SetModuleEnabled("Chat", false)');
  const state = 'return { Vanguard_OptionsErrors.text:GetText(), Vanguard_OptionsErrors.short == true }';
  expect(addon.eval(state), "the count while the notice takes the room").toEqual(["2", true]);
  addon.eval("ns.Options.Refresh()");
  expect(addon.eval(state), "one refresh fits the notice alone and leaves the count").toEqual(["2", true]);
  addon.eval("ns.Options.ShowReloadNotice()");
  expect(addon.eval(state), "so does a lone reload notice").toEqual(["2", true]);
});

it("text fits: the options footer's reload notice naming two modules stays between the version line and Reload now (H45-23-2)", () => {
  for (const [locale, scale] of [["deDE", 1], ["deDE", 1.3], ["frFR", 1], ["frFR", 1.3]]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `GetLocale = function() return "${locale}" end` });
    addon.login();
    addon.eval(`ns.Theme.Settings().textScale = ${scale} ns.Theme.Refresh() ns.SetModuleEnabled("UnitFrames", false) ns.Options.Show("general")`);
    const label = addon.eval('return ns.L["Reload now"]');
    const [noticeLeft, noticeRight, versionRight, reloadLeft, text] = addon.eval(
      "return { Vanguard_Options.notice:GetLeft(), Vanguard_Options.notice:GetRight(), Vanguard_Options.version:GetRight(), Vanguard_Options.reload:GetLeft(), Vanguard_Options.notice:GetText() }");
    const where = `${locale} at ${scale * 100}%: ${text}`;
    expect(noticeLeft, `${where}: the notice starts right of the version line`).toBeGreaterThanOrEqual(versionRight - 1e-6);
    expect(noticeRight, `${where}: and ends before the Reload now button`).toBeLessThan(reloadLeft);
    const [capWidth] = addon.eval("return { Vanguard_Options.notice:GetWidth() }");
    if (capWidth > 0) expect(noticeLeft - versionRight, `${where}: a cut notice keeps a column from the version line (H45-40-301)`).toBeGreaterThanOrEqual(addon.eval("return ns.Theme.SPACE.col") - 1);
    expect(addon.textFit("Vanguard_Options").filter((finding) => finding.text === label), `${where}: Reload now is not cut`).toEqual([]);
  }
});

it("text fits: a long Keep-stocked name on the Instance prep card ends in an ellipsis before its count (H17-5-R1)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "ruRU" end' });
  addon.login();
  const name = "Большое зелье защиты от тайной магии";
  addon.eval(`local PR = ns.GetModule("InstancePrep") PR.card:Show() PR.Paint({ { label = "${name}", value = "3 / 20", id = 1 } })`);
  const kinds = addon.textFit("Vanguard_PrepCard").map((finding) => finding.kind);
  expect(kinds.filter((kind) => kind === "overlap" || kind === "spill"), "never under the count or out of the card (a cut is fine)").toEqual([]);
});

it("text fits: the quest tracker's objective lines are audited with or without a count (H8-9-R1)", () => {
  const addon = fitClient();
  addon.eval(`__wfgWorld.addQuest({ questID = 90051, title = "TEST-ONLY Wolves", level = 8, watched = true, objectives = {
    { text = "TEST-ONLY Speak with the very long named quartermaster of the northern watch garrison", finished = false },
    { text = "3/8 TEST-ONLY Wolves slain in the very long named forest of the northern watch garrison", finished = false } } })
    ns.GetModule("QuestTracker").Refresh()`);
  addon.update(0);
  const cut = addon.textFit("Vanguard_QuestTrackerFrame").filter((f) => f.kind === "cut").map((f) => f.text);
  expect(cut, "a long objective is reported cut, whether its count is empty or not").toEqual(expect.arrayContaining([
    "TEST-ONLY Speak with the very long named quartermaster of the northern watch garrison",
    "TEST-ONLY Wolves slain in the very long named forest of the northern watch garrison"]));
});

it("text fits: the options window's page names fit the nav in Russian (H33-18-2)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: 'GetLocale = function() return "ruRU" end' });
  addon.login();
  addon.slash("");
  const names = Object.values(addon.eval("local out = {} for _, p in ipairs(ns.Options.PAGES) do out[#out + 1] = p.title end return out"));
  expect(names, "the nav holds the page titles").toContain("Заклинания по щелчку");
  expect(addon.textFit("Vanguard_Options").filter((finding) => finding.kind === "cut" && names.includes(finding.text)), "no page name in the nav is cut").toEqual([]);
});

it("text fits: a 32-character profile name on the Profiles page stays clear of that row's buttons (H46-23-53)", () => {
  for (const scale of [1, 1.3]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true });
    addon.login();
    addon.eval(`ns.Theme.Settings().textScale = ${scale} ns.Theme.Refresh()
      VanguardDB.profiles["MAIN TANK WARRIOR RAID SETUP ONE"] = {} VanguardDB.profiles["WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW"] = {}
      ns.Options.Show("profiles")`);
    for (let tab = 1; addon.eval(`return ns.Options.ShowTab(${tab})`); tab++) {
      const over = addon.textFit("Vanguard_Options").filter((finding) => finding.kind !== "cut");
      expect(over, `Profiles tab ${tab} at ${scale * 100}%: a long name ends in an ellipsis and draws over no button`).toEqual([]);
    }
  }
});

it("text fits: the meter's Report and Reset buttons in every language, the title ending short of them (H47-17-1)", () => {
  const env = "Enum.DamageMeterSessionType = { Current = 1 } Enum.DamageMeterType = { Dps = 1 }\n";
  const saved = SETUP_DONE + "\nVanguardDB.profiles.Default = VanguardDB.profiles.Default or {} VanguardDB.profiles.Default.Meter = { on = true }";
  const findings = [];
  for (const loc of ["enUS", "deDE", "frFR", "esES", "itIT", "ptBR", "ruRU"]) {
    const addon = createAddon({ savedVariables: saved, textFit: true, client: `${env}__wfgWorld.locale = "${loc}"` });
    addon.login();
    addon.advance(1);
    findings.push(...addon.textFit("Vanguard_Meter"));
    const gap = addon.eval("local f = Vanguard_Meter return f.titleBar:GetRight() <= f.report:GetLeft() and f.report:GetRight() < f.reset:GetLeft()");
    expect(gap, `${loc}: the title stops short of Report, and Report sits left of Reset`).toBe(true);
  }
  expectFits("meter title row, every language", findings);
});

it("text fits: the quest arrow's distance line for a ready quest with no direction, five figures, in every language (H47-17-102)", () => {
  const env = `
    C_QuestLog.GetTitleForQuestID = function() return "TEST-ONLY Near" end
    C_QuestLog.GetNextWaypoint = function() return 10, 0.6, 0.5 end
    C_QuestLog.GetQuestsOnMap = function() return {} end
    C_Map.GetBestMapForUnit = function() return 10 end
    C_Map.GetMapWorldSize = function() return 1000, 1000 end
    GetPlayerFacing = function() return nil end
    C_Map.GetPlayerMapPosition = function() return { GetXY = function() return 0.5, 0.5 end } end
    __wfgWorld.addQuest({ questID = 90061, title = "TEST-ONLY Near", level = 8, watched = true, isComplete = true, distanceSq = 12345 * 12345, objectives = {} })
  `;
  const findings = [];
  for (const loc of ["enUS", "deDE", "frFR", "esES", "itIT", "ptBR", "ruRU"]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `__wfgWorld.locale = "${loc}"` });
    addon.eval(env);
    addon.login();
    addon.eval("ns.QuestArrow.Pick()");
    addon.update(0);
    findings.push(...addon.textFit("Vanguard_QuestArrow"));
  }
  expectFits("quest arrow distance line, every language", findings);
});

// An addon in the text-fit client in a shipped language at a Text size, logged in on a finished-setup account (H47 wave 20).
function localeClient(locale, scale) {
  const saved = `VanguardDB = { version = 2, profiles = { Default = { theme = { textScale = ${scale} } } }, setupDone = true }\nVanguardCharDB = {}\n`;
  const addon = createAddon({ savedVariables: saved, textFit: true, client: `GetLocale = function() return "${locale}" end` });
  addon.login();
  return addon;
}

it("text fits: the stat weights wizard's captions stay on one line, drawn over no other row, at Text size 130% (H47-20-1)", () => {
  for (const locale of ["deDE", "frFR", "ruRU", "esES", "ptBR"]) {
    const addon = localeClient(locale, 1.3);
    addon.eval('ns.GetModule("Upgrades").Wizard.Open()');
    const clash = addon.textFit("Vanguard_WeightsWizard").filter((finding) => finding.kind !== "cut");
    expect(clash.map(line), `${locale}: a caption over another row`).toEqual([]);
    expect(addon.eval("local out = {} for _, r in ipairs(Vanguard_WeightsWizard.rows) do if r.label:GetStringHeight() > 20 then out[#out + 1] = r.label:GetText() end end return #out"), `${locale}: wrapped captions`).toBe(0);
  }
});

it("text fits: the prep wizard's Use suggested button is as wide as its label at Text size 130% (H47-20-2)", () => {
  for (const locale of ["deDE", "frFR"]) {
    const addon = localeClient(locale, 1.3);
    addon.eval('ns.GetModule("InstancePrep").Wizard.Open()');
    const label = addon.eval('return ns.L["Use suggested"]');
    const cut = addon.textFit("Vanguard_PrepWizard").filter((finding) => finding.text === label);
    expect(cut.map(line), `${locale}: the label is whole`).toEqual([]);
  }
});

it("text fits: Bank run and Put back under the bank, and the Vendor finds rows at the auction house, every string a third longer", () => {
  const addon = createAddon({ savedVariables: `${SETUP_DONE}\nVanguardCharDB = { stockList = { [2589] = 20 } }`, textFit: true });
  addon.eval(`Enum.BankType = { Character = 0, Account = 2 }
    C_Bank = { FetchPurchasedBankTabData = function() return { { ID = 6 } } end }
    __wfgWorld.bagSizes[6], __wfgWorld.bags[6] = 8, { [1] = { itemID = 2589, count = 30 } }
    __wfgWorld.items[2589].stack = 40
    BankFrame = CreateFrame("Frame", "BankFrame", UIParent) BankFrame:SetSize(400, 400) BankFrame:SetPoint("CENTER")
    VanguardDB.vendors = { count = 1, items = { [2589] = { { n = "Ada", z = "Goldshire", t = 1, l = true, p = 5, si = 1 } } } }`);
  addon.login();
  addon.fire("BANKFRAME_OPENED");
  addon.click("ns.GetModule('Errands').bankButton");
  addon.advance(1, 0.1);
  const findings = addon.textFit("BankFrame");
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.eval("ns.AuctionPrices.Record(2589, 60, ns.AuctionPrices.Now()) local AH = ns.GetModule('AuctionHelper') AH.PickEntry(AH.FINDS)");
  findings.push(...addon.textFit("Vanguard_AuctionShopping"));
  expect(addon.eval("return ns.GetModule('Errands').putBackButton:IsShown()"), "both buttons are up").toBe(true);
  expectFits("bank run and vendor finds", findings);
});
