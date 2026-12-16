// changehistory: the change history (Modules/ChangeHistory.lua), every setting changed in the profile in use with
// Undo, in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { chatHas, loggedIn, SETUP_DONE, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

const CH = 'ns.GetModule("ChangeHistory")';

// The TEST-ONLY client has no clock: this one starts at a fixed time and moves with later().
const CLOCK = "__now = 1000000 time = function() return __now end";

// A logged-in character with the clock.
function character() {
  const addon = loggedIn(CLOCK);
  addon.eval(CLOCK);
  return addon;
}

// Moves the clock on and lets the history look the profile over.
const later = (addon, seconds = 1) => {
  addon.eval(`__now = __now + ${seconds}`);
  addon.advance(Math.max(1.1, Math.min(seconds, 2)));
};

// The options row that sets a table's key (its getter is tagged with them).
const rowSetting = (tbl, key) => `local row
  for _, page in ipairs(ns.Options.NavOrder()) do for _, r in ipairs(ns.Options.RowsOf(page)) do
    local t, k = ns.Options.SettingOf(ns.Options.GetterOf(r) or false)
    if not row and t == "${tbl}" and k == "${key}" then row = r end
  end end`;

// Sets a table's key through its options row, as a player's click or drag does.
const setThrough = (addon, tbl, key, value) => addon.eval(`${rowSetting(tbl, key)} ns.Options.SetterOf(row)(${value})`);

// The profile in use's lines as the list writes them, newest first.
const lines = (addon) => {
  const out = addon.eval(`local out = {} for i, line in ipairs(${CH}.Lines()) do out[i] = ${CH}.LineText(line) end return out`);
  return Array.isArray(out) ? out : [];
};

lifecycleCases("ChangeHistory", (saved = "") => {
  const addon = createAddon({ savedVariables: SETUP_DONE + saved });
  addon.login();
  addon.advance(1);
  return addon;
});

it("change history: a setting changed through its row goes on the list with before and after, newest first", () => {
  const addon = character();
  expect(lines(addon)).toEqual([]);
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  setThrough(addon, "theme", "reduceMotion", "true");
  later(addon, 10);
  const list = lines(addon);
  expect(list).toHaveLength(2);
  expect(list[0]).toMatch(/: off → on$/);
  expect(list[1]).toMatch(/^Party pets and targets.*: off → on$/);
  expect(addon.eval("return type(VanguardDB.changes.Default)"), "kept account-wide, outside the profile").toBe("table");
  expect(addon.eval("return VanguardDB.profiles.Default.changes == nil")).toBe(true);
});

it("change history: a slider moved again within seconds keeps one line, and back where it started the line goes", () => {
  const addon = character();
  const before = addon.eval(`${rowSetting("ActionBars", "spacing")} return ns.Options.GetterOf(row)()`);
  setThrough(addon, "ActionBars", "spacing", before + 2);
  later(addon, 1);
  setThrough(addon, "ActionBars", "spacing", before + 4);
  later(addon, 1);
  expect(lines(addon)).toHaveLength(1);
  expect(lines(addon)[0]).toMatch(new RegExp(`→ ${before + 4}$`));
  setThrough(addon, "ActionBars", "spacing", before);
  later(addon, 1);
  expect(lines(addon)).toEqual([]);
});

it("change history: a choice is named as its row names it, and a module's switch counts too", () => {
  const addon = character();
  const choice = addon.eval(`${rowSetting("theme", "corners")} return { row[3][1][1], row[3][1][2], row[3][2][1], row[3][2][2], ns.Options.GetterOf(row)() }`);
  const [v1, n1, v2, n2, now] = choice;
  setThrough(addon, "theme", "corners", JSON.stringify(now === v1 ? v2 : v1));
  later(addon, 10);
  addon.eval('ns.SetModuleEnabled("WhatsThis", false)');
  later(addon, 10);
  const list = lines(addon);
  expect(list[0]).toBe("What's this?: on → off");
  expect(list[1]).toContain(now === v1 ? `→ ${n2}` : `→ ${n1}`);
  expect(addon.eval(`return { ${CH}.ValueText("x", nil), ${CH}.ValueText("x", 1.5), ${CH}.ValueText("x", "plain") }`)).toEqual(["none", "1.5", "plain"]);
});

it("change history: Undo puts the setting back through its row and the line goes without a new one", () => {
  const addon = character();
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  setThrough(addon, "theme", "reduceMotion", "true");
  later(addon, 10);
  addon.eval(`${CH}.Undo(2)`);
  later(addon, 2);
  expect(addon.eval('return ns.Settings("PartyExtras").show')).toBe(false);
  expect(lines(addon)).toHaveLength(1);
  addon.eval(`${CH}.Undo(5)`);
  expect(lines(addon), "a line that isn't there changes nothing").toHaveLength(1);
});

it("change history: Back to here undoes a line and every one after it, each setting as it was before", () => {
  const addon = character();
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  setThrough(addon, "theme", "reduceMotion", "true");
  later(addon, 10);
  setThrough(addon, "PartyExtras", "show", "false");
  later(addon, 10);
  addon.eval(`${CH}.BackTo(3)`);
  later(addon, 2);
  expect(lines(addon)).toEqual([]);
  expect(addon.eval('return { ns.Settings("PartyExtras").show, ns.Theme.Settings().reduceMotion }')).toEqual([false, false]);
});

it("change history: nothing is looked at in a fight, and Undo waits for it to end", () => {
  const addon = character();
  setCombat(addon, true);
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  expect(lines(addon)).toEqual([]);
  setCombat(addon, false);
  later(addon, 10);
  expect(lines(addon)).toHaveLength(1);
  setCombat(addon, true);
  addon.eval(`${CH}.Undo(1)`);
  expect(chatHas(addon, /Undo waits until the fight is over/)).toBe(true);
  expect(lines(addon)).toHaveLength(1);
});

it("change history: each profile keeps its own list, and another profile starts without new lines", () => {
  const addon = character();
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  addon.eval('VanguardDB.profiles.Other = { PartyExtras = { show = true } } VanguardCharDB.profile = "Other"');
  later(addon, 10);
  expect(lines(addon), "the switch itself is no change").toEqual([]);
  addon.eval('VanguardCharDB.profile = "Default"');
  later(addon, 10);
  expect(lines(addon)).toHaveLength(1);
});

it("change history: the oldest lines go past the most a profile keeps; a line whose setting is gone only leaves", () => {
  const addon = character();
  addon.eval(`${CH}.MAX = 2 for i = 1, 3 do ${CH}.Note("Gone\\0key" .. i, 1, 2) __now = __now + 60 end`);
  const list = lines(addon);
  expect(list).toHaveLength(2);
  expect(list[0]).toBe("Gone: key3: 1 → 2");
  addon.eval(`${CH}.Undo(1)`);
  expect(lines(addon)).toEqual(["Gone: key2: 1 → 2"]);
});

it("change history: when a line was made, in words", () => {
  const addon = character();
  // A line made s seconds ago, in words.
  const ago = (s) => addon.eval(`return ${CH}.Ago(__now - ${s})`);
  expect([ago(5), ago(120), ago(7200), ago(200000)]).toEqual(["just now", "2 min ago", "2 h ago", "2 days ago"]);
  expect(addon.eval("time = nil return " + CH + ".Now()"), "no clock reads as 0").toBe(0);
});

it("change history: /vg changes lists the lines, numbered, and undoes the newest or line n", () => {
  const addon = character();
  addon.slash("changes");
  expect(chatHas(addon, /No changes in this profile yet/)).toBe(true);
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  setThrough(addon, "theme", "reduceMotion", "true");
  later(addon, 10);
  addon.slash("changes");
  expect(chatHas(addon, /2\. Party pets and targets.*: off → on · just now/)).toBe(true);
  addon.slash("changes undo 2");
  expect(addon.eval('return ns.Settings("PartyExtras").show')).toBe(false);
  addon.slash("changes undo");
  expect(lines(addon)).toEqual([]);
});

it("change history: the Profiles page's Recent changes card shows the lines with Undo, or why it is empty", () => {
  const addon = character();
  // The card's rows: a change line by its number, anything else by its words.
  const card = () => addon.eval(`local out = {} for _, row in ipairs(ns.Options.ChangeRows()) do
      out[#out + 1] = row[1] == "change" and ("change " .. row[2]) or tostring(row[2]) end return out`);
  expect(card()).toContain("No changes in this profile yet.");
  addon.eval('ns.Options.Show("profiles")');
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  expect(card()).toContain("change 1");
  const shown = addon.frames('w.__kind == "FontString" and w:IsVisible() and (w:GetText() or ""):find("^Party pets and targets.*: off → on$")');
  expect(shown.length, "the page was built again with the line").toBe(1);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do
      if w.__kind == "FontString" and w:IsVisible() and w:GetText() == ns.L["Undo"] and w:GetParent().__kind == "Button" then __wfgStub.click(w:GetParent()) break end
    end`);
  later(addon, 2);
  expect(addon.eval('return ns.Settings("PartyExtras").show'), "Undo on the card put it back").toBe(false);
  addon.eval('ns.SetModuleEnabled("ChangeHistory", false)');
  addon.advance(1);
  expect(card().join(" ")).toMatch(/Modules page/);
});

it("change history: a situation's override going on or off is the situation's doing, not a line", () => {
  const addon = character();
  later(addon, 2);
  // TEST-ONLY: the raid's override is on, held there (the real one follows the group you are in).
  addon.eval('local SI = ns.GetModule("Situations") SI.Apply = function() end SI.applied = "raid"');
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 2);
  expect(lines(addon), "the override and its writes start a fresh look").toEqual([]);
  addon.eval('ns.GetModule("Situations").applied = nil');
  setThrough(addon, "PartyExtras", "show", "false");
  later(addon, 2);
  expect(lines(addon), "taking it off too").toEqual([]);
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 2);
  expect(lines(addon), "then your own change is a line").toHaveLength(1);
});

it("change history: what an undone row's setter changed beside it is no new line, and an unread old value only goes", () => {
  const addon = character();
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  // TEST-ONLY: turning the setting off also switches Reduce motion on, as a setter with a side effect would.
  addon.eval(`local s = ns.Settings("PartyExtras") local was = s.show s.show = nil
    setmetatable(s, { __index = function(t, k) if k == "show" then return rawget(t, "_show") end end,
      __newindex = function(t, k, v) if k ~= "show" then return rawset(t, k, v) end rawset(t, "_show", v) if v == false then ns.Settings("theme").reduceMotion = true end end })
    s.show = was`);
  addon.eval(`${CH}.Undo(1)`);
  later(addon, 2);
  expect(addon.eval('return { ns.Settings("PartyExtras").show, ns.Settings("theme").reduceMotion }'), "both changed").toEqual([false, true]);
  expect(lines(addon), "no line for Reduce motion").toEqual([]);
  setThrough(addon, "theme", "reduceMotion", "false");
  later(addon, 10);
  addon.eval(`${CH}.Lines()[1].old = nil ${CH}.Undo(1)`);
  expect([lines(addon), addon.eval('return ns.Settings("theme").reduceMotion')], "the line goes, nothing written").toEqual([[], false]);
});

it("change history: /vg changes says the module is off, and an undo it can't read lists instead", () => {
  const addon = character();
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 10);
  addon.clearChat();
  addon.slash("changes undo last");
  expect(addon.eval('return ns.Settings("PartyExtras").show'), "nothing undone").toBe(true);
  expect(chatHas(addon, /1\. Party pets and targets/), "the list instead").toBe(true);
  addon.eval('ns.SetModuleEnabled("ChangeHistory", false)');
  addon.advance(0.1);
  addon.slash("changes undo");
  expect(chatHas(addon, /Change history is off/)).toBe(true);
  expect(addon.eval('return ns.Settings("PartyExtras").show'), "still nothing undone").toBe(true);
});

it("change history: a page whose rows fail to build here is left out, quietly, and the rest are still followed", () => {
  const addon = character();
  // TEST-ONLY: a page whose builder reads something the client can't say at this moment.
  addon.eval('table.insert(ns.Options.PAGES, { key = "testonly", title = "TEST-ONLY", order = 999, rows = function() error("TEST-ONLY no answer") end })');
  addon.eval('ns.SetModuleEnabled("ChangeHistory", false)');
  addon.advance(0.1);
  addon.eval('ns.SetModuleEnabled("ChangeHistory", true)');
  later(addon, 2);
  addon.eval("table.remove(ns.Options.PAGES)");
  setThrough(addon, "PartyExtras", "show", "true");
  later(addon, 2);
  expect([lines(addon).length, addon.eval("return #ns.errors")]).toEqual([1, 0]);
});

it("change history: a deleted profile's lines go with it, so a new profile of that name starts with none (H83-S1-4)", () => {
  const addon = loggedIn(CLOCK, { savedVariables: "VanguardDB.profiles.Raid = { RaidFrames = { width = 100 } }\nVanguardCharDB.profile = 'Raid'\n" });
  addon.eval(CLOCK);
  later(addon, 2);
  setThrough(addon, "RaidFrames", "width", 150);
  later(addon, 2);
  expect(lines(addon), "the change is listed").toHaveLength(1);
  addon.eval("VanguardCharDB.profile = 'Default' ns.ProfileChanged()");
  later(addon, 2);
  expect(addon.eval("return { ns.DeleteProfile('Raid'), VanguardDB.changes.Raid == nil }"), "deleted, its lines gone").toEqual([true, true]);
  addon.eval("ns.NewProfile('Raid') VanguardCharDB.profile = 'Raid' ns.ProfileChanged()");
  later(addon, 2);
  expect(lines(addon), "the new profile has no history").toEqual([]);
});
