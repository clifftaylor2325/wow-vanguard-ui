// dungeoncard: the dungeon card on the Instance prep checklist (Modules/DungeonCard.lua), in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, loggedIn, setCombat } from "./helpers.mjs";

// The switch on (it starts off).
const ON = "VanguardDB.profiles = { Default = { InstancePrep = { dungeonCard = true } } }";

// TEST-ONLY dungeon: the instance calls, the map's levels and quests, quest tags, and a bag with two keys and an apple.
const ENV = `
  __inside, __kind = true, "party"
  IsInInstance = function() return __inside, __kind end
  GetInstanceInfo = function() if not __inside then return "Elwynn Forest", "none", 0, "", 0 end return "TEST-ONLY Ragefire Chasm", "party", 1, "Normal", 5, 0, false, 389 end
  __levels, __onMap = { 13, 18 }, nil
  C_Map.GetMapLevels = function() if __levels then return __levels[1], __levels[2] end end
  C_QuestLog.GetQuestsOnMap = function() return __onMap end
  Enum.QuestTag = { Dungeon = 81, Raid = 62, Group = 1 }
  __tags = { [1] = 81, [2] = 62, [3] = 1 }
  C_QuestLog.GetQuestTagInfo = function(id) return __tags[id] and { tagID = __tags[id] } or nil end
  __wfgWorld.items[4536] = { name = "TEST-ONLY Apple", classID = 0, subClassID = 5 }
  __wfgWorld.items[7146] = { name = "TEST-ONLY Skeleton Key", classID = 13, subClassID = 0 }
  __wfgWorld.items[7147] = { name = "TEST-ONLY Gate Key", classID = 13, subClassID = 0 }
  local bag = __wfgWorld.bags[0]
  bag[#bag + 1] = { itemID = 4536, count = 20 } bag[#bag + 1] = { itemID = 7146, count = 1 } bag[#bag + 1] = { itemID = 7147, count = 1 } bag[#bag + 1] = { itemID = 7146, count = 1 }
  __wfgWorld.quests = {
    { questID = 1, title = "TEST-ONLY Fire Brand", level = 15, isComplete = true }, { questID = 2, title = "TEST-ONLY Taragaman", level = 13 },
    { questID = 3, title = "TEST-ONLY Forest Wolves", level = 9 }, { questID = 9, title = "Header", isHeader = true, level = 1 },
    { questID = 4, title = "TEST-ONLY Hidden", level = __wfgWorld.secret(5) },
  }
`;

// A logged-in character with food to spare, so nothing is short unless a test says.
function character(savedVariables = ON, extra = "") {
  const addon = loggedIn(ENV + extra, { savedVariables });
  addon.eval("__wfgWorld.bags[0][5] = nil");
  return addon;
}

// The card's text lines, as shown.
const lines = (addon) => addon.eval(`local out = {}
  for _, fs in ipairs(ns.GetModule("InstancePrep").card.info) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  return out`);
// The shown lines as a list (an empty Lua table comes back as an object).
const text = (addon) => { const out = lines(addon); return Array.isArray(out) ? out : []; };

// Whether the card is on screen.
const shown = (addon) => addon.frame("Vanguard_PrepCard").visible;

it("at the door the card shows the dungeon, your quests on its map and your keys, even with nothing short", () => {
  const addon = character(ON, "__onMap = { { questID = 1 }, { questID = 2 } }");
  expect(shown(addon), "nothing short, but the card has things to say").toBe(true);
  expect(text(addon), "heading, quests by level, keys once each").toEqual([
    "TEST-ONLY RAGEFIRE CHASM · LEVELS 13-18 · 5-PLAYER NORMAL", "YOUR QUESTS HERE", "[13] TEST-ONLY Taragaman", "[15] TEST-ONLY Fire Brand · done", "Keys: TEST-ONLY Skeleton Key, TEST-ONLY Gate Key",
  ]);
});

it("the card's headings are section headers (small muted capitals), its lines body text", () => {
  const addon = character(ON, "__onMap = { { questID = 1 }, { questID = 2 } }");
  expect(shown(addon), "the card is up").toBe(true);
  // Each shown line's font size and the token its colour comes from.
  const looks = addon.eval(`local out, T = {}, ns.Theme
    for _, fs in ipairs(ns.GetModule("InstancePrep").card.info) do if fs:IsShown() then out[#out + 1] = { select(2, fs:GetFont()), T.ColorToken(fs) } end end
    return { out[1], out[2], out[3], T.RoleSize("section"), T.RoleSize("label") }`);
  expect(looks.slice(0, 3), "the dungeon and the quests heading in section muted, a quest line in label text2")
    .toEqual([[looks[3], "muted"], [looks[3], "muted"], [looks[4], "text2"]]);
});

it("elsewhere /vg prep lists the dungeon and raid quests in your log, with a more line past six", () => {
  const addon = character(ON, "__inside = false __kind = 'none'");
  addon.slash("prep");
  // TEST-ONLY tags as forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/QuestLogDocumentation.lua
  // Enum.QuestTag numbers them: Group (1, an outdoor elite quest) is not Dungeon (81) or Raid (62).
  expect(text(addon).slice(0, 3), "dungeon and raid quests only (the Group quest left out), lowest level first, hidden ones skipped").toEqual(["DUNGEON QUESTS IN YOUR LOG", "[13] TEST-ONLY Taragaman", "[15] TEST-ONLY Fire Brand · done"]);
  const many = character(ON, `__inside = false __kind = 'none' for i = 20, 29 do __wfgWorld.quests[#__wfgWorld.quests + 1] = { questID = 100 + i, title = "TEST-ONLY Q" .. i, level = i } __tags[100 + i] = 81 end __wfgWorld.quests[#__wfgWorld.quests + 1] = { questID = 5, title = "TEST-ONLY Aardvark", level = 13 } __tags[5] = 81`);
  many.slash("prep");
  const out = text(many);
  expect([out.length, out[out.length - 2]], "six quests and the rest counted (the Group quest is none of them)").toEqual([9, "and 7 more"]);
});

it("the level range, size and difficulty drop what the client does not give", () => {
  const addon = character(ON, "__levels = nil");
  addon.eval("GetInstanceInfo = function() return 'TEST-ONLY Cave', 'party', 1, __wfgWorld.secret('Normal'), 5 end");
  addon.slash("prep");
  expect(text(addon)[0], "no levels; a hidden difficulty left out").toBe("TEST-ONLY CAVE · 5-PLAYER");
  addon.eval("__levels = { 20, 20 } GetInstanceInfo = function() return 'TEST-ONLY Cave', 'raid', 1, '', 0 end");
  addon.slash("prep");
  expect(text(addon)[0], "one level; no size").toBe("TEST-ONLY CAVE · LEVEL 20");
  addon.eval("__levels = { 0, 0 } GetInstanceInfo = function() return __wfgWorld.secret('x') end");
  addon.slash("prep");
  expect(text(addon)[0], "no name: no heading, quests are the log's tagged ones").toBe("DUNGEON QUESTS IN YOUR LOG");
  addon.eval("local kind = __wfgWorld.secret('party') IsInInstance = function() return true, kind end GetInstanceInfo = function() return 'TEST-ONLY Cave', 'party', 1, '', 5 end");
  addon.slash("prep");
  expect(text(addon)[0], "a type the client hides is no dungeon (ns.Where decides): no heading").toBe("DUNGEON QUESTS IN YOUR LOG");
});

it("the card is off until switched on, and says nothing in combat or on a client without the calls", () => {
  const off = character("");
  off.slash("prep");
  expect([text(off).length, shown(off)], "off by default: just the checklist").toEqual([0, true]);
  const on = character();
  setCombat(on, true);
  expect(on.eval("return #ns.DungeonCard.Lines()"), "nothing in combat").toBe(0);
  const bare = character();
  bare.eval("C_Map = nil C_QuestLog = nil C_Container = nil C_Item = nil GetInstanceInfo = nil Enum.QuestTag = nil");
  expect([bare.eval("return #ns.DungeonCard.Lines()"), bare.eval("return #ns.errors")], "no calls: no lines, no error").toEqual([0, 0]);
});

it("an item the client has not cached shows by its number; without a map listing, a dungeon shows its tagged quests", () => {
  const addon = character();
  addon.eval("C_Item.GetItemInfo = function() end __onMap = nil");
  addon.slash("prep");
  expect(text(addon).slice(-1), "keys by number").toEqual(["Keys: item 7146, item 7147"]);
  expect(text(addon)[1], "the tagged quests stand in for the map's").toBe("YOUR QUESTS HERE");
});

// Z5-3: a key on the key ring (bag -1) next to the ones in the backpack.
const KEY_RING = `
  __wfgWorld.items[7148] = { name = "TEST-ONLY Crescent Key", classID = 13, subClassID = 0 }
  __wfgWorld.bags[-1] = { { itemID = 7148, count = 1 } }
`;
it("the Keys line lists the keys on the key ring too, whichever way the client gives its size", () => {
  const sized = character(ON, KEY_RING + "__wfgWorld.bagSizes[-1] = 4");
  sized.slash("prep");
  expect(text(sized).slice(-1), "the key ring first, then the bags").toEqual(["Keys: TEST-ONLY Crescent Key, TEST-ONLY Skeleton Key, TEST-ONLY Gate Key"]);
  const fallback = character(ON, KEY_RING + "GetKeyRingSize = function() return 4 end");
  fallback.slash("prep");
  expect(text(fallback).slice(-1), "a client that answers 0 slots for bag -1 gives the size through GetKeyRingSize").toEqual(["Keys: TEST-ONLY Crescent Key, TEST-ONLY Skeleton Key, TEST-ONLY Gate Key"]);
  const none = character(ON, KEY_RING);
  none.slash("prep");
  expect([text(none).slice(-1), none.eval("return #ns.errors")], "no key ring size from either: the bags' keys only, no error").toEqual([["Keys: TEST-ONLY Skeleton Key, TEST-ONLY Gate Key"], 0]);
});

// The computer's clock kept at UTC, so a calendar day does not depend on the machine running the test. The
// harness's os.date gives the day of the year in the machine's time zone even for a UTC table, so it is counted here.
const UTC_DATE = `date = function(format, t)
  local out = os.date("!" .. format, t)
  if type(out) ~= "table" then return out end
  local before = out.year - 1
  local leaps = math.floor(before / 4) - math.floor(before / 100) + math.floor(before / 400) - 477
  out.yday = math.floor(t / 86400) - ((out.year - 1970) * 365 + leaps) + 1
  return out
end`;
// The wall clock moved to `t` seconds, then a walk through the door (a new world) with the card on.
const visit = (addon, t) => { addon.eval(`__t = ${t} time = function() return __t end`); addon.fire("PLAYER_ENTERING_WORLD"); addon.advance(0.25); };

// Out of the dungeon at `t`, then back in a minute later.
const comeIn = (addon, t) => { addon.eval("__inside = false"); visit(addon, t); addon.eval("__inside = true"); visit(addon, t + 60); };

it("the card says when you last came: nothing the first time, then days ago; a quick way back in is the same visit", () => {
  const addon = character(ON, "__t = 1000 time = function() return __t end " + UTC_DATE);
  expect(text(addon)[1], "the first visit has no earlier one").not.toMatch(/^Last run/);
  addon.eval("ns.GetModule('InstancePrep').lastInstance = nil");
  visit(addon, 1000 + 600);
  addon.slash("prep");
  expect(text(addon).some((l) => /^Last run/.test(l)), "ten minutes later is the same visit").toBe(false);
  addon.eval("ns.GetModule('InstancePrep').lastInstance = nil");
  visit(addon, 1000 + 600 + 86400 * 3 + 10);
  addon.slash("prep");
  expect(text(addon)[1], "three days after its last way in, the first visit is the earlier one").toBe("Last run: 3 days ago");
  addon.eval("ns.GetModule('InstancePrep').lastInstance = nil");
  visit(addon, 1000 + 86400 * 4);
  addon.slash("prep");
  expect(text(addon)[1], "the day after the second visit is yesterday").toBe("Last run: yesterday");
});
// A character whose last visit to the dungeon was at `at`, with the clock ten hours on and the computer's day kept at UTC.
const lastSeen = (at) => {
  const runs = `VanguardCharDB = { profile = "Default", setupDone = true, dungeonRuns = { [389] = { at = ${at} } } }`;
  return character(ON + "\n" + runs, `__t = ${at + 36000} time = function() return __t end ` + UTC_DATE);
};

it("the card counts calendar days: a run at 23:00 reads yesterday at 01:00 the next day, two hours later", () => {
  const addon = lastSeen(3 * 86400 + 23 * 3600);
  comeIn(addon, 3 * 86400 + 25 * 3600);
  addon.slash("prep");
  expect(text(addon)[1], "two hours, but across midnight").toBe("Last run: yesterday");
});
it("a run earlier the same calendar day reads today, even 21 hours before", () => {
  const addon = lastSeen(3 * 86400 + 3600);
  comeIn(addon, 3 * 86400 + 22 * 3600);
  addon.slash("prep");
  expect(text(addon)[1], "01:00 then 22:00 the same day").toBe("Last run: today");
});
it("a wipe in a long run: the way back in within the hour of leaving is the same visit, not 'Last run: today'", () => {
  const runs = `VanguardCharDB = { profile = "Default", setupDone = true, dungeonRuns = { [389] = { at = 1000 - 5 * 86400 } } }`;
  const addon = character(ON + "\n" + runs, "__t = 1000 time = function() return __t end");
  addon.eval("__inside = false");
  visit(addon, 1000 + 5000);
  addon.eval("__inside = true");
  visit(addon, 1000 + 5400);
  addon.slash("prep");
  expect(text(addon)[1], "released at 5000, back in at 5400: the same run").toBe("Last run: 5 days ago");
  expect(text(addon).some((l) => /Last run: today/.test(l)), "never today").toBe(false);
});
it("leaving a dungeon with the card off, or with no time or visit recorded, changes nothing and raises no error", () => {
  const off = character("VanguardDB.profiles = { Default = { InstancePrep = { dungeonCard = false } } }");
  off.eval("__inside = false");
  off.fire("PLAYER_ENTERING_WORLD");
  expect(off.eval("return #ns.errors"), "card off: no error").toBe(0);
  const on = character(ON);
  on.eval("ns.DungeonCard.inside = 389 time = nil __inside = false");
  on.fire("PLAYER_ENTERING_WORLD");
  expect([on.eval("return #ns.errors"), on.eval("return ns.DungeonCard.inside")], "no clock: no error, and the dungeon forgotten").toEqual([0, null]);
});
it("a long run with a way back in every 40 minutes stays one visit: the last run is still the one before", () => {
  const runs = `VanguardCharDB = { profile = "Default", setupDone = true, dungeonRuns = { [389] = { at = 1000 - 5 * 86400 } } }`;
  const addon = character(ON + "\n" + runs, "__t = 1000 time = function() return __t end");
  visit(addon, 1000 + 40 * 60);
  visit(addon, 1000 + 80 * 60);
  addon.slash("prep");
  expect(text(addon)[1], "80 minutes in, 40 after the last way in: the same run").toBe("Last run: 5 days ago");
});
it("a reload inside a dungeon more than an hour after the way in is the same visit, not 'Last run: today'", () => {
  const runs = `VanguardCharDB = { profile = "Default", setupDone = true, dungeonRuns = { [389] = { at = 1000 - 5 * 86400 } } }`;
  const addon = character(ON + "\n" + runs, "__t = 1000 time = function() return __t end");
  addon.eval("__t = 1000 + 70 * 60");
  addon.fire("PLAYER_LOGOUT");
  addon.fire("PLAYER_ENTERING_WORLD", false, true);
  addon.advance(0.25);
  addon.slash("prep");
  expect(text(addon)[1], "reloaded 70 minutes in: still the same run").toBe("Last run: 5 days ago");
  expect(addon.eval("return VanguardCharDB.dungeonRuns[389].prior"), "the earlier visit is kept").toBe(1000 - 5 * 86400);
});

// Inside the dungeon with the card on, the card then switched off (the setting, as the options row does), and a way out.
const leftWithCardOff = () => {
  const runs = `VanguardCharDB = { profile = "Default", setupDone = true, dungeonRuns = { [389] = { at = 1000 - 5 * 86400 } } }`;
  const addon = character(ON + "\n" + runs, "__t = 1000 time = function() return __t end");
  addon.eval("local m = ns.GetModule('InstancePrep') m.settings.dungeonCard = false __inside = false");
  visit(addon, 1600);
  return addon;
};

it("the card switched off inside a dungeon still forgets the dungeon on the way out, so a later loading screen stamps nothing", () => {
  const addon = leftWithCardOff();
  expect(addon.eval("return ns.DungeonCard.inside or 0"), "left: nothing inside").toBe(0);
  addon.eval("local m = ns.GetModule('InstancePrep') m.settings.dungeonCard = true");
  visit(addon, 1000 + 3 * 3600);
  addon.eval("__inside = true");
  visit(addon, 1000 + 3 * 3600 + 1800);
  addon.slash("prep");
  expect(text(addon)[1], "the first run's visit is the earlier one, not a stamp from the loading screen").toBe("Last run: today");
});

it("Instance prep switched off inside a dungeon ends the visit it was tracking", () => {
  const addon = character(ON, "__t = 1000 time = function() return __t end");
  visit(addon, 1000);
  expect(addon.eval("return ns.DungeonCard.inside or 0"), "noted at the door").toBe(389);
  addon.eval("__t = 2000 ns.SetModuleEnabled('InstancePrep', false)");
  expect([addon.eval("return ns.DungeonCard.inside"), addon.eval("return VanguardCharDB.dungeonRuns[389].at")]).toEqual([null, 2000]);
});

// After a boss kill inside: out of the dungeon, and back in three days later; the card's line on the visit before.
const killThenNextVisit = (addon) => {
  addon.fire("ENCOUNTER_END", 501, "TEST-ONLY Boss One", 1, 5, 1);
  addon.eval("__inside = false");
  visit(addon, 2000);
  addon.eval("__inside = true ns.GetModule('InstancePrep').lastInstance = nil");
  visit(addon, 1000 + 86400 * 3);
  addon.slash("prep");
  return text(addon).filter((l) => /^Last time here/.test(l));
};

it("Instance prep switched off and back on inside a dungeon: the visit's boss kills still count", () => {
  const addon = character(ON, "__t = 1000 time = function() return __t end");
  expect(addon.eval("return ns.DungeonCard.inside or 0"), "noted at the door").toBe(389);
  addon.eval("ns.SetModuleEnabled('InstancePrep', false) ns.SetModuleEnabled('InstancePrep', true)");
  expect(addon.eval("return ns.DungeonCard.inside or 0"), "noted again as it starts").toBe(389);
  expect(killThenNextVisit(addon)).toEqual(["Last time here: kills 1 · wipes 0"]);
});

it("the dungeon card switched on inside a dungeon, in a fight: the visit is noted at once and the boss fight under way counts", () => {
  const addon = character("VanguardDB.profiles = { Default = { InstancePrep = { dungeonCard = false } } }", "__t = 1000 time = function() return __t end" + CLICK_LUA);
  addon.eval('ns.Options.Show("town")');
  setCombat(addon, true);
  addon.eval('__click("Dungeon card")');
  expect(addon.eval("return ns.DungeonCard.inside or 0"), "noted in the fight (it reads only the instance and the clock)").toBe(389);
  addon.fire("ENCOUNTER_END", 501, "TEST-ONLY Boss One", 1, 5, 1);
  setCombat(addon, false);
  expect(killThenNextVisit(addon), "the boss that ended the fight counts, whichever event comes first").toEqual(["Last time here: kills 2 · wipes 0"]);
});

// H83-S2-3: ENCOUNTER_END can come before PLAYER_REGEN_ENABLED, so a visit noted only after the fight lost its boss.
it("a reload in a boss fight inside a dungeon: the boss killed before the fight ends still counts", () => {
  const runs = "VanguardCharDB = { profile = \"Default\", setupDone = true, dungeonRuns = { [389] = { at = 400 } } }";
  const addon = loggedIn(ENV + "__t = 1000 time = function() return __t end __wfgStub.inCombat = true", { savedVariables: ON + "\n" + runs });
  expect(addon.eval("return ns.DungeonCard.inside or 0"), "the same visit is noted at the login, in the fight").toBe(389);
  addon.fire("ENCOUNTER_END", 1, "TEST-ONLY Taragaman", 1, 5, 1);
  setCombat(addon, false);
  expect(addon.eval("return { VanguardCharDB.dungeonRuns[389].kills or 0, VanguardCharDB.dungeonRuns[389].at }"), "the kill counts, on the same visit").toEqual([1, 1000]);
});

it("a reload or log out with the card switched off inside a dungeon still ends the visit at that time", () => {
  const addon = character(ON, "__t = 1000 time = function() return __t end");
  visit(addon, 1000);
  expect(addon.eval("return ns.DungeonCard.inside or 0"), "noted at the door").toBe(389);
  addon.eval("local m = ns.GetModule('InstancePrep') m.settings.dungeonCard = false __t = 2500");
  addon.fire("PLAYER_LOGOUT");
  expect([addon.eval("return ns.DungeonCard.inside"), addon.eval("return VanguardCharDB.dungeonRuns[389].at")], "the visit ends at the log out").toEqual([null, 2500]);
});
