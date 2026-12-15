// probeworld: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
// Modules/ProbeWorld.lua: /vg probe journal, /vg probe zones and /vg probe groups, three runs that ask the client
// what the dungeon journal, the zones' level ranges and the game's own group list give, open the answers in a copy
// box and keep them in SavedVariables. The reads below are TEST-ONLY stand-ins set after the login.

import { expect, it } from "vitest";
import { chatHas, loggedIn } from "./helpers.mjs";

// The report as one text, from the copy box.
const reportText = (addon) => addon.eval("return Vanguard_TextDialog.edit:GetText()");
// The report line starting with a label, or "".
const lineOf = (text, label) => text.split("\n").find((l) => l.trim().startsWith(label)) ?? "";
// Test mode switched on for the account, with no screenshots.
const ON = 'VanguardDB = { testMode = { on = true, shots = false } }';
// One checklist step's Test mode entry on this build, or nil.
const entry = (addon, id) => addon.eval(`local b = VanguardDB.testMode.builds[ns.AddonVersion()] return b and b.steps["${id}"]`);

// A journal with two dungeons and a raid, the player inside the instance whose game map is 230 (journal id 228).
const JOURNAL = `
  EJ_GetNumTiers = function() return 1 end
  EJ_GetCurrentTier = function() return 1 end
  EJ_GetTierInfo = function() return "TEST-ONLY Classic", "TEST-ONLY link" end
  EJ_GetInstanceByIndex = function(i, raids)
    local id = (raids and { 741 } or { 63, 64 })[i]
    if id then return id, "TEST-ONLY Instance " .. i end
  end
  GetInstanceInfo = function() return "TEST-ONLY Depths", "party", 1, "Normal", 5, 0, false, 230 end
  C_EncounterJournal = {
    GetInstanceForGameMap = function(map) return map == 230 and 228 or nil end,
    GetEncountersOnMap = function() return { { encounterID = 369, mapX = 0.5, mapY = 0.25 } } end,
    GetDungeonEntrancesForMap = function() return {} end,
    InstanceHasLoot = function() return true end,
    GetLootInfoByIndex = function(i, encounter)
      if encounter then error("TEST-ONLY loot") end
      return { itemID = 11684, name = "TEST-ONLY Ironfoe", slot = __wfgWorld.secret("TEST-ONLY"), link = string.rep("x", 60), sources = { 1, 2 } }
    end,
    GetSectionInfo = function(id) return { title = "TEST-ONLY Overview", siblingSectionID = id + 1 } end,
  }
  TEST_ONLY_selected = {}
  EJ_SelectInstance = function(id) TEST_ONLY_selected[#TEST_ONLY_selected + 1] = id end
  EJ_GetEncounterInfoByIndex = function() return "TEST-ONLY Boss", "TEST-ONLY text", 369, 4001 end
  EJ_GetNumLoot = function() return 12 end
`;

it("/vg probe journal inside a dungeon asks about that instance: its shape, this map, the first boss and the loot, and keeps the report", () => {
  const addon = loggedIn();
  addon.eval(JOURNAL);
  addon.slash("probe journal");
  const text = reportText(addon);
  expect(text.split("\n").slice(0, 2)).toEqual(["Vanguard journal probe", "in combat: false"]);
  expect(lineOf(text, "journal lists")).toBe("  journal lists: 2 dungeons, 1 raids");
  expect(lineOf(text, "map:")).toMatch(/^ {2}map: \d+$/);
  expect(lineOf(text, "C_EncounterJournal.GetEncountersOnMap"), "a list by its length and first entry").toMatch(/present, 1 listed, first: encounterID=369, mapX=0\.5, mapY=0\.25$/);
  expect(lineOf(text, "C_EncounterJournal.GetDungeonEntrancesForMap"), "an empty list").toMatch(/present, empty table$/);
  expect(lineOf(text, "selection:")).toBe("  selection: the instance you are in (228)");
  expect(addon.eval("return TEST_ONLY_selected"), "that one instance is selected, once").toEqual([228]);
  expect(lineOf(text, "C_EncounterJournal.GetSectionInfo(4001)"), "the first boss's root section").toMatch(/siblingSectionID=4002, title='TEST-ONLY Overview'$/);
  expect(lineOf(text, "EJ_SelectEncounter"), "a selector only looked for").toBe("  EJ_SelectEncounter: missing");
  expect(chatHas(addon, /The journal probe is done: \d+ present, \d+ missing, 1 errors\. Saved in Vanguard\.lua \(SavedVariables\) as probe\.journal\./), "the tally").toBe(true);
});

it("a report line shows a structure by its fields: a secret as hidden, a long string cut, a table by its length, an error as one", () => {
  const addon = loggedIn();
  addon.eval(JOURNAL);
  addon.slash("probe journal");
  const text = reportText(addon);
  const loot = lineOf(text, "C_EncounterJournal.GetLootInfoByIndex(1):");
  expect(loot).toBe(`  C_EncounterJournal.GetLootInfoByIndex(1): present, itemID=11684, link='${"x".repeat(40)}', name='TEST-ONLY Ironfoe', slot=hidden, sources=table of 2`);
  expect(lineOf(text, "C_EncounterJournal.GetLootInfoByIndex(1,1)")).toMatch(/present, error .*TEST-ONLY loot/);
  addon.eval("P = ns.Probe P.WORLD_FIELDS = 2 C_EncounterJournal.GetLootInfoByIndex = function() return __wfgWorld.secret(1) end");
  addon.slash("probe journal");
  const hidden = reportText(addon);
  expect(lineOf(hidden, "C_EncounterJournal.GetLootInfoByIndex(1):"), "a hidden answer").toMatch(/present, hidden$/);
  expect(lineOf(hidden, "C_EncounterJournal.GetEncountersOnMap"), "no more fields than the cap").toMatch(/first: encounterID=369, mapX=0\.5$/);
});

it("/vg probe journal out in the world asks about the journal's first dungeon, and a later /vg probe keeps every word's report", () => {
  const addon = loggedIn();
  addon.eval(`${JOURNAL} GetInstanceInfo = function() return "TEST-ONLY Kingdoms", "none", 0, "", 0, 0, false, __wfgWorld.secret(0) end
    EJ_GetEncounterInfoByIndex = function() return "TEST-ONLY Boss" end`);
  addon.slash("probe journal");
  const text = reportText(addon);
  expect(lineOf(text, "selection:")).toBe("  selection: the journal's first dungeon (63)");
  expect(lineOf(text, "C_EncounterJournal.GetSectionInfo"), "a boss with no plain section").toBe("  C_EncounterJournal.GetSectionInfo: not called (no plain section)");
  addon.eval('VanguardDB.probe.inspect = { "TEST-ONLY inspect" }');
  addon.slash("probe");
  expect(addon.eval("return { VanguardDB.probe.journal[1], VanguardDB.probe.inspect[1] }")).toEqual(["Vanguard journal probe", "TEST-ONLY inspect"]);
});

it("/vg probe journal selects nothing with the journal window open, with no instance to ask about, or with the map hidden", () => {
  const addon = loggedIn();
  addon.eval(`${JOURNAL} EncounterJournal = CreateFrame("Frame", "EncounterJournal", UIParent)`);
  addon.slash("probe journal");
  expect(lineOf(reportText(addon), "selection:")).toBe("  selection: not made (the journal window is open; close it and type this again)");
  addon.eval("EncounterJournal:Hide() EJ_GetInstanceByIndex = nil GetInstanceInfo = nil C_Map.GetBestMapForUnit = function() return __wfgWorld.secret(1) end");
  addon.slash("probe journal");
  const text = reportText(addon);
  expect(lineOf(text, "selection:")).toBe("  selection: not made (no plain instance id)");
  expect(lineOf(text, "journal lists")).toBe("  journal lists: 0 dungeons, 0 raids");
  expect(lineOf(text, "map:"), "a hidden map is not asked about").toBe("  map: nil");
  expect(text).not.toContain("GetEncountersOnMap");
  expect(addon.eval("return TEST_ONLY_selected")).toEqual({});
});

// A continent (1415) with the player's zone (1433) and five more children, one of each answer GetMapLevels can give.
const ZONES = `
  C_Map.GetBestMapForUnit = function() return 1433 end
  C_Map.GetMapInfo = function(id)
    local maps = { [1433] = { mapID = 1433, name = "TEST-ONLY Redridge", mapType = 3, parentMapID = 1415 }, [1415] = { mapID = 1415, name = "TEST-ONLY Kingdoms", mapType = 2, parentMapID = 947 } }
    return maps[id]
  end
  C_Map.GetMapLevels = function(id)
    if id == 1433 then return 15, 25, 0, 0 end
    if id == 1436 then return __wfgWorld.secret(10), 20 end
    if id == 1437 then error("TEST-ONLY levels") end
  end
  C_Map.GetMapChildrenInfo = function()
    return { { mapID = 1433, name = "TEST-ONLY Redridge", mapType = 3 }, { mapID = 1436, name = "TEST-ONLY Westfall", mapType = 3 }, { mapID = 1437, name = "TEST-ONLY Duskwood", mapType = 3 },
      { mapID = 1438, name = "TEST-ONLY City", mapType = 5 }, { name = "TEST-ONLY Nameless", mapType = 3 }, "TEST-ONLY stray" }
  end
  C_QuestLine = { RequestQuestLinesForMap = function() end, GetAvailableQuestLines = function() return { { questLineID = 7, questLineName = "TEST-ONLY Line", questID = 123 } } end }
  C_AreaPoiInfo = { GetAreaPOIForMap = function() return { 5001, 5002 } end }
  WorldMapFrame = WorldMapFrame or CreateFrame("Frame", "WorldMapFrame", UIParent)
  WorldMapFrame.GetNormalizedCursorPosition = function() end
`;

it("/vg probe zones lists this map's reads and each zone of the continent with the level range the client gives it", () => {
  const addon = loggedIn("", { savedVariables: ON });
  addon.eval(ZONES);
  addon.slash("probe zones");
  const text = reportText(addon);
  expect(text.split("\n")[0]).toBe("Vanguard zones probe");
  expect(lineOf(text, "map:")).toBe("  map: 1433, continent: 1415");
  expect(lineOf(text, "C_Map.GetMapLevels(1433)")).toMatch(/present, number 15, number 25, number 0, number 0$/);
  expect(lineOf(text, "C_QuestLine.GetAvailableQuestLines")).toMatch(/1 listed, first: questID=123, questLineID=7, questLineName='TEST-ONLY Line'$/);
  expect(lineOf(text, "C_AreaPoiInfo.GetAreaPOIForMap"), "a list of numbers").toMatch(/2 listed, first: 5001$/);
  expect(lineOf(text, "C_Map.GetMapChildrenInfo(1415)")).toMatch(/present, 6 listed/);
  expect(text.split("\n").filter((line) => line.startsWith("  zone "))).toEqual([
    "  zone 'TEST-ONLY Redridge' (1433, type 3): levels 15 to 25",
    "  zone 'TEST-ONLY Westfall' (1436, type 3): levels hidden to 20",
    "  zone 'TEST-ONLY Duskwood' (1437, type 3): levels: missing or error",
    "  zone 'TEST-ONLY City' (1438, type 5): levels: returned nothing",
    "  zone 'TEST-ONLY Nameless' (nil, type 3): levels: not asked (no plain id)",
    "  zone 6: 'TEST-ONLY stray'",
  ]);
  expect(lineOf(text, "WorldMapFrame.GetNormalizedCursorPosition")).toMatch(/present \(not called\)$/);
  expect(chatHas(addon, /The zones probe is done: .* Saved in Vanguard\.lua \(SavedVariables\) as probe\.zones\./)).toBe(true);
  expect(entry(addon, "33.1261"), "a continent was found: the step is checked").toMatchObject({ seen: 1, checked: 1 });
});

it("/vg probe zones lists no more zones than its cap, and none when no continent is found above the map or the map is unknown", () => {
  const addon = loggedIn("", { savedVariables: ON });
  addon.eval(`${ZONES} ns.Probe.ZONE_CAP = 2`);
  addon.slash("probe zones");
  expect(reportText(addon).split("\n").filter((line) => line.startsWith("  zone ")).length).toBe(2);
  addon.eval('C_Map.GetMapInfo = function(id) return { mapID = id, name = "TEST-ONLY Loop", mapType = 3, parentMapID = id } end WorldMapFrame.GetNormalizedCursorPosition = nil');
  addon.slash("probe zones");
  const looped = reportText(addon);
  expect(lineOf(looped, "map:")).toBe("  map: 1433, continent: nil");
  expect(looped).not.toContain("  zone ");
  expect(lineOf(looped, "WorldMapFrame.GetNormalizedCursorPosition")).toMatch(/missing$/);
  addon.eval("C_Map.GetBestMapForUnit = function() end");
  addon.slash("probe zones");
  expect(lineOf(reportText(addon), "map:")).toBe("  map: nil, continent: nil");
  expect(reportText(addon)).not.toContain("C_Map.GetMapLevels");
  expect(entry(addon, "33.1261"), "seen each time, checked only the first").toMatchObject({ seen: 3, checked: 1 });
});

// A group list with three categories (one hidden), activities under the first, and two held results (one hidden).
const GROUPS = `
  C_LFGList = {
    IsPremadeGroupFinderEnabled = function() return true end,
    GetAvailableCategories = function() return { 2, __wfgWorld.secret(3), 114 } end,
    GetLfgCategoryInfo = function(id) return { name = "TEST-ONLY Dungeons", categoryID = id } end,
    GetAvailableActivities = function(id) return id == 2 and { 801, 802 } or {} end,
    GetActivityInfoTable = function(id) return { fullName = "TEST-ONLY Deadmines", minLevel = 17, activityID = id } end,
    HasActiveEntryInfo = function() return false end,
    GetActiveEntryInfo = function() end,
    GetSearchResults = function() return 2, { 9001, __wfgWorld.secret(9002) } end,
    GetSearchResultInfo = function(id) return { searchResultID = id, name = __wfgWorld.secret("TEST-ONLY"), numMembers = 3, activityIDs = { 801 } } end,
    GetSearchResultLeaderInfo = function() return __wfgWorld.secret("TEST-ONLY") end,
    Search = function() error("TEST-ONLY: the probe never searches") end,
    CreateListing = function() error("TEST-ONLY: the probe never lists") end,
  }
  LFGListFrame = CreateFrame("Frame", "LFGListFrame", UIParent)
`;

it("/vg probe groups reads the group list's switches, categories, activities and held results, and calls neither Search nor CreateListing", () => {
  const addon = loggedIn("", { savedVariables: ON });
  addon.eval(GROUPS);
  addon.slash("probe groups");
  const text = reportText(addon);
  expect(text.split("\n")[0]).toBe("Vanguard groups probe");
  expect(lineOf(text, "C_LFGList.IsPremadeGroupFinderEnabled")).toMatch(/present, boolean true$/);
  expect(lineOf(text, "LFGListFrame")).toMatch(/present, shown$/);
  expect(lineOf(text, "PVEFrame")).toMatch(/missing$/);
  expect(lineOf(text, "C_LFGList.GetAvailableCategories")).toMatch(/present, 3 listed, first: 2$/);
  expect(text.split("\n").filter((line) => line.includes("GetLfgCategoryInfo")).length, "the two plain categories").toBe(2);
  expect(lineOf(text, "C_LFGList.GetActivityInfoTable(801)")).toMatch(/activityID=801, fullName='TEST-ONLY Deadmines', minLevel=17$/);
  expect(text, "a category with no activities asks for none").not.toContain("GetActivityInfoTable(nil)");
  expect(lineOf(text, "C_LFGList.GetActiveEntryInfo"), "no listing of your own").toMatch(/present, nil$/);
  expect(lineOf(text, "C_LFGList.GetSearchResultInfo(9001)")).toMatch(/activityIDs=table of 1, name=hidden, numMembers=3, searchResultID=9001$/);
  expect(lineOf(text, "C_LFGList.GetSearchResultLeaderInfo(9001)")).toMatch(/present, hidden$/);
  expect(text.split("\n").filter((line) => line.includes("GetSearchResultInfo(")).length, "the hidden result id is not asked about").toBe(1);
  expect(lineOf(text, "C_LFGList.Search")).toBe("  C_LFGList.Search: present (not called)");
  expect(lineOf(text, "C_LFGList.ApplyToGroup")).toBe("  C_LFGList.ApplyToGroup: missing");
  expect(text).not.toContain("no search results held");
  expect(chatHas(addon, /The groups probe is done: \d+ present, \d+ missing, 0 errors\. Saved in Vanguard\.lua \(SavedVariables\) as probe\.groups\./)).toBe(true);
  expect(entry(addon, "33.1262"), "results were held: the step is checked").toMatchObject({ seen: 1, checked: 1 });
});

it("/vg probe groups with no results held says how to get some, and on a client without the group list says what is missing", () => {
  const addon = loggedIn("", { savedVariables: ON });
  addon.eval(`${GROUPS} C_LFGList.GetSearchResults = function() return 0, {} end`);
  addon.slash("probe groups");
  expect(lineOf(reportText(addon), "no search results held")).toBe("  no search results held: open the game's group window, search once, and type this again");
  addon.eval("C_LFGList = nil");
  addon.slash("probe groups");
  const text = reportText(addon);
  expect(lineOf(text, "C_LFGList.GetAvailableCategories")).toBe("  C_LFGList.GetAvailableCategories: missing");
  expect(lineOf(text, "C_LFGList.GetSearchResults")).toBe("  C_LFGList.GetSearchResults: missing");
  expect(entry(addon, "33.1262"), "seen, never checked").toMatchObject({ seen: 2, checked: 0 });
});

it("the journal probe counts as checked only inside an instance the journal knows, and an unknown probe word lists all ten", () => {
  const addon = loggedIn("", { savedVariables: ON });
  addon.slash("probe journal");
  expect(entry(addon, "33.1260"), "no journal at all").toMatchObject({ seen: 1, checked: 0 });
  addon.eval(`${JOURNAL} C_EncounterJournal.GetInstanceForGameMap = function() return 0 end`);
  addon.slash("probe journal");
  expect(lineOf(reportText(addon), "selection:"), "the journal answers 0 for a map that is no instance").toBe("  selection: the journal's first dungeon (63)");
  expect(entry(addon, "33.1260"), "out in the world").toMatchObject({ seen: 2, checked: 0 });
  addon.eval(JOURNAL);
  addon.slash("probe journal");
  expect(lineOf(reportText(addon), "selection:")).toBe("  selection: the instance you are in (228)");
  expect(entry(addon, "33.1260"), "inside the dungeon").toMatchObject({ seen: 3, checked: 1 });
  addon.slash("probe nonsense");
  expect(chatHas(addon, /Usage: \/vg probe \[chat\|+fight\|+last\|+legacy\|+party\|+trade\|+inspect\|+journal\|+zones\|+groups\]/)).toBe(true);
});
