// dungeondrops: what drops for me on the dungeon card (Modules/DungeonDrops.lua, Modules/DungeonJournal.lua) and the
// last visit's kills and wipes (Modules/DungeonCard.lua), in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { loggedIn, setCombat } from "./helpers.mjs";

// The dungeon card on (it starts off).
const ON = "VanguardDB.profiles = { Default = { InstancePrep = { dungeonCard = true } } }";

// TEST-ONLY dungeon (map 389, the journal's instance 226) with a journal of two bosses: 9301 gloves from the first,
// 9302 a sword from the second that Gear upgrades says beats what you wear, 9305 a hidden entry. Items 9303 and 9304
// are only ever seen drop. __selected records the journal's selections; __loot and __bosses can be emptied.
const ENV = `
  __inside, __kind = true, "party"
  IsInInstance = function() return __inside, __kind end
  GetInstanceInfo = function() if not __inside then return "Elwynn Forest", "none", 0, "", 0 end return "TEST-ONLY Ragefire Chasm", "party", 1, "Normal", 5, 0, false, 389 end
  C_Map.GetMapLevels = function() return 13, 18 end
  for id, name in pairs({ [9301] = "Gloves", [9302] = "Sword", [9303] = "Cloak", [9304] = "Ring", [9306] = "Boots", [9307] = "Belt" }) do
    __wfgWorld.items[id] = { name = "TEST-ONLY " .. name, sellPrice = 1 }
  end
  function __link(id) return (select(2, C_Item.GetItemInfo(id))) end
  __clock = 1000
  time = function() __clock = __clock + 1 return __clock end
  __selected = {}
  __bosses = { { "TEST-ONLY Boss One", 501 }, { "TEST-ONLY Boss Two", 502 } }
  __loot = { { itemID = 9301, encounterID = 501 }, { itemID = 9302, encounterID = 502, link = "|Hitem:9302|h[TEST-ONLY Sword]|h" },
    { itemID = __wfgWorld.secret(9305), encounterID = 501 }, { itemID = 9306, encounterID = 999 } }
  C_EncounterJournal = C_EncounterJournal or {}
  C_EncounterJournal.GetInstanceForGameMap = function(map) return map == 389 and 226 or 0 end
  C_EncounterJournal.GetLootInfoByIndex = function(i) return __loot[i] end
  EJ_SelectInstance = function(id) __selected[#__selected + 1] = id end
  EJ_GetEncounterInfoByIndex = function(i) local b = __bosses[i] if b then return b[1], "TEST-ONLY text", b[2] end end
  EJ_GetNumLoot = function() return #__loot end
  EJ_GetInstanceByIndex = function(i, raids)
    local list = raids and { { 741, "TEST-ONLY Molten Core" } } or { { 63, "TEST-ONLY Deadmines" }, { 226, "The TEST-ONLY Ragefire Chasm" } }
    if list[i] then return list[i][1], list[i][2] end
  end
  ns.GetModule("Upgrades").IsUpgrade = function(link) return type(link) == "string" and link:find("9302") ~= nil end
`;

// A logged-in character inside the dungeon, with the card on and the items given wanted.
function character(wanted = [], extra = "") {
  const addon = loggedIn(ENV + extra, { savedVariables: ON });
  for (const id of wanted) addon.slash(`want ${id}`);
  return addon;
}

// The prep card's shown text lines after it is asked for again.
const lines = (addon) => {
  addon.eval("ns.GetModule('InstancePrep').lastInstance = nil");
  addon.slash("prep");
  return Object.values(addon.eval(`local out = {}
    for _, fs in ipairs(ns.GetModule("InstancePrep").card.info) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
    return out`));
};
// The lines from the first loot line on (the wanted line or the upgrades line), up to the next four.
const lootLines = (addon) => { const all = lines(addon); const i = all.findIndex((l) => /^(On your wanted list|Better than)/.test(l)); return i < 0 ? [] : all.slice(i, i + 4); };

it("inside a dungeon the card names the wanted items that drop here, with their boss, and the journal's upgrades", () => {
  const addon = character([9301]);
  expect(lootLines(addon), "the wanted gloves from the journal, then the sword that beats what you wear").toEqual([
    "On your wanted list: 1 drop here", "TEST-ONLY Gloves (TEST-ONLY Boss One)", "Better than what you wear: 1, from the game's journal", "TEST-ONLY Sword (TEST-ONLY Boss Two)",
  ]);
  lines(addon);
  expect(addon.eval("return __selected"), "the journal is read once a session").toEqual([226]);
  expect(addon.eval("return ns.DungeonDrops.Source(9301)"), "the gloves' boss is remembered for the Wanted card").toBe("Drops in TEST-ONLY Ragefire Chasm · TEST-ONLY Boss One");
  expect(addon.eval("return #ns.errors"), "a hidden entry and an unknown boss read as nothing").toBe(0);
});

it("an empty journal leaves its lines out; what you see drop in the loot window and loot rolls counts instead", () => {
  const addon = character([9303, 9304], `__bosses, __loot = {}, {}
    __slots = {} GetNumLootItems = function() return #__slots end GetLootSlotLink = function(i) return __slots[i] end`);
  expect(lootLines(addon), "nothing known yet").toEqual([]);
  addon.advance(30);
  lootLines(addon);
  addon.advance(31);
  lootLines(addon);
  expect(addon.eval("return #__selected"), "an empty read is asked again after a minute, not before").toBe(2);
  addon.eval("__slots = { __link(9303), false }");
  addon.fire("LOOT_OPENED");
  addon.eval("__wfgWorld.lootRolls[4] = { link = __link(9304) }");
  addon.fire("START_LOOT_ROLL", 4, 60);
  addon.fire("START_LOOT_ROLL", addon.eval("return __wfgWorld.secret(4)"), 60);
  expect(lootLines(addon).slice(0, 2), "both seen drop here").toEqual(["On your wanted list: 2 drop here", lootLines(addon)[1]]);
  expect(lootLines(addon)[1].split(", ").sort(), "named without a boss").toEqual(["TEST-ONLY Cloak", "TEST-ONLY Ring"]);
  expect(addon.eval("return { ns.DungeonDrops.Source(9303), ns.DungeonDrops.Source(9301) or false }"), "the Wanted card's line").toEqual(["Drops in TEST-ONLY Ragefire Chasm", false]);
  addon.eval("__inside = false __slots = { __link(9301) }");
  addon.fire("LOOT_OPENED");
  expect(addon.eval("return { ns.DungeonDrops.Count() }")[0], "loot outside a dungeon isn't noted").toBe(2);
  addon.eval("ns.DungeonDrops.Forget()");
  expect(addon.eval("return ns.DungeonDrops.Count()"), "forgotten").toBe(0);
});

it("past three names the line says how many more; the memory has a cap per dungeon and on dungeons", () => {
  const addon = character([9301, 9303, 9304, 9306, 9307], "__loot = { { itemID = 9301 }, { itemID = 9306 }, { itemID = 9307 } }");
  addon.eval("ns.DungeonDrops.Store()['test-only ragefire chasm'] = { name = 'TEST-ONLY Ragefire Chasm', items = { [9303] = { t = 1 }, [9304] = { t = 2 } } }");
  const loot = lootLines(addon);
  expect([loot[0], loot[1].endsWith(" and 2 more")], "five here, three named").toEqual(["On your wanted list: 5 drop here", true]);
  addon.eval(`local DD = ns.DungeonDrops DD.ITEMS, DD.DUNGEONS = 5, 2
    DD.Store()["test-only other"] = { name = "TEST-ONLY Other", items = {} }
    __slots = { __link(9302) } GetNumLootItems = function() return #__slots end GetLootSlotLink = function(i) return __slots[i] end`);
  addon.fire("LOOT_OPENED");
  expect(addon.eval("return ns.DungeonDrops.Count()"), "the dungeon holds five already").toBe(5);
  addon.eval("ns.DungeonDrops.Store()['test-only ragefire chasm'] = nil ns.DungeonDrops.Store()['test-only third'] = { name = 'x', items = {} }");
  addon.fire("LOOT_OPENED");
  expect(addon.eval("return ns.DungeonDrops.Store()['test-only ragefire chasm'] or false"), "two dungeons kept already: no third").toBe(false);
});

it("the journal is not read in a fight, with its window open, or when its calls are missing", () => {
  const addon = character([9301], "EncounterJournal = CreateFrame('Frame', 'EncounterJournal', UIParent)");
  expect(lootLines(addon), "the window is open: the journal's lines wait").toEqual([]);
  addon.eval("EncounterJournal:Hide()");
  setCombat(addon, true);
  expect(addon.eval("return #ns.DungeonDrops.Lines() + #ns.DungeonDrops.LinesByName('TEST-ONLY Ragefire Chasm') + (ns.DungeonJournal.Read(226) and 1 or 0)"), "nothing in a fight").toBe(0);
  setCombat(addon, false);
  expect(addon.eval("return #__selected"), "never selected").toBe(0);
  addon.eval("EJ_GetNumLoot, EJ_GetEncounterInfoByIndex, EJ_GetInstanceByIndex = nil, nil, nil C_EncounterJournal.GetInstanceForGameMap = function() error('TEST-ONLY') end");
  expect([lootLines(addon), addon.eval("return ns.DungeonJournal.ByName('TEST-ONLY Ragefire Chasm') or false"), addon.eval("return #ns.errors")], "no journal: no lines, no error").toEqual([[], false, 0]);
  addon.eval("ns.SetModuleEnabled('Wanted', false)");
  expect(addon.eval("return #ns.DungeonDrops.Lines() + #ns.DungeonDrops.LinesByName('x')"), "the wanted list off: none").toBe(0);
});

it("an invite from the group board shows the dungeon's loot lines, found in the journal by its name", () => {
  const addon = character([9301], "__inside = false");
  addon.eval("ns.GetModule('InstancePrep').ShowOnInvite({ name = 'TEST-ONLY Ragefire Chasm', min = 13, max = 18 }, 'TEST-ONLY Leader')");
  const shown = Object.values(addon.eval(`local out = {}
    for _, fs in ipairs(ns.GetModule("InstancePrep").card.info) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end return out`));
  expect(shown.slice(0, 5), "the invite, the levels, then what drops for you").toEqual([
    "TEST-ONLY RAGEFIRE CHASM", "Invited by TEST-ONLY Leader", "Levels 13-18", "On your wanted list: 1 drop here", "TEST-ONLY Gloves (TEST-ONLY Boss One)",
  ]);
  expect(addon.eval("return { ns.DungeonJournal.ByName('TEST-ONLY Molten Core'), ns.DungeonJournal.ByName('TEST-ONLY Nowhere') or false, ns.DungeonJournal.ByName(nil) or false }"),
    "raids are looked through too; an unknown or missing name finds none").toEqual([741, false, false]);
});

it("the next visit's card says how the last one's boss fights went: kills, wipes and the boss of the last wipe", () => {
  const addon = character([], "__t = 1000 time = function() return __t end");
  // A boss fight's end: its boss and whether it was a kill (1) or a wipe (0).
  const end = (name, success) => addon.fire("ENCOUNTER_END", 501, name, 1, 5, success);
  end("TEST-ONLY Boss One", 1);
  end("TEST-ONLY Boss Two", 0);
  end("TEST-ONLY Boss Two", 0);
  end(addon.eval("return __wfgWorld.secret('x')"), addon.eval("return __wfgWorld.secret(1)"));
  expect(lines(addon).some((l) => /^Last time here/.test(l)), "not on this visit").toBe(false);
  addon.eval("__inside = false");
  addon.eval("__t = 2000");
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.eval("__inside = true __t = 1000 + 86400 * 3");
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.advance(0.25);
  const all = lines(addon);
  const at = all.findIndex((l) => /^Last time here/.test(l));
  expect(all.slice(at, at + 2), "one kill, two wipes, the last on Boss Two").toEqual(["Last time here: kills 1 · wipes 2", "The last wipe was on TEST-ONLY Boss Two."]);
  addon.eval("__inside = false __t = 1000 + 86400 * 4");
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.eval("__inside = true __t = 1000 + 86400 * 8");
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.advance(0.25);
  expect(lines(addon).some((l) => /^Last time here/.test(l)), "a visit with no boss fight: no line").toBe(false);
});
