// optionsreadable: the options window's reload tags, page reset, grouped Modules page and settings search (real Lua in the TEST-ONLY headless client).

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, loggedIn } from "./helpers.mjs";
import { moduleOn } from "./lifecycle-helpers.mjs";

// The row widget with this caption on the open page, its tab shown, as Lua source: `w`.
const FIND = (caption) => `local w for _, x in ipairs(__wfgStub.frames) do if x.label and x.label.__text == "${caption}" and ns.Options.RevealRow(x) then w = x end end`;

it("options: a setting that applies on reload wears a tag, not (reload) in its caption", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const tagged = addon.eval(`${FIND("Safer colours")} return { w ~= nil, w.tag and w.tag.__text, w.tag and w.tag:IsShown() }`);
  expect(tagged, "Safer colours has its tag and no suffix").toEqual([true, "reload", true]);
  const plain = addon.eval(`${FIND("Pixel-perfect scale")} return { w ~= nil, w.tag ~= nil }`);
  expect(plain, "a setting that applies at once has no tag").toEqual([true, false]);
  const tip = addon.eval(`${FIND("Safer colours")} w.__scripts.OnEnter(w) local out = {} for _, l in ipairs(GameTooltip.__lines) do out[#out + 1] = l.text end
    w.__scripts.OnLeave(w) return table.concat(out, "\\n")`);
  expect(tip, "hovering the row says when it takes effect").toMatch(/Takes effect after \/reload\./);
  addon.eval('ns.Options.JumpTo("Safer colours (reload)")');
  expect(addon.eval("return Vanguard_Options.found:IsShown()"), "a link written with the old caption still finds the row").toBe(true);
});

it("options: a reload-only module's switch wears a Reload to apply tag; a live one has none, its own-switch note after its name", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  const tagged = addon.eval(`${FIND("Unit frames")} return { w ~= nil, w.tag and w.tag.__text, w.tag and w.tag:IsShown() }`);
  expect(tagged, "the reload-only switch says it needs a reload").toEqual([true, "Reload to apply", true]);
  const tip = addon.eval(`${FIND("Unit frames")} w.__scripts.OnEnter(w) local t = GameTooltip.__lines[1] and GameTooltip.__lines[1].text w.__scripts.OnLeave(w) return t`);
  expect(tip, "hovering the switch says when it takes effect").toBe("Takes effect after /reload.");
  const live = addon.eval(`${FIND("Chat history")} local p = w.ownSwitchBox.__points.LEFT return { w.tag == nil, p.rel == w.label, p.relPoint }`);
  expect(live, "the live switch has no tag, and its own-switch note sits after its name").toEqual([true, true, "LEFT"]);
  const search = addon.eval(`local s = Vanguard_Options.search s:SetText("reload unit frames") s:GetScript("OnTextChanged")(s)
    local out = {} for _, l in ipairs(Vanguard_Options.results.lines) do if l:IsShown() then out[#out + 1] = l.caption.__text .. "|" .. l.page.__text end end return out`);
  expect(Object.values(search), "a search for reload finds the reload-only module's switch").toContain("Unit frames|Modules");
});

it("options: Reset this page asks, then puts back what changed on that page only", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("chat")');
  // Whether the Reset this page button is on.
  const enabled = () => addon.eval(`local on for _, x in ipairs(__wfgStub.frames) do if x.caption == "Reset this page" and x:IsVisible() then on = x:IsEnabled() end end return on`);
  expect(enabled(), "nothing changed: the button is off").toBe(false);
  addon.eval(`__click("Copy button in the chat's tab bar")`);
  expect(enabled(), "a changed setting turns it on").toBe(true);
  addon.eval('__click("Reset this page")');
  expect(addon.eval("return Vanguard_Question.title:GetText()"), "it names the page").toMatch(/Chat page/);
  addon.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no)');
  expect(enabled(), "No leaves the change and the button on").toBe(true);
  addon.eval('__click("Reset this page") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(enabled(), "Reset puts the default back and the button goes off again").toBe(false);
  addon.eval('ns.Options.Show("feedback")');
  expect(addon.eval(`for _, x in ipairs(__wfgStub.frames) do if x.caption == "Reset this page" and x:IsVisible() then return true end end return false`), "a page with no settings has none").toBe(false);
});

// The Reset this page check for one page: change `change` (Lua), see the button on, reset, read `read` (Lua).
function resetRoundTrip(addon, page, change, read) {
  addon.eval(`ns.Options.Show("${page}")`);
  // Whether the Reset this page button is on.
  const enabled = () => addon.eval(`local on for _, x in ipairs(__wfgStub.frames) do if x.caption == "Reset this page" and x:IsVisible() then on = x:IsEnabled() end end return on`);
  const before = addon.eval(read);
  addon.eval(change);
  addon.eval(`ns.Options.Show("${page}")`);
  const changed = enabled();
  addon.eval('__click("Reset this page") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  return { changed, restored: addon.eval(read), before, after: enabled() };
}

it.each([
  ["healing", "ns.Settings('RaidHealing').absorbs = false", "return ns.Settings('RaidHealing').absorbs", false],
  ["unitframes", "ns.Settings('UnitFrames').healthFormat = 'value' ns.Settings('UnitFrames').showLevel = false", "return { ns.Settings('UnitFrames').healthFormat, ns.Settings('UnitFrames').showLevel }", false],
  ["unitframes", "ns.Settings('UnitFrames').healthFormat = 'percent' ns.Settings('UnitFrames').showLevel = true", "return { ns.Settings('UnitFrames').healthFormat, ns.Settings('UnitFrames').showLevel }", true],
])("options: %s page switches reset to their default", (page, change, read, retail) => {
  const addon = loggedIn(CLICK_LUA, retail ? { client: RETAIL_CLIENT } : {});
  const out = resetRoundTrip(addon, page, change, read);
  expect([out.changed, out.after], "the change turns Reset this page on, and Reset turns it off").toEqual([true, false]);
  expect(out.restored, "Reset puts the page's default back").toEqual(out.before);
});

it("options: the Talents page level-up switch resets on Forever", () => {
  const addon = loggedIn(CLICK_LUA);
  const out = resetRoundTrip(addon, "talents", "ns.Settings('TalentPlanner').levelPrompt = false", "return ns.Settings('TalentPlanner').levelPrompt");
  expect([out.changed, out.restored, out.after], "unticked: Reset this page on; reset: ticked again").toEqual([true, true, false]);
});

it("options: the Action bars page's per-bar rows reset to each bar's own default", () => {
  const addon = loggedIn(CLICK_LUA);
  const read = "local b = ns.Settings('ActionBars').bars return { b[1].buttons, b[4].enabled, b[4].visibility, b[4].perRow }";
  const out = resetRoundTrip(addon, "actionbars", "local b = ns.Settings('ActionBars').bars b[1].buttons = 6 b[4].enabled = true b[4].visibility = 'always' b[4].perRow = 5", read);
  expect([out.changed, out.after], "only per-bar rows changed: Reset this page is on, then off").toEqual([true, false]);
  expect(out.restored, "bar 1 back to 12 buttons; bar 4 returns to off, mouseover, one per row").toEqual([12, false, "mouseover", 1]);
});

it("options: a shared button size other than 38 marks no bar's Button size changed, and leaves each bar on the shared size", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("ns.Settings('ActionBars').size = 46 ns.Options.Show('actionbars')");
  // How many bar cards' Button size rows show a reset arrow, of how many rows.
  const barDots = addon.eval(`local rows, dots = 0, 0 for _, w in ipairs(__wfgStub.frames) do
    if w.label and w.label.__text == "Button size" then rows = rows + 1 if w.reset and w.reset:IsShown() then dots = dots + 1 end end end return { rows, dots }`);
  expect(barDots, "the bars follow the shared size: no arrow that would pin 38 on one").toEqual([8, 0]);
});

it("options: the Modules page is grouped like the nav, and a filter shows the ones on or off", () => {
  // The Watch list, which starts off, switched on: Chat is then the only module off.
  const addon = loggedIn(CLICK_LUA, { savedVariables: moduleOn("WatchList") });
  // The Modules page's rows as "kind|caption".
  const rows = () => addon.eval(`local out = {} for _, r in ipairs(ns.Options.PAGES[2].rows()) do out[#out + 1] = r[1] .. "|" .. tostring(r[2]) end return out`);
  const all = rows();
  expect(all.filter((r) => r.startsWith("header|")).slice(0, 4), "headers follow the nav").toEqual(["header|Unit frames", "header|Raid frames", "header|Action bars", "header|Map and info"]);
  const names = addon.eval("return ns.ModuleNames()");
  expect(all.filter((r) => r.startsWith("module|")).length, "every module has exactly one switch").toBe(names.length);
  const stale = addon.eval(`local have = {} for _, n in ipairs(ns.ModuleNames()) do have[n] = true end
    local out = {} for _, g in ipairs(ns.Options.MODULE_GROUPS) do for _, n in ipairs(g[2]) do if not have[n] then out[#out + 1] = n end end end return out`);
  expect(Object.values(stale), "every module a group names exists (one in no group is listed under More)").toEqual([]);
  addon.eval('ns.SetModuleEnabled("Chat", false) ns.Options.Show("modules") ns.Options.PAGES[2].rows()[2][5]("off")');
  expect(addon.eval("return ns.Options.moduleFilter"), "the filter cycle sets the filter").toBe("off");
  expect(rows().filter((r) => !r.startsWith("text|")), "Off lists only the module that is off, under its group").toEqual(["cycle|Show", "header|Chat", "check|Every module in Chat", "module|Chat"]);
  addon.eval('ns.Options.PAGES[2].rows()[2][5]("on")');
  expect(rows().some((r) => r === "module|Chat"), "On leaves it out").toBe(false);
  addon.eval('ns.Options.moduleFilter = "all"');
});

it("options: search lists the settings that match under the box, opens one, and lists the changed ones", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  // Types into the search box.
  const search = (text) => addon.eval(`local s = Vanguard_Options.search s:SetText("${text}") s:GetScript("OnTextChanged")(s)`);
  // The results list: false while hidden, else its lines ("caption|page") and whether it says nothing matched.
  const list = () => addon.eval(`local r = Vanguard_Options.results if not r or not r:IsShown() then return false end
    local out = {} for _, l in ipairs(r.lines) do if l:IsShown() then out[#out + 1] = l.caption.__text .. "|" .. l.page.__text end end return { out, r.none:IsShown() }`);
  search("colour blind");
  expect(list()[0][0], "a word the caption doesn't say finds the setting, with its page").toBe("Safer colours|General");
  search("font size");
  expect(list()[0].some((l) => l.startsWith("Text size|")), "and so does font size").toBe(true);
  for (const spelling of ["colourblind", "colorblind", "colour-blind", "color-blind", "colour blindness"]) {
    search(spelling);
    expect(list()[0], "and so does the spelling " + spelling).toContain("Safer colours|General");
  }
  search("TEST-ONLY nothing");
  expect(list(), "no match says so").toEqual([{}, true]);
  search("");
  expect(list(), "an empty box hides the list").toBe(false);
  addon.eval(`ns.Options.Show("chat") __click("Copy button in the chat's tab bar")`);
  search("changed");
  expect(list()[0].some((l) => l.startsWith("Copy button in the chat's tab bar|")), "changed lists what differs from the default").toBe(true);
  addon.eval('Vanguard_Options.results.lines[1]:GetScript("OnClick")(Vanguard_Options.results.lines[1])');
  expect([addon.eval("return ns.Options.current"), addon.eval("return Vanguard_Options.found:IsShown()"), list()], "clicking a line opens its page, marks the row and hides the list").toEqual(["chat", true, false]);
  search("bars and bags");
  expect(list(), "a page title that matches lights the nav and lists no settings").toBe(false);
  search("swing");
  addon.eval("Vanguard_Options:Hide()");
  expect(addon.eval("return Vanguard_Options.results:IsShown()"), "closing the window closes the list").toBe(false);
});

// Fills in TEST-ONLY translations (English key -> text) before the window first opens, as a locale file would.
const translate = (addon, texts) => addon.eval(Object.entries(texts).map(([key, text]) => `ns.L[${JSON.stringify(key)}] = ${JSON.stringify(text)}`).join(" "));
// Types into the search box, then reads the results list's lines ("caption|page").
const searched = (addon, text) => addon.eval(`local s = Vanguard_Options.search s:SetText(${JSON.stringify(text)}) s:GetScript("OnTextChanged")(s)
  local out = {} for _, l in ipairs(Vanguard_Options.results.lines) do if l:IsShown() then out[#out + 1] = l.caption.__text .. "|" .. l.page.__text end end return out`);

it("options: a translated reload caption gives its last bracket to the reload tag, half-width or full-width", () => {
  const addon = loggedIn(CLICK_LUA);
  translate(addon, { "The /way command (reload)": "TEST-ONLY 世界地图坐标（重新加载）", "Minimap button drawer (reload)": "TEST-ONLY Knöpfe (Minikarte) (Neu laden)", "Icons on the minimap's corners (reload)": "TEST-ONLY ohne Klammer" });
  addon.eval('ns.Options.Show("map")');
  // The shown row with this caption: whether it is there and its tag's words.
  const row = (caption) => addon.eval(`${FIND(caption)} return { w ~= nil, w and w.tag and w.tag.__text }`);
  expect(row("TEST-ONLY 世界地图坐标"), "a full-width bracket goes to the tag").toEqual([true, "reload"]);
  expect(row("TEST-ONLY Knöpfe (Minikarte)"), "only the last bracket goes; one inside the caption stays").toEqual([true, "reload"]);
  expect(row("TEST-ONLY ohne Klammer"), "a translation with no bracket at its end keeps its words and still wears the tag").toEqual([true, "reload"]);
});

it("options: search finds a translated setting by its translation, its English caption and either language's keywords", () => {
  const addon = loggedIn(CLICK_LUA);
  const words = addon.eval('return ns.Options.KEYWORDS["safer colours"]');
  translate(addon, { "Safer colours (reload)": "TEST-ONLY Sicherere Farben (Neu laden)", [words]: "TEST-ONLY farbenblind" });
  addon.eval(`ns.Options.KEYWORDS["safer colours"] = "TEST-ONLY farbenblind"`);
  addon.slash("");
  const hit = ["TEST-ONLY Sicherere Farben|General"];
  expect(Object.values(searched(addon, "sicherere farben")), "by the translation").toEqual(hit);
  expect(Object.values(searched(addon, "safer colours")), "by the English caption").toContain(hit[0]);
  expect(Object.values(searched(addon, "farbenblind")), "by a translated keyword").toEqual(hit);
  expect(Object.values(searched(addon, "colorblind")), "by the English keyword").toEqual(hit);
});

it("options: the nav keeps a translated page lit for its English title, and the translated word for changed lists the changed settings", () => {
  const addon = loggedIn(CLICK_LUA);
  translate(addon, { changed: "TEST-ONLY geaendert", Modules: "TEST-ONLY Module" });
  addon.eval(`ns.Options.PAGES[2].title = "TEST-ONLY Module" ns.Options.Show("chat") __click("Copy button in the chat's tab bar")`);
  addon.eval('ns.Options.Search("modules")');
  expect(addon.eval("return ns.Options.matched.modules == true"), "the English title still matches the page").toBe(true);
  expect(Object.values(searched(addon, "test-only geaendert")).some((l) => l.startsWith("Copy button in the chat's tab bar|")), "the translated word lists what differs from the default").toBe(true);
});

it("options: every search keyword belongs to a real caption", () => {
  const addon = loggedIn(CLICK_LUA);
  const gone = addon.eval(`local have = {}
    for _, page in ipairs(ns.Options.PAGES) do for _, row in ipairs(ns.Options.RowsOf(page)) do if type(row[2]) == "string" then have[row[2]:lower()] = true end end end
    local out = {} for caption in pairs(ns.Options.KEYWORDS) do if not have[caption] then out[#out + 1] = caption end end return out`);
  expect(Object.values(gone), "a caption that was renamed takes its keywords with it").toEqual([]);
});

it("options: picking a camera zoom on the Game windows page sets it and the game's zoom", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("windows")');
  const clicked = addon.eval('return __click("Furthest camera zoom (the game\'s setting)")');
  const out = addon.eval(`return { camera = ns.GetModule("Quiet").settings.camera, cvar = tostring(GetCVar("cameraDistanceMaxZoomFactor")) }`);
  expect([clicked, out]).toEqual([true, { camera: 1.5, cvar: "1.5" }]);
});

// The Unit frames page's Reset this page on one client: Health as and Show levels, set away from the client's start, come back.
for (const [client, clientOption, format, level] of [["Forever", undefined, "percent", true], ["Retail", RETAIL_CLIENT, "value", false]]) {
  it(`options: Reset this page puts back Health as and Show levels on the Unit frames page (${client})`, () => {
    const addon = loggedIn(CLICK_LUA, { client: clientOption });
    addon.eval('ns.Options.Show("unitframes")');
    // The two saved values as a list.
    const read = () => addon.eval('local s = ns.Settings("UnitFrames") return { s.healthFormat, s.showLevel }');
    expect(read(), "a fresh profile starts the client's way").toEqual([format, level]);
    addon.eval(`local s = ns.Settings("UnitFrames") s.healthFormat = "${format === "percent" ? "value" : "percent"}" s.showLevel = ${!level}`);
    addon.eval('ns.Options.Show("unitframes") __click("Reset this page") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
    expect(read(), "Reset puts the client's start back").toEqual([format, level]);
  });
}

// Whether the Map and info page has a switch with this label, on a client.
const mapHas = (client, label) => loggedIn(CLICK_LUA, { client }).eval(`local page for _, p in ipairs(ns.Options.PAGES) do if p.key == "map" then page = p end end
  for _, row in ipairs(page.rows()) do if row[2] == "${label}" then return true end end return false`);

it("options: the Info strip's Ammo and Soul shards switches show on Forever only, where the strip draws them", () => {
  const labels = ["Ammo (hunters, warriors, rogues)", "Soul shards (warlocks)"];
  expect(labels.map((label) => mapHas(undefined, label)), "Forever has both").toEqual([true, true]);
  expect(labels.map((label) => mapHas(RETAIL_CLIENT, label)), "Retail has neither").toEqual([false, false]);
});

// Every row whose setter makes the options window wait for a reload but has no reload tag (page key | caption), found by
// flipping each setting and putting it back. Theme variant is tagged by its change, not by its row: only Safer colours needs a reload.
const UNTAGGED_RELOAD_ROWS = `
local O, out = ns.Options, {}
local flagged, real = false, O.NeedReload
O.NeedReload = function(...) flagged = true return real(...) end
local function waiting() return #O.ReloadWaiting() end
local function flipped(row, v)
  if row[1] == "check" then return not v end
  if row[1] == "slider" and type(row[3]) == "table" and row[3].min then return v == row[3].min and row[3].max or row[3].min end
  if row[1] == "cycle" and type(row[3]) == "table" then for _, c in ipairs(row[3]) do if c[1] ~= v then return c[1] end end end
end
for _, page in ipairs(O.PAGES) do
  for _, row in ipairs(O.RowsOf(page)) do
    local get, set
    if row[1] == "check" then get, set = row[3], row[4] elseif row[1] == "cycle" or row[1] == "slider" then get, set = row[4], row[5] end
    if set and type(get) == "function" and type(row[2]) == "string" and row.english ~= "Theme variant" then
      local ok, v = pcall(get)
      local nv = ok and flipped(row, v)
      if nv ~= nil and nv ~= false or (ok and row[1] == "check") then
        flagged = false
        local before = waiting()
        pcall(set, nv)
        local waits = flagged or waiting() > before
        pcall(set, v)
        if waits and not row.reload then out[#out + 1] = page.key .. " | " .. row.english end
      end
    end
  end
end
return table.concat(out, ", ")`;

it("hunt H44-13-50: every options row that waits for a reload wears the reload tag, on both clients", () => {
  for (const options of [undefined, { client: RETAIL_CLIENT }]) {
    const addon = loggedIn(CLICK_LUA, options);
    expect(addon.eval(UNTAGGED_RELOAD_ROWS), "no row waits for a reload without its tag").toBe("");
  }
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("raid")');
  expect(addon.eval(`${FIND("Hide the default raid frames")} return { w ~= nil, w.tag and w.tag.__text }`), "Hide the default raid frames wears the tag the window gives a marked row").toEqual([true, "reload"]);
  expect(addon.eval(`${FIND("Sort by role (tanks, healers, damage)")} return { w ~= nil, w.tag == nil }`), "Sort by role applies at once: no tag").toEqual([true, true]);
});

it("hunt H44-13-1 and H44-13-R2: searching 'changed' lights the pages that hold a changed setting and dims the rest, with or without a space", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general") __click("AFK scene")');
  // The nav's alpha for General (holds the change), Chat (does not) and Action bars (a text row there holds the word), and the number of hits.
  const search = (text) => addon.eval(`ns.Options.Search("${text}") local n = Vanguard_Options.nav
    return { n.general:GetAlpha(), n.chat:GetAlpha(), n.actionbars:GetAlpha(), #ns.Options.hits }`);
  for (const text of ["changed", "changed ", "  Changed "]) expect(search(text), `'${text}': General lit, the others dimmed, one hit`).toEqual([1, 0.35, 0.35, 1]);
});

it("hunt H44-13-2: on a translated client the English keywords of Safer colours still find it", () => {
  const addon = loggedIn(CLICK_LUA, { client: 'GetLocale = function() return "zhCN" end' });
  addon.eval('ns.Options.Show("general")');
  // The English captions of the settings the search lists for the text.
  const find = (text) => addon.eval(`local out = {} for _, h in ipairs((ns.Options.FindSettings(${JSON.stringify(text)}))) do out[#out + 1] = h.row.english end return out`);
  expect(Object.values(find("deuteranopia")), "an English word the translation dropped").toContain("Safer colours");
  expect(Object.values(find("animations")), "other settings' English keywords still work").toContain("Reduce motion (no fades or flashes)");
});

it("hunt H44-13-53: Restyle pet, stance and extra buttons counts as changed when unticked, resets with the page, and names its module in the footer", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("actionbars")');
  const row = `local row for _, page in ipairs(ns.Options.PAGES) do if page.key == "actionbars" then
    for _, r in ipairs(ns.Options.RowsOf(page)) do if r.english == "Restyle pet, stance and extra buttons" then row = r end end end end`;
  addon.eval(`${row} row[4](false)`);
  expect(addon.eval(`${row} return { ns.Options.RowChanged(row), ns.Settings("SpecialBars").skinStance, table.concat(ns.Options.ReloadWaiting(), ",") }`), "unticked: changed, all four off, the module waits").toEqual([true, false, "Pet, stance and extra buttons"]);
  addon.eval('__click("Reset this page") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(addon.eval(`${row} local s = ns.Settings("SpecialBars") return { ns.Options.RowChanged(row), s.skinPet, s.skinStance, s.skinPossess, s.skinExtra }`), "Reset this page puts all four back").toEqual([false, true, true, true, true]);
});

it("H45-7-3 options: Show bar 4 names Action bars in the reload notice, drops it when switched back, and Reset this page names it too", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("actionbars")');
  const row = `local row for _, page in ipairs(ns.Options.PAGES) do if page.key == "actionbars" then
    for _, r in ipairs(ns.Options.RowsOf(page)) do if r.english == "Show bar 4" then row = r end end end end`;
  // The footer notice and the modules waiting for a reload.
  const waiting = () => addon.eval("return { Vanguard_Options.notice:GetText(), table.concat(ns.Options.ReloadWaiting(), ',') }");
  addon.eval(`${row} row[4](not row[3]())`);
  expect(waiting(), "flipped: the notice names the module").toEqual(["Waiting for a reload: Action bars", "Action bars"]);
  addon.eval(`${row} row[4](not row[3]())`);
  expect(waiting()[1], "flipped back: nothing waits").toBe("");
  addon.eval(`${row} row[4](not row[3]())`);
  addon.eval('__click("Reset this page") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(waiting()[1], "Reset this page puts the bar back and the notice goes").toBe("");
});

it("hunt H44-13-81: searching for reset lists the real reset buttons, not every page's Reset this page", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // The captions the search lists for the text, "isReset" for a page's Reset this page.
  const found = (text) => addon.eval(`local out = {} for _, h in ipairs((ns.Options.FindSettings("${text}"))) do out[#out + 1] = h.row.isReset and "isReset" or h.caption end return out`);
  const reset = Object.values(found("reset"));
  expect(reset, "the page buttons are left out").not.toContain("isReset");
  expect(reset, "the settings stay").toEqual(expect.arrayContaining(["Reset theme", "Reset all positions"]));
  expect(Object.values(found("this page")), "and 'this page' lists nothing").toEqual([]);
});
