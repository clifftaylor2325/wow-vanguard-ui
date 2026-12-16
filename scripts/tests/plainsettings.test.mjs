// plainsettings: Settings you can say (Core/PlainSettings.lua, Core/PlainExport.lua), Vanguard's real Lua in the
// TEST-ONLY headless client (scripts/lib/lua-harness.mjs): every setting the options window has as a plain line
// ("Raid frames > Width = 120"), copied with what each takes, pasted back into the import box, read with nothing
// guessed, and put in through Safe try (Core/SafeTry.lua) by each row's own setter; and your character as text.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// The TEST-ONLY client has no clock: this one starts at a fixed time.
const CLOCK = "__now = 1000000 time = function() return __now end";

// A logged-in client with the click helper and a clock, its raid frames at a known width.
const ready = (saved = "") => {
  const addon = loggedIn(`${CLICK_LUA} ${CLOCK}`, { savedVariables: saved });
  addon.eval("ns.Settings('RaidFrames').width = 100");
  return addon;
};

// Pastes text into /vg import's box and presses Import.
const paste = (addon, text) => {
  addon.slash("import");
  addon.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
};

// Reads lines without opening anything: { said, understood = { "name = value" }, refused }.
const read = (addon, text) => addon.eval(`local r = ns.PlainSettings.Read(${JSON.stringify(text)})
  local out = { said = r.said, understood = {}, refused = r.refused }
  for i, u in ipairs(r.understood) do out.understood[i] = u.setting.name .. " = " .. tostring(u.value) end
  return out`);

// Safe try's shown switch lines and refused lines, and its note.
const panel = (addon) => addon.eval(`local p, out = Vanguard_SafeTryDialog, { lines = {}, refused = {} }
  for _, r in ipairs(p.rows) do if r:IsShown() then table.insert(out.lines, r.label:GetText()) end end
  for _, fs in ipairs(p.refused) do if fs:IsShown() then table.insert(out.refused, fs:GetText()) end end
  out.note, out.title, out.shown = p.note:GetText(), p.title:GetText(), p:IsShown()
  return out`);

it("settings you can say: Copy settings as text writes every setting as a line with what it takes, and reads back whole", () => {
  const addon = ready();
  addon.eval('ns.Options.Show("profiles")');
  expect(addon.eval('return __click("Copy settings as text")'), "the Share card's button").toBe(true);
  const text = addon.eval("return Vanguard_TextEdit:GetText()");
  expect(addon.eval("return Vanguard_TextDialog.title:GetText()")).toBe("Your settings as text  Ctrl+C to copy");
  const lines = text.split("\n");
  expect(lines[0]).toMatch(/^# Vanguard settings as plain lines: profile Default, Vanguard /);
  expect(lines, "a slider: its value, range and steps").toContain("Raid frames > Width = 100  # 72 to 120, in steps of 2");
  expect(lines, "a percent slider").toContain("General > Look > Text size = 100%  # 70% to 130%, in steps of 5%");
  expect(lines, "a switch, under its card").toContain("General > Look > Window ornaments = off  # on or off");
  expect(lines.some((l) => /^General > Look > Corners = Rounded {2}# one of: Rounded; Square$/.test(l)), "a choice, its names apart").toBe(true);
  expect(lines, "a module's own switch").toContain("Modules > Path = on  # on or off");
  expect(lines.filter((l) => !l.startsWith("#")).every((l) => / = .+ {2}# /.test(l)), "every other line is a setting").toBe(true);
  const back = read(addon, text);
  expect([Object.keys(back.refused).length, back.understood.length], "every line reads back, none refused").toEqual([0, back.said]);
  expect(addon.eval(`return #ns.PlainSettings.Changes(ns.PlainSettings.Read(${JSON.stringify(text)}).understood)`), "and changes nothing").toBe(0);
});

it("settings you can say: a line is read by its name in any case and form, and refused with why when it can't be", () => {
  const addon = ready();
  const r = read(addon, [
    "# a note",
    "",
    "raid frames: width = 120",
    "- Raid frames › Height = 40",
    "1. `General > Look > Text size = 110%`  # bigger",
    "General > Look > Corners = square",
    "General > Look > Window ornaments = yes",
    "modules > path = off",
    "Raid frames > Width = 121",
    "Raid frames > Width = 200",
    "raid frames: glow = purple",
    "width = 100",
    "General > Look > Corners = wavy",
    "General > Look > Window ornaments = maybe",
    "Raid frames > Width = wide",
    "General > Look > Text size = 112%",
    "just words",
  ].join("\n"));
  expect(r.said, "notes and empty lines are not counted").toBe(15);
  expect(r.understood).toEqual([
    "Raid frames > Width = 120",
    "Raid frames > Height = 40",
    "General > Look > Text size = 1.1",
    "General > Look > Corners = square",
    "General > Look > Window ornaments = true",
    "Modules > Path = false",
  ]);
  expect(r.refused).toEqual([
    "\"Raid frames > Width = 121\" takes 72 to 120, in steps of 2. Nothing was guessed.",
    "\"Raid frames > Width = 200\" takes 72 to 120, in steps of 2. Nothing was guessed.",
    "\"raid frames: glow = purple\" is not a setting. Nothing was guessed.",
    "\"width = 100\" fits 2 settings: add its page and card. Nothing was guessed.",
    "\"General > Look > Corners = wavy\" takes one of: Rounded; Square. Nothing was guessed.",
    "\"General > Look > Window ornaments = maybe\" takes on or off. Nothing was guessed.",
    "\"Raid frames > Width = wide\" takes a number, 72 to 120, in steps of 2. Nothing was guessed.",
    "\"General > Look > Text size = 112%\" takes 70% to 130%, in steps of 5%. Nothing was guessed.",
    "\"just words\" is not name = value. Nothing was guessed.",
  ]);
});

it("settings you can say: the import box opens Safe try on pasted lines, refused ones listed, and nothing changes yet", () => {
  const addon = ready();
  paste(addon, "Raid frames > Width = 120\nRaid frames > Width = 110\nRaid frames > Height = 48\nraid frames: glow = purple");
  const p = panel(addon);
  expect([p.shown, p.title], "Safe try, named for the lines").toEqual([true, "Safe try: lines you pasted"]);
  expect(p.lines, "the later line for a setting wins; one already at its value is left out").toEqual(["Raid frames > Width: 100 → 110"]);
  expect(p.refused).toEqual(["\"raid frames: glow = purple\" is not a setting. Nothing was guessed."]);
  expect(p.note).toBe("4 lines read: 3 understood, 1 refused. 1 would change profile Default: tick what you want, then try it.");
  expect(addon.eval("return { ns.Settings('RaidFrames').width, Vanguard_TextDialog:IsShown() }"), "nothing changed, the box is gone").toEqual([100, false]);
  paste(addon, "Raid frames > Width = 100");
  expect(Object.keys(panel(addon).refused).length, "a second paste hides the refused lines of the first").toBe(0);
});

it("settings you can say: Try puts the lines in through their setters for ten minutes; Put back and the time's end take them out", () => {
  const addon = ready();
  paste(addon, "Raid frames > Width = 120\nModules > Path = off");
  addon.eval('__click("Try for 10 min")');
  expect(addon.eval("return { ns.Settings('RaidFrames').width, ns.ModuleEnabled('Path'), Vanguard_SafeTry:IsShown() }"), "in, the bar up").toEqual([120, false, true]);
  expect(addon.eval("local t = VanguardDB.safeTry return { t.source, t.lines[1].setting, t.lines[1].old, t.lines[2].setting, t.lines[2].old }"), "the try keeps each by name").toEqual(["lines you pasted", "Raid frames > Width", 100, "Modules > Path", true]);
  addon.eval("Vanguard_SafeTry.back:GetScript('OnClick')(Vanguard_SafeTry.back)");
  expect(addon.eval("return { ns.Settings('RaidFrames').width, ns.ModuleEnabled('Path'), VanguardDB.safeTry == nil }"), "Put back through the setters").toEqual([100, true, true]);
  const saved = `VanguardDB.safeTry = { profile = "Default", source = "lines you pasted", ends = 1000300, lines = { { setting = "Raid frames > Width", old = 100 }, { setting = "TEST-ONLY gone", old = 1 } } }
    VanguardDB.profiles.Default = { RaidFrames = { width = 120 } }`;
  const later = loggedIn(`${CLICK_LUA} ${CLOCK}`, { savedVariables: saved });
  later.eval("__now = __now + 300");
  later.advance(1.5);
  expect(later.eval("return { ns.Settings('RaidFrames').width, VanguardDB.safeTry == nil }"), "after a reload the time's end puts it back too; a setting gone is passed over").toEqual([100, true]);
});

it("settings you can say: a try reads the old values when it starts, and a value that can't be read is passed over", () => {
  const addon = ready();
  paste(addon, "Raid frames > Width = 120");
  addon.eval("ns.Settings('RaidFrames').width = 104");
  addon.eval('__click("Try for 10 min")');
  expect(addon.eval("return VanguardDB.safeTry.lines[1].old"), "the width when Try was pressed, not when the panel opened").toBe(104);
  addon.eval("ns.PlainSettings.Apply({ { setting = 'Raid frames > Width' } }, 'old')");
  expect(addon.eval("return ns.Settings('RaidFrames').width"), "no value, nothing put in").toBe(120);
});

it("settings you can say: under a Situations override the copy and a try's Put back keep the profile's own values", () => {
  const raidOverride = `VanguardDB = { version = 2, setupDone = true, profiles = { Default = { Situations = { overrides = { raid = { settings = { InfoStrip = { dps = true } } } } } } } }`;
  const addon = loggedIn(`${CLICK_LUA} ${CLOCK}`, { savedVariables: raidOverride });
  addon.advance(0.5);
  addon.world.setUnit("raid1", { name: "TEST-ONLY Ally" });
  addon.advance(0.5);
  expect(addon.eval("return ns.GetModule('InfoStrip').settings.dps"), "the raid's override shows").toBe(true);
  const line = addon.eval("return ns.PlainExport.SettingsText()").split("\n").find((l) => / > Your DPS in the last fight = /.test(l));
  expect(line, "the copy has the profile's own value").toMatch(/ = off {2}# on or off$/);
  paste(addon, line.replace(/ {2}#.*$/, ""));
  addon.eval('__click("Try for 10 min")');
  expect(addon.eval("return VanguardDB.safeTry.lines[1].old"), "the try keeps the profile's own value").toBe(false);
  addon.eval("Vanguard_SafeTry.back:GetScript('OnClick')(Vanguard_SafeTry.back)");
  addon.world.removeUnit("raid1");
  addon.advance(0.5);
  expect(addon.eval("return ns.GetModule('InfoStrip').settings.dps"), "out of the raid, the override never reached the profile").toBe(false);
  addon.eval("ns.OwnValues = nil");
  expect(addon.eval("return ns.PlainExport.SettingsText()"), "without Situations the copy reads the settings as they are").toMatch(/Your DPS in the last fight = off/);
});

it("settings you can say: a try of said settings on another profile waits to be put back until that profile is in use", () => {
  const saved = `VanguardDB.safeTry = { profile = "TEST-ONLY other", source = "lines you pasted", ends = 0, lines = { { setting = "Raid frames > Width", old = 100 } } }
    VanguardDB.profiles["TEST-ONLY other"] = { RaidFrames = { width = 120 } }`;
  const addon = loggedIn(`${CLICK_LUA} ${CLOCK}`, { savedVariables: saved });
  addon.eval("Vanguard_SafeTry.back:GetScript('OnClick')(Vanguard_SafeTry.back)");
  expect(addon.eval("return { VanguardDB.safeTry ~= nil, VanguardDB.profiles['TEST-ONLY other'].RaidFrames.width }"), "kept, the other profile untouched").toEqual([true, 120]);
  expect(chatHas(addon, /Use profile TEST-ONLY other again to put back what you tried\./), "chat says why").toBe(true);
});

it("settings you can say: Import all of pasted lines during a try of the same profile ends the try (H83-S1-2)", () => {
  const addon = ready();
  paste(addon, "Raid frames > Width = 120");
  addon.eval('__click("Try for 10 min")');
  paste(addon, "Raid frames > Width = 110");
  addon.eval('__click("Import all")');
  addon.eval("__now = __now + 601");
  addon.advance(1.5);
  expect(addon.eval("return { ns.Settings('RaidFrames').width, VanguardDB.safeTry == nil, Vanguard_SafeTry:IsShown() }"), "the import stays, the try is over").toEqual([110, true, false]);
});

it("settings you can say: Import all puts every line in after a backup and offers the reload; it waits for a fight and refuses a waiting switch", () => {
  const addon = ready();
  paste(addon, "Raid frames > Width = 120");
  setCombat(addon, true);
  addon.eval('__click("Import all")');
  expect(addon.eval("return ns.Settings('RaidFrames').width"), "nothing in a fight").toBe(100);
  setCombat(addon, false);
  expect(addon.eval("return { ns.Settings('RaidFrames').width, VanguardDB.profiles['Default backup'] ~= nil, Vanguard_Reload:IsShown() }"), "after it: in, backed up, reload offered").toEqual([120, true, true]);
  expect(addon.eval("return Vanguard_Reload.title:GetText()")).toMatch(/^Put 1 settings into profile Default\. Some show only after a reload\./);
  paste(addon, "Raid frames > Width = 110");
  addon.eval("ns.LoadingProfileName = function() return 'TEST-ONLY other' end");
  addon.eval('__click("Import all")');
  expect(addon.eval("return ns.Settings('RaidFrames').width"), "refused with a switch waiting").toBe(120);
  expect(chatHas(addon, /A profile switch waits for a reload: paste the lines again after it\./)).toBe(true);
});

it("settings you can say: a locked slider, a choice list a function gives and a row whose getter fails are read as the window reads them", () => {
  const addon = ready();
  addon.eval(`local O = ns.Options
    O.AddPage({ key = "testonly", title = "TEST-ONLY page", order = 200, rows = function() return {
      { "header", "TEST-ONLY page" },
      { "slider", "Locked", { min = 0, max = 10, step = 1, locked = function() return "TEST-ONLY why" end }, function() return 1 end, function() end, 1 },
      { "slider", "Free", { min = 0, max = 1 }, function() return 0.5 end, function(v) __free = v end, 0.5 },
      { "cycle", "Picked", function() return { { "a", "Alpha" }, { 7, 7 } } end, function() return 7 end, function(v) __picked = v end, "a" },
      { "cycle", "Odd", false, function() return "x" end, function() end, "x" },
      { "check", "Broken", function() error("TEST-ONLY broken getter") end, function() end, true },
      { "check", "No default", function() return true end, function() end },
    } end })
    O.AddPage({ key = "testonlyfails", title = "TEST-ONLY fails", order = 201, rows = function() error("TEST-ONLY page builder fails") end })`);
  const r = read(addon, "TEST-ONLY page > Locked = 2\nFree = 0.25\nPicked = alpha\nPicked = 7\nOdd = x\nNo default = on");
  expect(r.understood).toEqual(["TEST-ONLY page > Free = 0.25", "TEST-ONLY page > Picked = a", "TEST-ONLY page > Picked = 7"]);
  expect(r.refused).toEqual([
    "\"TEST-ONLY page > Locked = 2\" is locked: TEST-ONLY why. Nothing was guessed.",
    "\"Odd = x\" takes one of: . Nothing was guessed.",
    "\"No default = on\" is not a setting. Nothing was guessed.",
  ]);
  const text = addon.eval("return ns.PlainExport.SettingsText()");
  expect(text).toContain("TEST-ONLY page > Free = 0.5  # 0 to 1");
  expect(text, "a page whose rows fail to build is left out").not.toContain("TEST-ONLY fails");
  expect(text).toContain("TEST-ONLY page > Picked = 7  # one of: Alpha; 7");
  expect(text).toContain("TEST-ONLY page > Odd = x  # one of: ");
  expect(text, "a getter that fails is written as nothing, its error kept").toContain("TEST-ONLY page > Broken = off  # on or off");
  addon.eval("ns.errors = {}");
  addon.eval("ns.PlainSettings.Apply({ { setting = 'TEST-ONLY page > Free', new = 0.25 }, { path = { 'x' } } }, 'new')");
  expect(addon.eval("return __free")).toBe(0.25);
  expect(addon.eval("local s = ns.PlainSettings.Index().byName['TEST-ONLY page > Free'] return { ns.PlainSettings.Words(s, 'x'), ns.PlainSettings.Words(ns.PlainSettings.Index().byName['TEST-ONLY page > Picked'], 'zz') }"), "a value that is no number or choice is written plainly").toEqual(["x", "zz"]);
});

it("settings you can say: a reload caption is named without its reload words, in English and as shown", () => {
  const addon = ready();
  const r = read(addon, "General > Look > Safer colours = on\nGeneral > Look > Safer colours (reload) = on");
  expect(r.understood).toEqual(["General > Look > Safer colours = true"]);
  expect(r.refused.length).toBe(1);
  addon.eval(`ns.Options.AddPage({ key = "testonly", title = "TEST-ONLY page", order = 200, rows = function() return {
      { "check", "TEST-ONLY shown words (TEST-ONLY bracket)", function() return true end, function() end, true },
    } end })
    local english = ns.English
    ns.English = function(text) if text == "TEST-ONLY shown words (TEST-ONLY bracket)" then return "TEST-ONLY words (reload)" end return english(text) end`);
  expect(read(addon, "TEST-ONLY page > TEST-ONLY words = on\nTEST-ONLY page > TEST-ONLY shown words = off").understood, "found by its English name and as shown").toEqual(["TEST-ONLY page > TEST-ONLY words = true", "TEST-ONLY page > TEST-ONLY words = false"]);
});

it("settings you can say: text with a header or no setting line is not taken for setting lines", () => {
  const addon = ready();
  expect(addon.eval("return { ns.PlainSettings.Looks('# only a note\\n'), ns.PlainSettings.Looks('a = b = c'), ns.PlainSettings.Looks(nil), ns.PlainSettings.Looks('x = 1') }")).toEqual([false, false, false, true]);
  paste(addon, addon.eval("return ns.Serialize.Encode('profile', { RaidFrames = { width = 120 } })"));
  expect(panel(addon).title, "a profile string still opens Safe try as one").toBe("Safe try: a pasted string");
});

// TEST-ONLY character: a quest log with a header, a done quest and a hidden title, a flight map with two found
// points (one the other side's) and one not found.
const CHARACTER = `
  __wfgWorld.quests = {
    { isHeader = true, title = "TEST-ONLY Elwynn Forest" },
    { questID = 33, title = "TEST-ONLY Wolves" },
    { questID = 34, title = "TEST-ONLY Done", isComplete = true },
    { questID = 35, title = __wfgWorld.secret("x") },
  }
  C_Map.GetMapInfo = function(id) return ({ [37] = { mapID = 37, mapType = 3, parentMapID = 13 }, [13] = { mapID = 13, mapType = 2 } })[id] end
  C_Map.GetMapChildrenInfo = function() return { { mapID = 37 }, { name = "no id" } } end
  C_TaxiMap = { GetTaxiNodesForMap = function() return {
    { name = "TEST-ONLY Goldshire", faction = 2, isUndiscovered = false },
    { name = "TEST-ONLY Stormwind", faction = 0, isUndiscovered = false },
    { name = "TEST-ONLY Horde camp", faction = 1, isUndiscovered = false },
    { name = "TEST-ONLY Unfound", faction = 0, isUndiscovered = true },
  } end }
`;

it("settings you can say: Copy character as text gives level, where, money, bags, quests and known flight points, then how a plan is written", () => {
  const addon = ready();
  addon.eval(CHARACTER);
  addon.eval('ns.Options.Show("profiles")');
  addon.eval('__click("Copy character as text")');
  const lines = addon.eval("return Vanguard_TextEdit:GetText()").split("\n");
  expect(addon.eval("return Vanguard_TextDialog.title:GetText()")).toBe("Your character as text  Ctrl+C to copy");
  expect(lines.slice(0, 9)).toEqual([
    "# My character in WoW, for a plan",
    expect.stringMatching(/^Level 60 .*Mage, Alliance$/),
    "In Elwynn Forest (Goldshire), map 37 at 45.7, 12.3",
    expect.stringMatching(/^Money: /),
    expect.stringMatching(/^Bags: \d+ slots free$/),
    "Quests held:",
    "- TEST-ONLY Wolves [33]",
    "- TEST-ONLY Done [34], ready to hand in",
    "Flight points known on this continent: TEST-ONLY Goldshire, TEST-ONLY Stormwind",
  ]);
  expect(lines[9]).toMatch(/^Vanguard runs a plan written as plain lines/);
});

it("settings you can say: what the client hides or lacks is left out of the character text", () => {
  const addon = ready();
  addon.eval(`UnitLevel = function() return __wfgWorld.secret(1) end
    UnitRace = function() return nil end
    UnitClass = function() return nil end
    UnitFactionGroup = function() return nil end
    GetMoney = function() return nil end
    C_Container.GetContainerNumFreeSlots = nil
    GetSubZoneText = function() return "Elwynn Forest" end
    C_Map.GetBestMapForUnit = function() return nil end`);
  expect(addon.eval("return ns.PlainExport.CharacterText()").split("\n").slice(0, 5)).toEqual([
    "# My character in WoW, for a plan",
    "",
    "In Elwynn Forest",
    "Quests held:",
    "Flight points known on this continent: none the game names",
  ]);
  addon.eval("GetZoneText = function() return nil end");
  expect(addon.eval("return ns.PlainExport.CharacterText()").split("\n")[2]).toBe("Quests held:");
});
