// options: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { moduleOn } from "./lifecycle-helpers.mjs";
import { BUFF_NAMES, CLICK_LUA, DATA_ENV, FAKE_FADES, UI_ENV, UNITS_ENV, bars, borderOf, button, calls, chatHas, expectErrors, isTok, key, loggedIn, marks, px, setCombat, spellNames, tok, tooltip, SETUP_DONE } from "./helpers.mjs";

it("options window", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV + "GetSpecialization = function() return 1 end", { client: RETAIL_CLIENT });
  addon.slash("");
  expect(addon.eval("return Vanguard_Options:IsShown()") === true, "/vg opens the options window").toBeTruthy();
  expect(addon.eval("return Vanguard_Options.reload:IsShown()") === false, "no reload button until something needs one").toBeTruthy();
  addon.eval("for _, w in ipairs(__wfgStub.frames) do if w.fill and w.__parent and w.__parent.hex and w.__scripts.OnClick then __swatches = (__swatches or 0) + 1 if __swatches == 2 then w.__scripts.OnClick(w) end end end");
  expect(addon.eval("return select(1, ns.Theme.Accent()) == ns.Theme.PRESETS.arcane[1]") === true, "the second swatch (arcane) sets the accent at once").toBeTruthy();
  expect(addon.eval('return __click("Snap to other frames")') && addon.eval("return ns.MoverOptions().snap") === false, "the snap check box turns snapping off").toBeTruthy();
  expect(addon.eval('return __click("Action bars")'), "the nav switches pages").toBeTruthy();
  expect(addon.eval('return __click("Show bar 6")') && addon.eval("return VanguardDB.profiles.Default.ActionBars.bars[6].enabled") === true, "check boxes change settings").toBeTruthy();
  expect(addon.eval("return Vanguard_Options.reload:IsShown()") === true, "a change that needs a reload shows the Reload button").toBeTruthy();
  expect(addon.eval('return __click("Visibility")') && addon.eval("return VanguardDB.profiles.Default.ActionBars.bars[6].visibility") === "mouseover", "cycle buttons step through choices (on Bar 6's card, still showing)").toBeTruthy();
  expect(addon.eval('return __click("Bar backing") and VanguardDB.profiles.Default.ActionBars.backing'), "the Bar backing cycle steps from Follow the theme to Always").toBe("on");
  expect(addon.eval('return __click("Button size")') && addon.eval("return VanguardDB.profiles.Default.ActionBars.bars[6].size") === 40, "the shown bar's size slider starts at the shared size and steps by 2").toBeTruthy();
  addon.eval('__click("Modules")');
  // The Modules page's row for unit frames: its description, and clicking it.
  const moduleRow = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.desc and w.label.__text == "Unit frames" and ns.Options.RevealRow(w) then
    local desc = w.desc.__text w.__scripts.OnClick(w, "LeftButton") return desc end end`);
  expect(moduleRow, "each module has a name and a line on what it does").toMatch(/^Player, target/);
  expect(addon.eval("return ns.ModuleEnabled('UnitFrames')"), "modules can be turned off").toBe(false);
  addon.eval('__click("Profiles")');
  expect(addon.eval('return __click("Export profile")') && addon.eval("return Vanguard_TextEdit:GetText():sub(1, 4)") === "VG1:", "Export profile shows the string").toBeTruthy();
  expect(addon.eval('return __click("Use this profile for this spec")') && addon.eval("return VanguardCharDB.specProfiles[1]") === "Default", "the spec button maps this spec").toBeTruthy();
  addon.eval('ReloadUI = function() __reloaded = true end; Vanguard_Options.reload:GetScript("OnClick")(Vanguard_Options.reload)');
  expect(addon.eval("return __reloaded") === true, "Reload UI reloads").toBeTruthy();
  addon.slash("options");
  expect(addon.eval("return Vanguard_Options:IsShown()") === false, "/vg options toggles it closed").toBeTruthy();
  addon.eval('Vanguard_OnAddonCompartmentClick("Vanguard", "RightButton")');
  expect(addon.eval("return ns.Unlocked()") === true, "right-clicking the addons button toggles moving frames").toBeTruthy();
  addon.eval('Vanguard_OnAddonCompartmentClick("Vanguard", "LeftButton")');
  expect(addon.eval("return Vanguard_Options:IsShown()") === true, "left-clicking it opens the options").toBeTruthy();
});

it("options: right-clicking the addons button in a fight says why the frames did not unlock", () => {
  const addon = loggedIn();
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, true);
  addon.eval('Vanguard_OnAddonCompartmentClick("Vanguard", "RightButton")');
  expect(addon.eval("return ns.Unlocked()"), "nothing unlocks in a fight").toBe(false);
  expect(chatHas(addon, /Not in a fight: try again after it\./), "and the click says it is the fight").toBe(true);
});

it("options: pointing at the addons button says the version, what each click does and the errors caught", () => {
  const addon = loggedIn();
  // Hovers the addons button: the tooltip's lines and whether it shows; then leaves it.
  const hover = () => addon.eval(`local b = CreateFrame("Button") __b = b Vanguard_OnAddonCompartmentEnter("Vanguard", b)
    local out = {} for _, l in ipairs(GameTooltip.__lines) do out[#out + 1] = l.text end return { out, GameTooltip:IsShown() }`);
  const version = addon.eval("return ns.AddonVersion()");
  expect(hover(), "no errors: the version and the clicks").toEqual([[`Vanguard ${version}`, "Left-click: options · Right-click: move frames (out of combat)"], true]);
  addon.eval('Vanguard_OnAddonCompartmentLeave("Vanguard", __b)');
  expect(addon.eval("return GameTooltip:IsShown()"), "leaving hides it").toBe(false);
  addon.eval('ns.errors[1] = { text = "TEST-ONLY" }');
  expect(hover()[0][2], "an error caught: a line says so").toBe("1 error caught this session (/vg errors)");
  addon.eval('ns.errors[2] = { text = "TEST-ONLY 2" }');
  expect(hover()[0][2], "and counts them").toBe("2 errors caught this session (/vg errors)");
  addon.eval('GameTooltip:SetOwner(UIParent) GameTooltip:Show() Vanguard_OnAddonCompartmentLeave("Vanguard", __b)');
  expect(addon.eval("return GameTooltip:IsShown()"), "a tooltip another frame owns by now stays").toBe(true);
  addon.eval("GameTooltip = nil");
  expect(addon.eval('Vanguard_OnAddonCompartmentEnter("Vanguard", __b) Vanguard_OnAddonCompartmentLeave("Vanguard", __b) local n = #ns.errors ns.errors[1], ns.errors[2] = nil, nil return n'), "a client without the tooltip: nothing breaks (no third error)").toBe(2);
});

it("options: an error from clicking or pointing at the addons button is caught and kept, not left to the game", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Toggle = function() error("TEST-ONLY toggle") end');
  addon.eval('Vanguard_OnAddonCompartmentClick("Vanguard", "LeftButton")');
  expect(addon.eval("return #ns.errors"), "the click's error reaches the error list").toBe(1);
  expectErrors("addons button click: eval:2: TEST-ONLY toggle");
  addon.eval('ns.AddonVersion = function() error("TEST-ONLY version") end Vanguard_OnAddonCompartmentEnter("Vanguard", CreateFrame("Button"))');
  expectErrors("addons button hover: eval:2: TEST-ONLY version");
  addon.eval('GameTooltip.GetOwner = function() error("TEST-ONLY owner") end Vanguard_OnAddonCompartmentLeave("Vanguard", CreateFrame("Button"))');
  expectErrors("addons button leave: eval:2: TEST-ONLY owner");
});

it("options: the window opens three quarters of the screen tall (the screen less 50 at most, 600 at least) and fits again after a screen change", () => {
  const addon = loggedIn();
  addon.slash("");
  // The window's height, and whether it is the height given rounded to whole pixels.
  const tall = (h) => addon.eval(`return Vanguard_Options:GetHeight() == ns.Theme.PixelRound(Vanguard_Options, ${h}, true)`);
  expect(tall(810), "on the 1080 screen: 810").toBe(true);
  // Gives UIParent a new height and lets the game say the screen changed.
  const screen = (h) => { addon.eval(`UIParent:SetSize(1920, ${h})`); addon.fire("DISPLAY_SIZE_CHANGED"); addon.update(0.1); };
  screen(700);
  expect(tall(600), "a 700 screen: never under 600").toBe(true);
  screen(1000);
  expect(tall(750), "a 1000 screen: three quarters again").toBe(true);
  screen(620);
  expect(tall(600), "a 620 screen: still 600, as before (the nav is sized for it)").toBe(true);
  addon.eval('Vanguard_Options:Hide() Vanguard_Options:ClearAllPoints()');
  screen(1080);
  expect([tall(810), addon.eval("return Vanguard_Options:GetPoint() ~= nil")], "a closed window is placed again too").toEqual([true, true]);
  addon.eval("UIParent:SetSize(1920, 1080)");
});

it("options window: nav, search, controls, footer", () => {
  const addon = loggedIn(CLICK_LUA + "GetAddOnMetadata = function(_, key) return key == 'Version' and 'TEST-ONLY-9.9' or nil end");
  addon.eval('ns.Options.Show("general")');
  const nav = addon.eval(`local out = {}
    for k, b in pairs(Vanguard_Options.nav) do out[k] = { icon = b.icon.__texture, rail = b.rail:IsShown(), text = b.text:GetText() } end
    return out`);
  expect(/Icons\\NavGeneral$/.test(nav.general.icon) && /Icons\\NavHealing$/.test(nav.healing.icon), "every nav entry has its icon").toBeTruthy();
  expect(nav.general.rail === true && nav.raid.rail === false, "the current page gets the accent rail").toBeTruthy();
  expect(addon.eval("return Vanguard_Options.notice:IsShown() or Vanguard_Options.reload:IsShown()") === false, "no reload notice until something needs one").toBeTruthy();
  expect(/TEST-ONLY-9\.9/.test(addon.eval("return Vanguard_Options.version:GetText()")), "the footer shows the version").toBeTruthy();
  addon.eval('ns.Options.Search("dispel")');
  expect(addon.eval("return Vanguard_Options.nav.raid:GetAlpha()") === 1 && addon.eval("return Vanguard_Options.nav.general:GetAlpha()") === 0.35, "search dims pages without a match").toBeTruthy();
  addon.eval('Vanguard_Options.search:GetScript("OnEnterPressed")(Vanguard_Options.search)');
  expect(addon.eval("return ns.Options.current") === "raid", "Enter in the search opens the first match").toBeTruthy();
  addon.eval('ns.Options.Search("")');
  expect(addon.eval("return Vanguard_Options.nav.general:GetAlpha()") === 1, "clearing the search brings every page back").toBeTruthy();
  addon.eval('ns.Options.Show("bars")');
  const seg = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.segments and w.label:GetText() == "Numbers" then
      w.segments[2]:GetScript("OnClick")(w.segments[2]) return { value = VanguardDB.profiles.Default.DataBars.text, on = w.segments[2].fill.shown, off = w.segments[1].fill.shown } end end`);
  expect(seg.value === "always" && seg.on === true && seg.off === false, "clicking a segment picks it and lights it").toBeTruthy();
  addon.eval('ns.Options.Show("windows")');
  const dd = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.dropdown and w.label:GetText() == "Tooltip position" then
      w.dropdown:GetScript("OnClick")(w.dropdown)
      local m = Vanguard_Menu
      local shown = m:IsShown()
      m.items[2]:GetScript("OnClick")(m.items[2])
      return { shown = shown, count = #m.items, value = VanguardDB.profiles.Default.Tooltips.anchor, closed = not m:IsShown(), text = w.dropdown.text:GetText() } end end`);
  expect(dd.shown && dd.count === 3 && dd.value === "cursor" && dd.closed && dd.text === "At the cursor", "a dropdown opens a menu of its choices; picking one sets it and closes the menu").toBeTruthy();
  addon.eval('ns.Options.Show("general")');
  const slider = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.track and w.value and w.label:GetText() == "Text size" then
      w.set(0.95) w:Refresh()
      return { v = ns.Theme.Settings().textScale, text = w.value:GetText() } end end`);
  expect(Math.abs(slider.v - 0.95) < 1e-9 && slider.text === "95%", "the Text size slider sets 95% and shows the value").toBeTruthy();
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.hex then w.hex:SetText("#5aa2f0") w.hex:GetScript("OnEnterPressed")(w.hex) end end`);
  expect(addon.eval("return select(1, ns.Theme.Accent()) == ns.Theme.PRESETS.arcane[1]") === true, "typing a hex color in the accent box sets it").toBeTruthy();
  expect(addon.eval("return Vanguard_Options.notice:IsShown() and Vanguard_Options.reload:IsShown()") === true, "a reload-only change shows the notice and the Reload now button").toBeTruthy();
  const profiles = addon.eval(`ns.CreateProfile = ns.CreateProfile VanguardDB.profiles["TEST-ONLY Healer"] = {}
    local d = Vanguard_Options.profile d:GetScript("OnClick")(d)
    local texts = {} for i, b in ipairs(Vanguard_Menu.items) do if b:IsShown() then texts[#texts + 1] = b.text:GetText() end end
    Vanguard_Menu.items[2]:GetScript("OnClick")(Vanguard_Menu.items[2])
    return { texts = texts, now = ns.SelectedProfileName(), running = ns.ProfileName() }`);
  expect(profiles.texts.length === 2 && profiles.now === "TEST-ONLY Healer" && profiles.running === "Default", "the header's profile dropdown lists profiles and stages the switch (on reload)").toBeTruthy();
});

it("options slider, search, scroll, special bars and profile switch", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const scale = addon.eval(`
    local row
    for _, w in ipairs(__wfgStub.frames) do
      if w.track and w.min and w.label and w.label.__text == "Text size" then row = w end
    end
    row.set(row.max)
    row:GetScript("OnClick")(row)
    local wrapped = row.get()
    -- TEST-ONLY track geometry, and a cursor halfway along it.
    row.track.__left, row.track.__width = 0, 100
    GetCursorPosition = function() return 50 end
    row.track:GetScript("OnMouseDown")()
    __wfgStub.update(0.05)
    row.track:GetScript("OnMouseUp")()
    local dragged = row.get()
    Vanguard_Options.search:SetText("")
    Vanguard_Options.search:GetScript("OnTextChanged")(Vanguard_Options.search)
    local hint = Vanguard_Options.search.hint:IsShown()
    for _, w in ipairs(__wfgStub.frames) do
      if w.__scrollChild and w.__scripts.OnMouseWheel then
        -- TEST-ONLY page taller than its view, so the wheel can scroll.
        w.__height, w.__scrollChild.__height = 100, 800
        w:GetScript("OnMouseWheel")(w, -1)
      end
    end
    return { wrapped = wrapped, dragged = dragged, hint = hint }
  `);
  expect(scale.wrapped === 0.7 && Math.abs(scale.dragged - 1) < 1e-9 && scale.hint === true, "a slider wraps at the max, drags with the cursor, and the search hint shows while empty").toBeTruthy();
  expect(addon.eval('ns.Options.Show("actionbars") return __click("Restyle pet, stance and extra buttons")') === true, "the special-bars switch is on the action bar page").toBeTruthy();
  expect(addon.eval("return VanguardDB.profiles.Default.SpecialBars.skinPet") === false, "it turns pet, stance and extra bars off together").toBeTruthy();
});

// The visible profile row for a name: its caption and which buttons it has.
const profileRow = (addon, name) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.label and type(w.label.__text) == "string" and w.label.__text:sub(1, #"${name}") == "${name}" and w.card and ns.Options.RevealRow(w) then
    return { w.label.__text, w.use ~= nil, w.copy ~= nil, w.delete ~= nil } end end`);

// Clicks one of a profile row's buttons.
const profileButton = (addon, name, button) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.label and w.label.__text == "${name}" and w.card and ns.Options.RevealRow(w) then local b = w.${button} b:GetScript("OnClick")(b) return b.text.__text end end`);

// Presses the shown question's Yes (the one its kind picked).
const answerYes = (addon) => addon.eval('Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');

// Runs one of a profile row's button scripts (OnEnter, OnLeave) and returns the tooltip: shown, first line.
const profileHover = (addon, name, button, script) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.label and w.label.__text == "${name}" and w.card and ns.Options.RevealRow(w) then local b = w.${button} b:GetScript("${script}")(b)
    return { GameTooltip:IsShown(), (GameTooltip.__lines[1] or {}).text or false } end end`);

it("options: Delete, Copy here, Reset profile and Start over say what they lose; a reset asks and keeps a copy", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.NewProfile("TEST-ONLY Tank") ns.Profile().Chat = { background = false } ns.Options.Show("profiles")');
  expect(profileHover(addon, "TEST-ONLY Tank", "delete", "OnEnter"), "Delete's tooltip").toEqual([true, "Deletes profile TEST-ONLY Tank for every character on this account. It can't be undone."]);
  expect(profileHover(addon, "TEST-ONLY Tank", "copy", "OnEnter"), "Copy here's tooltip").toEqual([true, "Replaces every setting in profile Default with profile TEST-ONLY Tank's. It can't be undone."]);
  expect(profileHover(addon, "TEST-ONLY Tank", "copy", "OnLeave")[0], "leaving hides it").toBe(false);
  addon.eval("GameTooltip = nil");
  expect(addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.delete and ns.Options.RevealRow(w) then w.delete:GetScript("OnEnter")(w.delete) w.delete:GetScript("OnLeave")(w.delete) return true end end'), "a client without the tooltip shows none, without an error").toBe(true);
  addon.eval('__click("Reset profile")');
  expect(addon.eval("return Vanguard_Question.title:GetText()"), "Reset profile asks, saying what is lost and where the copy goes")
    .toBe("Reset this profile? Every setting in profile Default goes back to Vanguard's defaults, for every character that uses it. A copy is kept as profile Default backup.");
  addon.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no)');
  expect(addon.eval("return { VanguardDB.profiles.Default.Chat.background, VanguardDB.profiles['Default backup'] == nil }"), "No changes nothing").toEqual([false, true]);
  addon.eval('__click("Reset profile") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(addon.eval("return { VanguardDB.profiles.Default.Chat == nil, VanguardDB.profiles['Default backup'].Chat.background, Vanguard_Options.reload:IsShown() }"), "Reset backs the profile up, then resets it for the reload").toEqual([true, false, true]);
  expect(chatHas(addon, /Profile Default as it was is saved as profile Default backup\./), "and says where the copy went").toBe(true);
});

it("H46-4-4 the footer's reload notice follows the staged profile switch: gone when Use takes it back, shown when a command stages one", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = {}, Raid = {} }\n" });
  addon.slash("profile Raid");
  addon.eval('ns.Options.Show("profiles")');
  // The staged switch, whether the footer's notice and Reload button show, and the notice's text.
  const notice = () => addon.eval("return { tostring(ns.ProfileAfterReload()), Vanguard_Options.notice:IsShown(), Vanguard_Options.notice:GetText(), Vanguard_Options.reload:IsShown() }");
  expect(notice(), "a switch staged by /vg shows the notice when the window opens").toEqual(["Raid", true, "Some changes need a reload", true]);
  addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.use and w.label and w.label.__text:find("^Default") and ns.Options.RevealRow(w) then w.use:GetScript("OnClick")(w.use) end end');
  expect(notice(), "Use on the running profile takes the switch back and the notice goes").toEqual(["nil", false, "", false]);
  addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.use and w.label and w.label.__text:find("^Raid") and ns.Options.RevealRow(w) then w.use:GetScript("OnClick")(w.use) end end');
  expect(notice()[1], "Use on another profile shows it again").toBe(true);
});

it("options: after Copy here or Reset profile on the profile in use, the footer says to reload before changing more", () => {
  // The footer's reload notice: shown, and its text.
  const notice = (addon) => addon.eval("return { Vanguard_Options.notice:IsShown(), Vanguard_Options.notice:GetText() }");
  const staged = loggedIn(CLICK_LUA);
  staged.eval('ns.NewProfile("TEST-ONLY Healer") ns.NewProfile("TEST-ONLY Tank") ns.Options.Show("profiles")');
  profileButton(staged, "TEST-ONLY Tank", "use");
  profileButton(staged, "TEST-ONLY Healer", "copy");
  answerYes(staged);
  expect(notice(staged), "Copy here into the staged profile leaves the profile on screen alone: the usual notice").toEqual([true, "Some changes need a reload"]);
  const copied = loggedIn(CLICK_LUA);
  copied.eval('ns.NewProfile("TEST-ONLY Healer") ns.Options.Show("profiles")');
  profileButton(copied, "TEST-ONLY Healer", "copy");
  answerYes(copied);
  expect(notice(copied), "Copy here into the profile in use: the modules keep its old settings until the reload").toEqual([true, "Profile replaced: reload before you change more"]);
  const reset = loggedIn(CLICK_LUA);
  reset.eval('ns.Options.Show("profiles") __click("Reset profile") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(notice(reset), "Reset profile says the same").toEqual([true, "Profile replaced: reload before you change more"]);
  const startOver = loggedIn(CLICK_LUA);
  startOver.eval('ns.Options.Show("profiles") __click("Start over: reset and run setup") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(notice(startOver), "so does Start over").toEqual([true, "Profile replaced: reload before you change more"]);
  const typed = loggedIn(CLICK_LUA);
  typed.eval('ns.NewProfile("TEST-ONLY Healer")');
  typed.slash("profile copy TEST-ONLY Healer");
  typed.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  typed.eval('ns.Options.Show("profiles")');
  expect(notice(typed), "and /vg profile copy, the window opened after it").toEqual([true, "Profile replaced: reload before you change more"]);
});
// A profile per spec (or talent group), the Profiles page open on Default, then a switch staged from outside it.
const STAGED_SV = `VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, ["TEST-ONLY Raid"] = { Chat = { background = true } }, ["TEST-ONLY Old"] = { Chat = { background = false } } } }
VanguardCharDB = { setupDone = true, profile = "Default", specProfiles = { [2] = "TEST-ONLY Raid" } }`;
for (const [label, client, stage] of [
  ["a Retail spec change", RETAIL_CLIENT, (a) => { a.eval("__spec = 2"); a.fire("PLAYER_SPECIALIZATION_CHANGED", "player"); }],
  ["a Forever talent group swap", "", (a) => { a.eval("__wfgWorld.specGroup = 2"); a.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1); }],
  ["/vg profile", "", (a) => a.slash("profile TEST-ONLY Raid")],
]) {
  it(`options: after ${label} stages a profile, the open Profiles page and Copy here name the staged one`, () => {
    const addon = createAddon({ client, savedVariables: STAGED_SV });
    addon.eval(CLICK_LUA + (client ? "GetSpecialization = function() return __spec end __spec = 1" : "__wfgWorld.spec = 1 __wfgWorld.specGroup = 1"));
    addon.login();
    addon.eval('ns.Options.Show("profiles")');
    stage(addon);
    expect(profileRow(addon, "TEST-ONLY Raid  (after reload)")[0], "the staged profile is marked").toBe("TEST-ONLY Raid  (after reload)");
    expect(profileRow(addon, "Default  (in use until reload)")[0], "and the one running until then").toBe("Default  (in use until reload)");
    expect(profileHover(addon, "TEST-ONLY Old", "copy", "OnEnter")[1], "Copy here names the profile it writes into")
      .toBe("Replaces every setting in profile TEST-ONLY Raid with profile TEST-ONLY Old's. It can't be undone.");
  });
}

it("options: after setup forks a profile of its own, the built Profiles page marks it and Copy here names it", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.NewProfile("TEST-ONLY Tank") ns.Options.Show("profiles") ns.Options.Hide()');
  addon.eval('ns.Setup.ApplyProfile("new")');
  addon.eval('ns.Options.Show("profiles")');
  expect(profileRow(addon, "Tester")[0], "the new profile is marked in use").toBe("Tester  (in use)");
  expect(profileRow(addon, "Default"), "and Default is a plain row again").toEqual(["Default", true, true, true]);
  expect(profileHover(addon, "TEST-ONLY Tank", "copy", "OnEnter")[1], "Copy here names the profile it writes into")
    .toBe("Replaces every setting in profile Tester with profile TEST-ONLY Tank's. It can't be undone.");
});
it("options: profiles in the window", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.NewProfile("TEST-ONLY Healer") ns.NewProfile("TEST-ONLY Tank") ns.Options.Show("profiles")');
  expect(profileRow(addon, "Default"), "the profile in use is marked and has no buttons").toEqual(["Default  (in use)", false, false, false]);
  expect(profileRow(addon, "TEST-ONLY Healer"), "every other profile can be used, copied here or deleted").toEqual(["TEST-ONLY Healer", true, true, true]);
  expect([profileButton(addon, "TEST-ONLY Tank", "delete"), addon.eval("return Vanguard_Question:IsShown()")], "Delete asks first, and keeps its label").toEqual(["Delete", true]);
  expect(addon.eval('return VanguardDB.profiles["TEST-ONLY Tank"] ~= nil'), "and deletes nothing yet").toBe(true);
  answerYes(addon);
  expect([addon.eval('return VanguardDB.profiles["TEST-ONLY Tank"] == nil'), profileRow(addon, "TEST-ONLY Tank")], "Yes deletes it, and the page rebuilds without it").toEqual([true, null]);
  addon.eval('VanguardDB.profiles["TEST-ONLY Healer"].Chat = { background = false }');
  profileButton(addon, "TEST-ONLY Healer", "copy");
  answerYes(addon);
  expect(addon.eval("return VanguardDB.profiles.Default.Chat.background"), "Copy here (after its question) copies that profile's settings over this one").toBe(false);
  profileButton(addon, "TEST-ONLY Healer", "use");
  expect([addon.eval("return ns.ProfileName()"), addon.eval("return ns.SelectedProfileName()"), profileRow(addon, "TEST-ONLY Healer"), addon.eval("return Vanguard_Options.reload:IsShown()")], "Use stages the switch (it applies on reload): the profile on screen stays, the chosen one is marked and has no buttons")
    .toEqual(["Default", "TEST-ONLY Healer", ["TEST-ONLY Healer  (after reload)", false, false, false], true]);
  expect(profileRow(addon, "Default"), "the profile running until then can only be taken back with Use").toEqual(["Default  (in use until reload)", true, false, false]);
  expect(addon.eval('return ns.DeleteProfile("TEST-ONLY Healer")'), "the staged profile can't be deleted").toBe(false);
  addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.use and w.label.__text == "Default  (in use until reload)" and ns.Options.RevealRow(w) then w.use:GetScript("OnClick")(w.use) end end');
  expect([addon.eval("return ns.PendingProfileName()"), profileRow(addon, "Default")[0]], "Use on the running profile takes the switch back").toEqual([null, "Default  (in use)"]);
  profileButton(addon, "TEST-ONLY Healer", "use");
  // The new-profile row: types a name and presses Create (or Enter); returns the row's caption.
  const create = (name, enter) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.input and w.create and ns.Options.RevealRow(w) then
    w.input:SetText("${name}") local b = ${enter ? "w.input" : "w.create"} b:GetScript(${enter ? '"OnEnterPressed"' : '"OnClick"'})(b) return w.label.__text end end`);
  expect(create("TEST-ONLY Bad/Name"), "a bad name says why").toBe("Name taken or not allowed");
  expect([create("   "), create("Default ")], "blank, or a name with a space at an end: refused").toEqual(["Name taken or not allowed", "Name taken or not allowed"]);
  // The caption text and colour token of the newest new-profile row (the page now, not a dropped page's).
  const caption = () => addon.eval(`local out for _, w in ipairs(__wfgStub.frames) do if w.input and w.create then out = { w.label.__text, ns.Theme.ColorToken(w.label) } end end return out`);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.input and w.create and ns.Options.RevealRow(w) then w.input:SetText("TEST-ONLY Fine") __wfgStub.runScript(w.input, "OnTextChanged", "TEST-ONLY Fine", true) end end`);
  expect(caption(), "editing the name puts the caption back after a refusal").toEqual(["New profile", "text2"]);
  create("   ");
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.input and w.create and ns.Options.RevealRow(w) then w:Hide() end end`);
  expect(caption()[0], "leaving the page puts it back too").toBe("New profile");
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.input and w.create then w:Show() end end`);
  create("TEST-ONLY Leveling", true);
  expect([addon.eval("return ns.SelectedProfileName()"), profileRow(addon, "TEST-ONLY Leveling")[0], profileRow(addon, "TEST-ONLY Healer")[0]], "a good name makes the profile and stages the switch to it").toEqual(["TEST-ONLY Leveling", "TEST-ONLY Leveling  (after reload)", "TEST-ONLY Healer"]);
  addon.eval('ns.Options.ShowTab("Profile")');
  expect(addon.texts("This character uses Default until you reload, then TEST-ONLY Leveling.").length, "and the Profile tab says what is used until then").toBe(1);
  addon.eval('ns.Options.Hide() ns.Options.RebuildPage("profiles")');
  expect(addon.eval("return Vanguard_Options:IsShown()"), "rebuilding a page while the window is closed doesn't open it").toBe(false);
});

it("options: search jumps to the row, and the page edges fade", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  // Types into the search box and presses Enter.
  const search = (text) => addon.eval(`local s = Vanguard_Options.search s:SetText("${text}") s:GetScript("OnTextChanged")(s) s:GetScript("OnEnterPressed")(s)`);
  search("swing timer");
  // The current page and the found row: page key, its caption, the page's scroll, the wash shown.
  const found = () => addon.eval(`local f = Vanguard_Options.found local w for _, x in ipairs(__wfgStub.frames) do if x.found == f and f then w = x end end
    return { ns.Options.current, w and w.caption, f ~= nil and f:IsShown() }`);
  expect(found(), "Enter opens the first page that matches and marks the row").toEqual(["modules", "Swing timer", true]);
  expect(addon.eval("return Vanguard_Options.found:GetAlpha() == ns.Theme.ALPHA.found"), "the wash is the theme's found alpha").toBe(true);
  search("bars and bags");
  expect(found()[2], "a new search clears the old mark (a page title match marks no row)").toBe(false);
  search("TEST-ONLY nothing matches");
  expect(addon.eval("return ns.Options.current"), "no match: Enter stays put").toBe("bars");
  addon.eval('ns.Options.current = "nowhere" ns.Options.JumpTo("swing")');
  addon.eval('ns.Options.Show("unitframes")');
  // The page's view: its edges, after scrolling to a place on a TEST-ONLY page 700 taller than the view (the view is
  // anchored top and bottom, so its height is the laid-out one).
  const edges = (y) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.fadeTop and ns.Options.RevealRow(w) then
    w.__scrollChild.__height = w:GetHeight() + 700 w:SetVerticalScroll(${y}) w:GetScript("OnMouseWheel")(w, 0) return { w.fadeTop:IsShown(), w.fadeBottom:IsShown() } end end`);
  expect(edges(0), "at the top: only the bottom edge fades").toEqual([false, true]);
  expect(edges(300), "midway: both").toEqual([true, true]);
  expect(edges(700), "at the bottom: only the top").toEqual([true, false]);
});

it("options: search reads each page's rows once per opening; a rebuilt page leaves no orphan rows", () => {
  const addon = loggedIn(CLICK_LUA);
  // Counts each page's rows() calls (a TEST-ONLY spy around every page's own builder).
  addon.eval("__rows = {} for _, p in ipairs(ns.Options.PAGES) do local real = p.rows p.rows = function() __rows[p.key] = (__rows[p.key] or 0) + 1 return real() end end");
  // The rows() calls so far for the general and profiles pages, then reset.
  const reads = () => addon.eval("local r = { __rows.general or 0, __rows.profiles or 0 } __rows = {} return r");
  addon.eval('ns.NewProfile("TEST-ONLY Healer") ns.Options.Show("profiles")');
  reads();
  // How many rows the open page shows (each row keeps its card and its place on the page).
  const shown = () => addon.frames("w.card ~= nil and w.pageY ~= nil and ns.Options.RevealRow(w)").length;
  const rows = shown();
  addon.eval("__old = {} for _, w in ipairs(__wfgStub.frames) do if w.card and w.pageY and ns.Options.RevealRow(w) and w.Refresh then __old[#__old + 1] = w end end");
  for (const text of ["h", "he", "hea", "heal"]) addon.eval(`ns.Options.Search("${text}")`);
  expect([reads(), addon.eval("return ns.Options.matched.profiles")], "the first keystroke reads a page not built yet once (the page list carries no dots to read them sooner); the next three read none, and still find a profile's name").toEqual([[1, 0], true]);
  addon.eval('ns.Options.RebuildPage("profiles")');
  expect([shown(), reads()], "a rebuilt page replaces its rows: the page shows as many, the profiles page read again to build it").toEqual([rows, [0, 1]]);
  const stale = addon.eval("local n = 0 for _, w in ipairs(__old) do w.Refresh = function() n = n + 1 end end ns.Options.Refresh() return { #__old > 0, n }");
  expect(stale, "the thrown-away rows are no longer refreshed").toEqual([true, 0]);
  // ns.NewProfile rebuilds the Profiles page itself (H45-23-80).
  addon.eval('ns.NewProfile("TEST-ONLY Tank") ns.Options.Search("tank")');
  expect([shown(), addon.eval("return ns.Options.matched.profiles"), reads()], "a new profile: one more row, found by the search; only the rebuilt page is read again, once (to build it, mark its dot and search it)").toEqual([rows + 1, true, [0, 1]]);
  addon.eval('ns.Options.Search("tan")');
  expect(reads(), "the next keystroke reads nothing").toEqual([0, 0]);
  addon.eval('ns.Options.Hide() Vanguard_Options:Hide() ns.Options.Show() ns.Options.Search("tan")');
  expect(reads(), "opening the window again reads afresh the pages not built yet; a built page keeps the rows it shows").toEqual([1, 0]);
});

it("options: a search hit scrolls to its row and marks it after the window was closed and opened again", () => {
  const addon = loggedIn(CLICK_LUA);
  // Searches, opens the first hit and says which row is marked: its caption, or false.
  const openHit = (text) => addon.eval(`ns.Options.Search(${JSON.stringify(text)})
    local hit = ns.Options.hits[1]
    ns.Options.OpenHit(hit)
    for _, w in ipairs(__wfgStub.frames) do if w.found and w.found == Vanguard_Options.found and w.found:IsShown() and w.source == hit.row then return w.caption end end
    return false`);
  addon.eval('ns.Options.Show("general")');
  expect(openHit("interface sounds"), "the first opening marks the row").toBe("Interface sounds");
  addon.eval("ns.Options.Hide() Vanguard_Options:Hide() ns.Options.Show()");
  expect(openHit("reduce motion"), "after a reopen a row on a page built before is marked too").toMatch(/^Reduce motion/);
});

it("options: a search hit still opens its tab and marks its row after Text size rebuilt the page", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  addon.eval(`for _, page in ipairs(ns.Options.NavOrder()) do if page.key == "general" then
    for _, row in ipairs(ns.Options.RowsOf(page)) do if row[2] == "Text size" then row[5](1.1) end end end end`);
  addon.eval('ns.Options.Search("reduce motion") ns.Options.OpenHit(ns.Options.hits[1])');
  const tab = addon.eval(`local v for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then v = c end end return v.sheets[v.tab].tabName`);
  expect(tab, "the hit's tab shows").toBe("Look");
  expect(addon.eval(`local hit = ns.Options.hits[1]
    for _, w in ipairs(__wfgStub.frames) do if w.found and w.found == Vanguard_Options.found and w.found:IsShown() and w.source and w.source[2] == hit.caption then return w.caption end end
    return false`), "the marked row is the hit's").toMatch(/^Reduce motion/);
});

it("options: a search hit whose caption the page no longer holds still marks the row it remembers", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  addon.eval(`ns.Options.Search("reduce motion")
    local hit = ns.Options.hits[1]
    ns.Options.OpenHit({ page = hit.page, title = hit.title, row = hit.row, caption = "a caption the page no longer holds", index = hit.index })`);
  const tab = addon.eval(`local v for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then v = c end end return v.sheets[v.tab].tabName`);
  expect(tab, "the remembered row's tab shows").toBe("Look");
  expect(addon.eval(`local hit = ns.Options.hits[1]
    for _, w in ipairs(__wfgStub.frames) do if w.found and w.found == Vanguard_Options.found and w.found:IsShown() and w.source == hit.row then return w.caption end end
    return false`), "the remembered row is marked").toMatch(/^Reduce motion/);
});

it("options: search finds buttons, choice names, the note under a setting and reload rows, and says how many more there are", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // The captions a search lists, and the list's last line.
  const found = (text) => addon.eval(`ns.Options.Search(${JSON.stringify(text)})
    local out = {} for _, hit in ipairs(ns.Options.hits) do out[#out + 1] = hit.caption end
    return { out, Vanguard_Options.results.more.__text }`);
  expect(found("move frames")[0][0], "a button is listed").toBe("Move frames");
  addon.eval("ns.Options.OpenHit(ns.Options.hits[1])");
  expect(addon.eval("return ns.Unlocked()"), "opening a button hit marks it and never presses it").toBe(false);
  expect(found("square")[0], "a choice's names: Corners has Square").toContain("Corners");
  expect(addon.eval("return { Vanguard_Options.nav.general:GetAlpha(), Vanguard_Options.nav.raid:GetAlpha() }"), "the nav keeps the hit's page lit and dims the rest").toEqual([1, 0.35]);
  expect(found("brass rule")[0], "the note under a setting").toEqual(["Window ornaments"]);
  expect(found("reload minimap")[0], "a setting that applies on reload").toContain("Minimap shape");
  const many = found("a");
  expect([many[0].length, many[1]], "past eight hits the list says how many more").toEqual([8, expect.stringMatching(/^\d+ more: type more words$/)]);
  expect(found("backup")[1], "eight or fewer: no last line").toBe("");
});

it("options search: an intro note's words find the row it leads into, not the setting above it (H70-p-4)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("raid")');
  const hits = addon.eval(`local out = {} for i, h in ipairs(ns.Options.FindSettings("missing-buff")) do out[i] = h.caption end return out`);
  expect(hits, "the raid indicators' note finds the first indicator row, not Show your HoTs").toEqual(["Right edge, top"]);
});

it("H72-CR-6 options search: a setting with an intro note above and its own note below is found by the words of both", () => {
  const addon = loggedIn(CLICK_LUA);
  // Whether the search lists the setting between an intro note and its own hint for this text.
  const found = (text) => addon.eval(`local rows = { { "text", "Zebra leads in.", "note", intro = true }, { "check", "Caption" }, { "text", "Yak hint.", "note" } }
    return ns.Options.RowMatches(rows, 2, "${text}")`);
  expect([found("zebra"), found("yak"), found("zebra yak")], "the intro's words, the hint's and both together").toEqual([true, true, true]);
});

it("H45-7-2 options: a search for the words of a Reset this page row lights no page and says no setting matches; reset still finds General", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  addon.eval('ns.Options.Search("this page")');
  expect([addon.eval("return #ns.Options.matches"), addon.eval("return Vanguard_Options.results.none:IsShown()")], "no page matches through a reset row, and the list says so").toEqual([0, true]);
  addon.eval('ns.Options.Search("reset")');
  expect(addon.eval("return ns.Options.matched.general"), "Reset theme and Reset all positions are settings rows: General still lights").toBe(true);
});

it("options: a live row of a module that is off saves its value without an error", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV, { client: RETAIL_CLIENT, savedVariables: "VanguardDB.profiles.Default = { modules = { CooldownGlow = false, GameAlerts = false, ActionBars = false } }\n" });
  addon.eval('ns.Options.Show("cooldowns")');
  addon.eval('__click("Glow a buff near its end")');
  addon.eval('ns.Options.Show("tools")');
  addon.eval('__click("Low health screen tint")');
  addon.eval('ns.Options.Show("actionbars")');
  addon.eval('__click("Bar backing")');
  expect(addon.eval("return { #ns.errors, ns.Settings('CooldownGlow').glow }"), "no error, and the switch is saved").toEqual([0, true]);
});
it("controls: clicking a choice row's caption with an empty list does nothing and raises no error", () => {
  const addon = loggedIn();
  const r = addon.eval(`__set = "unset"
    local row = ns.Widgets.Choice(UIParent, "TEST-ONLY Frame to size", {}, function() return nil end, function(v) __set = v end)
    row:GetScript("OnClick")(row)
    return { __set, #ns.errors }`);
  expect(r, "nothing is set").toEqual(["unset", 0]);
});
it("choice fallback, key capture and the mouse wheel", () => {
  const addon = loggedIn(CLICK_LUA + `
    -- TEST-ONLY spec index so the click-cast page builds for spec 1.
    GetSpecialization = function() return 1 end`);
  // TEST-ONLY choice value that is not in the list.
  const fallback = addon.eval('return ns.Widgets.NextChoice({ { "a", "A" }, { "b", "B" } }, "missing")[1]');
  expect(fallback === "a", "a choice that is not in the list wraps to the first").toBeTruthy();
  addon.eval('ns.Options.Show("clickcast")');
  const captured = addon.eval(`
    local W, CC, got = ns.Widgets, ns.GetModule("ClickCast"), nil
    -- TEST-ONLY widget: a key capture, as a page would build it.
    local cap = W.KeyCapture(UIParent, "Set key", function(k) got = CC.KeyText(k) end)
    cap:GetScript("OnClick")(cap)
    cap:GetScript("OnKeyDown")(cap, "F")
    local key = got
    cap:GetScript("OnClick")(cap)
    cap:GetScript("OnKeyDown")(cap, "ESCAPE")
    local cancelled = cap.capturing == false
    cap:GetScript("OnClick")(cap)
    cap:GetScript("OnMouseWheel")(cap, -1)
    local wheel = got
    return { key = key, cancelled = cancelled, wheel = wheel }
  `);
  expect(captured.key === "F (hover)" && captured.cancelled === true, "a key is captured, and Escape cancels").toBeTruthy();
  expect(captured.wheel === "Wheel down (hover)", "the wheel is captured as a hover binding").toBeTruthy();
  expect(addon.eval('return __click("Also on player, target and focus")') === true, "unit-frame click casting is a switch on the page").toBeTruthy();
  expect(addon.eval("return ns.Settings('ClickCast').unitFrames") === true, "the switch turns it on").toBeTruthy();
});

it("options: a slider drag and a key capture end when their window hides, and a failing drag step is caught under its name", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const out = addon.eval(`
    local row
    for _, w in ipairs(__wfgStub.frames) do
      if w.track and w.min and w.label and w.label.__text == "Text size" then row = w end
    end
    row.set(row.min) row:Refresh()
    row.track.__left, row.track.__width = 0, 100
    GetCursorPosition = function() return 50 end
    row.track:GetScript("OnMouseDown")()
    local during = { row.dragging, row.track:GetScript("OnUpdate") ~= nil }
    Vanguard_Options:Hide()
    local hidden = { row.dragging, row.track:GetScript("OnUpdate") == nil }
    local before = row.get()
    GetCursorPosition = function() return 100 end
    __wfgStub.update(0.05)
    -- TEST-ONLY widget: a key capture, as a page would build it.
    local cap = ns.Widgets.KeyCapture(UIParent, "Set key", function() end)
    cap:GetScript("OnClick")(cap)
    cap:Hide()
    return { during = during, hidden = hidden, unchanged = row.get() == before, capturing = cap.capturing, caption = cap.text:GetText() }
  `);
  expect(out.during, "mouse down on the track follows the cursor").toEqual([true, true]);
  expect([out.hidden, out.unchanged], "the window closing mid-drag stops the drag: no cursor following, the setting stays").toEqual([[false, true], true]);
  expect([out.capturing, out.caption], "hiding a key capture cancels it and puts its caption back").toEqual([false, "Set key"]);
  expectErrors("slider drag: eval:8: TEST-ONLY drag");
  // The row is found once the page shows, among the visible ones: the client runs a drag's OnUpdate only while the
  // track is visible (SimpleFrameScriptObjectConstantsDocumentation.lua OnUpdateMode RunWhenVisible).
  addon.eval(`ns.Options.Show("general")
    local row
    for _, w in ipairs(__wfgStub.frames) do
      if w.track and w.min and w.label and w.label.__text == "Text size" and w:IsVisible() then row = w end
    end
    row.track.__left, row.track.__width = 0, 100
    GetCursorPosition = function() error("TEST-ONLY drag") end
    row.track:GetScript("OnMouseDown")()
    __wfgStub.update(0.05)`);
  expect(addon.eval("return ns.errors[1].text"), "a drag step that fails is caught under its name").toMatch(/^slider drag: .*TEST-ONLY drag$/);
});

// TEST-ONLY key captures, as a page would build them, with their keyboard calls logged ("calm:true", "fight:false").
const CAPTURES_LUA = `
  __caps = {}
  for i = 1, 2 do
    local cap = ns.Widgets.KeyCapture(UIParent, "Set key", function() end)
    cap.__kb = {}
    local enable = cap.EnableKeyboard
    cap.EnableKeyboard = function(self, on) self.__kb[#self.__kb + 1] = (InCombatLockdown() and "fight:" or "calm:") .. tostring(on) return enable(self, on) end
    __caps[i] = cap
  end`;
// Each capture's state: [capturing, caption, its keyboard calls].
const captures = (addon) => addon.eval("local out = {} for i, c in ipairs(__caps) do out[i] = { c.capturing == true, c.text:GetText(), table.concat(c.__kb, ',') } end return out");

it("a fight starting cancels every armed key capture, so the fight's first key is not swallowed (V6-1)", () => {
  const addon = loggedIn(CLICK_LUA + CAPTURES_LUA);
  addon.eval("for _, c in ipairs(__caps) do c:GetScript('OnClick')(c) end");
  expect(captures(addon).map((c) => c[0]), "both armed").toEqual([true, true]);
  addon.world.combat(true);
  expect(captures(addon), "the fight: both off, captions back, the keyboard turned off as the fight starts (before lockdown)").toEqual([[false, "Set key", "calm:true,calm:false"], [false, "Set key", "calm:true,calm:false"]]);
  addon.eval("__caps[1]:GetScript('OnKeyDown')(__caps[1], '1')");
  expect(addon.eval("return Vanguard_SpellPicker and Vanguard_SpellPicker:IsShown() or false"), "a key in the fight is not captured").toBe(false);
});

it("clicking an armed key capture with the left button captures BUTTON1 and leaves it idle (N6-1)", () => {
  const addon = loggedIn(CLICK_LUA + CAPTURES_LUA + "\n__cap = __caps[1] __got = {} __cap.onKey = function(k) __got[#__got + 1] = k end");
  addon.click("__cap");
  expect(captures(addon)[0].slice(0, 2), "the first click arms it").toEqual([true, "Press a key, click or scroll..."]);
  addon.click("__cap");
  expect([captures(addon)[0].slice(0, 2), addon.eval("return __got")], "the second hands over BUTTON1 and stays idle").toEqual([[false, "Set key"], ["BUTTON1"]]);
});

it("clicking a key capture in a fight arms nothing", () => {
  const addon = loggedIn(CLICK_LUA + CAPTURES_LUA);
  addon.world.combat(true);
  addon.eval("__caps[1]:GetScript('OnClick')(__caps[1])");
  expect(captures(addon)[0], "not capturing, the caption unchanged, the keyboard never turned on").toEqual([false, "Set key", ""]);
  addon.world.combat(false);
  addon.eval("__caps[1]:GetScript('OnClick')(__caps[1])");
  expect(captures(addon)[0].slice(0, 2), "after the fight it arms as before").toEqual([true, "Press a key, click or scroll..."]);
});

// The visible slider row whose caption starts with this text, as Lua.
const sliderRow = (text) => `(function() for _, w in ipairs(__wfgStub.frames) do
  if w.track and w.label and w.label.__text:sub(1, #"${text}") == "${text}" and ns.Options.RevealRow(w) then return w end end end)()`;

it("options: a frame's scale and opacity from the Layout card; a long menu scrolls", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const first = addon.eval("return ns.MoverList()[1].key");
  expect(addon.eval(`return ${sliderRow("Its scale")}.get()`), "the sliders show the first frame's scale until one is picked").toBe(1);
  addon.eval(`local r = ${sliderRow("Its scale")} r.set(1.5) r:Refresh()`);
  expect(addon.eval(`return { ns.MoverLook("${first}") }`), "the scale slider sets that frame's scale").toEqual([1.5, 1]);
  addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.dropdown and w.caption == "Frame to size" then __d = w.dropdown end end __d:GetScript("OnClick")(__d)');
  const menu = addon.eval("local n = 0 for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() then n = n + 1 end end return { n, Vanguard_Menu:GetWidth(), Vanguard_Menu:GetHeight(), ns.Widgets ~= nil }");
  const count = addon.eval('local c = __d.choices if type(c) == "function" then c = c() end return #c');
  expect(count, "every frame is a choice").toBeGreaterThan(16);
  expect(menu.slice(0, 3), "a long list shows 16 rows at a time, one column wide, each row an inline control tall, in the menu's padding").toEqual([16, 200, 16 * addon.eval("return ns.Theme.CONTROL_H") + 2 * addon.eval("return ns.Theme.SPACE.tight")]);
  addon.eval('for _ = 1, 60 do for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() and b.text:GetText() == "Minimap" then b:GetScript("OnClick")(b) return end end Vanguard_Menu:GetScript("OnMouseWheel")(Vanguard_Menu, -1) end');
  expect(addon.eval(`return ${sliderRow("Its scale")}.get()`), "picking another frame re-reads the sliders").toBe(1);
  addon.eval(`local r = ${sliderRow("Its opacity")} r.set(0.5) r:Refresh()`);
  expect(addon.eval("return { ns.MoverLook('minimap') }"), "the opacity slider sets the picked frame's opacity").toEqual([1, 0.5]);
  expect(addon.eval(`return { ${sliderRow("Its opacity")}.reset:IsShown(), ${sliderRow("Its opacity")}.value:GetText() }`), "a changed one shows the reset dot, as a percent").toEqual([true, "50%"]);
  addon.eval('__click("Reset all positions") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(addon.eval(`return { ns.MoverLook("${first}") }`).concat(addon.eval(`return ${sliderRow("Its opacity")}.get()`)), "Reset all positions puts every scale and opacity back").toEqual([1, 1, 1]);
});

it("options: Frame to size picked as Chat while the client hides the chat window's size: the size sliders sit at their start, with no error", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  addon.world.secretGeometry("strict");
  addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.dropdown and w.caption == "Frame to size" then __d = w.dropdown end end __d:GetScript("OnClick")(__d)');
  addon.eval('for _ = 1, 60 do for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() and b.text:GetText() == "Chat" then b:GetScript("OnClick")(b) return end end Vanguard_Menu:GetScript("OnMouseWheel")(Vanguard_Menu, -1) end');
  expect(addon.eval("return ns.Options.sizedMover"), "Chat is the frame to size").toBe("chat");
  const sliders = addon.eval(`local w, h = ${sliderRow("Its width")}, ${sliderRow("Its height")} w:Refresh() h:Refresh() return { w.get(), h.get(), #ns.errors }`);
  expect(sliders, "its hidden width and height read 0 and the sliders refresh with nothing caught").toEqual([0, 0, 0]);
});

// The reset dot on the visible row whose caption starts with this text: { shown, has a dot }.
const resetDot = (addon, text) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.label and type(w.label.__text) == "string" and w.label.__text:sub(1, #"${text}") == "${text}" and ns.Options.RevealRow(w) then
    return { w.reset ~= nil and w.reset:IsShown(), w.reset ~= nil } end end`);

it("options: General's look, motion and moving rows have their defaults: arrow, dot, changed and Reset this page follow (H45-23-1)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  addon.eval('__click("General")');
  addon.eval(`local s = ns.Theme.Settings()
    s.textScale = 1.1 s.font = "client" s.hudLook = "plain" s.variant = "contrast" s.sounds = false s.smoothBars = false ns.MoverOptions().snap = false
    ns.Theme.Refresh() ns.Options.Refresh()`);
  const captions = addon.eval('local out = {} for _, h in ipairs(ns.Options.FindSettings("changed")) do out[#out + 1] = h.caption end return out');
  expect(Object.values(captions), "'changed' lists them").toEqual(expect.arrayContaining(["Text size", "Font", "HUD look", "Theme variant", "Interface sounds", "Smooth health and power bars", "Snap to other frames"]));
  expect(addon.eval('return ns.Options.PageChanged("general")'), "General counts as changed").toBe(true);
  expect(resetDot(addon, "Text size"), "Text size shows its arrow").toEqual([true, true]);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.reset and w.reset:IsShown() and w.label.__text == "Font" then w.reset:GetScript("OnClick")(w.reset) end end`);
  expect(addon.eval("return ns.Theme.Settings().font"), "the Font arrow puts the default back").toBe("");
  addon.eval('__click("Reset this page") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(addon.eval(`local s = ns.Theme.Settings() return { s.textScale, s.hudLook, s.variant, s.sounds, s.smoothBars, ns.MoverOptions().snap }`),
    "Reset this page puts every changed one back").toEqual([1, "shield", "default", true, true, true]);
  expect(addon.eval('return ns.Options.PageChanged("general")'), "and no longer").toBe(false);
  addon.eval("ns.Theme.Settings().textScale = 0.7 ns.Options.Refresh()");
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.label and w.label.__text == "Text size" and w.Step then w:Step(6) end end`);
  expect(resetDot(addon, "Text size"), "stepping the slider back to 100% lands on the default exactly: no arrow").toEqual([false, true]);
});

it("options: a click on a module row greyed by an off parent jumps to the parent even under Show: On (H45-23-3)", () => {
  const addon = loggedIn(CLICK_LUA);
  // The scoped login (scripts/tests/login-scope.json) starts with both modules off: switch the child on, then the parent off.
  addon.eval('ns.SetModuleEnabled("UnitFrames", true) ns.SetModuleEnabled("FrameAuras", true) ns.SetModuleEnabled("UnitFrames", false) ns.Options.moduleFilter = "on" ns.Options.Show("modules")');
  const click = `local target
    for _, w in ipairs(__wfgStub.frames) do if w.source and w.source[1] == "module" and w.source[7] == "FrameAuras" and ns.Options.RevealRow(w) then target = w end end
    target:GetScript("OnClick")(target, "LeftButton")
    local f, marked = Vanguard_Options.found
    for _, w in ipairs(__wfgStub.frames) do if w.found == f and f and f:IsShown() and w.source then marked = w.source[7] end end
    return { marked or false, ns.Options.moduleFilter, ns.ModuleEnabled("FrameAuras") }`;
  expect(addon.eval(click), "the parent's row is marked, the filter is back on All, the clicked module is unchanged").toEqual(["UnitFrames", "all", true]);
  addon.eval('ns.Options.moduleFilter = "on" ns.Options.Show("general")');
  expect(addon.eval("return ns.Options.JumpToModule('UnitFrames') == nil and ns.Options.moduleFilter"), "from another page the filter is left alone").toBe("on");
});

// Finds the Modules page's switch for every module in an area, by the area's title, as `row`.
const AREA_ROW = (title) => `local row for _, w in ipairs(__wfgStub.frames) do if w.caption == "Every module in ${title}" and w.card and w.card.child.pageKey == "modules" then row = w end end`;
it("options: each Modules card leads with a switch for every module in its area, on only while all are on, tagged while one needs a reload", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  expect(addon.eval(`${AREA_ROW("Unit frames")} return { row.card.rows[1] == row.source, row.tag ~= nil }`), "first under the card's title, tagged (Unit frames waits for a reload)").toEqual([true, true]);
  expect(addon.eval(`${AREA_ROW("More")} return row.tag == nil`), "an area of live modules only (More) applies at once: no tag").toBe(true);
  // The scoped login starts Unit frames and its auras off.
  const unit = () => addon.eval('local out = {} for i, n in ipairs({ "UnitFrames", "FrameAuras", "CastBars" }) do out[i] = ns.ModuleEnabled(n) end return out');
  const click = (title) => addon.eval(`${AREA_ROW(title)} row:GetScript("OnClick")(row, "LeftButton") return row.get()`);
  expect([unit(), addon.eval(`${AREA_ROW("Unit frames")} return row.get()`)], "off while one in the area is off").toEqual([[false, false, true], false]);
  expect([click("Unit frames"), unit()], "on: every module in the area, the parent before the modules that need it").toEqual([true, [true, true, true]]);
  expect([click("Unit frames"), unit()], "off: all of them").toEqual([false, [false, false, false]]);
});
it("options: a Modules area switch made in a fight waits for its end, as each module's own switch does", () => {
  // Every module in More on (the Watch list starts off), so the area's switch turns them off.
  const addon = loggedIn(CLICK_LUA, { savedVariables: moduleOn("WatchList") });
  addon.eval('ns.Options.Show("modules")');
  // The note beside What's this?'s name on the page, as shown.
  const note = () => addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.source and w.source[1] == "module" and w.source[7] == "WhatsThis" and w.ownSwitch then return w.ownSwitch:GetText() end end');
  addon.world.combat(true);
  addon.eval(`${AREA_ROW("More")} row:GetScript("OnClick")(row, "LeftButton")`);
  expect([addon.eval("return { ns.ModuleEnabled('WhatsThis'), ns.ModuleAwaitsFight('WhatsThis') }"), note()], "switched off, waiting for the fight, and its row says so at once").toEqual([[false, true], "Applies after the fight"]);
  addon.world.combat(false);
  expect(addon.eval("return { ns.ModuleAwaitsFight('WhatsThis'), ns.ModuleLive('WhatsThis') }"), "the fight over, it goes").toEqual([false, false]);
});
it("options: a HUD layout picked in a fight shows on its row at once and a second click steps on from it (H45-23-4)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general") ns.Options.ShowTab("HUD layout")');
  const step = `local row for _, w in ipairs(__wfgStub.frames) do if w.caption == "Where the frames stand" and ns.Options.RevealRow(w) then row = w end end
    row:GetScript("OnClick")(row, "LeftButton")
    return { row.get(), ns.HudLayout() }`;
  addon.world.combat(true);
  expect(addon.eval(step), "the first click: the row shows the pick, the layout waits for the fight").toEqual(["fort", "centered"]);
  expect(addon.eval(step), "the second steps on from the pick").toEqual(["standards", "centered"]);
  addon.world.combat(false);
  expect(addon.eval("return { ns.HudLayout(), ns.Options.Frame() ~= nil }"), "after the fight the last pick lands").toEqual(["standards", true]);
  expect(addon.eval(step.replace('row:GetScript("OnClick")(row, "LeftButton")', 'row:GetScript("OnClick")(row, "LeftButton") ns.Options.Refresh()')), "out of combat a click applies at once").toEqual(["centered", "centered"]);
});

it("H46-4-2 a HUD layout picked in a fight is dropped when Reset profile replaces the profile before the fight ends", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general") ns.Options.ShowTab("HUD layout")');
  addon.world.combat(true);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.caption == "Where the frames stand" and ns.Options.RevealRow(w) then w:GetScript("OnClick")(w, "LeftButton") end end`);
  addon.eval("ns.ResetProfile()");
  addon.world.combat(false);
  expect(addon.eval("return { tostring(ns.Profile().hudLayout), ns.HudLayout() }"), "the reset profile keeps its own layout").toEqual(["nil", "centered"]);
});

it("options: a HUD look picked in a fight shows on its row, waits for the fight's end and keeps its default (H45-40-501)", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: 'VanguardDB = { profiles = { Default = { theme = { hudLook = "plain" } } } }' });
  addon.eval('ns.Options.Show("general")');
  const row = `local row for _, w in ipairs(__wfgStub.frames) do if w.caption == "HUD look" and ns.Options.RevealRow(w) then row = w end end`;
  const click = `${row} row:GetScript("OnClick")(row, "LeftButton") return { row.get(), ns.Theme.Settings().hudLook }`;
  addon.world.combat(true);
  expect(addon.eval(click), "the first click: the row shows the pick, the setting waits for the fight").toEqual(["shield", "plain"]);
  expect(addon.eval(click)[0], "the second steps on from the pick").not.toBe("shield");
  expect(addon.eval(`${row} return { row.source[6], select(2, ns.Options.SettingOf(row.get)) }`), "the default and the setting tag stay").toEqual(["shield", "hudLook"]);
  addon.world.combat(false);
  expect(addon.eval("return ns.Theme.Settings().hudLook"), "after the fight the last pick lands").not.toBe("plain");
  expect(addon.eval(click)[1], "out of combat a click applies at once").toBe(addon.eval("return ns.Theme.HudLook()"));
});

it("options: the Your characters lines on Game windows follow the record when the window opens again (H45-23-50)", () => {
  const addon = loggedIn(CLICK_LUA);
  // The page's newest All together line.
  const total = () => addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.GetText and w.source and w.source[1] == "text" and type(w:GetText()) == "string" and w:GetText():find("^All together") then out[#out + 1] = w:GetText() end end
    return out[#out]`);
  addon.eval('ns.Options.Show("windows")');
  const first = total();
  addon.eval('local r = ns.GetModule("Inventory").Mine() r.money = (r.money or 0) + 123450000');
  addon.eval('Vanguard_Options:Hide() ns.Options.Show("windows")');
  expect(total(), "the total follows the record").not.toBe(first);
  expect(total(), "and is the overview's own line").toBe(addon.eval('local t = ns.GetModule("Inventory").AltLines() return t[#t]'));
  addon.eval('local IV = ns.GetModule("Inventory") for name in pairs(IV.Characters()) do IV.Characters()[name] = nil end Vanguard_Options:Hide() ns.Options.Show("windows")');
  expect(addon.eval("return #ns.errors"), "a character forgotten since the page was built leaves an empty line, no error").toBe(0);
});

it("options: the Frame to size choice follows the frames you can move when a module is switched on or off (H45-23-R1)", () => {
  const addon = loggedIn(CLICK_LUA);
  // Whether the newest Frame to size choice offers the Broker strip.
  const listed = () => addon.eval(`local last for _, w in ipairs(__wfgStub.frames) do if w.source and w.source.english == "Frame to size" then last = w end end
    for _, c in ipairs(last.choices) do if c[1] == "brokerstrip" then return true end end return false`);
  addon.eval('ns.SetModuleEnabled("BrokerStrip", false) ns.Options.Show("general")');
  expect(listed(), "a module that is off has no entry").toBe(false);
  addon.eval('ns.SetModuleEnabled("BrokerStrip", true)');
  expect(listed(), "switched on with the window open: its frame is offered").toBe(true);
  addon.eval('ns.Options.sizedMover = "brokerstrip" ns.SetModuleEnabled("BrokerStrip", false)');
  expect(listed(), "switched off again: it is gone").toBe(false);
  expect(addon.eval("return ns.MoverLook(ns.MoverList()[1].key) == 1 and #ns.errors"), "and the sliders fall back to the first frame").toBe(0);
  expect(addon.eval('ns.Options.Refresh() local last for _, w in ipairs(__wfgStub.frames) do if w.source and w.source.english == "Frame to size" then last = w end end return last.get() == ns.MoverList()[1].key'), "the picked key that is gone is ignored").toBe(true);
});

it("options: switching a module that has no movable frame does not build the General page again (H45-23-R1)", () => {
  const addon = loggedIn(CLICK_LUA);
  // How many Frame to size choices have been built.
  const rows = () => addon.eval('local n = 0 for _, w in ipairs(__wfgStub.frames) do if w.source and w.source.english == "Frame to size" then n = n + 1 end end return n');
  addon.eval('ns.Options.Show("general")');
  const before = rows();
  addon.eval('ns.SetModuleEnabled("ChatFilter", false)');
  expect(rows(), "the first switch with the same frames builds nothing").toBe(before);
});

it("H46-4-3 the Frame to size choice follows a frame registered or let go of on its own, one rebuild a frame however many", () => {
  const addon = loggedIn(CLICK_LUA);
  // The newest Frame to size choice's keys, and how many of them have been built.
  const state = () => addon.eval(`local last, n = nil, 0 for _, w in ipairs(__wfgStub.frames) do if w.source and w.source.english == "Frame to size" then last = w n = n + 1 end end
    local keys = {} for _, c in ipairs(last.choices) do keys[#keys + 1] = c[1] end return { table.concat(keys, ","), n }`);
  addon.eval('ns.Options.Show("general")');
  const [start, built] = state();
  addon.eval(`__m1 = CreateFrame("Frame", nil, UIParent) __m1:SetSize(50, 20) ns.Mover(__m1, "h46m1", "M1", { "CENTER", "CENTER", 0, 0 })
    __m2 = CreateFrame("Frame", nil, UIParent) __m2:SetSize(50, 20) ns.Mover(__m2, "h46m2", "M2", { "CENTER", "CENTER", 0, 0 })`);
  expect(state()[1], "nothing is rebuilt before the next frame").toBe(built);
  addon.advance(0.1);
  const added = state();
  expect(added[0].includes("h46m1") && added[0].includes("h46m2"), "both are offered").toBe(true);
  expect(added[1], "two movers, one rebuild").toBe(built + 1);
  addon.eval('ns.ReleaseMover("h46m1") ns.ReleaseMover("h46m2")');
  addon.advance(0.1);
  expect(state()[0], "let go: the choice is as it was").toBe(start);
  addon.eval('ns.ReleaseMover("h46nothing")');
  addon.advance(0.1);
  expect(state()[1], "a key that is not a mover tells no one").toBe(built + 2);
});

it("options: the Profiles page lists a profile made, backed up or deleted from anywhere while it is built (H45-23-80)", () => {
  const addon = loggedIn(CLICK_LUA);
  // The profile names the page lists.
  const listed = () => addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.label and w.use ~= nil and w.card and ns.Options.RevealRow(w) then out[#out + 1] = w.label.__text end end table.sort(out) return out`);
  addon.eval('ns.NewProfile("TEST-ONLY Raid") ns.Options.Show("profiles")');
  expect(listed(), "built with the profiles there are").toEqual(["TEST-ONLY Raid"]);
  addon.slash("profile new TEST-ONLY Tank");
  expect(listed(), "/vg profile new: listed at once").toEqual(["TEST-ONLY Raid", "TEST-ONLY Tank"]);
  addon.eval('ns.DeleteProfile("TEST-ONLY Raid")');
  expect(listed(), "a deleted profile leaves the list").toEqual(["TEST-ONLY Tank"]);
  addon.eval('__click("Reset profile") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(listed(), "Reset profile's backup is listed").toEqual(["Default backup", "TEST-ONLY Tank"]);
});

it("options: a bar or panel texture another addon shares later is offered by the General page's choices (H45-23-81)", () => {
  const addon = loggedIn(CLICK_LUA);
  // The values of the newest choice row with this caption.
  const names = (caption) => addon.eval(`local last for _, w in ipairs(__wfgStub.frames) do if w.source and w.source.english == "${caption}" then last = w end end
    local out = {} for _, c in ipairs(last.choices) do out[#out + 1] = c[1] end return out`);
  addon.eval('ns.Options.Show("general")');
  addon.eval(`local lsm = LibStub("LibSharedMedia-3.0")
    lsm:Register("statusbar", "TEST-ONLY Late", [[Interface\\TEST-ONLY]]) lsm:Register("background", "TEST-ONLY Backdrop", [[Interface\\TEST-ONLY]])
    lsm:Register("font", "TEST-ONLY Font", [[Interface\\TEST-ONLY.ttf]])`);
  addon.advance(0.1);
  expect(names("Bar texture"), "the Bar texture choice lists the late texture").toContain("TEST-ONLY Late");
  expect(names("Panel texture"), "and the Panel texture choice the late background").toContain("TEST-ONLY Backdrop");
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("options: the font the profile uses, shared late by its addon, is offered by the General page's Font choice", () => {
  const addon = loggedIn(CLICK_LUA);
  // The values of the newest Font choice row.
  const fonts = () => addon.eval(`local last for _, w in ipairs(__wfgStub.frames) do if w.source and w.source.english == "Font" then last = w end end
    local out = {} for _, c in ipairs(last.choices) do out[#out + 1] = c[1] end return out`);
  addon.eval('ns.Theme.Settings().font = "TEST-ONLY Font" ns.Options.Show("general")');
  addon.eval('LibStub("LibSharedMedia-3.0"):Register("font", "TEST-ONLY Other", [[Interface\\TEST-ONLY.ttf]])');
  addon.advance(0.1);
  expect(fonts(), "another font shared late is not offered").not.toContain("TEST-ONLY Other");
  addon.eval('LibStub("LibSharedMedia-3.0"):Register("font", "TEST-ONLY Font", [[Interface\\TEST-ONLY.ttf]])');
  addon.advance(0.1);
  expect(fonts(), "the one in use is").toContain("TEST-ONLY Font");
});

it("options: text drawn before the profile's font is shared wears it once its addon shares it, even in a burst of shares", () => {
  const addon = loggedIn(CLICK_LUA);
  const FIRA = "Interface\\AddOns\\Vanguard\\Media\\Fonts\\FiraSansCondensed-Medium.ttf";
  addon.eval(`ns.Theme.Settings().font = "TEST-ONLY Late Font"
    __fs = ns.Theme.Text(UIParent:CreateFontString(nil, "OVERLAY"), "label")`);
  expect(addon.eval("return (__fs:GetFont())"), "drawn before the share: Fira").toBe(FIRA);
  addon.eval(`local lsm = LibStub("LibSharedMedia-3.0")
    lsm:Register("font", "TEST-ONLY Late Font", [[Interface\\AddOns\\TestOnly\\Late.ttf]])
    lsm:Register("background", "TEST-ONLY Unrelated", [[Interface\\TEST-ONLY]])`);
  addon.advance(1);
  expect(addon.eval("return (__fs:GetFont())"), "the late share repaints it without a pick, though another share came in the same frame").toBe("Interface\\AddOns\\TestOnly\\Late.ttf");
});

it("options: a changed setting gets a dot that puts the default back", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA);
  addon.slash("");
  addon.eval('__click("Unit frames")');
  expect(resetDot(addon, "Show health numbers"), "a setting at its default: no dot showing").toEqual([false, true]);
  addon.eval('__click("Show health numbers")');
  expect(resetDot(addon, "Show health numbers"), "changed: the dot shows").toEqual([true, true]);
  expect(addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.reset and w.reset:IsShown() then return w.reset.mark.__texture:match("Icons\\\\(%a+)$") end end`), "the mark is the reset arrow").toBe("Reset");
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.reset and w.reset:IsShown() then __dot = w.reset end end
    __dot:GetScript("OnEnter")(__dot) __dot:GetScript("OnLeave")(__dot) __dot:GetScript("OnClick")(__dot)`);
  expect([addon.eval("return VanguardDB.profiles.Default.UnitFrames.healthText"), ...resetDot(addon, "Show health numbers")], "clicking it puts the default back and hides it").toEqual([true, false, true]);
  expect(resetDot(addon, "Health as"), "a default that depends on the client has one, and no dot while it is held").toEqual([false, true]);
  addon.eval('__click("General")');
  expect(resetDot(addon, "Snap to other frames"), "an unlock option has a default too: a dot, hidden while it is held").toEqual([false, true]);
  addon.eval('__click("Action bars") __click("Bar backing")');
  expect(resetDot(addon, "Bar backing"), "choices get one too").toEqual([true, true]);
  addon.eval(`local def = ns.GetModule("ActionBars").defaults.backing
    for _ = 1, 8 do if ns.Settings("ActionBars").backing == def then break end __click("Bar backing") end`);
  expect(resetDot(addon, "Bar backing")[0], "and lose it back at the default, once the cycle comes round").toBe(false);
  addon.eval('__click("Nameplates")');
  addon.eval(`GameTooltip = CreateFrame("Frame", "GameTooltip", UIParent) function GameTooltip:SetOwner(o) self.__owner = o end
    function GameTooltip:SetText(t) self.__tip = t end function GameTooltip:AddLine(t) self.__line = t end`);
  addon.eval('__click("Raid frames")');
  addon.eval('__click("Style")');
  expect(resetDot(addon, "Style"), "choices get one too").toEqual([true, true]);
  addon.eval('__click("Style") __click("Style")');
  expect(resetDot(addon, "Style")[0], "and lose it back at the default").toBe(false);
  addon.eval('__click("Nameplates")');
  addon.eval('__click("Cast bar")');
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.reset and w.reset:IsShown() then __dot = w.reset end end __dot:GetScript("OnEnter")(__dot)`);
  expect(addon.eval("return { GameTooltip.__owner == __dot, GameTooltip:IsShown(), GameTooltip.__tip }"), "hovering the dot says what it does").toEqual([true, true, "Changed from the default. Click to put it back."]);
  expect(addon.eval("return GameTooltip.__line"), "then what the default is, in the row's words").toMatch(/^Default: (On|Off)$/);
  addon.eval("__dot:GetScript('OnLeave')(__dot)");
  expect(addon.eval("return GameTooltip:IsShown()"), "and the tooltip goes when the mouse leaves").toBe(false);
});

// Each visible row's caption and the default its reset dot names, as Lua.
const DEFAULTS_LUA = `local out = {} for _, w in ipairs(__wfgStub.frames) do
  if w.reset and w.label and ns.Options.RevealRow(w) then out[w.label.__text] = w.reset.defaultText end end return out`;

it("options: the changed dot names the default as the row shows it, for switches, choices and sliders", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("actionbars")');
  const bars = addon.eval(DEFAULTS_LUA);
  expect([bars["Red when out of range"], bars["Bar backing"]], "a switch's On, a choice's label").toEqual(["On", "Follow the theme"]);
  addon.eval('ns.Options.Show("general")');
  expect(addon.eval(DEFAULTS_LUA)["Its scale"], "a slider's text").toBe("100%");
});

// The own-switch note beside a visible module row's name, as Lua (nil for a row with no link).
const ownSwitch = (name) => `(function() for _, w in ipairs(__wfgStub.frames) do
  if w.ownSwitch ~= nil and w.label.__text == "${name}" and ns.Options.RevealRow(w) then return w.ownSwitch.__text end end end)()`;

it("options: a module that is on while its own switch inside is off says so beside its name, and the note goes with the switch", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  expect(addon.eval(`return ${ownSwitch("Vanguard meter")}`), "the meter's own switch starts off").toBe("On, but its own switch is off (Combat tools)");
  addon.eval('ns.Settings("Meter").on = true ns.Options.Show("tools") ns.Options.Show("modules")');
  expect(addon.eval(`return ${ownSwitch("Vanguard meter")}`), "on: the note goes").toBe("");
  addon.eval('ns.Settings("SpellRanks").trainerMemory = true ns.SetModuleEnabled("MailTools", false) ns.Options.Show("general") ns.Options.Show("modules")');
  expect([addon.eval(`return ${ownSwitch("Spell ranks")}`), addon.eval(`return ${ownSwitch("Mail tools")}`)], "one of two own switches on is enough; a module that is off needs no note").toEqual(["", ""]);
  expect(addon.eval(`return ${ownSwitch("Unit frames")}`), "a module with no own switch has no note").toBe(null);
});

// The visible options page's scroll view, as Lua.
const PAGE_VIEW = "(function() for _, w in ipairs(__wfgStub.frames) do if w.fadeTop and ns.Options.RevealRow(w) then return w end end end)()";

// The visible row whose caption is this text, as Lua.
const rowNamed = (text) => `(function() for _, w in ipairs(__wfgStub.frames) do
  if w.label and w.label.__text == "${text}" and ns.Options.RevealRow(w) then return w end end end)()`;

it("options: the raid Width is a slider that shows a value between the old steps, and the old steps sit on it", () => {
  const other = loggedIn(CLICK_LUA, { savedVariables: 'VanguardDB = { profiles = { Default = { RaidFrames = { width = 84 } } } }' });
  other.eval('ns.Options.Show("raid")');
  expect([other.eval(`local r = ${rowNamed("Width")} return { r.segments == nil, r.dropdown == nil }`), other.texts("84").length > 0], "84 is on the slider and shown").toEqual([[true, true], true]);
});

it("options: the mouse wheel over a slider, a choice or a switch scrolls the page and never changes the value", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("actionbars") ns.Options.ShowTab("Bar 1")');
  // TEST-ONLY page taller than its view, so the wheel has somewhere to go.
  addon.eval(`local v = ${PAGE_VIEW} v.__height, v.__scrollChild.__height = 200, 1200 v:ScrollTo(0)`);
  // Turns the wheel over a row; returns bar 1's buttons, buttons per row and visibility, and the page's scroll.
  const wheelOver = (caption, delta) => {
    addon.wheel(addon.eval(`return ${rowNamed(caption)}.__id`), delta);
    return addon.eval(`local one = ns.Settings("ActionBars").bars[1] return { one.buttons, one.perRow, one.visibility, ${PAGE_VIEW}:GetVerticalScroll() }`);
  };
  expect(wheelOver("Buttons", -1), "down over the Buttons slider: the count stays, the page scrolls a notch (40)").toEqual([12, 12, "always", 40]);
  expect(wheelOver("Buttons per row", -1), "over Buttons per row: the same").toEqual([12, 12, "always", 80]);
  expect(wheelOver("Visibility", -1), "over a choice: the page scrolls, the choice stays").toEqual([12, 12, "always", 120]);
  expect(wheelOver("Show bar 1", -1)[3], "over a switch: the page scrolls").toBe(160);
  expect(wheelOver("Buttons", 1), "up scrolls back").toEqual([12, 12, "always", 120]);
  expect(addon.eval(`return { ${rowNamed("Buttons")}:IsMouseWheelEnabled(), ${rowNamed("Visibility")}:IsMouseWheelEnabled(), ${PAGE_VIEW}:IsMouseWheelEnabled() }`), "no value row takes the wheel; the page does").toEqual([false, false, true]);
  addon.eval(`local r = ${rowNamed("Buttons")} r:GetScript("OnClick")(r)`);
  expect(addon.eval("return ns.Settings('ActionBars').bars[1].buttons"), "a click on the caption still changes it (12 wraps to 1)").toBe(1);
});

it("options: Bar 1's Show when chips sit inside the card, inset like every other row's control", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("actionbars")');
  const fit = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.chips and ns.Options.RevealRow(w) then
    local first, last, card = w.chips[1], w.chips[#w.chips], w.card
    return { last.text:GetText(), card:GetRight() - last:GetRight(), first:GetLeft() - w.label:GetRight() > 8 } end end`);
  expect(fit, "Resting, the last chip, ends 12 inside the card's edge (as the other rows' controls), and the first chip clears the caption").toEqual(["Resting", 12, true]);
});

// The pages with a setting off its default, sorted (the search's "changed").
const changedPages = (addon) => {
  const out = addon.eval("local out = {} for k in pairs(Vanguard_Options.nav) do if ns.Options.PageChanged(k) then out[#out + 1] = k end end table.sort(out) return out");
  return Array.isArray(out) ? out : [];
};

it("options: the page list carries no changed dots (G6), while a page still counts as changed as rows change and are put back", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = { Nameplates = { width = 160 } } }" });
  addon.slash("");
  expect(addon.eval("local n = 0 for _, b in pairs(Vanguard_Options.nav) do if b.changed then n = n + 1 end end return n"), "no nav entry has a dot").toBe(0);
  expect(changedPages(addon), "on opening, only the page with a saved change (a nameplate width) counts, though it isn't built yet").toEqual(["nameplates"]);
  expect(addon.eval('return ns.Options.PageChanged("TEST-ONLY no such page")'), "a page that isn't there has nothing changed").toBe(false);
  addon.eval('__click("Unit frames") __click("Show health numbers")');
  expect(changedPages(addon), "changing a row counts at once").toEqual(["nameplates", "unitframes"]);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.reset and w.reset:IsShown() and ns.Options.RevealRow(w) then __dot = w.reset end end __dot:GetScript("OnClick")(__dot)`);
  expect(changedPages(addon), "putting the row back with its own dot clears the page").toEqual(["nameplates"]);
  addon.eval(`__click("Nameplates") for _, w in ipairs(__wfgStub.frames) do if w.reset and w.reset:IsShown() and ns.Options.RevealRow(w) then __dot = w.reset end end __dot:GetScript("OnClick")(__dot)`);
  expect([addon.eval("return ns.Settings('Nameplates').width"), changedPages(addon)], "putting the width slider back at its default clears it too").toEqual([addon.eval("return ns.GetModule('Nameplates').defaults.width"), []]);
});

it("options: the page list is grouped, COMBAT and WORLD each wearing a small muted label over its pages (G6)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  const labels = addon.eval(`local out = {} for _, fs in ipairs(Vanguard_Options.navLabels) do out[#out + 1] = fs:GetText() end return out`);
  expect(labels, "two labels, in the small capitals of a section label").toEqual(["COMBAT", "WORLD"]);
  const order = addon.eval(`local f = Vanguard_Options local c, w = f.navLabels[1], f.navLabels[2]
    return { c:GetBottom() > f.nav.unitframes:GetTop() - 1, f.nav.healing:GetTop() < c:GetBottom() + 1, w:GetBottom() > f.nav.quests:GetTop() - 1, f.nav.situations:GetBottom() >= w:GetTop() }`);
  expect(order, "COMBAT sits over Unit frames, WORLD between Situations and Quests").toEqual([true, true, true, true]);
});

// Presses a key on the options window: { the page shown, whether the key went on to the game }.
const press = (addon, k) => {
  addon.key("Vanguard_Options", k);
  return addon.eval("return { ns.Options.current, Vanguard_Options.__passed }");
};

// The keyboard's row on the options window: its caption, whether its wash shows, and whether it is inside the page's view.
const keyRow = (addon) => addon.eval(`local w, view = Vanguard_Options.focusRow
  for _, x in ipairs(__wfgStub.frames) do if x.fadeTop and x:IsVisible() then view = x end end
  if not w then return false end
  local top = view:GetVerticalScroll() or 0
  local y = ns.Options.RowTop(w)
  return { w.caption, w.found:IsShown(), y >= top and y + w:GetHeight() <= top + view:GetHeight() }`);

it("options: Up and Down walk the pages, Tab the rows, Enter presses one; other keys and typing go on to the game", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // TEST-ONLY spies on the window's keyboard calls.
  addon.eval("local f = Vanguard_Options f.SetPropagateKeyboardInput = function(self, v) self.__passed = v end f.EnableKeyboard = function(self, on) self.__kb = on end f:Hide() ns.Options.Show('general')");
  const order = addon.eval("local list = {} for _, p in ipairs(ns.Options.PAGES) do list[#list + 1] = p end table.sort(list, function(a, b) return (a.order or 70) < (b.order or 70) end) local out = {} for i, p in ipairs(list) do out[i] = p.key end return out");
  expect([order[0], addon.eval("return Vanguard_Options.__kb")], "General is first, and the open window takes the keyboard").toEqual(["general", true]);
  expect(press(addon, "DOWN"), "Down opens the next page, and the key stops there").toEqual([order[1], false]);
  expect(press(addon, "UP")[0], "Up goes back").toBe("general");
  expect(press(addon, "UP")[0], "and from the first page wraps to the last").toBe(order[order.length - 1]);
  press(addon, "DOWN");
  expect(press(addon, "W"), "a key it doesn't use goes on to the game: you can still walk").toEqual(["general", true]);
  expect(press(addon, "SPACE")[1], "so do Space and Enter until a row has the keyboard").toBe(true);
  press(addon, "TAB");
  expect(keyRow(addon), "Tab marks the first row that does something (the sample and the swatches are skipped)").toEqual(["Safer colours", true, true]);
  press(addon, "TAB");
  expect(keyRow(addon)[0], "Tab again: the next").toBe("Follow the game's colour-blind mode");
  press(addon, "TAB");
  expect(keyRow(addon)[0], "and the next after it").toBe("Font");
  addon.keys({ shift: true });
  press(addon, "TAB");
  press(addon, "TAB");
  press(addon, "TAB");
  addon.keys({ shift: false });
  const last = keyRow(addon);
  expect([last[0], last[2], addon.eval("return Vanguard_Options.found:IsShown()")], "Shift-Tab goes back, and past the first wraps to the last row that works (the Look tab's last card is Motion and sound): the page's Reset this page is greyed out until something changed but says why, so Tab stops on it (H73-o-1)").toEqual(["Reset this page", true, true]);
  press(addon, "TAB");
  expect(keyRow(addon), "and Tab from the last wraps to the first, scrolled back up").toEqual(["Safer colours", true, true]);
  press(addon, "TAB");
  press(addon, "TAB");
  const font = addon.eval("return ns.Theme.Settings().font");
  expect([press(addon, "ENTER")[1], addon.eval("return ns.Theme.Settings().font") !== font], "Enter presses the row (it steps the font), and stops there").toEqual([false, true]);
  addon.eval("GetCurrentKeyBoardFocus = function() return Vanguard_Options.search end");
  expect(press(addon, "DOWN"), "while you type in the search (or any box), every key is yours").toEqual(["general", true]);
  addon.eval("GetCurrentKeyBoardFocus = nil");
  press(addon, "DOWN");
  expect(keyRow(addon), "a new page starts without a keyboard row").toBe(false);
  addon.eval("GetCurrentKeyBoardFocus = function() return Vanguard_Options.search end");
  press(addon, "ESCAPE");
  expect(addon.eval("return Vanguard_Options:IsShown()"), "Escape in a box leaves the window open (the box clears first)").toBe(true);
  addon.eval("GetCurrentKeyBoardFocus = nil");
  press(addon, "ESCAPE");
  expect(addon.eval("return Vanguard_Options:IsShown()"), "Escape with no box typing closes the window").toBe(false);
  addon.eval("ns.Options.Show('general')");
  addon.eval('ns.Options.current = "nowhere"');
  expect(press(addon, "TAB"), "a page with no rows (none built): Tab has nothing to mark").toEqual(["nowhere", false]);
  addon.eval("ns.Options.Show('general')");
  addon.world.combat(true);
  addon.eval("Vanguard_Options.__passed = 'TEST-ONLY unset'");
  expect([addon.eval("return Vanguard_Options.__kb"), press(addon, "W")[1]], "a fight takes the keyboard back (keys can't be passed on in combat)").toEqual([false, "TEST-ONLY unset"]);
  addon.eval("ns.Options.Show('bars')");
  expect(addon.eval("return Vanguard_Options.__kb"), "and opening a page in combat doesn't take it").toBe(false);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_Options.__kb"), "after the fight the open window has it again").toBe(true);
  addon.eval("Vanguard_Options:Hide()");
  expect(addon.eval("return Vanguard_Options.__kb"), "closed, it takes no keys at all").toBe(false);
  setCombat(addon, true);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_Options.__kb"), "and a fight ending while it is closed doesn't change that").toBe(false);
});

it("options: a window opened in a fight takes the keyboard when the fight ends, unless it was closed by then", () => {
  const addon = loggedIn(CLICK_LUA);
  // TEST-ONLY spy on the window's keyboard calls.
  addon.eval("ns.Options.Show('general') local f = Vanguard_Options f.EnableKeyboard = function(self, on) self.__kb = on end f:Hide()");
  setCombat(addon, true);
  addon.eval("ns.Options.Show('general')");
  expect(addon.eval("return Vanguard_Options.__kb"), "opened in a fight, it takes no keys").toBe(false);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_Options.__kb"), "the fight over, it takes them").toBe(true);
  addon.eval("Vanguard_Options:Hide()");
  setCombat(addon, true);
  addon.eval("ns.Options.Show('general') Vanguard_Options:Hide()");
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_Options.__kb"), "closed before the fight ended, it stays without them").toBe(false);
});

it("E6-R2 options: Alt-Z (UIParent hidden and shown) leaves the open window its keyboard; closing it still lets go", () => {
  const addon = loggedIn(CLICK_LUA);
  // TEST-ONLY spy on the window's keyboard calls.
  addon.eval("ns.Options.Show('general') local f = Vanguard_Options f.EnableKeyboard = function(self, on) self.__kb = on end f:Hide() ns.Options.Show('general')");
  expect(addon.eval("return Vanguard_Options.__kb"), "the open window takes the keyboard").toBe(true);
  addon.eval("UIParent:Hide() UIParent:Show()");
  expect(addon.eval("return { Vanguard_Options:IsShown(), Vanguard_Options.__kb }"), "Alt-Z twice: still shown, still holding it").toEqual([true, true]);
  addon.eval("Vanguard_Options:Hide()");
  expect(addon.eval("return Vanguard_Options.__kb"), "closed, it lets go").toBe(false);
});

it("options: Tab skips a greyed-out button row, so Enter can never press the Meter's report with the meter off", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB.profiles.Default = { modules = { Meter = false } }" });
  addon.eval('ns.Options.Show("tools")');
  const reached = addon.eval(`local f, seen = Vanguard_Options, {}
    for tab = 1, 10 do
      if not ns.Options.ShowTab(tab) then break end
      for n = 1, 40 do
        f.__scripts.OnKeyDown(f, "TAB")
        if f.focusRow then seen[f.focusRow.caption or "?"] = true end
      end
    end
    return seen`);
  expect(reached[addon.eval("return ns.L[\"Report the meter's top lines\"]")], "the greyed-out row never gets the keyboard").toBeUndefined();
  expect(addon.eval("return #ns.errors"), "and nothing ran").toBe(0);
});

it("options: Enter on a row that was disabled after it took the keyboard does not press it", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // TEST-ONLY spy on the window's keyboard call.
  addon.eval("Vanguard_Options.SetPropagateKeyboardInput = function(self, v) self.__passed = v end");
  press(addon, "TAB");
  addon.eval("local w = Vanguard_Options.focusRow __pressed = 0 w:SetScript('OnClick', function() __pressed = __pressed + 1 end) w:Disable()");
  expect([press(addon, "ENTER")[1], addon.eval("return __pressed")], "the key is used and the greyed-out row does nothing").toEqual([false, 0]);
  addon.eval("Vanguard_Options.focusRow:Enable()");
  press(addon, "ENTER");
  expect(addon.eval("return __pressed"), "once it is enabled again, Enter presses it").toBe(1);
});

it("H24-2-1 options: a tab clicked with the mouse lets go of the keyboard row on the tab it hides, so Enter does not flip it", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`ns.Options.Show("chat") Vanguard_Options.__scripts.OnKeyDown(Vanguard_Options, "TAB") __row = Vanguard_Options.focusRow`);
  clickTab(addon, "Chat watch");
  addon.key("Vanguard_Options", "ENTER");
  expect(addon.eval("return { __row:IsVisible(), ns.Options.RowChanged(__row.source), Vanguard_Options.focusRow == nil }"), "hidden, not flipped, let go").toEqual([false, false, true]);
});

// The focus ring on a row: { shown, the ring's colour, its and the gap's top-left x } (false if it never had one).
const ringOf = (addon, row) => addon.eval(`local f = ns.Theme.FocusParts(${row})
  if not f then return false end
  return { f.ring.top:IsShown(), f.ring.top.__vertexColor, f.ring.top.__points.TOPLEFT.x, f.gap.top.__points.TOPLEFT.x, f.gap.top.__vertexColor }`);

it("options: the keyboard's row wears a focus ring (accentText, outside a black gap) that moves with Tab (#257)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general") TEST_Rows = {}');
  addon.key("Vanguard_Options", "TAB");
  addon.eval("TEST_Rows[1] = Vanguard_Options.focusRow");
  const [shown, colour, x, gapX, gap] = ringOf(addon, "TEST_Rows[1]");
  expect([shown, isTok(addon, colour, "accentText"), x, isTok(addon, gap, "edge"), gapX], "shown on the row: the ring 2 px out, the black gap 1 px out").toEqual([true, true, -2 * px(addon, 1), true, -px(addon, 1)]);
  addon.key("Vanguard_Options", "TAB");
  addon.eval("TEST_Rows[2] = Vanguard_Options.focusRow");
  expect([ringOf(addon, "TEST_Rows[1]")[0], ringOf(addon, "TEST_Rows[2]")[0]], "Tab moves it to the next row").toEqual([false, true]);
  addon.key("Vanguard_Options", "DOWN");
  expect(ringOf(addon, "TEST_Rows[2]")[0], "a new page drops it").toBe(false);
  addon.eval('ns.Options.Show("general")');
  addon.key("Vanguard_Options", "TAB");
  addon.eval("TEST_Rows[3] = Vanguard_Options.focusRow Vanguard_Options:Hide()");
  expect(ringOf(addon, "TEST_Rows[3]")[0], "and so does closing the window").toBe(false);
  addon.eval("ns.Theme.FocusRing(UIParent, false)");
  expect(ringOf(addon, "UIParent"), "hiding a ring a frame never had makes none").toBe(false);
});

it("options: ticking Safer colours or Follow the game's colour-blind mode repaints the sample's health bar at once, with the reload notice", () => {
  // A logged-in window on General; `env` is Lua run before login.
  const general = (env) => { const addon = loggedIn(CLICK_LUA + env); addon.eval('ns.Options.Show("general")'); return addon; };
  // The sample health bar's colour, and the friendly colour the theme gives now.
  const barAndFriendly = (addon) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.unit and w.button and ns.Options.RevealRow(w) then
    return { w.unit.health.__barColor, { ns.Theme.RGB("friendly") } } end end`);
  // Whether the sample bar wears the friendly colour the theme gives now.
  const follows = (addon) => { const [bar, friendly] = barAndFriendly(addon); return [0, 1, 2].every((i) => Math.abs(bar[i] - friendly[i]) < 1e-6); };
  const plain = general("");
  const green = barAndFriendly(plain)[1];
  plain.eval('__click("Safer colours")');
  const blue = barAndFriendly(plain)[1];
  expect([blue[2] > green[2], follows(plain), reloadNotice(plain)], "Safer colours turns the sample bar to the friendly blue at once, with the notice").toEqual([true, true, true]);
  const game = general('SetCVar("colorblindMode", "1") ns.Theme.gameColorBlind = nil ns.Theme.Refresh()');
  expect(barAndFriendly(game)[1][2], "with the game's mode on the sample is blue already").toBe(blue[2]);
  game.eval('__click("Follow the game\'s colour-blind mode")');
  expect([barAndFriendly(game)[1][2], follows(game), reloadNotice(game)], "unticking Follow puts the sample back to green at once, with the notice").toEqual([green[2], true, true]);
});
it("options: the General page's sample unit frame and button follow the accent, font, text size and bar texture as they change", () => {
  const addon = loggedIn(CLICK_LUA + `LibStub("LibSharedMedia-3.0"):Register("statusbar", "TEST-ONLY Bar", [[Interface\\AddOns\\TestOnly\\Bar]])`);
  addon.eval('ns.Options.Show("general")');
  // The sample: bar textures, the name's font and size, the glow's color, and its texts.
  const sample = () => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.unit and w.button and ns.Options.RevealRow(w) then
    local u, b = w.unit, w.button local font, size = u.name:GetFont()
    return { u.health:GetStatusBarTexture():GetTexture(), u.power:GetStatusBarTexture():GetTexture(), font, size, b.glow[1].__vertexColor, b.glow[1]:IsShown(),
      u.name:GetText(), u.value:GetText(), b.hotkey:GetText(), b.count:GetText() } end end`);
  const first = sample();
  expect([first[0], first[1], first[3], first.slice(5)], "a unit frame with the Vanguard bars, the player's own name at 12, and a button with its key, count and glow")
    .toEqual(["Interface\\AddOns\\Vanguard\\Media\\Textures\\Bar", "Interface\\AddOns\\Vanguard\\Media\\Textures\\Bar", 12, [true, "Tester", "72%", "1", "5"]]);
  expect(isTok(addon, first[4], "accent"), "the glow is in the accent").toBe(true);
  addon.eval("ns.Theme.SetAccent(ns.Theme.PRESETS.jade[1], ns.Theme.PRESETS.jade[2], ns.Theme.PRESETS.jade[3])");
  expect(sample()[4].slice(0, 3), "a new accent shows at once").toEqual(addon.eval("return ns.Theme.PRESETS.jade").slice(0, 3));
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.track and w.label and w.label.__text == "Text size" and ns.Options.RevealRow(w) then w.set(1.3) w:Refresh() end end`);
  expect(sample()[3], "so does the text size (12 at 130%)").toBe(16);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.dropdown and w.caption == "Font" and ns.Options.RevealRow(w) then w.dropdown.set("client") end end`);
  expect(sample()[2], "and the font").toBe(addon.eval("return STANDARD_TEXT_FONT or 'Fonts\\\\FRIZQT__.TTF'"));
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.dropdown and w.caption == "Bar texture" and ns.Options.RevealRow(w) then w.dropdown.set("TEST-ONLY Bar") end end`);
  expect([sample().slice(0, 2), addon.eval("return Vanguard_Options.reload:IsShown()")], "a bar texture shared through LibSharedMedia shows on the sample at once (the HUD takes it on reload)")
    .toEqual([["Interface\\AddOns\\TestOnly\\Bar", "Interface\\AddOns\\TestOnly\\Bar"], true]);
});

// TEST-ONLY client hooks and fonts: hooks run after the client function, as hooksecurefunc does.
const TEXT_ENV = `
  hooksecurefunc = function(name, fn) local orig = _G[name] _G[name] = function(...) orig(...) fn(...) end end
  FCF_OpenTemporaryWindow = function() end
  FCF_Tab_OnClick = function() end
  FCF_SetChatWindowFontSize = function(self, frame, size) frame:SetFont("TEST-ONLY-FONT", size, "") end
  local function font() return { SetFont = function(self, path, size, flags) self.font = { path, size, flags } end } end
  GameTooltipHeaderText, GameTooltipText = font(), font()
`;

it("text that fits: chat size, tooltip fonts, the status line, name width", () => {
  const addon = loggedIn(UI_ENV + TEXT_ENV + CLICK_LUA);
  // Chat window 1's font size, and the tooltip fonts' sizes.
  const sizes = () => addon.eval("return { select(2, ChatFrame1:GetFont()), GameTooltipText.font[2], GameTooltipHeaderText.font[2] }");
  expect(sizes(), "chat at Medium (12), tooltips in the theme font at their sizes").toEqual([12, 12, 14]);
  addon.eval("ns.Theme.Settings().textScale = 0.7 ns.Theme.Refresh()");
  expect(sizes(), "Text size shrinks chat and tooltips at once (70%)").toEqual([8, 8, 10]);
  addon.eval("FCF_SetChatWindowFontSize(nil, ChatFrame1, 18)");
  expect(sizes()[0], "the game's own chat size menu can't undo Vanguard's size").toBe(8);
  addon.slash("");
  addon.eval('ns.Options.Show("chat")');
  expect(addon.eval('return __click("Chat text size") and VanguardDB.profiles.Default.Chat.textSize'), "the chat size is on the options page").toBe(14);
  expect(sizes()[0], "and Large applies at once (14 at 70%)").toBe(10);
  addon.eval('VanguardDB.profiles.Default.Chat.textSize = 0 FCF_SetChatWindowFontSize(nil, ChatFrame1, 18)');
  expect(sizes()[0], "set to the game's chat setting, chat keeps the size the game's menu picked").toBe(18);
  addon.slash("status");
  expect(chatHas(addon, /UI scale 1\.00 {2}· {2}text 70% {2}· {2}chat 18 \(about \d+ px on this screen\)/), "/vg status shows the UI scale, Text size and chat size").toBe(true);
  const noChat = loggedIn(UI_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Chat = false } } }" });
  noChat.slash("status");
  expect(chatHas(noChat, /chat 12 \(about/), "with the chat module off, the status line shows the default size").toBe(true);
  const units = loggedIn(UNITS_ENV);
  expect(units.eval("local p = Vanguard_focus.name.__points.RIGHT return p.rel == Vanguard_focus.healthText and p.relPoint"), "a unit's name across its bar (the focus's) stops short of its health text").toBe("LEFT");
});

// TEST-ONLY: the Healing page's buff list editor (its box and Save), or nil.
const BUFF_EDITOR = "for _, w in ipairs(__wfgStub.frames) do if w.input and w.save and ns.Options.RevealRow(w) then __editor = w end end";

it("options: the Healing page opens and saves its buff list with the raid heals module switched off", () => {
  const addon = loggedIn(spellNames(BUFF_NAMES), { savedVariables: "VanguardDB.profiles.Default = { modules = { RaidHealing = false } }" });
  addon.eval('ns.Options.Show("healing")');
  addon.eval(BUFF_EDITOR);
  expect(addon.eval("return __editor.input:GetText()"), "the buff list shows the mage's usual buffs").toBe("Arcane Intellect, Arcane Brilliance");
  addon.eval('__editor.input:SetText("TEST-ONLY Aura") __editor.save:GetScript("OnClick")(__editor.save)');
  expect([addon.eval("return VanguardDB.profiles.Default.RaidHealing.buffs"), addon.eval("__editor:Refresh() return __editor.input:GetText()")], "Save keeps the typed list").toEqual(["TEST-ONLY Aura", "TEST-ONLY Aura"]);
});

it("options: a switch for each group of game windows, under Game windows", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA);
  addon.slash("");
  addon.eval('ns.Options.Show("windows")');
  const groups = { social: "Mail, guild and social windows", town: "Town windows and item dialogs",
    system: "Options and help windows", map: "World map and calendar windows",
    menus: "Menus, dropdowns and tooltips", tabs: "Tabs and the character pane", pvp: "Battleground windows" };
  for (const [key, label] of Object.entries(groups)) {
    addon.eval(`__click(${JSON.stringify(label)})`);
    expect(addon.eval(`return VanguardDB.profiles.Default.Windows.${key}`), `${key} switches off from its row`).toBe(false);
  }
});

it("bags: the item skin is shared with other windows, once per button", () => {
  const addon = loggedIn();
  const out = addon.eval(`
    local b = CreateFrame("Button", nil, UIParent) b.icon = b:CreateTexture()
    local skin = ns.GetModule("Bags").SkinItem
    skin(b) local n = ns.Theme.PaintedCount() skin(b)
    return { ns.FrameState('vgSkinned')[b], ns.Theme.PaintedCount() == n, b.icon.__texCoord ~= nil }`);
  expect(out).toEqual([true, true, true]);
});

// The font string with the given text (the first one), as the stub keeps it.
const FIND_LUA = `function __fontString(text)
  for _, w in ipairs(__wfgStub.frames) do
    if w.__kind == "FontString" and type(w.__text) == "string" and w.__text:sub(1, #text) == text then return w end
  end
end`;

it("a note row wraps to its card and the row grows to fit; a dropdown's choice stays on one line, cut at the arrow", () => {
  const addon = loggedIn(FIND_LUA);
  addon.slash("");
  addon.eval('ns.Options.Show("feedback")');
  const note = addon.eval(`local fs = __fontString("A bug or an idea?")
    return { fs.__width, fs:GetStringHeight(), fs.__points.TOPLEFT.y, -__fontString("Report a bug").__parent.pageY, fs:GetParent():GetWidth(), fs.__points.TOPLEFT.x }`);
  expect(note.slice(4), "the card is 568 wide (the page is 12 in from the nav, its thumb 12 out and 12 in from the edge), the note starts 12 in").toEqual([568, 12]);
  expect(note[0], "the note is as wide as the card's inside: the card's 12 of padding kept on both sides").toBe(note[4] - 2 * 12);
  expect(note[1] > 20 && note[3] <= note[2] - note[1] - 6, "its text wraps to more than one line, and the next row starts under all of it").toBe(true);
  addon.eval('ns.Options.Show("town")');
  const choice = addon.eval(`local fs = __fontString("What you play (General)")
    return { fs.__noWrap, fs.__points.LEFT ~= nil, fs.__points.RIGHT and fs.__points.RIGHT.rel == fs.__parent.arrow }`);
  expect(choice, "the chosen role is one line between the box's edge and its arrow").toEqual([true, true, true]);
});

it("options: the scroll thumb drags its page, and the copy box opens above the window", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("general")');
  const out = addon.eval(`
    local view
    for _, w in ipairs(__wfgStub.frames) do if w.__scrollChild and w.__scripts.OnMouseWheel and ns.Options.RevealRow(w) then view = w end end
    -- TEST-ONLY page 700 taller than its view (anchored top and bottom, so its height is the laid-out one); the
    -- thumb travels the view's height less its own.
    view.__scrollChild.__height = view:GetHeight() + 700
    view:GetScript("OnMouseWheel")(view, 0)
    local travel = view:GetHeight() - view.thumb:GetHeight()
    local grip, y = view.grip, 500
    GetCursorPosition = function() return 0, y end
    grip:GetScript("OnMouseDown")(grip, "LeftButton")
    y = 500 - travel / 2 * Vanguard_Options:GetEffectiveScale()
    __wfgStub.update(0.05)
    local dragged = view:GetVerticalScroll()
    grip:GetScript("OnMouseUp")(grip, "LeftButton")
    y = 0 __wfgStub.update(0.05)
    ns.ShowText("TEST-ONLY", "TEST-ONLY")
    return { grip:IsShown(), dragged, view:GetVerticalScroll(), Vanguard_TextDialog.__strata, Vanguard_Options.__strata, travel > 0 }`);
  const [shown, dragged, after, ...rest] = out;
  expect(shown, "the thumb shows").toBe(true);
  expect(dragged, "dragging the thumb half its travel scrolls half the page").toBeCloseTo(350, 6);
  expect(after, "and stops when let go").toBe(dragged);
  expect(rest, "the copy box is a layer above the window; the thumb has travel").toEqual(["FULLSCREEN_DIALOG", "DIALOG", true]);
});

it("options: the pages, their nav order and each page's row count stay as they were when Options.lua was split into area files", () => {
  const addon = loggedIn(CLICK_LUA);
  // Every page in ns.Options.PAGES order: key, title, nav order and how many rows it builds.
  const pages = addon.eval("local out = {} for i, p in ipairs(ns.Options.PAGES) do out[i] = p.key .. '|' .. p.title .. '|' .. p.order .. '|' .. #p.rows() end return out");
  // Adding or removing a row (or a module, which adds a row under Modules, or a group label) changes these counts on purpose.
  expect(pages, "the page list and each page's row count (a new row is one more on its page)").toEqual([
    "general|General|10|154", "modules|Modules|20|115", "unitframes|Unit frames|30|75", "raid|Raid frames|40|35",
    "actionbars|Action bars|52|97", "quests|Quests|70|41", "bars|Bars and bags|80|23", "map|Map|81|49", "chat|Chat|82|99", "windows|Game windows|83|67", "cooldowns|Cooldowns|54|13", "tools|Combat tools|56|55", "town|Town and gear|85|77", "profiles|Profiles|90|29",
    "feedback|Feedback|100|26", "healing|Healing|45|44", "talents|Talents|87|7", "nameplates|Nameplates|50|29",
    "situations|Situations|58|17", "clickcast|Click casting|46|17",
  ]);
  addon.eval('ns.Options.Show("general")');
  // The nav entries top to bottom, by each one's offset from the top of the nav.
  const nav = addon.eval("local list = {} for k, b in pairs(Vanguard_Options.nav) do local _, _, _, _, y = b:GetPoint() list[#list + 1] = { k, y } end table.sort(list, function(a, b) return a[2] > b[2] end) local out = {} for i, e in ipairs(list) do out[i] = e[1] end return out");
  expect(nav, "the nav lists the pages in the same order").toEqual([
    "general", "modules", "unitframes", "raid", "healing", "clickcast", "nameplates", "actionbars",
    "cooldowns", "tools", "situations", "quests", "bars", "map", "chat", "windows", "town", "talents", "profiles", "feedback",
  ]);
});

it("options: every nav entry fits inside the nav, however many pages there are", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // The foot of the lowest nav entry and the shortest entry, in px (the nav is 512 px tall: the window's 600 less its 48 header and 40 footer).
  const fit = addon.eval(`local foot, least = 0, 99 for _, b in pairs(Vanguard_Options.nav) do local _, _, _, _, y = b:GetPoint()
    foot, least = math.max(foot, -y + b:GetHeight()), math.min(least, b:GetHeight()) end return { foot, least }`);
  expect(fit[0] <= 512 && fit[1] >= 23, "the last entry ends above the nav's foot and no entry is squeezed under 23 units (26 px at the smallest setup preset, over the 24 px target size)").toBe(true);
});

it("slider values show rounded, never as float noise", () => {
  const addon = loggedIn();
  // The text a slider shows for v at the given step.
  const text = (step, v) => addon.eval(`local s = ns.Widgets.Slider(UIParent, "t", { min = 0, max = 1200, step = ${step} }, function() return ${v} end, function() end) return s.value:GetText()`);
  expect(text(2, 210.00007629395)).toBe("210");
  expect(text(1, 35.999524536133)).toBe("36");
  expect(text(0.05, 0.55)).toBe("0.55");
});

it("switches wrap a long caption left of the track and react to the mouse", () => {
  const addon = loggedIn();
  addon.eval(`local on = false
    __sw = ns.Widgets.Check(UIParent, "A caption", function() return on end, function(v) on = v end, 300)`);
  expect(addon.eval("return __sw.label:GetWidth()"), "the caption stops short of the 36 px track").toBe(300 - 36 - 24);
  // Runs one of the row's mouse scripts and returns whether it is hot and pressed.
  const knob = (event) => addon.eval(`__sw.__scripts.${event}(__sw) return { __sw.hot == true, __sw.pressed == true }`);
  expect(knob("OnEnter"), "the mouse over the row marks it hot").toEqual([true, false]);
  expect(knob("OnMouseDown"), "pressing marks it pressed").toEqual([true, true]);
  expect(knob("OnMouseUp"), "letting go clears the press").toEqual([true, false]);
  expect(knob("OnLeave"), "leaving clears the hot mark").toEqual([false, false]);
  const parts = addon.eval(`local s = __sw
    local function p(t) local layer, sub = t:GetDrawLayer() return { layer, sub, (t.__texture or ""):match("[^\\\\]+$"), t:GetParent() == s.track } end
    return { p(s.trackArt[1]), p(s.fill), p(s.outline[1]), p(s.knob), p(s.shade) }`);
  expect(parts, "the pill, its fill and its outline on the track in layer order; the knob and its shade above the outline, in that order")
    .toEqual([["BORDER", 0, "Pill", true], ["ARTWORK", 0, "Pill", true], ["OVERLAY", 0, "PillLine", true], ["OVERLAY", 1, "Knob", true], ["OVERLAY", 2, "KnobShade", true]]);
  // Where the knob and its shade sit (the one anchor each has), and whether the fill shows.
  const place = () => addon.eval("local k, s = __sw.knob.__points, __sw.shade.__points local kp, sp = next(k), next(s) return { kp, k[kp].x, sp, s[sp].x, __sw.fill:IsShown() }");
  expect(place(), "off: the knob and its shade at the track's left, no fill").toEqual(["LEFT", 2, "LEFT", 2, false]);
  addon.eval("__sw.__scripts.OnClick(__sw)");
  expect(place(), "on: the glide has only begun, both still at the left, the fill shown").toEqual(["LEFT", 2, "LEFT", 2, true]);
  addon.advance(0.2, 0.05);
  expect(place(), "on, once the glide is done: both at the right end (36 - 14 - 2 in)").toEqual(["LEFT", 20, "LEFT", 20, true]);
});

it("the switch knob and the slider thumb glide for 0.1 s, and move at once with Reduce motion, in combat and while dragging", () => {
  const addon = loggedIn();
  addon.eval(`local on, v = false, 0
    __sw = ns.Widgets.Check(UIParent, "A", function() return on end, function(x) on = x end, 300)
    __sl = ns.Widgets.Slider(UIParent, "S", { min = 0, max = 10, step = 1 }, function() return v end, function(x) v = x end)
    __sl.track:SetWidth(100)
    __sl:Refresh()`);
  // Where the switch knob and the slider thumb are now.
  const knobX = () => addon.eval("return __sw.knob.__points.LEFT.x");
  // The thumb's centre along the track.
  const thumbX = () => addon.eval("return __sl.thumb.__points.CENTER.x");
  addon.eval("__sw.__scripts.OnClick(__sw)");
  addon.advance(0.05, 0.05);
  const mid = knobX();
  expect(mid > 2 && mid < 20, "half way through the glide the knob is between its spots").toBe(true);
  addon.advance(0.2, 0.05);
  expect(knobX(), "and it lands on the on spot").toBe(20);
  addon.eval("ns.Theme.Settings().reduceMotion = true __sw.__scripts.OnClick(__sw)");
  expect(knobX(), "Reduce motion: the knob is back at once").toBe(2);
  addon.eval("ns.Theme.Settings().reduceMotion = false ns.InCombat = function() return true end __sw.__scripts.OnClick(__sw)");
  expect(knobX(), "in combat: at once").toBe(20);
  addon.eval("ns.InCombat = function() return false end __sl.set(10) __sl:Refresh()");
  addon.advance(0.05, 0.05);
  expect(thumbX() > 0 && thumbX() < 100, "a stepped slider thumb glides").toBe(true);
  addon.advance(0.2, 0.05);
  expect(thumbX(), "and lands on its value").toBe(100);
  addon.eval("__sl.dragging = true __sl.set(0) __sl:Refresh()");
  expect(thumbX(), "while dragging the thumb follows the cursor at once").toBe(0);
});

it("sliders: the pill track, the fill on the same frame under the thumb, the thumb's shade and outline, and tracks that follow a theme change", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`ns.Options.Show("general")
    for _, w in ipairs(__wfgStub.frames) do
      if w.track and w.min and w.label and w.label.__text == "Text size" then __sl = w end
      if w.knob and w.get and ns.Options.RevealRow(w) then __swRow = w end
    end
    function __part(t) local layer, sub = t:GetDrawLayer() return { layer, sub, (t.__texture or ""):match("[^\\\\]+$"), t:GetParent() == __sl.track } end
    function __r3(x) return math.floor(x * 1000 + 0.5) / 1000 end`);
  const parts = addon.eval("return { __part(__sl.trackArt[2]), __part(__sl.fillParts[2]), __part(__sl.outline[2]), __part(__sl.thumb), __part(__sl.thumbShade), __part(__sl.thumbLine) }");
  expect(parts, "pill, fill and outline on the track frame in layer order; the thumb, its shade and its outline above the track's outline in that order, so the fill never covers the thumb")
    .toEqual([["BORDER", 0, "Pill", true], ["ARTWORK", 0, "Pill", true], ["OVERLAY", 0, "SliderLine", true], ["OVERLAY", 1, "Knob", true], ["OVERLAY", 2, "KnobShade", true], ["OVERLAY", 3, "KnobLine", true]]);
  expect(addon.eval("local p = __sl.fillParts return { p[1].__texCoord, p[2].__texCoord, p[3].__texCoord }"), "a pill's three parts cut the capsule at its round ends").toEqual([[0, 0.25, 0, 1], [0.25, 0.75, 0, 1], [0.75, 1, 0, 1]]);
  // The fill at a value: shown, the width of its two round ends, its right end's left edge, and the thumb's and its outline's centre.
  // The thumb glides for 0.1 s (8.10), so the clock runs past the glide before the read.
  const fill = (v) => {
    addon.eval(`__sl.set(${v}) __sl:Refresh()`);
    addon.advance(0.2, 0.05);
    return addon.eval(`local p = __sl.fillParts
    return { p[1]:IsShown(), __r3(p[1]:GetWidth()), __r3(p[3]:GetWidth()), __r3(p[3].__points.TOPLEFT.x), __r3(__sl.thumb.__points.CENTER.x), __r3(__sl.thumbLine.__points.CENTER.x) }`);
  };
  expect(fill("__sl.max"), "at the top: the fill spans the track, its right end 4 in from the end, the thumb and its outline centred on the end").toEqual([true, 4, 4, 128, 132, 132]);
  expect(fill("__sl.min + (4 / 132) * (__sl.max - __sl.min)"), "a fill 4 wide: both ends narrow to 2, so neither crosses the other").toEqual([true, 2, 2, 2, 4, 4]);
  expect(fill("__sl.min"), "at the bottom: the fill hides under the thumb at the left end").toEqual([false, 0.5, 0.5, -0.5, 0, 0]);
  // Whether a texture is tinted the token's colour as the theme has it now.
  const tinted = (t, token) => addon.eval(`local c = ${t}.__vertexColor local r, g, b = ns.Theme.RGB("${token}") return c[1] == r and c[2] == g and c[3] == b`);
  expect([tinted("__sl.fillParts[1]", "borderHi"), tinted("__sl.fillParts[2]", "borderHi"), tinted("__sl.fillParts[3]", "borderHi"), tinted("__sl.thumb", "white")],
    "the fill is the quiet grey under a white thumb, not the accent (Cliff's pick 5a)").toEqual([true, true, true, true]);
  addon.eval('ns.Theme.Settings().variant = "midnight" ns.Theme.Refresh()');
  expect([tinted("__sl.trackArt[1]", "inset"), tinted("__sl.outline[1]", "borderHi"), tinted("__swRow.trackArt[1]", "inset"), tinted("__swRow.outline[1]", "borderHi")], "a theme variant change retints the slider's and the switch's track and outline with the page").toEqual([true, true, true, true]);
});

it("options: the Theme variant and Corners choices list every variant in T.VARIANT_ORDER and both corner styles, so a new look can't be left off the page", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // Clicks a cycle row n times and returns the setting it set after each click.
  const cycle = (caption, key, n) => Array.from({ length: n }, () => (addon.eval(`__click("${caption}") return ns.Theme.Settings().${key}`)));
  const order = addon.eval("return ns.Theme.VARIANT_ORDER");
  expect(cycle("Theme variant", "variant", order.length), "one click per variant goes round every one, back to the default").toEqual([...order.slice(1), order[0]]);
  expect(cycle("Corners", "corners", 2), "corners cycle from rounded (the default, listed first) to square and back").toEqual(["square", "rounded"]);
});

it("options: a choice whose labels don't fit the control column's equal cells is a dropdown there, so a card's controls share one left edge", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("tools")');
  expect(addon.eval(`local r, other = ${rowNamed("Meter segment")}, ${rowNamed("Meter shows")}
    return { r.dropdown ~= nil and r.dropdown:IsShown(), r.segments == nil or not r.segments[1]:IsShown(), r.dropdown:GetLeft() == other.dropdown:GetLeft() }`)).toEqual([true, true, true]);
});

it("options: a run of buttons over more than one line shares one width, so their edges stack in columns (the soft-reserve buttons)", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("tools")');
  const boxes = addon.eval(`local out = {}
    for _, w in ipairs(__wfgStub.frames) do if w.line and w.text and w:IsVisible() then out[w.text:GetText()] = { w:GetLeft(), w:GetRight(), w:GetTop() } end end
    return { out["Add a reserve"], out["Print the reserve list to my chat"], out["Put the list in the party chat box"], out["Put the list in the raid chat box"], out["Clear every reserve"] }`);
  const [add, print, party, raid, clear] = boxes;
  expect([add[1] < print[0], party[1] < raid[0], party[2] < add[2], add[2] === print[2]], "two lines of two").toEqual([true, true, true, true]);
  expect([party[0] - add[0], raid[0] - print[0], raid[1] - print[1], clear[1] - print[1]], "one width, edges stacked").toEqual([0, 0, 0, 0]);
});

it("options: a line too wide to share its run's width starts a run of its own, so the lines above keep theirs", () => {
  const addon = loggedIn();
  addon.eval(`ns.Options.AddRows("tools", function() return { { "header", "TEST-ONLY Run" }, { "button", "TEST-ONLY A", function() end },
    { "button", "TEST-ONLY B", function() end }, { "button", "TEST-ONLY " .. string.rep("a long label ", 14), function() end } } end)`);
  addon.eval('ns.Options.Show("tools")');
  const [a, b, long] = addon.eval(`local out = {}
    for _, w in ipairs(__wfgStub.frames) do if w.line and w.text and w:IsVisible() then out[w.text:GetText():sub(1, 11)] = { w:GetWidth(), w:GetTop() } end end
    return { out["TEST-ONLY A"], out["TEST-ONLY B"], out["TEST-ONLY a"] }`);
  expect([a[0] === b[0], a[1] === b[1], long[1] < a[1], long[0] > a[0]], "A and B on one line at their width, the long one under them, wider").toEqual([true, true, true, true]);
});

it("options: choice segments split the 200 control column into equal cells, ending where a dropdown ends; the chosen one wears the grey fill and a brass label (style guide A1, H2)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // Each segment of the Corners row: its width, its label's width, its left and right edges and its text colour; and
  // the row's right edge.
  const segments = () => addon.eval(`local r = ${rowNamed("Corners")} local out = {}
    for i, s in ipairs(r.segments) do out[i] = { width = s:GetWidth(), label = s.text:GetStringWidth(), left = s:GetLeft(), right = s:GetRight(), color = s.text.__textColor, fill = s.fill.shown } end
    return { out, r:GetRight() }`);
  const [before, rowRight] = segments();
  const tight = addon.eval("return ns.Theme.SPACE.tight");
  expect(before.map((s) => s.width), "two equal cells across the column, a tight gap between").toEqual([(200 - tight) / 2, (200 - tight) / 2].map(Math.floor));
  expect([rowRight - before[1].right, before[1].right - before[0].left], "the column ends 8 in from the row's right, and spans 200").toEqual([8, 200 - ((200 - tight) % 2)]);
  expect([isTok(addon, before[0].color, "accentText"), isTok(addon, before[1].color, "text2"), before[0].fill, before[1].fill], "Rounded chosen: its label in brass on the grey fill; Square in text2 on nothing").toEqual([true, true, true, false]);
  addon.eval('__click("Corners")');
  const [after] = segments();
  expect([isTok(addon, after[1].color, "accentText"), after[1].fill, after[0].fill], "Square chosen: the look moves with the choice").toEqual([true, true, false]);
});

// A control's height and width, and (when it has a label or text) its font size and text colour.
const CONTROL_LUA = `function __size(w, fs) local size = false if fs then size = select(2, fs:GetFont()) end return { w:GetHeight(), w:GetWidth(), size, fs and fs.__textColor or false } end`;

it("controls: inline controls are T.CONTROL_H tall and buttons T.BUTTON_H, 120 wide by default; segment labels use the label role", () => {
  const addon = loggedIn(CONTROL_LUA);
  const [controlH, buttonH] = addon.eval("return { ns.Theme.CONTROL_H, ns.Theme.BUTTON_H }");
  expect([controlH, buttonH], "the two heights of the scale").toEqual([20, 26]);
  const sizes = addon.eval(`local W = ns.Widgets local get = function() return "a" end
    local out = { input = __size(W.Input(UIParent)), search = __size(W.Search(UIParent, 200, "Find", function() end)), dropdown = __size(W.Dropdown(UIParent, { { "a", "A" } }, get, print)) }
    out.button, out.primary, out.dialog = __size(W.Button(UIParent, "Go", print)), __size(W.Primary(UIParent, "Go", print)), __size(ns.DialogButton(UIParent, "Go"))
    out.wide = __size(W.Button(UIParent, "Go", print, 60))
    local r = W.Choice(UIParent, "Pick", { { "a", "A" }, { "b", "B" } }, get, print)
    out.segment = __size(r.segments[1], r.segments[1].text)
    r.dropdown = W.Dropdown(r, { { "a", "A" } }, get, print) r.dropdown:GetScript("OnClick")(r.dropdown)
    out.menuItem = __size(Vanguard_Menu.items[1])
    return out`);
  expect([sizes.input[0], sizes.search[0], sizes.dropdown[0], sizes.segment[0], sizes.menuItem[0]], "an input, a search box, a dropdown, a segment and a menu item are inline controls").toEqual([controlH, controlH, controlH, controlH, controlH]);
  expect([sizes.button, sizes.primary, sizes.dialog].map((s) => s.slice(0, 2)), "W.Button, W.Primary and ns.DialogButton are standalone buttons, 120 wide unless told otherwise").toEqual([[buttonH, 120], [buttonH, 120], [buttonH, 120]]);
  expect(sizes.wide.slice(0, 2), "a width given wins").toEqual([buttonH, 60]);
  expect([sizes.input[1], sizes.search[1], sizes.dropdown[1]], "the inline controls keep their own default widths").toEqual([220, 200, 200]);
  expect(sizes.segment[2], "a segment's label is the label role (12), like every other button's").toBe(12);
});

it("controls: a segment row too narrow for its caption packs its segments tighter and keeps them clear of the caption; a wide row keeps the usual widths", () => {
  const addon = loggedIn();
  // The widest segment, and the room the segments take plus the caption, for a row of that width (units).
  const measure = (width) => addon.eval(`local r = ns.Widgets.Choice(UIParent, "Undercut by", { { "c", "1c" }, { "s", "1s" }, { "p", "1%" }, { "m", "Match" } }, function() return "c" end, print, ${width})
    local used = 8 for _, s in ipairs(r.segments) do used = used + s:GetWidth() + ns.Theme.SPACE.tight end
    return { r.segments[1]:GetWidth(), used + r.label:GetStringWidth() + 8 }`);
  const [wideSegment] = measure(400);
  const [narrowSegment, narrowTotal] = measure(240);
  expect(wideSegment, "room to spare: the usual 44 minimum").toBeGreaterThanOrEqual(44);
  expect(narrowSegment, "cramped: below the minimum").toBeLessThan(44);
  expect(narrowTotal, "and the caption and the segments fit the row").toBeLessThanOrEqual(240);
});

it("controls: a primary's accent fill and a selected segment's grey fill follow their rounded corners, in seven parts, whatever the panels' corners setting; only the chosen segment shows one", () => {
  const addon = loggedIn();
  // How many of a fill's textures there are and how many show.
  const parts = (lua) => addon.eval(`local fill = ${lua} local shown = 0 for _, t in ipairs(fill.textures) do if t:IsShown() then shown = shown + 1 end end return { #fill.textures, shown }`);
  addon.eval(`__p = ns.Widgets.Primary(UIParent, "Go", print) __p:SetSize(120, ns.Theme.BUTTON_H)
    __value = "a" __r = ns.Widgets.Choice(UIParent, "Pick", { { "a", "A" }, { "b", "B" } }, function() return __value end, function(v) __value = v end)`);
  expect([parts("__p.fill"), parts("__r.segments[1].fill"), parts("__r.segments[2].fill")], "panels square (the default): controls still round, the fill on the primary and the chosen segment only").toEqual([[7, 7], [7, 7], [7, 0]]);
  expect(isTok(addon, addon.eval("return __p.fill.bg.__vertexColor"), "accent") && isTok(addon, addon.eval("return __p.text.__textColor"), "void"), "the primary's fill is the accent, its label dark").toBe(true);
  addon.eval('ns.Theme.Settings().corners = "rounded" ns.Theme.Refresh()');
  const r = addon.eval("return ns.Theme.ControlRadius(__p)");
  expect([parts("__p.fill"), parts("__r.segments[1].fill"), parts("__r.segments[2].fill")], "rounded: a centre, two strips and four discs, all shown on the primary and the chosen segment, none on the other").toEqual([[7, 7], [7, 7], [7, 0]]);
  expect(addon.eval("local p = __p.fill.bg.__points return { p.TOPLEFT.x + 0, p.BOTTOMRIGHT.x + 0, __p.fill.roundFill.TOPLEFT:GetWidth() }"), "the primary's centre is pulled in r on each side, with an r disc in each corner").toEqual([r, -r, r]);
  expect(addon.eval("local out = {} for i, t in ipairs(__r.segments[1].fill.textures) do out[i] = t.__vertexColor end return out").every((c) => isTok(addon, c, "controlHover")), "every part of the chosen segment's fill is the selected grey (T.SELECT.fill), not the accent (style guide H2)").toBe(true);
  addon.eval('__r.segments[2]:GetScript("OnClick")(__r.segments[2])');
  expect([parts("__r.segments[1].fill"), parts("__r.segments[2].fill"), addon.eval("return __value")], "picking the other segment moves the whole fill").toEqual([[7, 0], [7, 7], "b"]);
  addon.slash("accent arcane");
  expect([isTok(addon, addon.eval("return __p.fill.bg.__vertexColor"), "accent"), isTok(addon, addon.eval("return __r.segments[2].text.__textColor"), "accentText")], "a new accent reaches the primary's fill and the chosen segment's label").toEqual([true, true]);
  addon.eval('ns.Theme.TintFill(__p.fill, "bad") __p:Refresh()');
  expect(addon.eval("local out = {} for i, t in ipairs(__p.fill.textures) do out[i] = t.__vertexColor end return out").every((c) => isTok(addon, c, "accent")), "a primary's Refresh puts every part back in the accent").toBe(true);
});

it("dialogs: Import and Reload are the primary buttons, Yes and No stay plain; the text box's dismiss reads Cancel beside Import and Close on its own", () => {
  const addon = loggedIn(CLICK_LUA);
  // A dialog button: whether it has a primary fill, its label and its label's colour.
  const button = (lua) => addon.eval(`local b = ${lua} return { b.fill ~= nil, b.text:GetText(), b.text.__textColor }`);
  addon.eval('ns.AskText("Paste it", function() end)');
  const [importBtn, cancel] = [button("Vanguard_TextDialog.primary"), button("Vanguard_TextDialog.close")];
  expect([importBtn[0], importBtn[1], isTok(addon, importBtn[2], "void"), cancel], "Import is the accent button with a dark label; the other reads Cancel and stays plain").toEqual([true, "Import", true, [false, "Cancel", tok(addon, "text")]]);
  expect(addon.eval("return { Vanguard_TextDialog.primary:GetHeight(), Vanguard_TextDialog.close:GetHeight(), Vanguard_TextDialog.close:GetWidth() }"), "both standalone buttons, 120 wide").toEqual([26, 26, 120]);
  addon.eval('ns.ShowText("A string", "VG1:...")');
  expect([addon.eval("return Vanguard_TextDialog.primary:IsShown()"), button("Vanguard_TextDialog.close")[1]], "showing text alone: no primary, and the one button reads Close").toEqual([false, "Close"]);
  addon.eval('ns.AskText("Paste it again", function() end)');
  expect(button("Vanguard_TextDialog.close")[1], "asking again puts Cancel back").toBe("Cancel");
  addon.eval('ns.Ask("Sure?", "Yes", function() end, function() end)');
  const yes = button("Vanguard_Question.yes");
  expect([yes[0], yes[1], isTok(addon, yes[2], "void"), button("Vanguard_Question.no")], "Yes is the question's one primary (the accent); No stays plain").toEqual([true, "Yes", true, [false, "No", tok(addon, "text")]]);
  addon.eval('ns.Ask("Delete it?", "Delete", function() end, function() end, "danger")');
  expect([addon.eval("return { Vanguard_Question.yes:IsShown(), Vanguard_Question.sure:IsShown() }"), button("Vanguard_Question.sure")], "a destructive question swaps in a danger button, never brass").toEqual([[false, true], [false, "Delete", tok(addon, "bad")]]);
  addon.eval('ns.OfferReload("Changed.")');
  const reload = button("Vanguard_Reload.accept");
  expect([reload[0], reload[1], isTok(addon, reload[2], "void"), button("Vanguard_Reload.cancel")], "Reload is the accent button; Later stays plain").toEqual([true, "Reload", true, [false, "Later", tok(addon, "text")]]);
  expect(addon.eval("local b = Vanguard_Reload.accept local o = b.reloadOverlay return { o ~= nil, o:GetAttribute('macrotext'), o:IsShown(), o.__points.TOPLEFT and o.__points.TOPLEFT.rel == b }"), "the reload overlay still covers the primary Reload button").toEqual([true, "/reload", true, true]);
  addon.eval("Vanguard_Reload.cancel:GetScript('OnClick')(Vanguard_Reload.cancel)");
  expect(addon.eval("return { Vanguard_Reload:IsShown(), Vanguard_Reload.accept.reloadOverlay:IsShown() }"), "Later hides the dialog and the overlay with it").toEqual([false, false]);
});

it("H48-6-4 a double click on Delete or Copy here only asks: nothing is deleted or copied until Yes, and No leaves both", () => {
  const addon = loggedIn(CLICK_LUA + 'VanguardDB.profiles["TEST-ONLY Spare"] = { Chat = { background = false } }');
  addon.eval('ns.Options.Show("profiles")');
  profileButton(addon, "TEST-ONLY Spare", "delete");
  profileButton(addon, "TEST-ONLY Spare", "delete");
  expect([addon.eval('return VanguardDB.profiles["TEST-ONLY Spare"] ~= nil'), addon.eval("return Vanguard_Question.confirm.kind")], "two clicks delete nothing; the question is a danger one").toEqual([true, "danger"]);
  addon.eval("Vanguard_Question.no:GetScript('OnClick')(Vanguard_Question.no)");
  profileButton(addon, "TEST-ONLY Spare", "copy");
  profileButton(addon, "TEST-ONLY Spare", "copy");
  expect(addon.eval("return (VanguardDB.profiles.Default.Chat or {}).background ~= false"), "two clicks on Copy here copy nothing").toBe(true);
  addon.eval("Vanguard_Question.no:GetScript('OnClick')(Vanguard_Question.no)");
  expect(addon.eval('return VanguardDB.profiles["TEST-ONLY Spare"] ~= nil'), "No keeps the profile").toBe(true);
  profileButton(addon, "TEST-ONLY Spare", "delete");
  answerYes(addon);
  expect(addon.eval('return VanguardDB.profiles["TEST-ONLY Spare"] == nil'), "Yes deletes it").toBe(true);
});
it("profiles: Use is a plain button, so Create is the page's one accent button", () => {
  const addon = loggedIn(CLICK_LUA + 'VanguardDB.profiles["TEST-ONLY Healer"] = {}');
  addon.eval('ns.Options.Show("profiles")');
  const buttons = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.use and ns.Options.RevealRow(w) then out.use = { w.use.fill ~= nil, w.use.text:GetText(), w.use.text.__textColor, w.use:GetHeight(), w.use:GetWidth() } end
    if w.create and ns.Options.RevealRow(w) then out.create = { w.create.text.__textColor, w.create.text:GetText(), w.create:GetHeight(), w.create:GetWidth() } end end return out`);
  expect(buttons.use, "Use: no accent fill, the text colour, a standalone button at the row's small width").toEqual([false, "Use", tok(addon, "text"), 26, 84]);
  expect(buttons.create, "Create: the primary kind (a dark label on the accent fill), the same size").toEqual([tok(addon, "void"), "Create", 26, 84]);
});

it("options: the sample unit frame shows the player's own name, or You when the client hides it, and the sample button Vanguard's crest", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("general")');
  // The sample row refreshed: the name shown and the button's icon.
  const sample = () => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.unit and w.button and ns.Options.RevealRow(w) then
    w:Refresh() return { w.unit.name:GetText(), w.button.icon:GetTexture(), w.button.icon.__texCoord == nil } end end`);
  expect(sample(), "the player's name, and the crest uncropped").toEqual(["Tester", "Interface\\AddOns\\Vanguard\\Media\\Textures\\Icon", true]);
  addon.eval("__wfgWorld.units.player.name = __wfgWorld.secret(1)");
  expect(sample()[0], "a hidden name falls back to You").toBe("You");
  addon.eval("__wfgWorld.units.player.name = nil");
  expect(sample()[0], "so does no name").toBe("You");
});

// A font string's size and whether its colour is this token, as { size, color match }.
const lookOf = (addon, expr, token) => [addon.eval(`return select(2, (${expr}):GetFont())`), isTok(addon, addon.eval(`return (${expr}).__textColor`), token)];

it("options: the nav is a list of rows (T.ROW): the current page's row shows the rail (accentText) and the lighter fill (controlHover), which move with the page, and no row is taller than T.ROW.height", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // A nav row's kind, rail shown, wash shown, the wash's alpha, the rail's width, its colour and its height.
  const row = (key) => addon.eval(`local b = Vanguard_Options.nav.${key} return { b.__kind, b.rail:IsShown(), b.wash:IsShown(), b.wash.__vertexColor[4], b.rail:GetWidth() / ns.Theme.Pixel(b), b.rail.__vertexColor, b:GetHeight() }`);
  const [wash, rail, height] = addon.eval("return { 1, ns.Theme.SELECT.rail, ns.Theme.ROW.height }");
  const here = row("general");
  expect([here[0], here[1], here[2], here[3], here[4]], "a nav entry is a Button; the current page's shows the rail (T.SELECT.rail screen pixels wide) and the fill (opaque)").toEqual(["Button", true, true, wash, rail]);
  expect(isTok(addon, here[5], "accentText"), "the rail is in accentText (floored at 4.5:1 on the pill)").toBe(true);
  expect(row("raid").slice(1, 3), "another page's row shows neither").toEqual([false, false]);
  addon.eval('ns.Options.Show("raid")');
  expect([row("general").slice(1, 3), row("raid").slice(1, 3)], "the selection moves with the page").toEqual([[false, false], [true, true]]);
  const tallest = addon.eval("local h = 0 for _, b in pairs(Vanguard_Options.nav) do h = math.max(h, b:GetHeight()) end return h");
  expect(tallest <= height, "no nav row is taller than a list row").toBe(true);
});

// Every card of every page, on each of its tabs: "<page>/<tab>/<title>" and its height.
const EVERY_CARD_LUA = `local out = {}
  for _, p in ipairs(ns.Options.PAGES) do
    ns.Options.Show(p.key)
    for tab = 1, 20 do
      if tab > 1 and not ns.Options.ShowTab(tab) then break end
      local v for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then v = c end end
      local s = v.sheets[v.tab]
      for _, card in ipairs(s.cards) do out[#out + 1] = { p.key .. "/" .. tostring(s.tabName) .. "/" .. tostring(card.title and card.title:GetText()), card.height } end
      if not v.sheets[2] then break end
    end
  end return out`;

it("options 1.2.0: every card on every page and tab holds its rows (a text row's hover hook stopped the card at its title)", () => {
  const addon = loggedIn(CLICK_LUA);
  const cards = addon.eval(EVERY_CARD_LUA);
  expect(cards.length, "every page's cards were visited").toBeGreaterThan(100);
  expect(cards.filter((c) => c[1] <= 20).map((c) => c[0]), "no card is only its title band (General's Layout and Common problems, Raid frames' cards were in 1.2.0)").toEqual([]);
  expect(addon.eval('local fs = UIParent:CreateFontString() return { fs:HasScript("OnEnter"), fs:IsObjectType("Frame") == true }'), "a font string has OnEnter as the client's does, and is no frame").toEqual([true, false]);
});

it("options: a card's title (on a page of one card; tabs name the cards of the others) is a header band in the card title step: an 18 high band 12 in from the card's edge and as wide as the card's inside (style guide H1)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("talents")');
  const head = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.text and w.text.__text == "Talent planner" and ns.Options.RevealRow(w) then
    return { w.__kind, w:GetHeight(), w:GetWidth(), w.__points.TOPLEFT.x, w.__points.TOPLEFT.y, w.__parent:GetWidth() } end end`);
  expect(head, "a Button 18 tall, the card less its 12 of padding on both sides wide, at 12 across and 12 down in the card").toEqual(["Button", 18, 568 - 24, 12, -12, 568]);
  const title = '(function() for _, w in ipairs(__wfgStub.frames) do if w.text and w.text.__text == "Talent planner" and ns.Options.RevealRow(w) then return w.text end end end)()';
  expect(lookOf(addon, title, "text"), "the title is card title text in the first tier, as written (no capitals)").toEqual([addon.eval("return ns.Theme.RoleSize('cardTitle')"), true]);
});

it("options: a long page scrolls in the shared view: the thumb is T.SCROLL.track wide at the rest alpha, 12 right of the view, the wheel moves it 40 and the thumb and top edge follow; a short page has no thumb", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  // The visible page view: scroll, child height, view height, thumb shown, width, alpha, offset right of the view, top edge shown.
  const view = () => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.fadeTop and ns.Options.RevealRow(w) then
    return { math.floor(w:GetVerticalScroll()), w.child:GetHeight() > w:GetHeight(), w.thumb:IsShown(), w.thumb:GetWidth(), w.thumb:GetAlpha(), (w.thumb.__points.TOPRIGHT or {}).x, w.fadeTop:IsShown() } end end`);
  const [scroll, overflows, shown, width, alpha, out, top] = view();
  expect([scroll, overflows, shown, alpha, out, top], "Modules' Unit frames tab is taller than its view: the thumb shows at the rest alpha, 12 right of the view; at the top").toEqual([0, true, true, addon.eval("return ns.Theme.SCROLL.rest"), 12, false]);
  expect(width, "as wide as the T.SCROLL track").toBe(addon.eval("return ns.Theme.SCROLL.track"));
  // How far down the view its thumb sits.
  const thumbTop = () => addon.eval("for _, w in ipairs(__wfgStub.frames) do if w.fadeTop and ns.Options.RevealRow(w) then return -w.thumb.__points.TOPRIGHT.y end end");
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.fadeTop and ns.Options.RevealRow(w) then __page = w end end`);
  addon.wheel("__page", -1);
  expect([view()[0], view()[6], thumbTop() > 0], "a notch down scrolls 40; the top edge shows and the thumb moves down").toEqual([40, true, true]);
  addon.eval('ns.Options.Show("feedback")');
  expect(view()[2], "a page that fits has no thumb").toBe(false);
});

// Style guide review, finding 5: Phase 5 moved notes into row tooltips, which showed on hover only.
it("options: the keyboard's row shows the tooltip hover shows, and takes it along as Tab moves on", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // The tooltip as the keyboard leaves it: { shown, owned by the keyboard's row, its first line }.
  const tip = () => addon.eval(`local w = Vanguard_Options.focusRow return { GameTooltip:IsShown(), GameTooltip:GetOwner() == w, (GameTooltip.__lines[1] or {}).text }`);
  addon.key("Vanguard_Options", "TAB");
  expect(tip(), "Tab onto Safer colours: its caption and hint, as under the mouse").toEqual([true, true, "Safer colours"]);
  addon.key("Vanguard_Options", "TAB");
  const next = tip();
  expect(next[0] === false || next[1] === true, "Tab on: the tooltip follows the new row or goes").toBe(true);
  addon.eval("ns.Options.Show('general')");
  expect(addon.eval("return Vanguard_Options.focusRow == nil or not GameTooltip:IsShown() or GameTooltip:GetOwner() == Vanguard_Options.focusRow"), "and never stays on a row the keyboard left").toBe(true);
});

it("options: the General page's captions are nouns, with a hint in the tooltip of the two that lost words; search finds a row by its new caption or its hint, and the old captions are gone", () => {
  const addon = loggedIn(CLICK_LUA + FIND_LUA);
  addon.eval('ns.Options.Show("general")');
  // A caption's top and bottom edges on screen, or null when it isn't shown.
  const at = (text) => (addon.texts(text)[0] || {}).rect || null;
  for (const caption of ["Safer colours", "Faction look", "Theme variant", "Corners", "Window ornaments", "Pixel-perfect scale"]) expect(at(caption), caption + " is a caption on the page").not.toBeNull();
  for (const old of ["Color assist: friendly blue, neutral yellow, hostile vermilion", "Theme variant: surfaces and text", "Corners: square or rounded panels", "Window ornaments: a brass rule or corners on large windows", "Pixel perfect scale"]) expect(at(old), old + " is gone").toBeNull();
  const hints = [["Safer colours", "Friendly blue, neutral yellow, hostile vermilion, and colours for Magic, Curse, Disease and Poison that stay apart."], ["Window ornaments", "A brass rule or corners on large windows."]];
  for (const [caption, hint] of hints) {
    expect(at(hint), "the hint under " + caption + " is no line on the page").toBeNull();
    const tip = addon.eval(`for _, w in ipairs(__wfgStub.frames) do
      if w.label and w.label.__text == "${caption}" and w.card then w:GetScript("OnEnter")(w)
        local out = {} for _, l in ipairs(GameTooltip.__lines) do out[#out + 1] = l.text end return { w.hintMark ~= nil and w.hintMark:IsShown(), out[1], out[2]:sub(1, ${hint.length}) } end end`);
    expect(tip, "a ? after " + caption + ", whose tooltip is its caption, then the hint").toEqual([true, caption, hint]);
  }
  addon.eval('ns.Options.Search("faction look")');
  expect(addon.eval("return Vanguard_Options.nav.general:GetAlpha()"), "search finds General by the row's caption").toBe(1);
  addon.eval('ns.Options.Search("hostile vermilion")');
  expect(addon.eval("return Vanguard_Options.nav.general:GetAlpha() == 1 and Vanguard_Options.nav.raid:GetAlpha() < 1"), "and by the words of its hint").toBe(true);
  addon.eval('ns.Options.JumpTo("Window ornaments")');
  expect(addon.eval("return Vanguard_Options.found ~= nil and Vanguard_Options.found:IsShown()"), "a jump to the new caption marks its row").toBe(true);
});

it("options: the Look card is in four groups under small labels, a soft line over each but the first; the keyboard skips them", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general") ns.Options.ShowTab(1)');
  // Each group label on the Look card: its text, whether it has its line, whether the keyboard could press it, its height.
  const labels = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
      if w.source and w.source[1] == "subhead" and w:IsVisible() then
        out[#out + 1] = { w.text:GetText(), w.rule ~= nil, w:IsEnabled(), w:GetHeight() } end end
    return out`);
  expect(labels.map((l) => l[0]), "Colour, Type, Shape and Screen, in capitals").toEqual(["COLOUR", "TYPE", "SHAPE", "SCREEN"]);
  expect([labels.every((l) => l[1]), labels.every((l) => l[2] === false), labels[0][3]], "the sample sits above the first, so each has its line; none can be pressed; 20 over the label, its line and 6 under it (style guide A7)").toEqual([true, true, 38]);
});

it("options: a row's ? sits just after its caption, its reload tag in the tag column a gap left of the control column, and its tooltip ends with the reload line (style guide A6)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general") ns.Options.ShowTab(1)');
  const marks = addon.eval(`for _, w in ipairs(__wfgStub.frames) do
      if w.label and w.label.__text == "Safer colours" and w.card then w:GetScript("OnEnter")(w)
        local lines = {} for _, l in ipairs(GameTooltip.__lines) do lines[#lines + 1] = l.text end
        return { w.hintMark:GetRight() < w.tag:GetLeft(), w.hintMark.__points.LEFT.rel == w.label, w:GetRight() - w.tag:GetRight(), w.label:GetRight() <= w.tag:GetLeft(), lines[#lines]:match("[^\\n]+$") } end end`);
  const gap = addon.eval("return ns.Theme.SPACE.gap");
  expect(marks, "the ? first, after the caption; the tag ends 8 + 200 + a gap in from the row's right; the caption ends before it; the tooltip ends with the reload's line").toEqual([true, true, 8 + 200 + gap, true, "Takes effect after /reload."]);
});

it("options: the hero header: 48 tall, the painted crest at T.LOGO.header, the wordmark in the brand's serif face and gold beside it, the close at the window offset, the opaque alpha", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const head = addon.eval(`local o, T = Vanguard_Options, ns.Theme
    return { o.header:GetHeight(), o.title:GetText(), select(2, o.title:GetFont()), (o.title:GetFont()):match("[^\\\\]+$"), math.floor(o.logo:GetWidth() + 0.5), o.logo.art.__texture:match("[^\\\\]+$"),
      o.logo.__points.LEFT.x, o.title.__points.LEFT.rel == o.logo, o.title.__points.LEFT.y, T.ColorToken(o.title) }`);
  expect(head, "48 tall; the wordmark in Cinzel at the wordmark role's size; the crest 40 (to the whole pixel) from the 256 px painting, T.SPACE.pad in; the wordmark on the header's middle line, in brandGold")
    .toEqual([48, "Vanguard", addon.eval("return ns.Theme.RoleSize('wordmark')"), "Cinzel-SemiBold.ttf", addon.eval("return ns.Theme.LOGO.header"), "banner-crest", addon.eval("return ns.Theme.SPACE.pad"), true, 0, "brandGold"]);
  expect(addon.eval("local T = ns.Theme return { T.LOGO.header, T.RoleSize('wordmark') > T.RoleSize('display'), T.LOGO.header <= Vanguard_Options.header:GetHeight() }"), "a 40-unit crest inside the header, the wordmark the largest text in the window").toEqual([40, true, true]);
  addon.eval('ns.Theme.Settings().font = "client" ns.Theme.Settings().variant = "midnight" ns.Theme.Refresh()');
  expect(addon.eval('return { (Vanguard_Options.title:GetFont()):match("[^\\\\]+$"), ns.Theme.ColorToken(Vanguard_Options.title) }'), "the wordmark keeps its face and gold whatever the Font setting and the variant").toEqual(["Cinzel-SemiBold.ttf", "brandGold"]);
  const close = addon.eval(`local b = CreateFrame("Button", nil, UIParent) ns.Theme.PlaceClose(b, Vanguard_Options) local p, c = b.__points.CENTER, Vanguard_Options.close.__points.CENTER return { p.x == c.x and p.y == c.y, c.relPoint }`);
  expect(close, "the close button is where T.PlaceClose puts every window's: on the top right corner").toEqual([true, "TOPRIGHT"]);
  const alpha = addon.eval(`for _, t in ipairs(__wfgStub.frames) do if t.__kind == "Texture" and t.__parent == Vanguard_Options and t.__layer == "BACKGROUND" then return t.__vertexColor[4] end end`);
  expect(alpha, "the window is T.ALPHA.opaque").toBe(addon.eval("return ns.Theme.ALPHA.opaque"));
});

it("options: the General page's buttons are T.BUTTON_H tall on one line at the card's right, sized to their labels, and a module's description is muted body text (style guide A2, W2, H5)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // The three buttons under the General page's Setup label: caption, height, top, right edge against the card's, width.
  const buttons = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do if w.caption and w.__kind == "Button" and ns.Options.RevealRow(w) and w.card.sheet and w.card.sheet.tabName == "Layout"
    and (w.caption == "Run setup" or w.caption == "What's new" or w.caption == "Reset all positions") then out[#out + 1] = { w.caption, w:GetHeight(), w.pageY, w.card:GetRight() - w:GetRight(), w:GetWidth(), w:GetLeft() } end end
    table.sort(out, function(a, b) return a[6] < b[6] end) return out`);
  const [buttonH, gap] = addon.eval("return { ns.Theme.BUTTON_H, ns.Theme.SPACE.gap }");
  expect(buttons.map((b) => b[0]), "in the rows' order, left to right").toEqual(["Run setup", "What's new", "Reset all positions"]);
  expect(buttons.map((b) => b[1]), "each is T.BUTTON_H tall").toEqual([buttonH, buttonH, buttonH]);
  expect(new Set(buttons.map((b) => b[2])).size, "on one line").toBe(1);
  expect([buttons[2][3], buttons[1][3] - buttons[2][3]], "the last at the card's inside right edge (its 12 of padding), each a gap and a width left of the next").toEqual([12, buttons[2][4] + gap]);
  expect(buttons.every((b) => b[4] === buttons[0][4] && b[4] >= 96 && b[4] < 200), "one shared width, at least 96, well under the old 220").toBe(true);
  addon.eval('ns.Options.Show("modules")');
  const desc = addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.desc and w.label.__text == "Unit frames" and ns.Options.RevealRow(w) then return { select(2, w.desc:GetFont()), w.desc.__textColor } end end');
  expect([desc[0], isTok(addon, desc[1], "muted")], "a module's line on what it does is a sentence: body size, never the small labels' (H5), muted").toEqual([addon.eval("return ns.Theme.RoleSize('label')"), true]);
});

it("buttons: kinds share one shape (primary accent fill without bevel or sheen, hovering to onAccentHover; danger a secondary with a bad label), and the control column is 200 wide", () => {
  const addon = loggedIn();
  const out = addon.eval(`local W = ns.Widgets
    local plain, primary, danger = W.Button(UIParent, "Go", print), W.Primary(UIParent, "Go", print), W.Danger(UIParent, "Go", print)
    local e = ns.Theme.HoverParts(primary)
    local r = W.Slider(UIParent, "Size", { min = 0, max = 10, step = 1 }, function() return 5 end, print, 400)
    return { plain.text.__textColor, primary.text.__textColor, danger.text.__textColor, e.fill.token, ns.Theme.HoverParts(plain).fill.token,
      W.COLUMN, W.VALUE_SLOT, r.track:GetWidth(), r.value:GetWidth(), r.label:GetWidth(), primary.Refresh ~= nil }`);
  expect(out.slice(0, 3), "the labels: text, void, bad").toEqual([tok(addon, "text"), tok(addon, "void"), tok(addon, "bad")]);
  expect(out.slice(3, 5), "a primary hovers to onAccentHover (H73-a2-3: the fill its label reads on), a secondary (a lifted control) to controlHover").toEqual(["onAccentHover", "controlHover"]);
  expect(out.slice(5, 9), "the column, the value slot, the track (column less slot and gap) and the value text").toEqual([200, 60, 132, 60]);
  expect(out[9], "a caption stops a gap short of the column").toBe(400 - 200 - 16 - 8);
});

it("a wrapped caption keeps a gap from the dropdown and the slider track it sits beside (P3-5)", () => {
  const addon = loggedIn();
  // How far a row's caption ends from its control's left edge (the dropdown, or else the slider track), in screen units.
  const gap = (make) => addon.eval(`local W = ns.Widgets
    local r = ${make}
    r:SetPoint("CENTER")
    local control = r.dropdown or r.track
    return control:GetLeft() - (r.label:GetLeft() + r.label:GetWidth())`);
  const many = Array.from({ length: 12 }, (_, i) => `{ ${i}, "Choice number ${i}" }`).join(", ");
  expect(gap('W.Slider(UIParent, "Size", { min = 0, max = 10, step = 1 }, function() return 5 end, print, 400)'), "slider").toBe(8);
  expect(gap(`W.Choice(UIParent, "A caption", { ${many} }, function() return 1 end, print, 400)`), "dropdown").toBe(8);
  expect(addon.eval(`return ns.Widgets.Slider(UIParent, "Q", { min = 0, max = 10, step = 1 }, function() return 5 end, print, 248).label:GetWidth()`), "a row too narrow to spare the gap keeps its caption's room").toBe(32);
});

it("a choice row too narrow for a 200 wide dropdown gives the dropdown half the row and the caption the rest (B10-5)", () => {
  const addon = loggedIn();
  const many = Array.from({ length: 12 }, (_, i) => `{ ${i}, "Choice number ${i}" }`).join(", ");
  const [dropdown, caption, clear] = addon.eval(`local r = ns.Widgets.Choice(UIParent, "Undercut by", { ${many} }, function() return 1 end, print, 268)
    r:SetPoint("CENTER")
    return { r.dropdown:GetWidth(), r.label:GetWidth(), r.label:GetLeft() + r.label:GetWidth() <= r.dropdown:GetLeft() }`);
  expect([dropdown, caption > 100, clear], "half of 268, a caption wider than 100, and the caption ends before the dropdown").toEqual([134, true, true]);
  expect(addon.eval(`return ns.Widgets.Choice(UIParent, "Wide", { ${many} }, function() return 1 end, print, 400).dropdown:GetWidth()`), "a 400 wide row keeps the 200 wide dropdown").toBe(200);
});

// 8.7 states, keyboard and menus -------------------------------------------------------------------

it("a pressed switch drops its knob one pixel and never recolours its track; no control fades its whole alpha to look disabled", () => {
  const addon = loggedIn();
  addon.eval(`__on = false
    __sw = ns.Widgets.Check(UIParent, "A caption", function() return __on end, function(v) __on = v end, 300)`);
  // The knob's and its shade's y offset, and the fill's colour.
  const look = () => addon.eval("local s = __sw local p = s.knob.__points local k = next(p) return { p[k].y, s.shade.__points[next(s.shade.__points)].y, s.fill.__vertexColor }");
  const rest = look();
  expect([rest[0], rest[1]], "at rest the knob and its shade sit on the track's middle").toEqual([0, 0]);
  addon.eval("__sw.__scripts.OnMouseDown(__sw)");
  const held = look();
  expect([held[0], held[1]], "pressed, both drop one screen pixel").toEqual([-px(addon, 1), -px(addon, 1)]);
  expect(held[2], "and the fill's colour is the same as at rest").toEqual(rest[2]);
  addon.eval("__sw.__scripts.OnMouseUp(__sw)");
  expect(look()[0], "letting go puts the knob back").toBe(0);
  const src = ["Controls", "Widgets", "Dialog", "Chrome"].map((f) => readFileSync(`Core/${f}.lua`, "utf8")).join("\n");
  expect(src.match(/SetAlpha\([^)]*(disabled|enabled)/gi), "no constructor fades its alpha for a disabled look").toBeNull();
});

it("an edit box turns its border accentText while it has the typing and back to the input edge after", () => {
  const addon = loggedIn();
  addon.eval(`__box = ns.Widgets.Input(UIParent, 200)`);
  // The edit box's border colour.
  const border = () => borderOf(addon, "__box");
  expect(isTok(addon, border(), "borderHi"), "resting: the input edge (borderHi), visible on a card").toBe(true);
  addon.eval(`__box.__scripts.OnEditFocusGained(__box)`);
  expect(isTok(addon, border(), "accentText"), "focused: accentText").toBe(true);
  addon.eval(`__box.__scripts.OnEditFocusLost(__box)`);
  expect(isTok(addon, border(), "borderHi"), "let go: the input edge again").toBe(true);
});

it("H66-v-6 a text view's border turns accentText while its edit box has the typing, as a one-line input's does", () => {
  const addon = loggedIn();
  addon.eval(`__view = ns.TextView(UIParent, CreateFrame("EditBox", nil, UIParent)) __edit = __view.edit`);
  // The text view's border as borderOf reads it.
  const border = () => borderOf(addon, "__view");
  expect(isTok(addon, border(), "borderHi"), "resting: the input edge (borderHi), visible on a card").toBe(true);
  addon.eval("__edit.__scripts.OnEditFocusGained(__edit)");
  expect(isTok(addon, border(), "accentText"), "focused: accentText on the view's border").toBe(true);
  addon.eval("__edit.__scripts.OnEditFocusLost(__edit)");
  expect(isTok(addon, border(), "borderHi"), "let go: the input edge again").toBe(true);
  expect(addon.eval(`local box = CreateFrame("ScrollFrame", nil, UIParent) ns.Theme.EditBox(box) return ns.errors[1] == nil`), "a scroll frame with no edit box in it is left alone").toBe(true);
});

it("the search box shows a clear glyph only while it has text; clicking it empties the box and runs onChange", () => {
  const addon = loggedIn();
  addon.eval(`__seen = {} __s = ns.Widgets.Search(UIParent, 200, "Find", function(t) __seen[#__seen + 1] = t end)`);
  expect(addon.eval("return __s.clear:IsShown()"), "empty: no glyph").toBe(false);
  addon.eval(`__s:SetText("abc")`);
  expect(addon.eval("return { __s.clear:IsShown(), __s.hint:IsShown() }"), "with text: the glyph shows and the hint is gone").toEqual([true, false]);
  addon.eval("__s.clear.__scripts.OnEnter(__s.clear)");
  expect(isTok(addon, addon.eval("return __s.clear.glyph.__vertexColor"), "text"), "the glyph lights under the mouse").toBe(true);
  addon.eval("__s.clear.__scripts.OnLeave(__s.clear)");
  expect(isTok(addon, addon.eval("return __s.clear.glyph.__vertexColor"), "text2"), "and rests in text2").toBe(true);
  addon.eval(`__s.clear.__scripts.OnClick(__s.clear)`);
  expect(addon.eval("return { __s:GetText(), __s.clear:IsShown(), __seen[#__seen] }"), "a click empties it and tells onChange").toEqual(["", false, ""]);
});

it("a search box's hint stays inside the box, on one line, when a translation at a large text size is longer than the box (P2-7)", () => {
  const addon = loggedIn("", { client: 'GetLocale = function() return "frFR" end' });
  addon.eval(`ns.Theme.Settings().textScale = 1.3
    __box = ns.Widgets.Search(UIParent, 190, "Rechercher dans les réglages", function() end) __box:SetPoint("CENTER")`);
  const out = addon.eval(`local T, h = ns.Theme, __box.hint
    return { h:GetRight() <= __box:GetRight() - T.CONTROL_H, h:GetUnboundedStringWidth() > __box:GetWidth() - T.SEARCH_INSET - T.CONTROL_H, h:CanWordWrap(), h.__justifyH }`);
  expect(out[1], "the hint is longer than the room it has, so the test means something").toBe(true);
  expect([out[0], out[2], out[3]], "it ends where the clear glyph's room begins, on one line, left-aligned").toEqual([true, false, "LEFT"]);
});

// Opens a dropdown of n choices (value 1 current) and returns nothing; the menu is Vanguard_Menu.
const openDropdown = (addon, n) => addon.eval(`local list = {} for i = 1, ${n} do list[i] = { i, "Choice " .. i } end
  __dd = ns.Widgets.Dropdown(UIParent, list, function() return 1 end, function(v) __picked = v end, 160)
  __dd:SetPoint("CENTER")
  __dd.__scripts.OnClick(__dd)`);

it("a dropdown keeps its hover fill while its menu is open, and lets go when the menu closes", () => {
  const addon = loggedIn();
  openDropdown(addon, 4);
  // How lit the first dropdown's hover line is.
  const lit = () => addon.eval("return ns.Theme.HoverParts(__dd)[2]:GetAlpha()");
  addon.eval("__dd.__scripts.OnLeave(__dd)");
  expect(lit(), "the mouse is gone but the menu is open: the line stays lit").toBe(1);
  addon.eval("ns.Widgets.CloseMenu()");
  expect(lit(), "the menu closed: the hover look eases out").toBe(0);
  openDropdown(addon, 4);
  addon.eval(`__two = ns.Widgets.Dropdown(UIParent, { { 1, "A" } }, function() return 1 end, function() end, 160) __two.__scripts.OnClick(__two)`);
  expect([lit(), addon.eval("return ns.Theme.HoverParts(__two)[2]:GetAlpha()")], "opening another dropdown passes the hold on").toEqual([0, 1]);
});

it("a dropdown menu opens above its dropdown when the screen's bottom is nearer than the menu is tall, and below it otherwise (P1-3)", () => {
  const addon = loggedIn("__wfgStub.setScreen(835, 668)");
  openDropdown(addon, 17);
  // Where the open menu hangs: its point, the point it hangs from and the y offset.
  const hang = (bottom) => {
    addon.eval(`ns.Widgets.CloseMenu() __dd:ClearAllPoints() __dd:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", 100, ${bottom}) __dd.__scripts.OnClick(__dd)`);
    return addon.eval("local p, rel, rp, x, y = Vanguard_Menu:GetPoint() return { p, rel == __dd, rp, y }");
  };
  expect(hang(188), "17 choices (322 tall) with 188 units below: over the dropdown").toEqual(["BOTTOMLEFT", true, "TOPLEFT", 2]);
  expect(hang(400), "room for the menu: under it as before").toEqual(["TOPLEFT", true, "BOTTOMLEFT", -2]);
});

it("a menu of more than 16 rows shows the T.SCROLL track and thumb at the rest alpha and moves it as the list scrolls; a short one has none", () => {
  const addon = loggedIn();
  openDropdown(addon, 4);
  expect(addon.eval("return { Vanguard_Menu.thumb:IsShown(), Vanguard_Menu.track:IsShown() }"), "four rows: no thumb, no track").toEqual([false, false]);
  addon.eval("ns.Widgets.CloseMenu()");
  openDropdown(addon, 40);
  // The menu thumb: shown, width, alpha, height and its y offset.
  const thumb = () => addon.eval("local t = Vanguard_Menu.thumb return { t:IsShown(), t:GetWidth(), t:GetAlpha(), t:GetHeight(), select(5, t:GetPoint()) }");
  const top = thumb();
  expect(top.slice(0, 3), "forty rows: the thumb shows, as wide as the track, at the rest alpha").toEqual([true, addon.eval("return ns.Theme.SCROLL.track"), addon.eval("return ns.Theme.SCROLL.rest")]);
  expect(addon.eval("local t, m = Vanguard_Menu.track, Vanguard_Menu return { t:IsShown(), math.abs(t:GetHeight() - (m:GetHeight() - 2 * ns.Widgets.MENU_ITEM.pad)) < 1e-6, t:GetRight() == m:GetRight() - 2 }"),
    "and its track down the items' height, 2 in from the menu's right edge").toEqual([true, true, true]);
  addon.eval("Vanguard_Menu.__scripts.OnMouseWheel(Vanguard_Menu, -1)");
  expect(thumb()[4], "scrolled a row, the thumb sits lower").toBeLessThan(top[4]);
});

it("Escape and a click outside close a dropdown menu", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  openDropdown(addon, 4);
  expect(addon.eval("local n = 0 for _, name in ipairs(UISpecialFrames) do if name == 'Vanguard_Menu' then n = n + 1 end end return n"), "Escape is wired through the special frames, once").toBe(1);
  expect(addon.eval("return Vanguard_Menu.catcher:IsShown()"), "an open menu has its catcher under it").toBe(true);
  expect(addon.eval("return Vanguard_Menu.catcher:GetFrameLevel() < Vanguard_Menu:GetFrameLevel()"), "just under the menu").toBe(true);
  addon.eval("Vanguard_Menu.catcher.__scripts.OnMouseDown(Vanguard_Menu.catcher, 'LeftButton')");
  expect(addon.eval("return { Vanguard_Menu:IsShown(), Vanguard_Menu.catcher:IsShown() }"), "a click anywhere else closes the menu and puts the catcher away").toEqual([false, false]);
  openDropdown(addon, 4);
  addon.eval('ns.Options.Show("general")');
  addon.key("Vanguard_Options", "ESCAPE");
  expect(addon.eval("return { Vanguard_Menu:IsShown(), Vanguard_Options:IsShown() }"), "Escape in the options window closes the menu first and leaves the window").toEqual([false, true]);
  addon.key("Vanguard_Options", "ESCAPE");
  expect(addon.eval("return Vanguard_Options:IsShown()"), "a second Escape closes the window").toBe(false);
});

// H46-21-50: the game's own Escape closes every window in its list at once (Blizzard_UIParentPanelManager.lua
// CloseWindows / CloseSpecialWindows), so the open menu holds the keyboard and takes Escape itself.
it("H46-21-50 Escape on an open dropdown menu closes the menu alone, and other keys pass on", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  addon.eval("__pass = {}");
  openDropdown(addon, 4);
  addon.eval("Vanguard_Menu.SetPropagateKeyboardInput = function(self, v) __pass[#__pass + 1] = v end");
  addon.eval('__other = CreateFrame("Frame", "TestOnlyOther", UIParent) __other:Show()');
  expect(addon.eval("return Vanguard_Menu:IsKeyboardEnabled()"), "an open menu holds the keyboard").toBe(true);
  addon.key("Vanguard_Menu", "A");
  expect(addon.eval("return { Vanguard_Menu:IsShown(), __pass[#__pass] }"), "another key passes on").toEqual([true, true]);
  addon.key("Vanguard_Menu", "ESCAPE");
  expect(addon.eval("return { Vanguard_Menu:IsShown(), __pass[#__pass], __other:IsShown() }"), "Escape closes the menu and stops here").toEqual([false, false, true]);
  expect(addon.eval("return Vanguard_Menu:IsKeyboardEnabled()"), "a closed menu lets the keyboard go").toBe(false);
});

it("H46-21-50 a menu opened in a fight holds no keyboard", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  setCombat(addon, true);
  openDropdown(addon, 4);
  expect(addon.eval("return { Vanguard_Menu:IsShown(), Vanguard_Menu:IsKeyboardEnabled() }"), "shown, no keys held; Escape closes it through the special frames").toEqual([true, false]);
  addon.key("Vanguard_Menu", "ESCAPE");
  expect(addon.eval("return Vanguard_Menu:IsShown()"), "the key script does nothing in a fight").toBe(true);
});

it("Left and Right step a focused slider by its step", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.track and w.min and w.label and w.label.__text == "Text size" and ns.Options.RevealRow(w) then __sl = w end end`);
  const before = addon.eval("return __sl.get()");
  addon.eval("Vanguard_Options.focusRow = __sl");
  addon.key("Vanguard_Options", "RIGHT");
  const up = addon.eval("return __sl.get()");
  addon.key("Vanguard_Options", "LEFT");
  expect([up > before, addon.eval("return __sl.get()")], "Right steps up, Left steps back").toEqual([true, before]);
  addon.eval("Vanguard_Options.focusRow = nil");
  addon.key("Vanguard_Options", "RIGHT");
  expect(addon.eval("return __sl.get()"), "with no row focused the keys do nothing").toBe(before);
});

// Tab focus over a dialog's buttons: the ring moves, Enter and Space press the focused one, the keyboard follows
// the window and lets go in a fight.
// Builds a dialog by opening it once, hides it and makes it report its keyboard (__kb) and key passing (__passed), as the options test does.
const spyOn = (addon, open, name) => addon.eval(`${open} local f = ${name} f:Hide() f.SetPropagateKeyboardInput = function(self, v) self.__passed = v end f.EnableKeyboard = function(self, on) self.__kb = on end`);
const ring = (addon, ref) => addon.eval(`local f = ns.Theme.FocusParts(${ref}) return f ~= nil and f.ring.top:IsShown()`);

it("the question's buttons take Tab focus: Tab and Shift-Tab move a ring, Space presses the focused one, Enter with no focus still presses the primary Yes", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  addon.eval(`__yes = 0 __no = 0 __passed = {} ns.Ask("Sure?", "Yes", function() __yes = __yes + 1 end, function() __no = __no + 1 end)
    Vanguard_Question.SetPropagateKeyboardInput = function(self, v) __passed[#__passed + 1] = v end`);
  addon.key("Vanguard_Question", "W");
  expect(addon.eval("return __passed[#__passed]"), "a key nobody uses goes on to the game").toBe(true);
  addon.key("Vanguard_Question", "TAB");
  expect([ring(addon, "Vanguard_Question.no"), ring(addon, "Vanguard_Question.yes"), addon.eval("return __passed[#__passed]")], "Tab lands on the first button and stops there").toEqual([true, false, false]);
  addon.key("Vanguard_Question", "TAB");
  expect([ring(addon, "Vanguard_Question.no"), ring(addon, "Vanguard_Question.yes")], "and steps to the next").toEqual([false, true]);
  addon.keys({ shift: true });
  addon.key("Vanguard_Question", "TAB");
  addon.keys({ shift: false });
  expect(ring(addon, "Vanguard_Question.no"), "Shift-Tab steps back").toBe(true);
  addon.key("Vanguard_Question", "SPACE");
  expect([addon.eval("return __no"), addon.eval("return Vanguard_Question:IsShown()")], "Space presses the focused No").toEqual([1, false]);
  addon.eval(`ns.Ask("Again?", "Yes", function() __yes = __yes + 1 end)`);
  expect(ring(addon, "Vanguard_Question.no"), "reopened, no ring is left over").toBe(false);
  addon.key("Vanguard_Question", "ENTER");
  expect(addon.eval("return __yes"), "Enter with no focus presses the primary Yes").toBe(1);
  addon.eval(`ns.Ask("Third?", "Yes", function() __yes = __yes + 1 end, function() __no = __no + 1 end)`);
  addon.key("Vanguard_Question", "TAB");
  addon.key("Vanguard_Question", "ENTER");
  expect([addon.eval("return __yes"), addon.eval("return __no")], "Enter on a focused button presses that one, here No").toEqual([1, 2]);
});

it("G6-1 G6-2 Escape on a question over the options window closes only the question, stops there, and the reload its No offers stays up", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  addon.eval('ns.Options.Show("general")');
  addon.eval(`__passed = {} ns.Ask("Sure?", "Yes", function() end, function() ns.OfferReload("x") end)
    Vanguard_Question.SetPropagateKeyboardInput = function(self, v) __passed[#__passed + 1] = v end`);
  addon.key("Vanguard_Question", "ESCAPE");
  expect(addon.eval("return { Vanguard_Question:IsShown(), __passed[#__passed], Vanguard_Options:IsShown(), Vanguard_Reload:IsShown() }"),
    "the question hides, the key stops there (the window under it stays), and the reload offer is up").toEqual([false, false, true, true]);
});

it("a Tab-focus window gives up the keyboard in a fight, takes it back after, and waits for the end of one it opens in", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  spyOn(addon, 'ns.OfferReload("x")', "Vanguard_Reload");
  addon.eval(`ns.OfferReload("A change.")`);
  expect(addon.eval("return Vanguard_Reload.__kb"), "the open dialog holds the keyboard").toBe(true);
  addon.world.combat(true);
  expect(addon.eval("return Vanguard_Reload.__kb"), "in combat it holds no keyboard").toBe(false);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_Reload.__kb"), "after the fight it has it again").toBe(true);
  addon.eval("Vanguard_Reload:Hide()");
  addon.world.combat(true);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_Reload.__kb"), "a fight that ends while it is closed leaves it off").toBe(false);
  addon.world.combat(true);
  addon.eval(`ns.OfferReload("In a fight.")`);
  expect(addon.eval("return Vanguard_Reload.__kb"), "shown in combat it holds nothing yet").toBe(false);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_Reload.__kb"), "and takes the keyboard when the fight ends").toBe(true);
});

it("Tab focus skips keys in combat and a button that was disabled after it took the ring", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  addon.eval(`ns.OfferReload("A change.")`);
  addon.key("Vanguard_Reload", "TAB");
  addon.eval("__n = 0 Vanguard_Reload.cancel:SetScript('OnClick', function() __n = __n + 1 end) Vanguard_Reload.cancel:Disable()");
  addon.key("Vanguard_Reload", "SPACE");
  expect(addon.eval("return __n"), "a disabled button is not pressed").toBe(0);
  addon.eval("Vanguard_Reload.cancel:Enable()");
  addon.world.combat(true);
  addon.key("Vanguard_Reload", "SPACE");
  expect(addon.eval("return __n"), "and in combat no key is used").toBe(0);
  addon.world.combat(false);
  addon.key("Vanguard_Reload", "SPACE");
  expect(addon.eval("return __n"), "enabled and out of combat it is pressed").toBe(1);
  addon.eval("Vanguard_Reload.cancel:SetScript('OnClick', nil)");
  addon.key("Vanguard_Reload", "SPACE");
  expect(addon.eval("return Vanguard_Reload:IsShown()"), "a button with no click is simply not used").toBe(true);
});

it("the text and reload dialogs take Tab focus too, and a hidden button is skipped", () => {
  const addon = loggedIn("UISpecialFrames = {}");
  addon.eval(`ns.ShowText("Copy", "text")`);
  addon.key("Vanguard_TextDialog", "TAB");
  expect([ring(addon, "Vanguard_TextDialog.primary"), ring(addon, "Vanguard_TextDialog.close")], "the hidden primary is skipped: Close takes the first Tab").toEqual([false, true]);
  addon.eval(`ns.OfferReload("A change.")`);
  addon.key("Vanguard_Reload", "TAB");
  expect(ring(addon, "Vanguard_Reload.cancel"), "the reload dialog starts at Later").toBe(true);
});
it("H17-3-1: on WoW Forever the reload offer's Tab ring stops at Later (a key cannot reload there), on Retail it reaches Reload", () => {
  const forever = loggedIn("UISpecialFrames = {}");
  forever.eval(`ns.OfferReload("A change.")`);
  forever.key("Vanguard_Reload", "TAB");
  forever.key("Vanguard_Reload", "TAB");
  expect([ring(forever, "Vanguard_Reload.cancel"), ring(forever, "Vanguard_Reload.accept")], "Forever: the second Tab stays on Later").toEqual([true, false]);
  forever.key("Vanguard_Reload", "ENTER");
  expect([forever.eval("return Vanguard_Reload:IsShown()"), chatHas(forever, /Type \/reload/)], "Enter presses Later: the dialog closes, no chat line").toEqual([false, false]);
  const retail = loggedIn("UISpecialFrames = {}", { client: RETAIL_CLIENT });
  retail.eval(`ns.OfferReload("A change.")`);
  retail.key("Vanguard_Reload", "TAB");
  retail.key("Vanguard_Reload", "TAB");
  expect(ring(retail, "Vanguard_Reload.accept"), "Retail: the second Tab reaches Reload").toBe(true);
});
// Whether the options window shows its reload notice.
const reloadNotice = (addon) => addon.eval("return Vanguard_Options.notice:IsShown()");
it("Reset theme: a reset that only changes the accent needs no reload", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("accent arcane");
  addon.eval('ns.Options.Show("general") __click("Reset theme") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(reloadNotice(addon), "no notice").toBe(false);
  addon.slash("theme reset");
  expect(chatHas(addon, /Theme back to defaults\.$/), "chat says it plainly").toBe(true);
});
it("Reset theme with Safer colours on shows the reload notice, and /vg theme reset says to reload", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Theme.Settings().colorAssist = true ns.Options.Show("general") __click("Reset theme") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect([addon.eval("return ns.Theme.Settings().colorAssist"), reloadNotice(addon)], "Safer colours is off, after a reload").toEqual([false, true]);
  addon.eval("ns.Theme.Settings().hudShadow = true");
  addon.slash("theme reset");
  expect(chatHas(addon, /Theme back to defaults \(reload to apply\)\.$/), "the command says so").toBe(true);
});
it("Reset theme from High contrast shows the reload notice, since its Safer colours go off with it", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("variant contrast");
  addon.eval('ns.Options.Show("general") __click("Reset theme") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect([addon.eval("return ns.Theme.ColorAssist()"), reloadNotice(addon)], "Safer colours is off, after a reload").toEqual([false, true]);
  addon.slash("variant midnight");
  addon.slash("theme reset");
  expect(chatHas(addon, /Theme back to defaults\.$/), "a variant that never had Safer colours needs no reload").toBe(true);
});
it("picking High contrast in the Theme variant row shows the reload notice; a variant that leaves Safer colours alone does not", () => {
  const addon = loggedIn(CLICK_LUA);
  // A square minimap whatever the look, so Classic's round map (H69-m-2) asks for no reload here.
  addon.eval('ns.GetModule("Minimap").settings.shape = "square" ns.Options.Show("general")');
  addon.eval('__click("Theme variant")');
  expect([addon.eval("return ns.Theme.Settings().variant"), reloadNotice(addon)], "default to High contrast turns Safer colours on, after a reload").toEqual(["contrast", true]);
  addon.eval("Vanguard_Options.notice:Hide()");
  addon.eval('__click("Theme variant")');
  expect([addon.eval("return ns.Theme.Settings().variant"), reloadNotice(addon)], "High contrast to Vellum turns them off again, after a reload").toEqual(["vellum", true]);
  addon.eval("Vanguard_Options.notice:Hide()");
  addon.eval('__click("Theme variant")');
  expect([addon.eval("return ns.Theme.Settings().variant"), reloadNotice(addon)], "Vellum to Classic changes nothing about Safer colours").toEqual(["classic", false]);
});
it("/vg variant offers a reload only when the variant turns Safer colours on or off", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("variant vellum");
  expect(addon.eval("return Vanguard_Reload == nil"), "Vellum leaves Safer colours alone: no reload dialog is even built").toBe(true);
  addon.slash("variant contrast");
  expect([addon.eval("return Vanguard_Reload:IsShown()"), addon.eval("return Vanguard_Reload.title:GetText()")], "High contrast turns them on: the reload is offered, with the reason").toEqual([true, "Safer colours changed with this look; the debuff type colours on aura icons follow after a reload. Reload the UI now to apply it?"]);
});
it("H69-m-2 picking the Classic look with Minimap shape on Follow the theme offers the reload the round map waits for, and picking another look from Classic does too", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA);
  // The minimap: built round, and whether its settings ask for round now.
  const map = () => addon.eval('local MM = ns.GetModule("Minimap") return { MM.round, MM.IsRound(MM.settings) }');
  addon.slash("variant classic");
  expect([map(), addon.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()")], "/vg variant classic: built square, wanted round, the reload offered").toEqual([[false, true], "The minimap takes this look's shape after a reload. Reload the UI now to apply it?"]);
  const classic = loggedIn(UI_ENV + CLICK_LUA, { savedVariables: 'VanguardDB.profiles.Default = { theme = { roundedDefault = true, variant = "classic" } }' });
  classic.eval('ns.Options.Show("general") __click("Theme variant")');
  expect([classic.eval("return ns.Theme.Settings().variant"), reloadNotice(classic)], "Classic to the next look in the row: the round map waits for a reload, and the notice says so").toEqual(["midnight", true]);
});
it("H72-CR-5 /vg variant that changes Safer colours and the minimap's shape at once offers one reload naming both", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA, { savedVariables: 'VanguardDB.profiles.Default = { theme = { roundedDefault = true, variant = "classic" } }' });
  addon.slash("variant contrast");
  expect(addon.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()"), "Classic to High contrast: Safer colours on and the round map waits; both named").toBe("Safer colours and the minimap's shape changed with this look; the debuff type colours on aura icons and the minimap follow after a reload. Reload the UI now to apply it?");
});
it("H69-m-2 Reset theme from the Classic look shows the reload notice and /vg theme reset says to reload, since the map stays round until then", () => {
  const SAVED = 'VanguardDB.profiles.Default = { theme = { roundedDefault = true, variant = "classic" } }';
  const addon = loggedIn(UI_ENV + CLICK_LUA, { savedVariables: SAVED });
  addon.eval('ns.Options.Show("general") __click("Reset theme") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect([addon.eval("return ns.Theme.Settings().variant"), reloadNotice(addon)], "the button").toEqual(["default", true]);
  const typed = loggedIn(UI_ENV, { savedVariables: SAVED });
  typed.slash("theme reset");
  expect(chatHas(typed, /Theme back to defaults \(reload to apply\)\./), "the command").toBe(true);
});
it("Reset theme with Pixel-perfect scale on shows the reload notice, since its scale stays until then", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Theme.SetPixelScale(true) ns.Options.Show("general") __click("Reset theme") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect([addon.eval("return ns.Theme.Settings().pixelScale"), reloadNotice(addon)]).toEqual([false, true]);
});
it("a page rebuilt while it shows (a module filter picked on the Modules page) keeps its scroll", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  const out = addon.eval(`
    local function view() for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.child and c.child.pageKey == "modules" and c:IsShown() then return c end end end
    local v = view() v:ScrollTo(200) local before = v:GetVerticalScroll()
    ns.Options.RebuildPage("modules")
    return { before, view() ~= v, view():GetVerticalScroll(), view().sheets[view().tab].tabName }`);
  expect(out, "a new view at the old offset (Modules is one scroll, no tabs)").toEqual([200, true, 200]);
});
it("Window ornaments applies at once and asks for no reload", () => {
  const addon = loggedIn(CLICK_LUA);
  // The rule motif's textures showing on the options window's header.
  const diamonds = () => addon.eval(`local n = 0 for _, w in ipairs(__wfgStub.frames) do
    if w.__kind == "Texture" and w.__parent == Vanguard_Options.header and w:IsShown() and tostring(w.__texture):find("OrnamentRule") then n = n + 1 end end return n`);
  addon.eval('ns.Options.Show("general")');
  expect(diamonds(), "off by default").toBe(0);
  expect(addon.eval('return __click("Window ornaments")')).toBe(true);
  expect([diamonds(), reloadNotice(addon)], "the rule shows at once; no reload notice").toEqual([1, false]);
});
it("Modules page: every module it groups has a name and a line saying what it does", () => {
  const addon = loggedIn();
  const missing = addon.eval(`local out = {}
    for _, group in ipairs(ns.Options.MODULE_GROUPS) do
      for _, name in ipairs(group[2]) do
        local info = ns.Options.MODULE_INFO[name]
        if not (info and type(info[1]) == "string" and type(info[2]) == "string" and info[2] ~= "") then out[#out + 1] = name end
      end
    end
    return out`);
  expect(missing, "modules shown by their code name with no description").toEqual({});
});

// One test per client language Vanguard translates into (each runs its Locales/ file), so each stays inside the time limit under coverage.
for (const locale of ["deDE", "frFR", "esES", "esMX", "itIT", "ptBR", "ruRU", "koKR", "zhCN", "zhTW"]) {
  it(`options: on a ${locale} client Vanguard loads and the options window opens and every page builds its rows with no error, in that language`, () => {
    const addon = loggedIn(CLICK_LUA, { client: `GetLocale = function() return "${locale}" end` });
    // Opens the window, then builds every page's rows and counts the errors caught along the way.
    const opened = addon.eval('ns.Options.Show("general") local n = 0 for _, p in ipairs(ns.Options.PAGES) do if #p.rows() > 0 then n = n + 1 end end return { n, #ns.errors, Vanguard_Options:IsShown() }');
    expect(opened, `${locale}: all 20 pages build rows, no error caught, the window is up`).toEqual([20, 0, true]);
    expect(addon.eval('return ns.L["Run setup"] ~= "Run setup" and ns.English(ns.L["Run setup"]) == "Run setup"'), `${locale}: its Locales file is loaded`).toBe(true);
  });
}

// Every shown text on the options page now that runs past the left or right edge of the frame it sits on, as
// "page | text". A module row's own-switch note is left out: it sits after its caption as measured, and the harness
// measures a held caption at its full held width, which the client doesn't.
const SPILLS_LUA = `function __spills(page)
  local out = {}
  local function shown(f) while f do if not f.__shown then return false end f = f.__parent end return true end
  for _, w in ipairs(__wfgStub.frames) do
    local p = w.__parent
    if w.__kind == "FontString" and (w.__text or "") ~= "" and p and p.ownSwitch ~= w and shown(w) then
      local l, r, pl, pr = w:GetLeft(), w:GetRight(), p:GetLeft(), p:GetRight()
      if l < pl - 0.5 or r > pr + 0.5 or w:GetUnboundedStringWidth() > (w.__width or math.huge) + 0.5 and w.__noWrap then out[#out + 1] = page .. " | " .. w.__text end
    end
  end
  return out
end`;

it("options: no text runs past the button, row or card it sits on, on any page", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV + SPILLS_LUA);
  addon.slash("");
  const spills = addon.eval(`local out = {}
    for _, page in ipairs(ns.Options.NavOrder()) do
      ns.Options.Show(page.key)
      for _, line in ipairs(__spills(page.key)) do out[#out + 1] = line end
    end
    return out`);
  expect(spills, "every label fits inside its control").toEqual({});
});

it("options: buttons on one line share one width, wide enough for the longest label, at least 96 (style guide W2)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("tools")');
  // The width of the shown button whose label starts so, and its label's width as drawn.
  const width = (label) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.text and w.card and ns.Options.RevealRow(w) and (w.text.__text or ""):sub(1, ${label.length}) == "${label}" then return { w:GetWidth(), w.text:GetUnboundedStringWidth(), w.pageY } end end`);
  const [party, partyText, partyY] = width("Put the list in the party chat box");
  expect(party, "the longest loot label sets its line's width, with 12 of air each side").toBe(partyText + 24);
  const [report, reportText] = width("Report the meter's top lines");
  expect(report >= Math.max(96, reportText + 24), "the meter's button holds its label and 24 of air (its line may share a wider label's width)").toBe(true);
  expect(width("Put the list in the raid chat box")[2], "a second loot button joins the line while both fit in the card").toBe(partyY);
});

it("options: a button label too long for its card is held to the card's inside width and cut short there", () => {
  const long = "A ".repeat(200);
  const addon = loggedIn(CLICK_LUA + `ns.Options.AddRows("tools", function() return { { "header", "TEST-ONLY" }, { "button", "${long}", function() end } } end)`);
  addon.eval('ns.Options.Show("tools")');
  const sized = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.card and w.text and w.text.__text == "${long}" then
    return { w:GetWidth(), w.text:GetWidth(), w.text.__noWrap, w.card:GetWidth(), w.text:GetTextScale() } end end`);
  expect(sized, "the button spans the card less its inset each side; the label, 12 less each side, on one line, shrunk to the floor, then cut")
    .toEqual([sized[3] - 2 * addon.eval("return ns.Theme.SPACE.col"), sized[0] - 24, true, sized[3], addon.eval("return ns.Theme.FIT_FLOOR")]);
});

it("options: a dropdown's menu widens to its longest choice and keeps the dropdown's width when every choice fits", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  // Opens the shown dropdown holding a choice with this label; the menu's width, the dropdown's, and the longest label's.
  const open = (label) => addon.eval(`for _, d in ipairs(__wfgStub.frames) do
    if d.arrow and d.choices and d:IsVisible() then
      local list, has, longest = type(d.choices) == "function" and d.choices() or d.choices, false, 0
      for _, c in ipairs(list) do has = has or c[2] == "${label}" longest = math.max(longest, #c[2] * 6) end
      if has then d.__scripts.OnClick(d) return { Vanguard_Menu:GetWidth(), d:GetWidth(), longest } end
    end end`);
  const [wide, , longest] = open("Blizzard Dialog Background Dark");
  expect(wide, "the texture list: the longest name, the menu's padding each side, its inset, the gap and the check mark").toBe(longest + 40);
  addon.eval("ns.Widgets.CloseMenu()");
  const [menu, dropdown] = open("Midnight");
  expect(menu, "a short list keeps the dropdown's width").toBe(dropdown);
});

// The options window in the text-fit client (every string a third longer, as a translation might run), at this Text size.
function fitOptions(textScale) {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true });
  addon.login();
  if (textScale) addon.eval(`ns.Theme.Settings().textScale = ${textScale} ns.Theme.Refresh()`);
  return addon;
}

it("options: a module row grows to hold a description that wraps past two lines, so it never runs into the next row", () => {
  const addon = fitOptions(1.3);
  addon.eval('ns.Options.Show("modules")');
  const short = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.desc and w.label and ns.Options.RevealRow(w) and w:GetHeight() < 12 + w.label:GetStringHeight() + ns.Theme.SPACE.tight + w.desc:GetStringHeight() then out[#out + 1] = w.label.__text end end return out`);
  expect(Object.values(short), "every module row is tall enough for its name and its whole description").toEqual([]);
  const tall = addon.eval(`local n = 0 for _, w in ipairs(__wfgStub.frames) do if w.desc and ns.Options.RevealRow(w) and w:GetHeight() > 54 then n = n + 1 end end return n`);
  expect(tall, "at least one description wraps past the 54 units a row used to have").toBeGreaterThan(0);
});

it("options: a switch whose caption wraps takes the whole row, so the caption and its switch centre in it", () => {
  const addon = fitOptions(1.3);
  addon.eval('ns.Options.Show("unitframes")');
  const poking = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.card and w.label and w.source and w.source[1] == "check" and ns.Options.RevealRow(w) and w.label:GetTop() > w:GetTop() + 0.01 then out[#out + 1] = w.caption end end return out`);
  expect(Object.values(poking), "no caption starts above its row").toEqual([]);
  // The rows that wrapped here lost their reload tag when their modules went live (A4), so a TEST-ONLY switch with a
  // long caption is added: it must wrap and grow.
  addon.eval(`ns.Options.AddRows("general", function() return { { "header", "TEST-ONLY" }, { "check", "TEST-ONLY a switch whose caption is long enough to wrap onto a second line beside its switch", function() return false end, function() end } } end)
    ns.Options.RebuildPage("general") ns.Options.Show("general") ns.Options.ShowTab("TEST-ONLY")`);
  const tall = addon.eval(`local n = 0 for _, w in ipairs(__wfgStub.frames) do if w.source and w.source[1] == "check" and ns.Options.RevealRow(w) and w:GetHeight() > ns.Theme.ROW.height then n = n + 1 end end return n`);
  expect(tall, "a wrapped caption's row is taller than a one-line row").toBeGreaterThan(0);
});

it("options: pages built at another Text size are built again the next time they open, so reload tags clear their captions", () => {
  const addon = fitOptions();
  for (const page of ["unitframes", "tools", "town"]) addon.eval(`ns.Options.Show("${page}")`);
  addon.eval('ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()');
  // Opens the page and lists the captions whose reload tag starts before the caption ends.
  const crowded = (page) => addon.eval(`ns.Options.Show("${page}") local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if w.tag and w.label and ns.Options.RevealRow(w) and w.tag:GetLeft() < w.label:GetLeft() + math.min(w.label:GetStringWidth(), w.label:GetWidth()) then out[#out + 1] = w.caption end
    end return out`);
  for (const page of ["unitframes", "tools", "town"]) expect(Object.values(crowded(page)), `${page}: no reload tag sits over its caption`).toEqual([]);
  expect(addon.eval("return ns.Options.current"), "the page opened is the one asked for").toBe("town");
  addon.eval('ns.Options.Show("modules") ns.Theme.Settings().font = "client" ns.Theme.Refresh() ns.Options.Show("general")');
  expect(Object.values(crowded("modules")), "after a Font change too (the game's font is wider)").toEqual([]);
});

it("options: a nav entry's title sits in a box that ends at the entry's inset and never wraps", () => {
  const addon = fitOptions();
  addon.eval('ns.Options.Show("general")');
  const bad = addon.eval(`local out = {} for key, b in pairs(Vanguard_Options.nav) do
    local box = b.text.__points.RIGHT and b.text.__points.RIGHT.rel
    local p = box and box.__points and box.__points.RIGHT
    if not (p and p.rel == b and p.relPoint == "RIGHT" and b.text.__noWrap and b.text:GetRight() <= b:GetRight()) then out[#out + 1] = key end
  end return out`);
  expect(Object.values(bad), "every title is bound on the right by its entry").toEqual([]);
});

it("options: in Russian a module's own-switch note ends before its switch, in one line, and the tooltip says it in full (P2-4)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: '__wfgWorld.locale = "ruRU" __wfgStub.setScreen(835, 668)' });
  addon.login();
  addon.eval('ns.Options.Show("modules")');
  // Every shown own-switch note that is not empty: its right edge against the switch's left edge, and whether it wraps.
  const notes = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.ownSwitch and ns.Options.RevealRow(w) and (w.ownSwitch.__text or "") ~= "" then
      out[#out + 1] = { w.ownSwitch:GetRight() <= w.track:GetLeft() - ns.Theme.SPACE.gap + 0.5, w.ownSwitch.__noWrap == true } end end return out`);
  expect(notes.length, "some linked module is on with its own switch off").toBeGreaterThan(0);
  expect(notes.filter((n) => !n[0] || !n[1]), "no note reaches its switch, and none wraps").toEqual([]);
  const tip = addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.ownSwitch and ns.Options.RevealRow(w) and (w.ownSwitch.__text or "") ~= "" then
      w.__scripts.OnEnter(w) local l = GameTooltip.__lines[2] and GameTooltip.__lines[2].text w.__scripts.OnLeave(w) return l == w.ownSwitch.__text end end`);
  expect(tip, "the tooltip's second line is the whole note").toBe(true);
});

it("options: a choice row's dropdown widens into its caption's spare room to hold its longest choice (P2-8)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: '__wfgWorld.locale = "frFR"' });
  addon.login();
  addon.eval('ns.Options.Show("chat")');
  // The dropdown's width, the caption's right edge and the dropdown's left edge, for the shown choice row with this caption.
  const row = (caption) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.dropdown and w.caption == ns.L["${caption}"] and ns.Options.RevealRow(w) then return { w.dropdown:GetWidth(), w.label:GetRight(), w.dropdown:GetLeft() } end end`);
  const [wide, captionEnd, dropdownStart] = row("Class-colored names in chat (the game's setting)") || [];
  expect(wide, "the French choice needs more than the 200 column").toBeGreaterThan(200);
  expect(captionEnd, "the caption still ends before the dropdown").toBeLessThanOrEqual(dropdownStart);
  const cut = addon.textFit("Vanguard_Options").filter((f) => f.text.startsWith("Selon le réglage"));
  expect(cut, "the long choice is no longer cut").toEqual([]);
});

// A client in this language, in the text-fit client with real font widths, logged in with the Text size set (1 = 100%).
function localeOptions(locale, textScale) {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `__wfgWorld.locale = "${locale}"` });
  addon.login();
  addon.eval(`ns.Theme.Settings().textScale = ${textScale} ns.Theme.Refresh()`);
  return addon;
}

it("options: in Russian at 115% a module row whose name wraps beside its reload tag holds its description too (B2-1)", () => {
  const addon = localeOptions("ruRU", 1.15);
  addon.eval('ns.Options.Show("modules")');
  // Each shown module row whose description ends under the row's bottom (the row's air kept below it).
  const cut = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.desc and w.label and w.source and ns.Options.RevealRow(w) and w.desc:GetBottom() < w:GetBottom() + 6 - 0.01 then out[#out + 1] = w.caption end end return out`);
  expect(Object.values(cut), "every description ends a little above its row's bottom, clear of the next name").toEqual([]);
});

it("options: in German at 130% a choice or slider row whose caption wraps grows to hold it (B2-3)", () => {
  const addon = localeOptions("deDE", 1.3);
  // On this page: how many choice and slider rows are taller than one line, then the captions that run past their row.
  const spill = (page) => addon.eval(`ns.Options.Show("${page}") local out = { tall = 0 }
    for _, w in ipairs(__wfgStub.frames) do
      local kind = w.source and w.source[1]
      if w.card and w.label and (kind == "cycle" or kind == "slider") and ns.Options.RevealRow(w) then
        if w:GetHeight() > ns.Theme.ROW.height then out.tall = out.tall + 1 end
        if w.label:GetTop() > w:GetTop() + 0.01 or w.label:GetBottom() < w:GetBottom() - 0.01 then out[#out + 1] = w.caption end
      end
    end return out`);
  // Town and gear had one too (Seconds a craft takes) until its caption became a short name with the sentence as its tip.
  for (const page of ["chat"]) {
    const found = spill(page);
    expect(found.tall, `${page}: a wrapped caption's row is taller than a one-line row`).toBeGreaterThan(0);
    expect(Object.values(found).filter((v) => typeof v === "string"), `${page}: no caption runs past its row`).toEqual([]);
  }
});
it("options: a module's own-switch note shares the name's line at both ends and still ends before the switch (B2-6)", () => {
  const addon = fitOptions();
  addon.eval('ns.Options.Show("modules")');
  // For each shown note's box: its two anchors' targets and offsets, and its right edge against the switch.
  const boxes = addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.ownSwitchBox and ns.Options.RevealRow(w) then
      local p = w.ownSwitchBox.__points
      out[#out + 1] = { p.RIGHT.rel == w.label, p.RIGHT.y, p.LEFT.y, w.ownSwitchBox:GetRight(), w.track:GetLeft() - ns.Theme.SPACE.gap } end end return out`);
  expect(boxes.length, "some linked modules show").toBeGreaterThan(0);
  expect(boxes.filter((b) => !b[0] || b[1] !== 0 || b[2] !== 0), "the right end is on the name's line, as the left end is").toEqual([]);
  expect(boxes.filter((b) => Math.abs(b[3] - b[4]) > 0.5), "the box ends a gap short of the switch").toEqual([]);
});

it("options: profile rows and the click casting rows sit inside their card by a gap, as a switch does (B2-5)", () => {
  // With the game's click bindings (the harness's default), so the Click casting page has their tab and a Reset this
  // page button too. That button sits in the page's bar, at its right end, by design: it is no card row.
  const addon = loggedIn(CLICK_LUA);
  // The kinds of shown rows that run past their card's edge less than the inset a switch keeps (T.SPACE.tight).
  const tight = (page) => addon.eval(`ns.Options.Show("${page}") local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if w.card and w.source and not w.source.isReset and ns.Options.RevealRow(w) and w:GetRight() > w.card:GetRight() - ns.Theme.SPACE.tight + 0.01 then out[#out + 1] = w.source[1] end
    end return out`);
  expect(Object.values(tight("profiles")), "the profile list and the New profile row").toEqual([]);
  expect(Object.values(tight("clickcast")), "the toolbar, the grid, the keys and the sharing rows").toEqual([]);
});

// The open page's tabs: { name, raised (checked), name colour is text } each, and the shown card's tab name.
const tabsOf = (addon) => addon.eval(`local v for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then v = c end end
  local out = {} for _, sheet in ipairs(v.sheets) do if sheet.tab then out[#out + 1] = { sheet.tabName, ns.Theme.IsChecked(sheet.tab) == true, sheet:IsShown() } end end
  return { out, v.sheets[v.tab].tabName }`);
// Clicks the open page's tab with this name, as a player would (CLICK_LUA's __click never picks a tab).
const clickTab = (addon, name) => addon.eval(`local v for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then v = c end end
  for _, sheet in ipairs(v.sheets) do if sheet.tabName == "${name}" then sheet.tab:GetScript("OnClick")(sheet.tab, "LeftButton") return true end end return false`);

it("options tabs: a page's tabs each show a sheet of its cards stacked a gap apart; a click shows its sheet raised and the page opens on it again", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("chat")');
  const [tabs, shown] = tabsOf(addon);
  expect(tabs.map((t) => t[0]), "a tab per mode, not per card (style guide G1)").toEqual(["Chat", "Chat extras", "Chat watch"]);
  expect([shown, tabs.filter((t) => t[1]).length, tabs.filter((t) => t[2]).length], "the first tab is the raised one, its sheet the only one shown").toEqual(["Chat", 1, 1]);
  // The shown sheet's cards: { title, where it starts, where the one before it ends plus the gap }.
  const stack = addon.eval(`${SHOWN_VIEW_LUA} local s, out, y = v.sheets[v.tab], {}, 0
    for _, card in ipairs(s.cards) do out[#out + 1] = { card.title:GetText(), card.top, y } y = y + card.height + ns.Theme.SPACE.gap end
    return out`);
  expect(stack.map((c) => c[0]), "the Chat tab's cards, each with its title, in the page's order").toEqual(["Chat", "Chat tabs", "Chat history", "Chat windows"]);
  expect(stack.every((c) => c[1] === c[2]), "each a gap under the one before").toBe(true);
  expect([clickTab(addon, "Chat watch"), addon.eval("return ns.Options.current")], "clicking a tab keeps the page").toEqual([true, "chat"]);
  expect(tabsOf(addon)[1], "and shows that sheet").toBe("Chat watch");
  expect(addon.eval(`${SHOWN_VIEW_LUA} return v.sheets[v.tab].tab.text.__textColor`), "the shown tab's name is in the text colour").toEqual(addon.eval("return { ns.Theme.RGB('text') }"));
  addon.eval('ns.Options.Show("general") ns.Options.Show("chat")');
  expect(tabsOf(addon)[1], "back on the page, the tab shown last").toBe("Chat watch");
  addon.eval('ns.Options.Hide() Vanguard_Options:Hide() ns.Options.Show("chat")');
  expect(tabsOf(addon)[1], "and after the window closes and opens again").toBe("Chat watch");
  expect(addon.eval('return { ns.Options.ShowTab(1), ns.Options.ShowTab("Chat extras"), ns.Options.ShowTab(99), ns.Options.ShowTab("TEST-ONLY none") }'), "ShowTab takes a place or a name; false for a tab the page lacks").toEqual([true, true, false, false]);
  expect([addon.eval('return ns.Options.ShowTab("Chat history")'), tabsOf(addon)[1], addon.eval(`${SHOWN_VIEW_LUA} for _, c in ipairs(v.cards) do if c.title and c.title:GetText() == "Chat history" then return v:GetVerticalScroll() == math.min(c.top, v:GetVerticalScrollRange()) end end`)], "or a card's title: its tab, scrolled to the card").toEqual([true, "Chat", true]);
});

it("options tabs: a page with no mode to pick has no tabs, its cards one scroll; a heading with no rows under it makes no card", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("talents")');
  expect([Object.keys(tabsOf(addon)[0]).length, addon.texts("Talent planner").length], "Talents: one card, its title in it, no tabs").toEqual([0, 1]);
  expect(addon.eval("return ns.Options.ShowTab(1)"), "so no tab to show").toBe(false);
  addon.eval('ns.Options.Show("raid")');
  expect(addon.eval(`${SHOWN_VIEW_LUA} local out = {} for _, c in ipairs(v.sheets[1].cards) do out[#out + 1] = c.title:GetText() end return { #v.sheets, out, v.strip:GetHeight() }`), "Raid frames: its three cards in one scroll, the strip a unit tall").toEqual([1, ["Raid frames", "Preview", "Raid roster"], 1]);
  addon.eval('ns.Options.Show("healing")');
  const names = tabsOf(addon)[0].map((t) => t[0]);
  expect([names.includes("Buffs to watch"), names[0], names[1], names[names.length - 1]], "Healing: a tab per class (one class at a time is a mode), the typed list on the first tab").toEqual([false, "On the raid frames", "Mage", "Warlock"]);
});

// The shown options page's view (its scroll frame), for the strip tests.
const SHOWN_VIEW_LUA = "local v for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then v = c end end";

it("options tabs: the tabs sit on one row in a well, the ones that don't fit go under More at its end, and the view starts a gap under the strip", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("healing")');
  // Each tab's top-left offset in the strip, its width and whether it shows; the More tab's left offset and its
  // choices; the strip's height; the gap between the strip's bottom and the view's top.
  const layout = addon.eval(`${SHOWN_VIEW_LUA}
    local out = {} for _, sheet in ipairs(v.sheets) do local p = sheet.tab.__points.TOPLEFT out[#out + 1] = { p.x, -p.y, sheet.tab:GetWidth(), sheet.tab:IsShown() } end
    local names = {} for _, c in ipairs(v.more.choices) do names[#names + 1] = c[2] end
    return { out, v.more:IsShown(), v.more:GetLeft() - v.strip:GetLeft(), names, v.strip:GetHeight(), v.strip:GetBottom() - v:GetTop(), v.fit, #v.sheets }`);
  const [tabs, moreShown, moreLeft, names, height, gap, fit, count] = layout;
  const shown = tabs.filter((t) => t[3]);
  expect([new Set(shown.map((t) => t[1])).size, shown[0][1], height, gap], "one row 2 in from the well's top; the well a tab and 2 each side tall; the view a gap under it").toEqual([1, 2, addon.eval("return ns.Theme.CONTROL_H + 4") + 4, addon.eval("return ns.Theme.SPACE.gap")]);
  expect([moreShown, shown.length, fit, shown.every((t) => t[0] + t[2] <= moreLeft)], "Healing's tabs don't all fit: the shown ones stop short of More").toEqual([true, fit, fit, true]);
  expect([fit < count, names.length, names[0]], "More holds the rest, in order").toEqual([true, count - fit, addon.eval(`${SHOWN_VIEW_LUA} return v.sheets[${fit + 1}].tabName`)]);
});

it("options tabs: More's menu shows a tab that didn't fit, and More then wears its name, selected; a tab on the row takes it back", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("healing")');
  addon.eval(`${SHOWN_VIEW_LUA} v.more:GetScript("OnClick")(v.more)`);
  const items = addon.eval(`${SHOWN_VIEW_LUA} local out = {} for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() then out[#out + 1] = b.text:GetText() end end return { Vanguard_Menu:IsShown(), out, #v.more.choices }`);
  expect([items[0], items[1].length], "a click opens the menu, an item per tab under More").toEqual([true, items[2]]);
  addon.click("Vanguard_Menu.items[1]");
  const picked = addon.eval(`${SHOWN_VIEW_LUA} local sheet = v.sheets[v.fit + 1] return { sheet:IsShown(), v.more.text:GetText() == sheet.tabName, ns.Theme.IsChecked(v.more), Vanguard_Menu:IsShown() }`);
  expect(picked, "the pick shows its sheet; More wears its name and is the selected tab; the menu closes").toEqual([true, true, true, false]);
  addon.eval("ns.Options.ShowTab(1)");
  expect(addon.eval(`${SHOWN_VIEW_LUA} return { v.more.text:GetText(), ns.Theme.IsChecked(v.more) }`), "back on the first tab: More again, not selected").toEqual(["More", false]);
  addon.eval(`${SHOWN_VIEW_LUA} ns.Options.ShowTab(#v.sheets)`);
  expect(addon.eval(`${SHOWN_VIEW_LUA} return v.more.text:GetText() == v.sheets[#v.sheets].tabName`), "a tab shown another way (search, the last one shown) wears it too").toBe(true);
});

it("options tabs: the Modules page is one scroll, what off means at its top and its Show choice in the page's bar beside the title (style guide G5)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  // Whether the note and the Show choice show, the page's sheets, whether the Show row sits in the page's bar at its
  // right, and whether the title ends before it.
  const lead = () => [addon.texts("A module that's off builds nothing and costs nothing.").length, addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.caption == "Show" and w.card and w.card.child.pageKey == "modules" then return w:IsVisible() end end'),
    addon.eval(`${SHOWN_VIEW_LUA} if not v then return false end for _, w in ipairs(__wfgStub.frames) do if w.caption == "Show" and w.card and w.card.child.pageKey == "modules" then return { #v.sheets, w.card == v.bar, w.__points.RIGHT.rel == v.bar, v.bar.title.__points.RIGHT.rel == w } end end`)];
  expect(lead(), "one sheet; Show in the bar, at its right, the title ending before it").toEqual([1, true, [1, true, true, true]]);
  addon.eval('ns.Options.Show("general")');
  expect(lead().slice(0, 2), "another page hides it with the Modules page").toEqual([0, false]);
});

it("options tabs: a tab wears the changed dot while a setting on its sheet differs from its default", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("actionbars")');
  // Each tab's changed dot shown, by tab name.
  const dots = () => Object.fromEntries(tabsOf(addon)[0].map((t) => [t[0], addon.eval(`${SHOWN_VIEW_LUA}
    for _, sheet in ipairs(v.sheets) do if sheet.tabName == "${t[0]}" then return sheet.tab.changed:IsShown() end end`)]));
  expect([dots()["Your keys"], dots()["Action bars"]], "nothing changed: no dots").toEqual([false, false]);
  addon.eval('ns.Options.ShowTab("Your keys") __click("Red when out of range")');
  expect([dots()["Action bars"], dots()["Your keys"], tabsOf(addon)[1]], "Red when out of range off: the Action bars tab has the dot").toEqual([true, false, "Action bars"]);
  addon.eval('__click("Red when out of range")');
  expect(dots()["Action bars"], "back to the default: the dot goes").toBe(false);
});

it("options tabs: search, What's new and Vanguard.OpenOptions show the tab that holds the row", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("chat")');
  addon.eval('local s = Vanguard_Options.search s:SetText("caught lines") s:GetScript("OnTextChanged")(s) s:GetScript("OnEnterPressed")(s)');
  expect([addon.eval("return ns.Options.current"), tabsOf(addon)[1]], "Enter on a search: its page, on the tab holding the row").toEqual(["chat", "Chat watch"]);
  addon.eval('Vanguard.OpenOptions("actionbars", "Restyle the pet")');
  expect([addon.eval("return ns.Options.current"), tabsOf(addon)[1]], "OpenOptions: the page and the row's tab").toEqual(["actionbars", "Action bars"]);
  addon.eval('ns.Options.ShowTab("Your keys") ns.Options.JumpTo("Hide the default bars")');
  expect(tabsOf(addon)[1], "JumpTo from another tab").toBe("Action bars");
});

it("options tabs: Left and Right step the tabs, wrapping, unless the keyboard's row steps; a page without tabs lets them go on to the game", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("local f = Vanguard_Options or {} ns.Options.Show('chat') Vanguard_Options.SetPropagateKeyboardInput = function(self, v) self.__passed = v end");
  press(addon, "RIGHT");
  expect([tabsOf(addon)[1], addon.eval("return Vanguard_Options.__passed")], "Right: the next tab, and the key stops there").toEqual(["Chat extras", false]);
  press(addon, "LEFT");
  press(addon, "LEFT");
  expect(tabsOf(addon)[1], "Left back, and from the first round to the last").toBe("Chat watch");
  addon.eval('ns.Options.Show("general") ns.Options.ShowTab("Look")');
  for (let i = 0; i < 4; i++) press(addon, "TAB");
  const size = addon.eval("return ns.Theme.Settings().textScale");
  press(addon, "RIGHT");
  expect([tabsOf(addon)[1], addon.eval("return ns.Theme.Settings().textScale") !== size], "with the Text size slider under the keyboard, Right steps it and the tab stays").toEqual(["Look", true]);
  addon.eval('ns.Options.Show("talents")');
  expect(press(addon, "RIGHT"), "Talents has no tabs: Right goes on to the game").toEqual(["talents", true]);
});

it("options picks: Action bars' Each bar card picks which bar's card shows under it; a search or link to another bar's row picks that bar", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("actionbars")');
  // The bar cards that show, by title, the picker's value and the sheet's height against its shown cards'.
  const bars = () => addon.eval(`${SHOWN_VIEW_LUA} local out, h = {}, -ns.Theme.SPACE.gap
    for _, c in ipairs(v.sheets[1].cards) do if c:IsShown() then h = h + c.height + ns.Theme.SPACE.gap if c.pick then out[#out + 1] = c.title:GetText() end end end
    return { out, ns.Options.PICKED.bars or 1, v.sheets[1].height == h }`);
  expect(bars(), "bar 1 at first, the sheet as tall as the cards it shows").toEqual([["Bar 1"], 1, true]);
  expect(addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.caption == "Bar" and w.card and w.card.child.pageKey == "actionbars" and w:IsVisible() then w.source[5](5) return true end end'), "the Bar picker").toBe(true);
  expect(bars(), "a pick shows that bar's card in its place").toEqual([["Bar 5, right edge"], 5, true]);
  addon.eval('Vanguard.OpenOptions("actionbars", "Show bar 4")');
  expect(bars(), "a link to bar 4's switch shows bar 4's card").toEqual([["Bar 4, right edge"], 4, true]);
  addon.eval('ns.Options.Show("general") ns.Options.Show("actionbars")');
  expect(bars()[1], "the pick stays while the game runs").toBe(4);
});

it("options tabs: Reset this page is a quiet button sized to its label at the footer's right, left of Reload now while that shows; a page with nothing to reset has none (style guide H4)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("chat")');
  // The open page's footer button: shown, its text, its width against its label's need, where its frame sits, and
  // what the notice ends against.
  const foot = () => addon.eval(`local o, v = Vanguard_Options for _, c in ipairs({ o:GetChildren() }) do if c.cards and c:IsShown() then v = c end end
    local b, p = v.foot.button, v.foot.__points.RIGHT
    return { v.foot:IsShown(), b and b.text.__text or false, b and b:GetWidth() or false, p.rel == o.footer and "footer" or p.rel == o.reload and "reload", o.notice.__points.RIGHT.rel == (b or o.reload) }`);
  const [shown, text, width, at, notice] = foot();
  expect([shown, text, width >= 96 && width < 220, at, notice], "Chat: the button in the footer, at its right edge, 96 or more but under the old 220").toEqual([true, "Reset this page", true, "footer", true]);
  expect(addon.eval('return __click("Reset this page") and Vanguard_Question:IsShown()'), "and the button still asks first").toBe(true);
  addon.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no) ns.Options.NeedReload()');
  expect(foot().slice(3), "a change waits for a reload: the button moves left of Reload now, the notice ends at the button").toEqual(["reload", true]);
  addon.eval('ns.Options.Show("feedback")');
  expect(foot().slice(1, 2).concat(foot()[4]), "Feedback: no settings with defaults, so no button; the notice ends at Reload now").toEqual([false, true]);
});

it("options: your faction's crest sits in the footer, left of the version line, and the line takes its place while no crest shows", () => {
  const addon = loggedIn(CLICK_LUA + 'UnitFactionGroup = function() return __faction end __faction = "Alliance" ');
  addon.eval('ns.Options.Show("general")');
  // The footer's crest: whether it shows, its parent, size and inset, and where the version line starts.
  const foot = () => addon.eval(`local o = Vanguard_Options
    return { o.crest:IsShown(), o.crest:GetParent() == o.footer, o.crest:GetWidth(), o.crest.__points.LEFT.x, o.version.__points.LEFT.rel == o.footer, o.version.__points.LEFT.x }`);
  const [pad, gap, size] = addon.eval("local T = ns.Theme return { T.SPACE.pad, T.SPACE.gap, T.CREST.footer }");
  expect(foot(), "an Alliance character: the crest in the footer at the pad, the version a gap right of it").toEqual([true, true, size, pad, true, pad + size + gap]);
  addon.eval('ns.Theme.Settings().faction = "off" ns.Theme.Refresh()');
  expect([foot()[0], foot()[5]], "the faction look off: no crest, the version line at the pad").toEqual([false, pad]);
  addon.eval('ns.Theme.Settings().faction = "crest" __faction = "Horde" ns.Theme.Refresh()');
  expect([foot()[0], foot()[5]], "back on (a Horde character now): the crest shows and the line moves over again").toEqual([true, pad + size + gap]);
  expect(addon.eval("for _, r in ipairs({ Vanguard_Options.header:GetRegions() }) do if r == Vanguard_Options.crest then return false end end return true"), "the header no longer holds the faction crest").toBe(true);
});

it("options Modules: a Show choice that leaves no module says so in an empty-state line, with a button back to every module", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('for _, name in ipairs(ns.ModuleNames()) do ns.SetModuleEnabled(name, true) end ns.Options.moduleFilter = "off" ns.Options.Show("modules")');
  // The empty-state line: its text, font size and colour token; and how many module switches show.
  const page = () => addon.eval(`local line, switches = false, 0
    for _, w in ipairs(__wfgStub.frames) do
      if w.__kind == "FontString" and w:IsVisible() and w:GetText() == "No module is switched off." then line = { w:GetText(), select(2, w:GetFont()), ns.Theme.ColorToken(w) } end
      if w.desc and w:IsVisible() then switches = switches + 1 end
    end
    return { line, switches, ns.Theme.RoleSize("label") }`);
  const empty = page();
  expect([empty[0], empty[1]], "every module on, Show: Off: the line in label muted, and no switch").toEqual([["No module is switched off.", empty[2], "muted"], 0]);
  expect(addon.eval('return __click("Show all modules")'), "the button is there").toBe(true);
  expect([page()[0], page()[1] > 0, addon.eval("return ns.Options.moduleFilter")], "clicked: the modules are listed again, the line gone").toEqual([false, true, "all"]);
  addon.eval('for _, name in ipairs(ns.ModuleNames()) do ns.SetModuleEnabled(name, false) end ns.Options.moduleFilter = "on" ns.Options.RebuildPage("modules")');
  expect(addon.texts("No module is switched on.").length, "every module off, Show: On: the other line").toBe(1);
});

it("options: a new page's card fades in when the window is already open; opening the window fades no card, and Reduce motion shows it at once", () => {
  const addon = loggedIn(CLICK_LUA + FAKE_FADES);
  // The shown page's scroll view.
  const VIEW = "(function() for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then return c end end end)()";
  addon.eval(`ns.Options.Show("nameplates") __np = ${VIEW} ns.Options.Show("general") __fakeFader(__np) __fades = {}`);
  addon.eval('ns.Options.Show("nameplates")');
  expect(addon.eval("return { #__fades, __fades[1].from, __fades[1].to, __fades[1].duration, __np:IsShown() }"), "the page's view fades from 0 to 1 in 0.12 s").toEqual([1, 0, 1, 0.12, true]);
  addon.eval('__fades = {} ns.Options.Show("nameplates") ns.Options.Hide() ns.Options.Show("nameplates")');
  expect(addon.eval("local n = 0 for _, f in ipairs(__fades) do if f.owner == __np then n = n + 1 end end return n"), "the same page again, or the window opening on it, fades no card").toBe(0);
  addon.eval('ns.Options.Show("general") ns.Theme.Settings().reduceMotion = true __fades = {} ns.Options.Show("nameplates")');
  expect(addon.eval("return { #__fades, __np:GetAlpha() }"), "Reduce motion: at once").toEqual([0, 1]);
});

it("options: a second close while the window fades out plays no second sound or fade, and Show during the close reopens it opaque (H62-1)", () => {
  const addon = loggedIn(CLICK_LUA + FAKE_FADES + "SOUNDKIT = { IG_MAINMENU_OPEN = 850, IG_MAINMENU_CLOSE = 851, IG_CHARACTER_INFO_TAB = 841 } __sounds = {} PlaySound = function(k) table.insert(__sounds, k) end");
  addon.eval('ns.Options.Show("general") __fakeFader(Vanguard_Options) __finishFades() __sounds = {} __fades = {}');
  addon.eval("ns.Options.Hide() ns.Options.Hide() ns.Options.Toggle()");
  expect(addon.eval("return { __sounds, #__fades, Vanguard_Options:IsShown() }"), "one close sound and one fade, the window still up while it fades").toEqual([[851], 1, true]);
  addon.eval('ns.Options.Show("general")');
  expect(addon.eval("return { Vanguard_Options:GetAlpha(), ns.Theme.FadingOut(Vanguard_Options) }"), "opened again during the close: opaque, no fade-out left").toEqual([1, false]);
});

it("type scale: a page's name is in the display tier, above its cards' titles (the card title step) and its rows (style guide H1)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("talents")');
  // The open page's title, its card's heading and a row caption: each one's font size, then the roles' sizes.
  const sizes = addon.eval(`local v for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then v = c end end
    local card, T = v.cards[1], ns.Theme
    local function size(fs) return select(2, fs:GetFont()) end
    return { size(v.bar.title), size(card.title), card.title:GetText() == "Talent planner", T.RoleSize("display"), T.RoleSize("cardTitle"), T.RoleSize("title"), T.RoleSize("label"), T.RoleSize("small") }`);
  expect(sizes.slice(0, 3), "the page title in display, the card's title in the card title step, as written").toEqual([sizes[3], sizes[4], true]);
  expect([sizes[3], sizes[5], sizes[4], sizes[6], sizes[7]], "display is 18 at Text size 100%, then card title 14, body 12 and labels 10").toEqual([18, 15, 14, 12, 10]);
});

it("options tabs: a Text size change sizes the open page's tabs to their names again, and fewer fit on the row", () => {
  // Font metrics, so a name's width follows its font size (the rough metrics count characters).
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true });
  addon.login();
  addon.eval('ns.Options.Show("healing")');
  // The open page's shown tabs as { tab width, name width at full size, tab's right edge past the strip's left } each;
  // the strip's width; how many tabs show.
  const tabs = () => addon.eval(`${SHOWN_VIEW_LUA}
    local out = {} for _, sheet in ipairs(v.sheets) do local t = sheet.tab
      if t:IsShown() then out[#out + 1] = { t:GetWidth(), math.ceil(ns.Theme.FullWidth(t.text)), t:GetRight() - v.strip:GetLeft() } end end
    return { out, v.strip:GetWidth(), v.fit, v.more:IsShown() and v.more:GetRight() - v.strip:GetLeft() or 0 }`);
  const [before, , fitBefore] = tabs();
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()");
  const [after, strip, fitAfter, moreRight] = tabs();
  expect(after.map(([width, name]) => width - name), "each tab is its name and 12 of air each side again").toEqual(after.map(() => 24));
  expect([after[0][0] > before[0][0], after.every((t) => t[2] <= strip), moreRight <= strip, fitAfter < fitBefore], "wider names, none past the strip, More inside it, fewer on the row").toEqual([true, true, true, true]);
});

it("options search on a Russian client finds a page by its title and a setting by its first word, typed in small letters", () => {
  const addon = loggedIn(CLICK_LUA, { client: '__wfgWorld.locale = "ruRU"' });
  addon.eval('ns.Options.Show("general")');
  const lit = addon.eval(`local O = ns.Options
    for _, page in ipairs(O.PAGES) do
      if page.title:find("^\\208[\\144-\\175]") then
        O.Search(ns.Lower(page.title))
        return O.matched[page.key] == true
      end
    end`);
  expect(lit, "a page whose title starts with a capital stays lit for its title in small letters").toBe(true);
  const word = addon.eval(`local O = ns.Options
    for _, row in ipairs(O.RowsOf(O.PAGES[1])) do
      local first = row[1] == "check" and type(row[2]) == "string" and row[2]:match("^(\\208[\\144-\\175]%S*)")
      if first then
        for _, h in ipairs(O.FindSettings(ns.Lower(first))) do if h.row == row then return first end end
        return false
      end
    end`);
  expect(word, "a setting whose caption starts with a capital is found by that word in small letters").toBeTruthy();
});

it("options JumpTo marks the row for a Russian caption typed in small letters", () => {
  const addon = loggedIn(CLICK_LUA, { client: '__wfgWorld.locale = "ruRU"' });
  addon.eval('ns.Options.Show("general")');
  const caption = addon.eval(`for _, row in ipairs(ns.Options.RowsOf(ns.Options.PAGES[1])) do
      if row[1] == "check" and type(row[2]) == "string" and row[2]:find("^\\208[\\144-\\175]") then return row[2] end
    end`);
  addon.eval(`ns.Options.JumpTo(ns.Lower(${JSON.stringify(caption)}))`);
  const marked = addon.eval("for _, w in ipairs(__wfgStub.frames) do if w.found and w.found:IsShown() and w.source then return w.source[2] end end");
  expect(marked, "the marked row is the one with that caption").toBe(caption);
});


it("options General: the accent swatch of the chosen preset carries a check, and it moves with the accent", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV, { client: RETAIL_CLIENT });
  addon.slash("");
  // The presets whose swatch shows the check.
  const checked = () => addon.eval(`local row for _, w in ipairs(__wfgStub.frames) do if w.swatches and w.hex then row = w end end
    local out = {} for i, s in ipairs(row.swatches) do if s.check:IsShown() then out[#out + 1] = ns.Theme.PRESET_ORDER[i] end end return out`);
  expect(checked(), "brass, the default accent, is the checked one").toEqual(["brass"]);
  addon.slash("accent jade");
  expect(checked(), "after /vg accent jade only jade is").toEqual(["jade"]);
  addon.slash("accent 123456");
  expect(Object.keys(checked()), "an accent that is no preset checks none").toHaveLength(0);
});
it("options General: the class swatch, left of the presets, makes the accent follow your class colour; a preset or a hex takes it back", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  // The accent row's class swatch: shown, checked, its fill, where it sits against the first preset, then the presets checked and the setting.
  const row = () => addon.eval(`local row for _, w in ipairs(__wfgStub.frames) do if w.swatches and w.hex then row = w end end
    local c, n = row.classSwatch, 0
    for _, s in ipairs(row.swatches) do if s.check:IsShown() then n = n + 1 end end
    return { c:IsShown(), c.check:IsShown(), c.fill.__vertexColor, math.floor((row.swatches[1].__points.RIGHT.x - c.__points.RIGHT.x) * 10 + 0.5) / 10, c:GetWidth(), n, ns.Theme.Settings().accentClass }`);
  const mage = addon.eval("local c = RAID_CLASS_COLORS.MAGE return { c.r, c.g, c.b }");
  const before = row();
  expect([before[0], before[1], before[2].slice(0, 3), before[3], before[4], before[5], before[6]], "shown in the mage's colour, unchecked, one even step left of brass (the six spread across the 200 column), the same size; brass is the checked one")
    .toEqual([true, false, mage, (200 - 22) / 5, 22, 1, false]);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.swatches and w.hex then local c = w.classSwatch c.__scripts.OnEnter(c) c.__scripts.OnClick(c) end end`);
  expect(JSON.stringify(addon.eval("return GameTooltip.__lines")), "its tooltip says what it does").toContain("The accent follows your class, on every character that uses this profile.");
  expect([row()[1], row()[5], row()[6], addon.eval("return { ns.Theme.Accent() }")], "clicked: the class swatch is the checked one, the setting is on, the accent is the class colour").toEqual([true, 0, true, mage]);
  expect(addon.eval("local r, g, b = ns.Theme.RGB('accentText') local m = RAID_CLASS_COLORS.MAGE return r ~= m.r or g ~= m.g or b ~= m.b"), "the accent's text shade is made from it, as for any accent").toBe(true);
  addon.slash("accent jade");
  expect([row()[1], row()[5], row()[6]], "a preset takes the accent back: jade checked, no longer following").toEqual([false, 1, false]);
  addon.eval("UnitClass = function() return 'Tester', __wfgWorld.secret('MAGE') end ns.Theme.Refresh()");
  expect([row()[0], addon.eval("return ns.Theme.SetClassAccent()")], "a client that hides your class: no class swatch, and nothing to follow").toEqual([false, false]);
});

it("the class accent: /vg accent class sets it, a shared profile gives each character its own at login, and reset puts brass back", () => {
  const addon = loggedIn();
  addon.slash("accent class");
  const mage = addon.eval("local c = RAID_CLASS_COLORS.MAGE return { c.r, c.g, c.b }");
  expect([chatHas(addon, /The accent follows your class colour\./), addon.eval("return { ns.Theme.Accent() }"), addon.eval("return ns.Theme.Settings().accentClass")], "said, set and remembered").toEqual([true, mage, true]);
  addon.slash("accent reset");
  expect(addon.eval("return { ns.Theme.Accent() == ns.Theme.PRESETS.brass[1], ns.Theme.Settings().accentClass }"), "reset: brass, and no longer following").toEqual([true, false]);
  // A profile whose accent follows the class, last saved by a mage, loaded by a warrior.
  const shared = "VanguardDB.profiles = { Default = { theme = { accentClass = true, accent = { 0.25, 0.78, 0.92 } } } }";
  const warrior = loggedIn("__wfgWorld.units.player.class = 'WARRIOR'", { savedVariables: shared });
  expect(warrior.eval("local c = RAID_CLASS_COLORS.WARRIOR local r, g, b = ns.Theme.Accent() return { r == c.r, g == c.g, b == c.b }"), "the warrior gets the warrior's colour at login").toEqual([true, true, true]);
  const again = loggedIn("__repaints = 0", { savedVariables: shared });
  again.eval("local T = ns.Theme local refresh = T.Refresh T.Refresh = function() __repaints = __repaints + 1 return refresh() end T.FollowClassAccent()");
  expect(again.eval("return __repaints"), "a character whose colour the accent already is repaints nothing").toBe(0);
  // A live switch to a profile another class saved takes this character's colour at once.
  const live = createAddon({ savedVariables: `VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = {} }, Shared = { modules = {}, theme = { accentClass = true, accent = { 0.78, 0.61, 0.43 } } } } }\nVanguardCharDB = { profile = "Default" }` });
  live.eval(`for _, name in ipairs(ns.ModuleNames()) do if not ns.GetModule(name).live then VanguardDB.profiles.Default.modules[name] = false VanguardDB.profiles.Shared.modules[name] = false end end`);
  live.login();
  live.eval('ns.PickProfile("Shared")');
  expect(live.eval("local c = RAID_CLASS_COLORS.MAGE local r, g, b = ns.Theme.Accent() return { ns.ProfileName(), r == c.r, g == c.g, b == c.b }"), "switched live to Shared: the mage's colour, not the warrior's").toEqual(["Shared", true, true, true]);
  const hidden = loggedIn("UnitClass = function() return 'Tester', __wfgWorld.secret('MAGE') end");
  hidden.slash("accent class");
  expect([chatHas(hidden, /Your class colour isn't known yet\./), hidden.eval("return ns.Theme.Settings().accentClass")], "a hidden class: said so, nothing changed").toEqual([true, false]);
});

it("H46-B-G2 the class accent: a profile reset leaves no theme table, and a profile notice adds none", () => {
  const addon = loggedIn();
  addon.slash("accent class");
  expect(addon.eval("return type(ns.Profile().theme)"), "the class accent was chosen, so the profile has a theme").toBe("table");
  addon.eval("ns.ResetProfile()");
  expect(addon.eval("return type(ns.Profile().theme)"), "reset: the class accent listener filled nothing back in").toBe("nil");
  addon.eval("ns.ProfileChanged()");
  expect(addon.eval("return { type(ns.Profile().theme), #ns.errors }"), "a notice for a profile that never chose it adds no theme").toEqual(["nil", 0]);
});

it("a page thrown away and rebuilt leaves no frames for the theme's repaint to walk: the refreshed strings stay the same", () => {
  const addon = loggedIn();
  addon.slash("");
  addon.eval('ns.Options.Show("modules") local T, ApplyRole = ns.Theme, ns.Theme.ApplyRole __touched = 0 T.ApplyRole = function(fs, role) __touched = __touched + 1 return ApplyRole(fs, role) end');
  // How many styled strings one T.RefreshText repaints.
  const touched = () => addon.eval("__touched = 0 ns.Theme.RefreshText() return __touched");
  const first = touched();
  for (let i = 0; i < 3; i++) addon.eval('ns.Options.RebuildPage("modules")');
  expect(touched(), "three rebuilds repaint no more text than the page did").toBe(first);
});
it("T.Forget drops a frame's check box, arrow and divider parts from the theme's repaint walks", () => {
  const addon = loggedIn();
  const parts = addon.eval(`local T = ns.Theme local f = CreateFrame("Frame", nil, UIParent)
    local c, a = CreateFrame("CheckButton", nil, f), CreateFrame("Button", nil, f)
    local d = f:CreateTexture(nil, "ARTWORK") T.CheckBox(c) T.ArrowButton(a, "down") T.Divider(d)
    local before = { T.CheckParts(c) ~= nil, T.ArrowParts(a) ~= nil, T.DividerParts(d) ~= nil }
    T.Forget(f) T.Forget(d)
    return { before[1], before[2], before[3], T.CheckParts(c) == nil, T.ArrowParts(a) == nil, T.DividerParts(d) == nil }`);
  expect(parts, "built, then forgotten").toEqual([true, true, true, true, true, true]);
});

it("options: one row whose refresh fails does not stop the rows after it from refreshing", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV + "GetSpecialization = function() return 1 end", { client: RETAIL_CLIENT });
  addon.slash("");
  const result = addon.eval(`local rows = {}
    for _, w in ipairs(__wfgStub.frames) do if w.card and w.Refresh and w.card.child and w.card.child.pageKey == "general" then rows[#rows + 1] = w end end
    local first, last = rows[1], rows[#rows]
    first.Refresh = function() error("TEST-ONLY row refresh") end
    last.Refresh = function() __lastRefreshed = true end
    local before = #ns.errors
    ns.Options.Refresh()
    local out = { __lastRefreshed == true, #ns.errors - before, #rows > 1 }
    ns.errors[#ns.errors] = nil
    return out`);
  expect(result, "the last row refreshed, the failure was kept once").toEqual([true, 1, true]);
});

it("reload overlays: one that cannot let go at the start of a fight does not leave the others up", () => {
  const addon = loggedIn();
  addon.eval(`ns.OfferReload("Changed.")
    local second = ns.ReloadButton(ns.Widgets.Primary(UIParent, "TEST-ONLY Reload")) second:Show()
    __overlays = { Vanguard_Reload.accept.reloadOverlay, second.reloadOverlay }
    for _, o in ipairs(__overlays) do o.ClearAllPoints = function() error("TEST-ONLY locked") end end`);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(addon.eval("return { __overlays[1]:IsShown(), __overlays[2]:IsShown() }"), "both overlays are put away").toEqual([false, false]);
  addon.eval("local n = #ns.errors for i = n, 1, -1 do if tostring(ns.errors[i].text):find('TEST%-ONLY locked') then table.remove(ns.errors, i) end end");
});

it("options: after Reset profile no page counts as changed from the old settings (H47-2-2)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("chat") __click("Copy button in the chat\'s tab bar") ns.Options.Show("profiles")');
  expect(addon.eval('return ns.Options.PageChanged("chat")'), "the changed Chat page counts as changed").toBe(true);
  addon.eval('__click("Reset profile") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(addon.eval('return ns.Options.PageChanged("chat")'), "the reset profile is all defaults").toBe(false);
});

it("options: Tab onto the page's Reset this page leaves the scrolled page where it is (H47-2-4)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("__wfgStub.setScreen(1280, 720)");
  addon.eval('ns.Options.Show("general") __click("Window ornaments")');
  const view = "(function() for _, x in ipairs(__wfgStub.frames) do if x.fadeTop and x:IsVisible() then return x end end end)()";
  addon.eval(`local v = ${view} v:ScrollTo(10000)`);
  const isReset = "return Vanguard_Options.focusRow and Vanguard_Options.focusRow.source.isReset";
  let before = 0;
  for (let i = 0; i < 80 && !addon.eval(isReset); i++) {
    before = addon.eval(`return ${view}:GetVerticalScroll()`);
    addon.key("Vanguard_Options", "TAB");
  }
  expect([before > 0, addon.eval(`return ${view}:GetVerticalScroll()`)], "the page stays scrolled").toEqual([true, before]);
});

it("options: the Show a grid while moving switch shows or hides the grid at once while frames are unlocked (H47-2-5)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("unlock");
  addon.eval('ns.Options.Show("general") ns.ShowGrid = function() __grid = true end ns.HideGrid = function() __grid = false end');
  addon.eval('ns.MoverOptions().grid = true');
  addon.eval('__click("Show a grid while moving")');
  const off = addon.eval("return { ns.MoverOptions().grid, __grid }");
  addon.eval('__click("Show a grid while moving")');
  expect([off, addon.eval("return { ns.MoverOptions().grid, __grid }")], "off hides the grid, on shows it").toEqual([[false, false], [true, true]]);
});

it("options General: a colour the accent box cannot read is put back to the accent in use (H47-2-7)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const box = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.hex and w.swatches then
      w.hex:SetText("#ZZZZZZ") w.hex:GetScript("OnEnterPressed")(w.hex)
      return { w.hex:GetText(), "#" .. ns.Theme.Hex("accent"):sub(3):upper() } end end`);
  expect(box[0], "the box names the accent in use").toBe(box[1]);
});

it("options: the search list closes when another page opens and when Escape is pressed in the box (H47-2-3, H47-2-103)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  // Types text into the options search box.
  const type = (text) => addon.eval(`local s = Vanguard_Options.search s:SetText("${text}") s:GetScript("OnTextChanged")(s)`);
  // Whether the search list shows.
  const listed = () => addon.eval("return Vanguard_Options.results:IsShown()");
  type("font");
  addon.eval('__click("Chat")');
  const afterNav = listed();
  type("font");
  addon.eval('local s = Vanguard_Options.search s:GetScript("OnEscapePressed")(s)');
  expect([afterNav, listed()], "gone after a page click, and after Escape in the box").toEqual([false, false]);
  type("fon");
  expect(listed(), "typing brings it back").toBe(true);
});

it("options: a search of only spaces lists nothing and dims no page, like an empty box (H47-2-6)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  addon.eval('local s = Vanguard_Options.search s:SetText("  ") s:GetScript("OnTextChanged")(s)');
  expect(addon.eval("return { Vanguard_Options.results and Vanguard_Options.results:IsShown() or false, ns.Options.matches == nil }"), "no list, no filter").toEqual([false, true]);
});

it("options: a changed setting's reset arrow sits inside its card, clear of the caption (H47-2-101)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Settings("UnitFrames").healthText = false ns.Options.Show("unitframes")');
  const r = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.reset and w.reset:IsShown() and w:IsVisible() and w.label then
    local mark = w.reset.mark return { card = w:GetParent():GetLeft(), markL = mark:GetLeft(), markR = mark:GetRight(), label = w.label:GetLeft() } end end`);
  expect([r.markL >= r.card + 1, r.label - r.markR >= 1], "the arrow clears the card's edge and the caption").toEqual([true, true]);
});

it("options: the header's profile picker shows the bare profile name and its tooltip the full one (H47-2-102)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.NewProfile("Raid healing Holy Priest") ns.PickProfile("Raid healing Holy Priest") ns.Options.Show("general")');
  addon.eval('local p = Vanguard_Options.profile p.__scripts.OnEnter(p)');
  expect(addon.eval("local p = Vanguard_Options.profile return { p.text:GetText(), GameTooltip:IsShown(), GameTooltip.__lines[1].text }"), "the box has the name, the tooltip the prefixed full name")
    .toEqual(["Raid healing Holy Priest", true, "Profile: Raid healing Holy Priest"]);
  addon.eval("local p = Vanguard_Options.profile p.__scripts.OnLeave(p)");
  expect(addon.eval("return GameTooltip:IsShown()"), "leaving hides it").toBe(false);
});

it("options: one row whose value cannot be read leaves only its card out, the window still opens on every page (H47-2-1)", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV + "GetSpecialization = function() return 1 end", { client: RETAIL_CLIENT });
  addon.slash("");
  const out = addon.eval(`local O = ns.Options
    O.AddPage({ key = "zzbad", title = "TEST-ONLY page", icon = "NavProfiles", order = 99, rows = function() return {
      { "header", "TEST-ONLY card" },
      { "check", "TEST-ONLY bad", function() error("TEST-ONLY getter fails") end, function() end, true } } end })
    local first = pcall(O.Show, "zzbad")
    Vanguard_Options:Hide()
    local second = pcall(O.Show, "general")
    return { first, second, Vanguard_Options:IsShown(), #ns.errors > 0 }`);
  expect(out, "both opens work and the failure is kept").toEqual([true, true, true, true]);
  addon.eval("for i = #ns.errors, 1, -1 do if tostring(ns.errors[i].text):find('TEST%-ONLY getter') then table.remove(ns.errors, i) end end");
});

it("options: a card whose rows fail to build is kept as far as it got, the page still opens and the changed dots keep following", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV + "GetSpecialization = function() return 1 end", { client: RETAIL_CLIENT });
  addon.slash("");
  const out = addon.eval(`local O = ns.Options
    O.AddRowKind("boom", function() error("TEST-ONLY card build") end, 20)
    O.AddPage({ key = "zzboom", title = "TEST-ONLY page", icon = "NavProfiles", order = 99, rows = function()
      return { { "header", "First" }, { "text", "fine" }, { "header", "Second" }, { "boom" } } end })
    local before = #ns.errors
    local ok = pcall(O.Show, "zzboom")
    local failed = #ns.errors - before
    O.Show("general")
    return { ok, failed >= 1 }`);
  expect(out, "the page opens and the failure is kept").toEqual([true, true]);
  addon.eval('__dbg = __click("AFK scene")');
  expect(addon.eval('return { __dbg, ns.Options.PageChanged("general") }'), "a change afterwards still counts on its page").toEqual([true, true]);
  addon.eval("for i = #ns.errors, 1, -1 do if tostring(ns.errors[i].text):find('TEST%-ONLY card build') then table.remove(ns.errors, i) end end");
});

it("dropdowns: a menu opened in a fight puts no click catcher over the screen, one opened out of a fight does", () => {
  const addon = loggedIn();
  addon.eval(`local d = ns.Widgets.Dropdown(UIParent, { { "a", "A" }, { "b", "B" } }, function() return "a" end, function() end)
    d:SetPoint("CENTER") d:Show() __d = d`);
  // Opens the dropdown and returns whether its menu and its click catcher show.
  const open = () => addon.eval("__d.__scripts.OnClick(__d) local out = { ns.Widgets.MenuOpen(), Vanguard_Menu.catcher:IsShown() } ns.Widgets.CloseMenu() return out");
  expect(open(), "out of a fight: the catcher is up").toEqual([true, true]);
  setCombat(addon, true);
  expect(open(), "in a fight: the menu opens, no catcher").toEqual([true, false]);
  setCombat(addon, false);
});

it("options: search text of any shape, a page change with a menu open, closing with a question open and reopening leave nothing floating", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV + "GetSpecialization = function() return 1 end", { client: RETAIL_CLIENT });
  addon.slash("");
  const out = addon.eval(`local O, res = ns.Options, {}
    local function try(tag, fn, ...) local ok, err = pcall(fn, ...) if not ok then res[#res + 1] = tag .. ": " .. tostring(err):sub(1, 200) end end
    for _, text in ipairs({ "", "%", "(", "[", "-", ".", "%d+", ("x"):rep(500), ("snap "):rep(100), "changed" }) do
      try("search " .. text:sub(1, 12), O.Search, text)
      try("jump " .. text:sub(1, 12), O.JumpTo, text)
    end
    O.Search("")
    local d = ns.Widgets.Dropdown(UIParent, { { "a", "A" } }, function() return "a" end, function() end)
    d:SetPoint("CENTER") d:Show() d.__scripts.OnClick(d)
    O.Show("actionbars") try("tab", O.ShowTab, 2)
    O.Show("chat")
    local menuStillUp = ns.Widgets.MenuOpen() and Vanguard_Menu.owner:IsVisible()
    d:Hide()
    ns.Ask("TEST-ONLY open question?", "Yes", function() end, function() __no = (__no or 0) + 1 end)
    O.Hide()
    O.Show("general")
    return { table.concat(res, " | "), menuStillUp == true or menuStillUp == false, ns.Widgets.MenuOpen() }`);
  expect(out[0], "nothing raised").toBe("");
  expect(out[2], "no menu is left open when its dropdown is hidden and the page changed").toBe(false);
});

it("hunt H44-11-50: a slider held still sets its value once, and again only for a new value or a new press", () => {
  const addon = loggedIn();
  addon.eval(`__sets = {} __s = ns.Widgets.Slider(UIParent, "TEST-ONLY", { min = 0, max = 100, step = 1 }, function() return __v or 50 end, function(v) __v = v __sets[#__sets + 1] = v end)
    __s.track.__left, __s.track.__width = 0, 100 GetCursorPosition = function() return 50 end
    __s.track:GetScript("OnMouseDown")()`);
  addon.eval("__wfgStub.update(0.05) __wfgStub.update(0.05) __wfgStub.update(0.05)");
  expect(addon.eval("return #__sets"), "three frames at one cursor spot, one set").toBe(1);
  addon.eval("GetCursorPosition = function() return 60 end __wfgStub.update(0.05) __wfgStub.update(0.05)");
  expect(addon.eval("return #__sets"), "a new value sets again").toBe(2);
  addon.eval("__s.track:GetScript('OnMouseUp')() GetCursorPosition = function() return 60 end __s.track:GetScript('OnMouseDown')() __wfgStub.update(0.05)");
  expect(addon.eval("return #__sets"), "a new press sets once more").toBe(3);
});

it("hunt H44-11-50: a slider whose setter ignores the value still stops setting while the cursor is still", () => {
  const addon = loggedIn();
  addon.eval(`__sets = 0 __s = ns.Widgets.Slider(UIParent, "TEST-ONLY", { min = 0, max = 100, step = 1 }, function() return 10 end, function() __sets = __sets + 1 end)
    __s.track.__left, __s.track.__width = 0, 100 GetCursorPosition = function() return 50 end
    __s.track:GetScript("OnMouseDown")() __wfgStub.update(0.05) __wfgStub.update(0.05) __wfgStub.update(0.05)`);
  expect(addon.eval("return __sets"), "a locked slider is set once").toBe(1);
});

// H45-40-2: Pixel-perfect can save a shared bar size (24 to 64) past a single bar's Button size slider (24 to 48); a caption
// click on a value past the slider's end steps it to the end, then wraps as usual.
it("H45-40-2: a caption click on a value past the slider's end steps it to the end, never wraps to the minimum", () => {
  const addon = loggedIn(CLICK_LUA + DATA_ENV, { client: RETAIL_CLIENT, savedVariables: "VanguardDB.profiles = { Default = { ActionBars = { size = 62, layout = 2 } } }" });
  addon.eval('ns.Options.Show("actionbars")');
  // The shared size and bar 1's own size.
  const sizes = () => addon.eval('local s = ns.GetModule("ActionBars").settings return { s.size, s.bars[1].size or false }');
  addon.eval('__click("Button size")');
  expect(sizes(), "the bar steps to the slider's end, the others keep theirs").toEqual([62, 48]);
  addon.eval('__click("Button size")');
  expect(sizes()[1], "the next click is the normal wrap").toBe(24);
});
it("options: while the spec's profile overrides a staged pick, Copy here names the profile that loads and is not on its row", () => {
  const sv = 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = {}, Raid = {} } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }';
  const addon = createAddon({ savedVariables: sv });
  addon.eval(CLICK_LUA + "GetSpecialization = function() return __spec end __spec = 2");
  addon.login();
  addon.eval('ns.UseProfile("Raid") ns.Options.Show("profiles")');
  expect(profileRow(addon, "Heal  (in use)").slice(1), "the running profile keeps Use, to take the staged pick back").toEqual([true, false, false]);
  expect(profileRow(addon, "Raid")[2], "nor does the staged pick it overrides").toBe(false);
  expect(profileHover(addon, "Default", "copy", "OnEnter")[1], "Copy here names the profile the reload loads")
    .toBe("Replaces every setting in profile Heal with profile Default's. It can't be undone.");
  profileButton(addon, "Heal  (in use)", "use");
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "Use on the running profile clears the staged pick").toBeFalsy();
});

it("Escape closes the options window with the close sound and the fade, as the close button does (H46-23-4)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`ns.Options.Show("general")
    __sounds, __closes = {}, 0
    local T = ns.Theme local sound, close = T.Sound, T.CloseWindow
    T.Sound = function(kind, ...) __sounds[#__sounds + 1] = kind return sound(kind, ...) end
    T.CloseWindow = function(...) __closes = __closes + 1 return close(...) end`);
  addon.key("Vanguard_Options", "ESCAPE");
  expect(addon.eval("return { table.concat(__sounds, ','), __closes, Vanguard_Options:IsShown() }"), "the close sound, the fade, the window gone").toEqual(["close", 1, false]);
});

it("options: the addons button's tooltip counts what the badge counts, not a fallback kept by ns.Quiet (H46-23-5)", () => {
  const addon = loggedIn();
  expectErrors("TEST-ONLY fallback: eval:2: TEST-ONLY refused");
  addon.eval('ns.Quiet("TEST-ONLY fallback", function() error("TEST-ONLY refused") end) ns.ErrorBadge.Update()');
  // The tooltip lines after pointing at the addons button.
  const lines = () => addon.eval(`local b = CreateFrame("Button") Vanguard_OnAddonCompartmentEnter("Vanguard", b)
    local out = {} for _, l in ipairs(GameTooltip.__lines) do out[#out + 1] = l.text end return out`);
  expect([addon.eval("return { ns.LoudErrorCount(), #ns.errors }"), lines().length], "one quiet entry kept, no error line").toEqual([[0, 1], 2]);
});

it("options: pages built before a profile change are built again, so the Damage style row and the chat lists follow the new profile (H46-23-50)", () => {
  const addon = loggedIn('__wfgWorld.units.player.class = "DRUID" __wfgWorld.units.player.className = "Druid"\n' + CLICK_LUA);
  addon.eval('ns.Settings("ChatWatch").phrases = { "TEST-ONLY old phrase" } ns.Options.Show("town") ns.Options.Show("chat")');
  const style = `local row for _, page in ipairs(ns.Options.PAGES) do if page.key == "town" then
    for _, r in ipairs(ns.Options.RowsOf(page)) do if r.english == "Damage style" then row = r end end end end`;
  addon.eval(`VanguardDB.profiles.Other = { Upgrades = { styles = { DRUID = "balance" } }, ChatWatch = { phrases = { "TEST-ONLY new phrase" } } }`);
  addon.eval('VanguardDB.profiles.Default = VanguardDB.profiles.Other ns.ProfileChanged() ns.Options.Show("town")');
  expect(addon.eval(`${style} row[5]("feral") return { row[4](), ns.Settings("Upgrades").styles.DRUID, VanguardDB.profiles.Other.Upgrades.styles.DRUID }`), "the row writes the profile in use")
    .toEqual(["feral", "feral", "feral"]);
  addon.eval('ns.Options.Show("chat")');
  expect([addon.eval('return __click("Remove: TEST-ONLY old phrase")'), addon.eval('return __click("Remove: TEST-ONLY new phrase")')], "the Chat page lists the new profile's phrase, not the old one").toEqual([false, true]);
});

// H46-40-301: the shown Town and gear page's view.
const TOWN_VIEW = `local function view() for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.child and c.child.pageKey == "town" and c:IsShown() then return c end end end`;
// The Town and gear page scrolled to 200 on its Gear tab, then `change` run: { scroll before, a new view, scroll after, tab }.
const scrolledThrough = (addon, change) => {
  addon.eval('ns.Options.Show("town") ns.Options.ShowTab("Gear")');
  return addon.eval(`${TOWN_VIEW}
    local v = view() v:ScrollTo(200) local before = v:GetVerticalScroll()
    ${change}
    return { before, view() ~= v, view():GetVerticalScroll(), view().sheets[view().tab].tabName }`);
};
it("H46-40-301 a profile change while a page shows builds it again on its tab and at its scroll", () => {
  expect(scrolledThrough(loggedIn(CLICK_LUA), "ns.ProfileChanged()"), "a new view, the same tab and offset").toEqual([200, true, 200, "Gear"]);
});
it("H46-40-301 /vg profile applied at once keeps the shown page where it was", () => {
  const addon = createAddon({ savedVariables: `VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = {} }, Raid = { modules = {} } } }\nVanguardCharDB = { profile = "Default", setupDone = true }` });
  addon.eval(`${CLICK_LUA}
for _, name in ipairs(ns.ModuleNames()) do
  if not ns.GetModule(name).live then VanguardDB.profiles.Default.modules[name] = false VanguardDB.profiles.Raid.modules[name] = false end
end`);
  addon.login();
  const out = scrolledThrough(addon, 'SlashCmdList.VANGUARD("profile Raid")');
  expect([addon.eval("return ns.ProfileName()"), out], "Raid at once, the page where it was").toEqual(["Raid", [200, true, 200, "Gear"]]);
});

it("H46-24-53: General has a Grid spacing slider, and the Modules page a switch per registered skin", () => {
  const addon = loggedIn(CLICK_LUA + 'Vanguard.RegisterSkin("TESTONLY", function() end)');
  addon.eval('ns.Options.Show("general")');
  const slider = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.track and w.value and w.label:GetText() == "Grid spacing" then
    local before = w.get() w.set(64) w:Refresh() return { before = before, now = ns.MoverOptions().gridSize, text = w.value:GetText() } end end`);
  expect(slider, "the slider starts at the 32 px default and sets the spacing the command does").toEqual({ before: 32, now: 64, text: "64" });
  addon.slash("unlock");
  addon.eval('ns.MoverOptions().grid = true ns.ShowGrid = function(size) __grid = size end');
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.track and w.value and w.label:GetText() == "Grid spacing" then w.set(96) end end`);
  expect(addon.eval("return __grid"), "while unlocked the grid is drawn again at once").toBe(96);
  addon.eval('ns.Options.Show("modules")');
  expect(addon.eval('return __click("Skin for TESTONLY")') && addon.eval("return ns.Settings('skins').TESTONLY"), "the skin's switch turns it off like /vg skins TESTONLY off").toBe(false);
  expect(addon.eval("return Vanguard_Options.reload:IsShown()"), "and it waits for the reload").toBe(true);
  const none = loggedIn(CLICK_LUA);
  none.eval('ns.Options.Show("modules")');
  expect(none.eval('return __find("Skins for other addons") == nil'), "no skin registered, no skin rows").toBe(true);
});

it("options: the choice words of Numbers, Tooltips, Debuff icons and Weigh stats for start with a capital, like the other choices", () => {
  const addon = loggedIn();
  // The first letter of every choice label of the cycle rows with those captions, across the pages.
  const labels = addon.eval(`local out = {}
    for _, p in ipairs(ns.Options.PAGES) do for _, r in ipairs(ns.Options.RowsOf(p)) do
      local caption = type(r[2]) == "string" and r.english or ""
      if r[1] == "cycle" and type(r[3]) == "table" and (caption:find("^Numbers") or caption:find("^Debuff icons") or caption:find("^Weigh stats") or caption:find("^Unit tooltips") or caption:find("^Tooltip position")) then
        for _, c in ipairs(r[3]) do out[#out + 1] = tostring(c[2]) end
      end
    end end
    return out`);
  expect(labels.length, "the rows were found").toBeGreaterThan(8);
  expect(labels.filter((label) => /^[a-z]/.test(label)), "no lower-case choice").toEqual([]);
});

it("H48-6-1 Reset profile asked about one profile resets nothing when another is in use by the time Yes is pressed", () => {
  // Every reload-only module off, so a profile switch lands at once while the question is open.
  const liveOff = `for _, name in ipairs(ns.ModuleNames()) do
    if not ns.GetModule(name).live then for _, p in pairs(VanguardDB.profiles) do p.modules = p.modules or {} p.modules[name] = false end end
  end`;
  const addon = loggedIn(CLICK_LUA + liveOff, { savedVariables: "VanguardDB.profiles = { Default = { Chat = { background = false } }, Raid = { Chat = { background = false } } }\n" });
  addon.eval('ns.Options.Show("profiles") __click("Reset profile")');
  expect(addon.eval('return ns.SwitchProfileNow("Raid")'), "the switch lands at once").toBe(true);
  addon.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return { VanguardDB.profiles.Default.Chat ~= nil, VanguardDB.profiles.Raid.Chat ~= nil, VanguardDB.profiles['Raid backup'] == nil, VanguardDB.profiles['Default backup'] == nil }"), "neither profile is reset or backed up").toEqual([true, true, true, true]);
  expect(chatHas(addon, /Nothing was reset: the profile in use changed\. Ask again\./), "and chat says so").toBe(true);
});

// A profile pick that applies at once, a profile Raid with saved settings, and a click on the shown question's Yes.
const H65O_LIVE_OFF = `for _, name in ipairs(ns.ModuleNames()) do
  if not ns.GetModule(name).live then for _, p in pairs(VanguardDB.profiles) do p.modules = p.modules or {} p.modules[name] = false end end
end`;
const H65O_YES = "local q = Vanguard_Question q.confirm:GetScript('OnClick')(q.confirm)";
const H65O_SAVED = 'VanguardDB.profiles = { Default = { theme = { sounds = false } }, Raid = { theme = { sounds = false, smoothBars = false }, movers = { snap = false }, positions = { h65o = { point = "TOPLEFT", relPoint = "TOPLEFT", x = 300, y = -300 } } } }\n';

// Opens the General page on Default, clicks one reset button, switches to Raid while its question is open, answers Yes.
function h65oAnswerAfterSwitch(button, switchTo) {
  const addon = loggedIn(CLICK_LUA + H65O_LIVE_OFF, { savedVariables: H65O_SAVED });
  addon.eval(`__a = CreateFrame("Frame", nil, UIParent) __a:SetSize(100, 20) ns.Mover(__a, "h65o", "A", { "CENTER", "CENTER", 0, 0 })`);
  addon.eval('ns.Options.Show("general")');
  expect(addon.eval(`return __click(${JSON.stringify(button)})`), "the button asks").toBeTruthy();
  if (switchTo) expect(addon.eval(`return ns.PickProfile(${JSON.stringify(switchTo)})`), "the switch lands at once").toBe(true);
  addon.eval(H65O_YES);
  return addon;
}

it("H65-o-1 Reset this page, Reset theme and Reset all positions change nothing when another profile is in use at Yes", () => {
  for (const button of ["Reset this page", "Reset theme", "Reset all positions"]) {
    const addon = h65oAnswerAfterSwitch(button, "Raid");
    const raid = addon.eval("local r = VanguardDB.profiles.Raid return { tostring(r.theme.sounds), tostring(r.theme.smoothBars), tostring(r.movers.snap), r.positions.h65o and r.positions.h65o.x }");
    expect(raid, `${button}: Raid keeps what it saved`).toEqual(["false", "false", "false", 300]);
    expect(chatHas(addon, /Nothing was reset: the profile in use changed\. Ask again\./), `${button}: chat says so`).toBe(true);
    expect(addon.eval("return Vanguard_Question:IsShown()"), `${button}: the question is closed`).toBe(false);
  }
});

it("H65-o-1 the same three questions still reset the profile in use when it did not change", () => {
  expect(h65oAnswerAfterSwitch("Reset this page").eval("return tostring(VanguardDB.profiles.Default.theme.sounds)"), "page").toBe("true");
  expect(h65oAnswerAfterSwitch("Reset theme").eval("return ns.Theme.Settings().sounds"), "theme").toBe(true);
  expect(h65oAnswerAfterSwitch("Reset all positions").eval("return VanguardDB.profiles.Default.positions == nil or next(VanguardDB.profiles.Default.positions) == nil"), "positions").toBe(true);
});

it("H48-6-3 Reset all positions and Reset theme ask first (a danger question); No leaves everything as it was", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("accent arcane");
  addon.eval('ns.SetMoverPoint("infostrip", "TOPLEFT", "TOPLEFT", 40, -60) ns.Options.Show("general")');
  for (const label of ["Reset all positions", "Reset theme"]) {
    addon.eval(`__click("${label}")`);
    expect(addon.eval("return { Vanguard_Question:IsShown(), Vanguard_Question.confirm.kind }"), `${label} asks, and Enter never answers it`).toEqual([true, "danger"]);
    addon.eval("Vanguard_Question.no:GetScript('OnClick')(Vanguard_Question.no)");
  }
  expect(addon.eval("return { VanguardDB.profiles.Default.positions.infostrip.x, select(1, ns.Theme.Accent()) == ns.Theme.PRESETS.arcane[1] }"), "No resets neither").toEqual([40, true]);
  addon.eval('__click("Reset all positions") Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(addon.eval("return VanguardDB.profiles.Default.positions.infostrip == nil"), "Yes forgets the saved spots").toBe(true);
});

// TEST-ONLY: what a built row of the options window shows now: its getter's value, and the switch's fill or the slider's text.
const rowShows = (addon, label) => addon.eval(`local w = __find(${JSON.stringify(label)})
  if not w then for _, f in ipairs(__wfgStub.frames) do if f.track and f.label and f.label.__text == ${JSON.stringify(label)} then w = f end end end
  if not w then return "nofind" end
  return { w.get and w.get(), w.fill and w.fill:IsShown() or false, w.value and w.value.__text or false }`);

it("H55-1 a /vg command that sets what a row shows is read back by the open window (snap, grid, filter)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  addon.eval('ns.Options.Show("general")');
  expect(rowShows(addon, "Snap to other frames")[1], "snap starts on").toBe(true);
  addon.slash("snap off");
  expect(rowShows(addon, "Snap to other frames").slice(0, 2), "the switch follows /vg snap off").toEqual([false, false]);
  addon.slash("grid 64");
  expect(rowShows(addon, "Grid spacing")[2], "the slider text follows /vg grid").toBe("64");
  addon.eval('ns.Options.Show("chat")');
  addon.slash("filter on");
  expect(rowShows(addon, "Filter chat").slice(0, 2), "H55-31: and Filter chat follows /vg filter on").toEqual([true, true]);
});

it("H55-1 a /vg command with the options window built but closed re-reads no row", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  addon.eval('ns.Options.Show("general") ns.Options.Hide()');
  // Counts the Refresh calls of every built row from here on.
  addon.eval("__refreshes = 0 for _, w in ipairs(__wfgStub.frames) do local r = w.Refresh if r then w.Refresh = function(...) __refreshes = __refreshes + 1 return r(...) end end end");
  addon.slash("snap off");
  expect([addon.eval("return Vanguard_Options:IsShown()"), addon.eval("return __refreshes")], "closed stays closed and no row was read").toEqual([false, 0]);
  addon.eval("ns.Options.Show()");
  addon.slash("snap on");
  expect(addon.eval("return __refreshes > 0"), "the same count sees the refresh once it is shown").toBe(true);
});

// The options window's tab strips (H66-v-1, H66-v-2). `stripTabsOf` shows a page on a tab and lists each tab as
// { box: its fill's alpha, mark: one-pixel lines along its foot drawn (alpha above 0) }, with how many fit and whether
// More shows. A line's alpha is its region alpha times its colour's (the client keeps one value for both; the harness two).
const STRIP_TABS_LUA = `${SHOWN_VIEW_LUA}
  local out = { fit = v.fit, more = v.more:IsShown(), tabs = {} }
  for i, sheet in ipairs(v.sheets) do
    local t, px = sheet.tab, ns.Theme.Pixel(sheet.tab)
    local row = { box = 0, mark = 0 }
    for _, r in ipairs({ t:GetRegions() }) do
      local _, b, _, h = r:GetRect()
      if r:GetObjectType() == "Texture" and r:IsShown() and h and h < px * 1.1 and math.abs(b - t:GetBottom()) < 0.01 and r:GetAlpha() * (select(4, r:GetVertexColor()) or 1) > 0 then row.mark = row.mark + 1
      elseif r:GetObjectType() == "Texture" and r:GetDrawLayer() == "BACKGROUND" then row.box = r:GetAlpha() end
    end
    out.tabs[i] = row
  end
  return out`;
// Shows \`page\` on tab \`shown\` and reads the strip (see above).
const stripTabsOf = (addon, page, shown) => addon.eval(`ns.Options.Show("${page}") ns.Options.ShowTab(${shown})\n${STRIP_TABS_LUA}`);

it("options tabs: the shown tab is a box lifted in the well, the others no box; with room for all, no More", () => {
  const addon = loggedIn();
  addon.slash("");
  const second = stripTabsOf(addon, "clickcast", 2);
  expect([second.more, second.fit], "the Click casting page's tabs all fit").toEqual([false, second.tabs.length]);
  expect([second.tabs[1].box, second.tabs[0].box], "the shown tab is a box, the other none").toEqual([1, 0]);
  const first = stripTabsOf(addon, "clickcast", 1);
  expect([first.tabs[0].box, first.tabs[1].box], "the box moves with the selection").toEqual([1, 0]);
  expect(first.tabs[1].mark, "a tab with no box draws no line along its foot").toBe(0);
});

// The colours of a tab's shown fill pieces (BACKGROUND textures at an alpha above 0), and controlHover's.
const fillsOf = (addon, tab) => addon.eval(`${SHOWN_VIEW_LUA} local t, out = ${tab}, {}
  for _, r in ipairs({ t:GetRegions() }) do
    if r:GetObjectType() == "Texture" and r:GetDrawLayer() == "BACKGROUND" and r:IsShown() and r:GetAlpha() > 0 then out[#out + 1] = r.__vertexColor end
  end
  return { out, { ns.Theme.RGB("controlHover") } }`);
// Whether every colour in a list is the wanted one (its red, green and blue).
const allOf = (colours, wanted) => colours.length > 0 && colours.every((c) => [0, 1, 2].every((i) => Math.abs(c[i] - wanted[i]) < 1e-6));

it("options tabs: the shown tab, and More wearing a held tab, are lifted on controlHover, as the style guide's page tabs (H70-o-2)", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("clickcast")');
  const [shown, hover] = fillsOf(addon, "v.sheets[v.tab].tab");
  expect(allOf(shown, hover), "every shown fill piece of the shown tab is controlHover").toBe(true);
  addon.eval(`ns.Options.Show("healing") ${SHOWN_VIEW_LUA} ns.Options.ShowTab(#v.sheets)`);
  const [more] = fillsOf(addon, "v.more");
  expect(allOf(more, hover), "More, wearing the tab it holds, too").toBe(true);
});

// TEST-ONLY: a tab per card on the Chat page (O.TAB_GROUPS' each), so its strip holds more tabs than fit and More
// holds tabs with switches on them; and, in the shown page, the first switch with a default on a sheet (or nil).
const CHAT_EACH_LUA = "ns.Options.TAB_GROUPS.chat = { each = true }";
const FLIPPABLE_LUA = `local function flippable(sheet) for _, row in ipairs(sheet.rows) do if row[1] == "check" and row[5] ~= nil then return row end end end`;

it("options tabs: the More tab's changed dot shows while a tab it holds has a changed setting", () => {
  const addon = loggedIn(CHAT_EACH_LUA);
  addon.eval('ns.Options.Show("chat")');
  expect(addon.eval(`${SHOWN_VIEW_LUA} return { v.more:IsShown(), v.more.changed:IsShown() }`), "More shows; nothing changed yet").toEqual([true, false]);
  // Turns over a switch on the last tab under More that has one, then refreshes the window.
  addon.eval(`${SHOWN_VIEW_LUA} ${FLIPPABLE_LUA} __at = nil
    for i = v.fit + 1, #v.sheets do local row = flippable(v.sheets[i]) if row then __at, __row = i, row end end
    __row[4](not __row[5]) ns.Options.Refresh()`);
  expect(addon.eval(`${SHOWN_VIEW_LUA} return { v.sheets[__at].tab.changed:IsShown(), v.more.changed:IsShown() }`), "its tab and More both show the dot").toEqual([true, true]);
});

// Shows the widest tab More holds that has a switch, and changes it, then reads More: whether it wears that tab's
// name and shows its dot, where its drawn name ends and where the dot starts.
const MORE_DOT_LUA = `${SHOWN_VIEW_LUA} ${FLIPPABLE_LUA}
  local wide, at = -1, nil
  for i = v.fit + 1, #v.sheets do local w = v.sheets[i].tab:GetWidth() if w > wide and flippable(v.sheets[i]) then wide, at = w, i end end
  ns.Options.ShowTab(at)
  local row = flippable(v.sheets[at]) row[4](not row[5])
  ns.Options.Refresh()
  local m = v.more
  local l, r = m.text:GetLeft(), m.text:GetRight()
  local drawnRight = (l + r) / 2 + m.text:GetStringWidth() * m.text:GetTextScale() / 2
  return { m.text:GetText() == v.sheets[at].tabName, m.changed:IsShown(), drawnRight, m.changed:GetLeft() }`;

it("options tabs: More wearing its widest held name with a changed dot keeps the name clear of the dot (H70-o-1)", () => {
  for (const textFit of [false, true]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit });
    addon.login();
    addon.eval(`${CHAT_EACH_LUA} ns.Options.Show("chat")`);
    const [wears, dot, drawnRight, dotLeft] = addon.eval(MORE_DOT_LUA);
    expect([wears, dot], "More wears the held tab's name, its dot shown").toEqual([true, true]);
    expect(drawnRight - dotLeft, "the drawn name ends at or before the dot's left edge").toBeLessThanOrEqual(1e-6);
  }
});

it("options window nav: the shade starts one pixel in from the window's left edge, and follows a scale change (H66-v-4)", () => {
  const addon = loggedIn();
  addon.slash("");
  // How far the nav's shade is in from its left edge (the window's), in screen pixels.
  const shadeIn = () => addon.eval(`local nav = Vanguard_Options.navPanel
    for _, r in ipairs({ nav:GetRegions() }) do
      if r:GetDrawLayer() == "BACKGROUND" then
        for i = 1, r:GetNumPoints() do local point, _, _, x = r:GetPoint(i) if point == "TOPLEFT" then return x / ns.Theme.Pixel(nav) end end
      end
    end`);
  expect(shadeIn(), "one screen pixel, so the window's edge stays whole beside the nav").toBeCloseTo(1, 3);
  addon.eval("UIParent:SetScale(0.6)");
  addon.fire("UI_SCALE_CHANGED");
  addon.advance(0.1);
  expect(shadeIn(), "still one pixel after a UI scale change").toBeCloseTo(1, 3);
});

it("options window nav: the lines between page groups are one screen pixel tall, at any scale (H66-v-11)", () => {
  const addon = loggedIn();
  addon.slash("");
  // The height of each divider in the nav, in screen pixels.
  const rules = () => addon.eval(`local nav, out = Vanguard_Options.navPanel, {}
    for _, r in ipairs({ nav:GetRegions() }) do if r:GetDrawLayer() == "ARTWORK" then out[#out + 1] = r:GetHeight() / ns.Theme.Pixel(nav) end end
    return out`);
  expect(rules().length, "the page list has dividers").toBeGreaterThan(0);
  expect(rules().every((h) => Math.abs(h - 1) < 1e-6), "each one pixel").toBe(true);
  addon.eval("UIParent:SetScale(0.6)");
  addon.fire("UI_SCALE_CHANGED");
  addon.advance(0.1);
  expect(rules().every((h) => Math.abs(h - 1) < 1e-6), "still one pixel after a UI scale change").toBe(true);
});

it("options window: with Corners rounded the header and footer bars are square where they meet the window's straight sides (H66-v-14)", () => {
  const addon = loggedIn();
  addon.eval('ns.Theme.Settings().corners = "rounded" ns.Theme.Refresh()');
  addon.slash("");
  // The corner looks of a bar: top left, top right, bottom left, bottom right.
  const looks = (bar) => addon.eval(`local out = {} for _, p in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do out[#out + 1] = tostring(ns.Theme.CornerLook(Vanguard_Options.${bar}, p)) end return out`);
  expect(looks("header"), "the header: the window's top corners round, its bottom ones square").toEqual(["rounded", "rounded", "nil", "nil"]);
  expect(looks("footer"), "the footer: its top corners square, the window's bottom ones round").toEqual(["nil", "nil", "rounded", "rounded"]);
});

it("options General page sample: the unit frame's bars and the button's icon sit one screen pixel inside their border, at any scale (H66-v-R1)", () => {
  const addon = loggedIn();
  addon.slash("");
  addon.eval('ns.Options.Show("general")');
  // The sample row's offsets in screen pixels: the health bar's top left, the power bar's bottom left, the icon's top left.
  const offsets = () => addon.eval(`local r for _, w in ipairs(__wfgStub.frames) do if w.unit and w.button and w.unit.power then r = w end end
    local px = ns.Theme.Pixel(r.unit)
    local function at(region, point) for i = 1, region:GetNumPoints() do local p, _, _, x, y = region:GetPoint(i) if p == point then return { x / px, y / px } end end end
    return { at(r.unit.health, "TOPLEFT"), at(r.unit.power, "BOTTOMLEFT"), at(r.button.icon, "TOPLEFT") }`);
  // The pairs' numbers rounded to a hundredth.
  const near = (list) => list.map((p) => p.map((n) => Math.round(n * 100) / 100));
  expect(near(offsets()), "one pixel in from each border").toEqual([[1, -1], [1, 1], [1, -1]]);
  addon.eval("UIParent:SetScale(0.6)");
  addon.fire("UI_SCALE_CHANGED");
  addon.advance(0.1);
  expect(near(offsets()), "still one pixel after a UI scale change").toEqual([[1, -1], [1, 1], [1, -1]]);
});

it("options General page sample: the unit frame and the action button are square, as the HUD's slots and frames (H70-o-3)", () => {
  const addon = loggedIn();
  addon.eval('ns.Theme.Settings().corners = "rounded" ns.Theme.Refresh()');
  addon.eval('ns.Options.Show("general")');
  const out = addon.eval(`local T = ns.Theme
    local r for _, w in ipairs(__wfgStub.frames) do if w.unit and w.button and w.unit.health and w.button.glow then r = w end end
    return { T.CornerAt(r.unit, "TOPLEFT"), T.CornerAt(r.button, "TOPLEFT"), T.CornerAt(Vanguard_Bar1Button1, "TOPLEFT") }`);
  expect(out, "with Corners rounded: the sample's unit frame and button have no arc, as a real action button has none").toEqual([0, 0, 0]);
});

it("options tabs: More keeps its wash while its menu is open, and lets it go when the menu closes (H70-o-4)", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("actionbars")');
  // More's wash is a HIGHLIGHT texture, shown by the client only under the mouse unless the button's highlight is
  // locked, as Blizzard's own dropdown keeps a button lit (Interface/AddOns/Blizzard_SharedXML/Mainline/UIDropDownMenu.lua,
  // button:LockHighlight()). The stub draws HIGHLIGHT always, so the lock is recorded.
  addon.eval(`${SHOWN_VIEW_LUA} __more = v.more
    __more.LockHighlight = function() __locked = true end
    __more.UnlockHighlight = function() __locked = false end
    __more:GetScript("OnClick")(__more, "LeftButton")`);
  expect(addon.eval("return { Vanguard_Menu:IsShown(), __locked == true }"), "the menu open, More's highlight locked").toEqual([true, true]);
  addon.eval("Vanguard_Menu:Hide()");
  expect(addon.eval("return __locked"), "the menu closed: let go").toBe(false);
});

it("options Map page: the line saying where your buffs went stays a line, not the drawer switch's tooltip (H70-p-1)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("map")');
  const words = "Your buffs and debuffs are on the Unit frames page.";
  // The Map page's rows as the window uses them: whether one is a line with the words, and any tip holding them.
  const out = addon.eval(`local line, tip = false, false
    for _, p in ipairs(ns.Options.PAGES) do if p.key == "map" then
      for _, r in ipairs(ns.Options.RowsOf(p)) do
        if r[1] == "text" and r[2] == ${JSON.stringify(words)} then line = true end
        if r.tip and r.tip:find(${JSON.stringify(words)}, 1, true) then tip = r[2] end
      end
    end end
    local hits = {} for i, h in ipairs(ns.Options.FindSettings("debuffs are on")) do hits[i] = h.caption end
    return { line, tip, hits }`);
  expect(out, "a line on the page, in no setting's tooltip, and no Map setting found by its words").toEqual([true, false, {}]);
});

it("style guide A7: the options window's insets and gaps sit on the theme's spacing scale (4, 8, 12, 16, 24)", () => {
  const addon = loggedIn();
  // Each named inset or gap the window and its controls lay out by, with its name.
  const values = addon.eval(`local W, T, O = ns.Widgets, ns.Theme, ns.Options
    return { { "reset arrow width", O.RESET.width }, { "reset arrow inset", -O.RESET.x }, { "rail inset", T.SELECT.railInset }, { "selected pad", T.SELECT.pad },
      { "menu check inset", W.MENU_ITEM.edge }, { "menu text inset", W.MENU_ITEM.text }, { "menu gap", W.MENU_ITEM.gap }, { "menu pad", W.MENU_ITEM.pad },
      { "dropdown arrow inset", W.DROPDOWN_TEXT.edge }, { "dropdown text inset", W.DROPDOWN_TEXT.left }, { "dropdown gap", W.DROPDOWN_TEXT.gap }, { "control column inset", W.COLUMN_INSET } }`);
  const scale = Object.values(addon.eval("return ns.Theme.SPACE"));
  expect(values.filter(([, v]) => !scale.includes(v)), "every one is a step of T.SPACE").toEqual([]);
});

it("options: a row that only matters while a switch is on sits one step in under it, greyed with the reason while it is off (G3)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("cooldowns")');
  const share = rowNamed("Glow when this much is left");
  // The share row's offset from its switch, greyed, enabled, its track enabled and mouse-enabled, and the track's alpha.
  const look = () => addon.eval(`local r, p = ${share}, ${rowNamed("Glow a buff near its end")}
    return { r:GetLeft() - p:GetLeft(), r.greyed == true, r:IsEnabled(), r.track:IsEnabled(), r.track.__mouse == true, r.track:GetAlpha() }`);
  expect(look(), "with the glow off: one step (16) in, greyed, deaf to clicks, its track faded").toEqual([16, true, false, false, false, 0.4]);
  expect(isTok(addon, addon.eval(`return ${share}.label.__textColor`), "disabled"), "its caption in the disabled tier").toBe(true);
  addon.eval(`local r = ${share} r:GetScript("OnEnter")(r)`);
  expect(JSON.stringify(addon.eval("return GameTooltip.__lines")), "its tooltip names the switch that frees it").toContain("Turn on Glow a buff near its end to change this.");
  addon.eval('__click("Glow a buff near its end")');
  expect(look(), "the switch on: the row is free at once, still set in").toEqual([16, false, true, true, true, 1]);
  expect(isTok(addon, addon.eval(`return ${share}.label.__textColor`), "text"), "its caption back in the text tier").toBe(true);
});

it("options: a dependent switch can lead rows of its own, greyed with it while the switch above is off (G3)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("chat") ns.Options.Show("chat")');
  // Whether each history row hanging on its switch is greyed.
  const state = () => addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do if w.parent and w.label and (w.label.__text == "Lines kept per chat window" or w.label.__text == "Keep whispers") then out[#out + 1] = w.greyed end end return out`);
  expect(state().length, "both history rows hang on Keep chat history").toBe(2);
  const before = state();
  addon.eval('ns.Options.Search("Keep chat history") __click("Keep chat history")');
  expect(state(), "a click on the switch flips both").toEqual(before.map((g) => !g));
});

it("options: the header's picker is labelled as the profile, in small muted capitals before its box, the search box ending before the word (H4)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  const head = addon.eval(`local f = Vanguard_Options local l = f.profileLabel
    return { l:GetText(), l:GetRight() <= f.profile:GetLeft(), f.search:GetRight() <= l:GetLeft(), f.profile.text:GetText() }`);
  expect(head, "PROFILE, then the box with the bare name; the search box clear of the word").toEqual(["PROFILE", true, true, "Default"]);
  expect(isTok(addon, addon.eval("return Vanguard_Options.profileLabel.__textColor"), "muted"), "in the muted tier").toBe(true);
});

it("options: a click on a slider's value lets it be typed, Enter taking the nearest step, and a tick marks the default (C1)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const row = rowNamed("Text size");
  const before = addon.eval(`local r = ${row} return { r.get(), r.typed:IsShown(), r.defaultTick ~= nil }`);
  expect(before[1], "no box until the value is clicked").toBe(false);
  expect(before[2], "the default tick is on the track").toBe(true);
  addon.eval(`local r = ${row} r.valueHit:GetScript("OnClick")(r.valueHit)`);
  expect(addon.eval(`local r = ${row} return { r.typed:IsShown(), r.typed:GetText() == r.value:GetText():match("%-?%d+") }`), "the box opens with the number shown").toEqual([true, true]);
  addon.eval(`local r = ${row} r.typed:SetText("117") r.typed:GetScript("OnEnterPressed")(r.typed)`);
  const after = addon.eval(`local r = ${row} return { r.get(), r.typed:IsShown() }`);
  expect(after[1], "the box closes on Enter").toBe(false);
  expect([after[0] !== before[0], addon.eval(`return ${row}.value:GetText()`)], "the value is the step nearest what was typed").toEqual([true, "115%"]);
  addon.eval(`local r = ${row} r.valueHit:GetScript("OnClick")(r.valueHit) r.typed:SetText("lots") r.typed:GetScript("OnEnterPressed")(r.typed)`);
  expect(addon.eval(`return ${row}.get()`), "text with no number changes nothing").toBe(after[0]);
  const tick = addon.eval(`local r = ${row} r.reset:GetScript("OnClick")(r.reset)
    local p = r.defaultTick.__points.CENTER return { p.rel == r.track, math.abs(p.x - r.track:GetWidth() * (r.get() - r.min) / (r.max - r.min)) < 0.01 }`);
  expect(tick, "the tick sits where the reset dot puts the value back").toEqual([true, true]);
});

it("H73-a-2 a slider's typed value reads the client's decimal comma and a leading point, and a unit after the number", () => {
  const addon = loggedIn();
  // A slider from 0 to 3 in tenths (the weights wizard's), its value typed as text on a client with that decimal mark.
  const typedOn = (text, mark, start = 2, format = "nil") => addon.eval(`DECIMAL_SEPERATOR = "${mark}"
    local v = ${start}
    local r = ns.Widgets.Slider(UIParent, "TEST-ONLY", { min = 0, max = 3, step = 0.1, format = ${format} }, function() return v end, function(x) v = x end, 300)
    r.valueHit:GetScript("OnClick")(r.valueHit) r.typed:SetText("${text}") r.typed:GetScript("OnEnterPressed")(r.typed)
    DECIMAL_SEPERATOR = "." return v`);
  expect(typedOn("1,5", ","), "1,5 on a comma client is 1.5").toBeCloseTo(1.5);
  expect(typedOn(".5", "."), ".5 is a half").toBeCloseTo(0.5);
  expect(typedOn("1,5", "."), "1,5 on a point client is no number: nothing changes").toBe(2);
  expect(typedOn("150%", ".", 2, 'function(x) return string.format("%d%%", x * 100) end'), "a unit after the number still reads").toBeCloseTo(1.5);
});

it("H73-a2-2 a slider's default tick stays one screen pixel wide after a UI scale change", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const row = rowNamed("Text size");
  // The default tick's width in screen pixels.
  const widthInPixels = () => addon.eval(`local r = ${row} return r.defaultTick:GetWidth() / ns.Theme.Pixel(r.track)`);
  expect(widthInPixels(), "one pixel at first").toBeCloseTo(1, 3);
  addon.eval("UIParent:SetScale(0.6)");
  addon.fire("UI_SCALE_CHANGED");
  addon.advance(0.1);
  expect(widthInPixels(), "still one pixel after the scale changed").toBeCloseTo(1, 3);
});

it("options: a greyed button says why in its tooltip, to the mouse and the keyboard alike (C2)", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const undo = `(function() for _, w in ipairs(__wfgStub.frames) do if w.text and w.text.__text == "Undo graphics" and ns.Options.RevealRow(w) then return w end end end)()`;
  expect(addon.eval(`return ${undo}:IsEnabled()`), "Undo graphics waits for an Apply").toBe(false);
  addon.eval(`local b = ${undo} b:GetScript("OnEnter")(b)`);
  expect(JSON.stringify(addon.eval("return GameTooltip.__lines")), "its tooltip says what frees it").toContain("Nothing to undo: Apply graphics first.");
  expect(addon.eval(`local b = ${undo} return ns.Options.WhyGreyed(b) == nil and "free" or "greyed"`), "the reason is there while it is greyed").toBe("greyed");
  addon.eval('ns.Options.Show("town")');
  expect(addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.source and w.source.why and type(w.source.why) == "function" then return w.source.why() end end`), "a button whose module is off names the module and the Modules page").toMatch(/^Turn on .+ on the Modules page to use this\.$/);
});

it("H73-o-2 a greyed choice row's dropdown is faded and deaf, and a greyed slider's value text fades; both free again with the switch", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Settings("UnitFrames").healthText = false ns.Options.Show("unitframes")');
  const row = rowNamed("Health as");
  // The row's enabled flag, its dropdown's enabled and mouse flags and alpha, and how many parts RowParts lists.
  const look = () => addon.eval(`local r = ${row} return { r:IsEnabled(), r.dropdown:IsEnabled(), r.dropdown.__mouse == true, r.dropdown:GetAlpha(), #ns.Options.RowParts(r) }`);
  expect(look(), "greyed: the dropdown is disabled, mouse off, faded").toEqual([false, false, false, 0.4, 1]);
  addon.eval('__click("Show health numbers")');
  expect(look(), "the switch on: free again").toEqual([true, true, true, 1, 1]);
  addon.eval('ns.Options.Show("cooldowns")');
  const share = rowNamed("Glow when this much is left");
  expect(addon.eval(`local r = ${share} return r.value:GetAlpha()`), "a greyed slider's value text fades").toBe(0.4);
});

it("H73-p-2 H73-p-R1 H73-o-R1 every greyed button says why: List latest turn-ins (switch off, module off, free), Report the meter, Reset this page", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB.profiles.Default = { modules = { Meter = false } }" });
  // The button's enabled flag and the reason the window gives for its grey (nil while it is free).
  const state = (name) => addon.eval(`local r for _, w in ipairs(__wfgStub.frames) do local fs = w.label or w.text
    if w.IsEnabled and type(fs) == "table" and fs.__text == "${name}" and ns.Options.RevealRow(w) then r = w end end return { r:IsEnabled(), ns.Options.WhyGreyed(r) or false }`);
  addon.eval('ns.Settings("QuestHistory").track = false ns.Options.Show("quests")');
  expect(state("List latest turn-ins"), "switch off: names the switch").toEqual([false, "Turn on Remember who finished each quest to use this."]);
  addon.eval('ns.Settings("QuestHistory").track = true ns.SetModuleEnabled("QuestHistory", false) ns.Options.Show("quests") ns.Options.Show("quests")');
  expect(state("List latest turn-ins")[1], "switch on, module off: names the module").toContain("on the Modules page");
  addon.eval('ns.SetModuleEnabled("QuestHistory", true) ns.Options.Show("quests") ns.Options.Show("quests")');
  expect(state("List latest turn-ins")[0], "both on: free").toBe(true);
  addon.eval('ns.Options.Show("tools")');
  expect(state("Report the meter's top lines")[1], "Meter module off: names the module").toContain("on the Modules page");
  expect(state("Reset this page"), "nothing changed: says so").toEqual([false, "Nothing to reset: no setting on this page is changed."]);
});

it("H73-o-1 a greyed row's reason shows to the mouse (a disabled button gets no OnEnter unless motion scripts are on) and to Tab", () => {
  // Interface/AddOns/Blizzard_SharedXML/Mainline/UIDropDownMenu.lua: "a disabled button doesn't receive any events";
  // Interface/AddOns/Blizzard_SharedXML/SharedTooltipTemplates.xml: motionScriptsWhileDisabled="true" is what lets one through.
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("cooldowns")');
  const share = rowNamed("Glow when this much is left");
  addon.eval(`__wfgStub.hover(${share})`);
  expect(JSON.stringify(addon.eval("return GameTooltip.__lines")), "pointing at the greyed row says what frees it").toContain("Turn on Glow a buff near its end to change this.");
  addon.eval("__wfgStub.hover(nil)");
  const plain = addon.eval('local b = CreateFrame("Button") local ran = false b:SetScript("OnEnter", function() ran = true end) b:Disable() __wfgStub.hover(b) local off = ran b:SetMotionScriptsWhileDisabled(true) __wfgStub.hover(nil) __wfgStub.hover(b) return { off, ran, b:GetMotionScriptsWhileDisabled() }');
  expect(plain, "the harness: a disabled button's OnEnter runs only once motion scripts are on").toEqual([false, true, true]);
  const reached = addon.eval(`local f, seen = Vanguard_Options, {}
    for n = 1, 60 do f.__scripts.OnKeyDown(f, "TAB") if f.focusRow then seen[f.focusRow.caption or "?"] = f.focusRow:IsEnabled() end end
    return seen`);
  expect(Object.keys(reached), "Tab reaches a greyed row that has a reason").toContain("Glow when this much is left");
  expect(reached["Glow when this much is left"], "and it is still greyed").toBe(false);
});

it("H73-o-1 a greyed switch the mouse reaches (motion scripts on) does not light its knob", () => {
  const addon = loggedIn();
  addon.eval(`local on = false
    __sw = ns.Widgets.Check(UIParent, "A caption", function() return on end, function(v) on = v end, 300)`);
  // The knob's colour, as a string.
  const knob = () => addon.eval("return table.concat({ tostring(__sw.knob.__vertexColor and __sw.knob.__vertexColor[1]), tostring(__sw.knob.__vertexColor and __sw.knob.__vertexColor[2]) }, ',')");
  const rest = knob();
  addon.eval("__sw:SetEnabled(false) __sw:SetMotionScriptsWhileDisabled(true) __wfgStub.hover(__sw)");
  expect([addon.eval("return __sw.hot == true"), knob()], "hot, yet greyed: still the resting knob").toEqual([true, rest]);
  addon.eval("__wfgStub.hover(nil) __sw:SetEnabled(true) __wfgStub.hover(__sw)");
  expect(knob(), "enabled and hot: the knob lights").not.toBe(rest);
});

it("H73-o-3 the Modules page's Show choice comes first in the Tab order, before the module switches", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  const first = addon.eval(`local f = Vanguard_Options f.__scripts.OnKeyDown(f, "TAB") return f.focusRow and f.focusRow.caption`);
  expect(first, "the first row Tab reaches is the Show choice at the top of the page").toBe("Show");
});

it("H73-o2-1 the footer notice keeps clear of the Reset this page button after Text size widens it", () => {
  const addon = fitOptions();
  addon.eval(CLICK_LUA);
  addon.slash("");
  addon.eval('ns.Options.Show("general") ns.Options.NeedReload()');
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.track and w.value and w:IsVisible() and w.source and w.source.english == "Text size" then w.set(1.3) w:Refresh() end end`);
  // The notice's right edge and the footer button's left edge (the button is the one that grew), and whether the notice shows.
  const edges = addon.eval(`local b for _, w in ipairs(__wfgStub.frames) do if w.line and w.source and w.source.isReset and w:IsVisible() then b = w end end
    return { Vanguard_Options.notice:IsShown(), b:GetLeft() - Vanguard_Options.notice:GetRight() }`);
  expect(edges[0], "the notice shows").toBe(true);
  expect(edges[1], "it ends a column or more left of the button, which grew").toBeGreaterThanOrEqual(addon.eval("return ns.Theme.SPACE.col") - 0.5);
});

it("H73-o2-3 a module switch clicked in a fight moves the card's count at once", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("modules")');
  // The Meter module row's switch, as Lua, and the count text of its card.
  const meter = `(function() for _, w in ipairs(__wfgStub.frames) do
    if w.source and w.source[1] == "module" and w.source[7] == "Meter" and w:IsVisible() then return w end end end)()`;
  // The count text of the card holding the Meter switch.
  const count = () => addon.eval(`return ${meter}.card.header.count:GetText()`);
  const before = count();
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, true);
  addon.eval(`local w = ${meter} w:GetScript("OnClick")(w, "LeftButton")`);
  expect(count(), "the count follows the switch inside the fight").not.toBe(before);
});
