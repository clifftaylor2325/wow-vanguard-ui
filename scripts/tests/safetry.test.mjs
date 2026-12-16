// safetry: Safe try (Core/SafeTry.lua, Core/SafeTryPanel.lua), Vanguard's real Lua in the TEST-ONLY headless client
// (scripts/lib/lua-harness.mjs): a pasted string or a preset lists what it would change before anything does; Try puts
// the ticked lines in for ten minutes with Keep and Put back, the old values come back when the time is up (after a
// fight, and after a reload too), and Import all is the import as before.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// The TEST-ONLY client has no clock: this one starts at a fixed time and moves with later().
const CLOCK = "__now = 1000000 time = function() return __now end";

// A logged-in client with a clock and the click helper, its raid frames set to known values.
const ready = () => {
  const addon = loggedIn(`${CLICK_LUA} ${CLOCK}`);
  addon.eval("local r = ns.Settings('RaidFrames') r.sortByRole = false r.showPower = false r.width = 120");
  return addon;
};

// Moves the clock on by s seconds and lets the count tick.
const later = (addon, s) => {
  addon.eval(`__now = __now + ${s}`);
  addon.advance(1.5);
};

// The panel's shown lines as { text, on } each.
const lines = (addon) => Object.values(addon.eval(`local out = {}
  for i, r in ipairs(Vanguard_SafeTryDialog.rows) do if r:IsShown() then out[i] = { r.label:GetText(), r.get() } end end
  return out`));

// Opens Safe try on the Healer preset.
const healer = (addon) => addon.slash("preset healer");

it("safe try: a preset lists what it would change in the profile in use, each line ticked, and nothing changes yet", () => {
  const addon = ready();
  healer(addon);
  expect(addon.eval("return { Vanguard_SafeTryDialog:IsShown(), Vanguard_SafeTryDialog.title:GetText() }"), "the panel, named for the preset").toEqual([true, "Safe try: Healer"]);
  const shown = lines(addon);
  expect(shown.some((l) => l[0] === "Raid frames · Sort by role (tanks, healers, damage): off → on" && l[1] === true), "a changed setting, ticked, in words").toBe(true);
  expect(shown.some((l) => /Show player/.test(l[0])), "a setting already at the preset's value is left out").toBe(false);
  expect(addon.eval("return ns.Profile().RaidFrames.sortByRole"), "nothing changed yet").toBe(false);
});

it("safe try: Try puts only the ticked lines in, backs the profile up, and offers the reload", () => {
  const addon = ready();
  healer(addon);
  addon.eval(`for i, r in ipairs(Vanguard_SafeTryDialog.rows) do if r.label:GetText():find("Power bar") then r:GetScript("OnClick")(r) end end`);
  addon.eval('__click("Try for 10 min")');
  expect(addon.eval("local r = ns.Profile().RaidFrames return { r.sortByRole, r.showPower, r.width }"), "the ticked line is in, the unticked one and the rest stay").toEqual([true, false, 120]);
  expect(addon.eval("return { Vanguard_SafeTryDialog:IsShown(), Vanguard_SafeTry:IsShown(), VanguardDB.profiles['Default backup'] ~= nil }"), "the panel goes, the bar shows, a backup is made").toEqual([false, true, true]);
  expect(addon.eval("return Vanguard_SafeTry.text:GetText()"), "the bar counts down").toMatch(/^Trying \d+ settings from Healer · 10:00 left$/);
  expect(addon.eval("return Vanguard_Reload:IsShown()"), "the reload is offered").toBe(true);
});

it("safe try: when the time is up the old values come back by themselves, after a fight", () => {
  const addon = ready();
  healer(addon);
  addon.eval('__click("Try for 10 min")');
  later(addon, 300);
  expect(addon.eval("return Vanguard_SafeTry.text:GetText()"), "five minutes left").toMatch(/· 5:0\d left$/);
  setCombat(addon, true);
  later(addon, 400);
  expect(addon.eval("return ns.Profile().RaidFrames.sortByRole"), "nothing goes back in a fight").toBe(true);
  setCombat(addon, false);
  expect(addon.eval("return { ns.Profile().RaidFrames.sortByRole, VanguardDB.safeTry == nil, Vanguard_SafeTry:IsShown() }"), "after it, the old value, the try over, the bar gone").toEqual([false, true, false]);
  expect(addon.eval("return Vanguard_Reload.title:GetText()"), "it says so").toMatch(/Safe try is over: put back \d+ settings\./);
  expect(addon.eval("local list = VanguardCharDB.notices.list local n = list[#list] return { n.title, n.text, n.link }"), "and it is on this session's notice list, linked to Profiles").toEqual(["Safe try", expect.stringMatching(/^Safe try is over: put back \d+ settings\.$/), "page:profiles"]);
});

it("safe try: Keep ends the try with the new values, Put back ends it with the old ones", () => {
  const addon = ready();
  healer(addon);
  addon.eval('__click("Try for 10 min")');
  addon.eval("Vanguard_SafeTry.keep:GetScript('OnClick')(Vanguard_SafeTry.keep)");
  expect(addon.eval("return { ns.Profile().RaidFrames.sortByRole, VanguardDB.safeTry == nil }"), "kept").toEqual([true, true]);
  expect(chatHas(addon, /Kept the \d+ settings you tried\./), "chat says so").toBeTruthy();
  addon.eval("ns.SafeTry.Keep()");
  addon.eval("ns.Settings('RaidFrames').sortByRole = false");
  healer(addon);
  addon.eval('__click("Try for 10 min")');
  addon.eval("Vanguard_SafeTry.back:GetScript('OnClick')(Vanguard_SafeTry.back)");
  expect(addon.eval("return { ns.Profile().RaidFrames.sortByRole, VanguardDB.safeTry == nil }"), "put back").toEqual([false, true]);
  addon.eval("ns.SafeTry.PutBack()");
});

it("safe try: a try kept from before the reload shows its bar again and ends on time; another profile's waits", () => {
  const saved = `VanguardDB.safeTry = { profile = "Default", source = "Healer", ends = 1000300, lines = { { path = { "RaidFrames", "sortByRole" }, old = false } } }
    VanguardDB.profiles.Default = { RaidFrames = { sortByRole = true } }`;
  const addon = loggedIn(`${CLICK_LUA} ${CLOCK}`, { savedVariables: saved });
  expect(addon.eval("return { Vanguard_SafeTry:IsShown(), Vanguard_SafeTry.text:GetText() }"), "the bar, with the time left").toEqual([true, "Trying 1 settings from Healer · 5:00 left"]);
  later(addon, 300);
  expect(addon.eval("return { ns.Profile().RaidFrames.sortByRole, VanguardDB.safeTry == nil }"), "the time is up: put back").toEqual([false, true]);
  const other = loggedIn(`${CLICK_LUA} ${CLOCK}`, { savedVariables: saved.replace('profile = "Default"', 'profile = "TEST-ONLY other"') + " VanguardDB.profiles['TEST-ONLY other'] = { RaidFrames = { sortByRole = true } }" });
  later(other, 600);
  expect(other.eval("return { Vanguard_SafeTry:IsShown(), Vanguard_SafeTry.text:GetText(), VanguardDB.safeTry ~= nil }"), "another profile's try waits, its bar saying where").toEqual([true, "A try of 1 settings waits on profile TEST-ONLY other", true]);
  other.eval("Vanguard_SafeTry.back:GetScript('OnClick')(Vanguard_SafeTry.back)");
  expect(other.eval("return { VanguardDB.profiles['TEST-ONLY other'].RaidFrames.sortByRole, VanguardDB.safeTry == nil, Vanguard_SafeTry:IsShown() }"), "Put back reaches that profile").toEqual([false, true, false]);
  other.eval("VanguardDB.safeTry = { profile = 'TEST-ONLY gone', source = 'Healer', ends = 0, lines = {} } ns.SafeTry.PutBack()");
  expect(other.eval("return VanguardDB.safeTry == nil"), "Put back of a try whose profile is gone just ends it").toBe(true);
  other.eval("VanguardDB.safeTry = { profile = 'TEST-ONLY gone', source = 'Healer', ends = 0, lines = {} }");
  later(other, 1);
  expect(other.eval("return { VanguardDB.safeTry == nil, Vanguard_SafeTry:IsShown() }"), "the count drops it too").toEqual([true, false]);
});

it("safe try: a damaged saved try (no end time, lines that are not a list, a line that is not a table) is dropped at login without an error (H83-S1-3)", () => {
  const damaged = [
    '{ profile = "Default", source = "x", lines = {} }',
    '{ profile = "Default", source = "x", ends = "soon", lines = {} }',
    '{ profile = "Default", source = "x", ends = 1000300, lines = "x" }',
    '{ profile = "Default", source = "x", ends = 1000300, lines = { 7 } }',
    '{ profile = "Default", source = "x", ends = 1000300, lines = { { path = "RaidFrames", old = 1 } } }',
    '{ profile = "Default", source = "x", ends = 1000300, lines = { { setting = 4, old = 1 } } }',
    '{ profile = 3, source = "x", ends = 1000300, lines = {} }',
    '{ profile = "Default", source = 5, ends = 1000300, lines = {} }',
    '"x"',
  ];
  for (const saved of damaged) {
    const addon = loggedIn(`${CLICK_LUA} ${CLOCK}`, { savedVariables: `VanguardDB.safeTry = ${saved}` });
    later(addon, 20);
    expect(addon.eval("return { VanguardDB.safeTry == nil, Vanguard_SafeTry ~= nil and Vanguard_SafeTry:IsShown() }"), saved).toEqual([true, false]);
  }
});

it("safe try: Import all imports the whole string as before; Cancel changes nothing", () => {
  const addon = ready();
  healer(addon);
  addon.eval('__click("Cancel")');
  expect(addon.eval("return { ns.Profile().RaidFrames.sortByRole, VanguardDB.safeTry == nil }"), "Cancel: nothing").toEqual([false, true]);
  healer(addon);
  addon.eval('__click("Import all")');
  expect(addon.eval("local r = ns.Profile().RaidFrames return { r.sortByRole, r.showPower, r.width }"), "every line in, a local value it leaves out kept").toEqual([true, true, 120]);
  expect(chatHas(addon, /as it was before this import is saved as profile/), "chat says where the backup is").toBeTruthy();
});

it("safe try: Import all, Reset or Copy here into the try's profile ends the try, so the time's end puts nothing back over them (H83-S1-2)", () => {
  const rf = "local r = ns.Profile().RaidFrames or {} return { r.sortByRole, r.showPower, VanguardDB.safeTry == nil, Vanguard_SafeTry:IsShown() }";
  const imported = ready();
  healer(imported);
  imported.eval('__click("Try for 10 min")');
  healer(imported);
  imported.eval('__click("Import all")');
  expect(imported.eval(rf), "Import all: in, the try over, its bar gone").toEqual([true, true, true, false]);
  later(imported, 601);
  expect(imported.eval(rf), "the time's end puts nothing back").toEqual([true, true, true, false]);
  const reset = ready();
  healer(reset);
  reset.eval('__click("Try for 10 min")');
  reset.eval("ns.ResetProfile()");
  later(reset, 601);
  expect(reset.eval(rf), "Reset: the defaults stay (no sort by role, the power bar on)").toEqual([false, true, true, false]);
  const copied = ready();
  copied.eval("VanguardDB.profiles['TEST-ONLY other'] = { RaidFrames = { sortByRole = true, showPower = true } }");
  healer(copied);
  copied.eval('__click("Try for 10 min")');
  copied.eval("ns.CopyProfile('TEST-ONLY other')");
  later(copied, 601);
  expect(copied.eval(rf), "Copy here: the copy stays").toEqual([true, true, true, false]);
});

it("safe try: an import, reset or copy into another profile leaves the try running", () => {
  const addon = ready();
  addon.eval("VanguardDB.profiles['TEST-ONLY other'] = {}");
  healer(addon);
  addon.eval('__click("Try for 10 min")');
  addon.eval("ns.CopyProfile('Default', 'TEST-ONLY other')");
  expect(addon.eval("return { VanguardDB.safeTry ~= nil, Vanguard_SafeTry:IsShown() }"), "still under way").toEqual([true, true]);
  later(addon, 601);
  expect(addon.eval("return { ns.Profile().RaidFrames.sortByRole, VanguardDB.safeTry == nil }"), "and put back at its end").toEqual([false, true]);
});

it("safe try: refused while a try runs, in a fight, or with a profile switch waiting; nothing ticked says so", () => {
  const addon = ready();
  healer(addon);
  addon.eval('__click("None") __click("Try for 10 min")');
  expect(addon.eval("return Vanguard_SafeTryDialog.problem:GetText()")).toBe("Switch on at least one line to try.");
  addon.eval('__click("All") __click("Try for 10 min")');
  addon.slash("preset damage");
  addon.eval('__click("Try for 10 min")');
  expect(addon.eval("return Vanguard_SafeTryDialog.problem:GetText()")).toBe("Another try is under way: keep it or put it back first.");
  addon.eval("ns.SafeTry.Keep()");
  addon.eval("ns.LoadingProfileName = function() return 'TEST-ONLY other' end");
  addon.eval('__click("Try for 10 min")');
  expect(addon.eval("return Vanguard_SafeTryDialog.problem:GetText()")).toBe("A profile switch waits for a reload, so only Import all can go in.");
  setCombat(addon, true);
  expect(addon.eval("return { ns.SafeTry.CanTry() }")[1]).toBe("Safe try waits until the fight is over.");
  addon.slash("preset damage");
  expect(chatHas(addon, /Presets can't be applied in a fight/), "a preset in a fight").toBeTruthy();
});

it("safe try: a pasted string opens the panel; one that changes nothing says so; a bad one fails with a reason", () => {
  const addon = ready();
  const text = addon.eval("return ns.ExportProfile({ 'RaidFrames' })");
  addon.slash("import");
  addon.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  expect(addon.eval("return { Vanguard_TextDialog:IsShown(), Vanguard_SafeTryDialog:IsShown(), Vanguard_SafeTryDialog.title:GetText() }"), "the box goes, the panel opens").toEqual([false, true, "Safe try: a pasted string"]);
  expect(addon.eval("return Vanguard_SafeTryDialog.note:GetText()"), "nothing would change").toMatch(/^This changes nothing in profile Default\./);
  addon.eval('__click("Cancel")');
  addon.slash("import");
  addon.eval('Vanguard_TextEdit:SetText("garbage") Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)');
  expect(chatHas(addon, /Import failed: not a Vanguard profile string/), "a bad paste says why").toBeTruthy();
});

it("safe try: lines leave out what the merge would not change, read the profile's own values, and the panel's All and None reach only its lines", () => {
  const addon = ready();
  addon.eval(`ns.Profile().RaidFrames.sortByRole = nil ns.Profile().RaidFrames.TESTmap = { a = 1 }
    __own = 0 local own = ns.OwnValues ns.OwnValues = function(fn, ...) __own = __own + 1 return own(fn, ...) end`);
  const texts = addon.eval(`local out = {}
    for i, l in ipairs(ns.SafeTry.Lines({ hudLayout = 5, TESTstray = "x", RaidFrames = { sortByRole = false, TESTmap = {}, width = 150 } })) do out[i] = l.text end
    return out`);
  expect(texts, "only the width: a false default, a scalar the merge drops and an empty table over a map are left out").toEqual(["Raid frames · Width: 120 → 150"]);
  expect(addon.eval("return __own"), "read without an active override").toBe(1);
  expect(addon.eval("return ns.SafeTry.Lines({ hudLayout = 'TEST-ONLY' })[1].text"), "a top-level value names its part, its words as they are").toBe("hudLayout: none → TEST-ONLY");
  healer(addon);
  addon.eval(`ns.SafeTry.Show({ kind = "partial", lines = ns.SafeTry.Lines({ RaidFrames = { width = 150 } }) }, "TEST-ONLY", false) __click("None")`);
  expect(lines(addon), "one line, switched off, the old rows hidden").toEqual([["Raid frames · Width: 120 → 150", false]]);
  addon.eval('__click("All") ns.OwnValues = nil __click("Try for 10 min")');
  expect(addon.eval("return { ns.Profile().RaidFrames.width, VanguardDB.safeTry.lines[1].old }"), "tried, the old value kept").toEqual([150, 120]);
});
