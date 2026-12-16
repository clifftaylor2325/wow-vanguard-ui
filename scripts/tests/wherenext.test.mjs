// wherenext: round five's "Where next" in the TEST-ONLY headless client: Path's card (Modules/Path.lua) and Map
// layers (Modules/MapLayers.lua, Modules/MapFinds.lua, Modules/MapLayersMinimap.lua).

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

// TEST-ONLY world: a level 24 Alliance character on TEST-ONLY Ashenvale (map 10) at 0.55, 0.55, on a continent (map 1)
// with five zones: Ashenvale 18-30, Wetlands 20-30, Westfall 10-20, Durotar 1-10 and one whose range is hidden.
// Ashenvale has four quest starts in two camps (three near 0.2, one near 0.6), Wetlands one; flight points on both.
const WORLD = `
  __wfgWorld.setUnit("player", { level = 24, faction = "Alliance" })
  __wfgWorld.zone.mapId, __wfgWorld.zone.x, __wfgWorld.zone.y = 10, 0.55, 0.55
  __info = {
    [1] = { mapID = 1, name = "TEST-ONLY Kalimdor", mapType = 2, parentMapID = 0 },
    [10] = { mapID = 10, name = "TEST-ONLY Ashenvale", mapType = 3, parentMapID = 1 },
    [11] = { mapID = 11, name = "TEST-ONLY Wetlands", mapType = 3, parentMapID = 1 },
    [12] = { mapID = 12, name = "TEST-ONLY Westfall", mapType = 3, parentMapID = 1 },
    [13] = { mapID = 13, name = "TEST-ONLY Hidden", mapType = 3, parentMapID = 1 },
    [14] = { mapID = 14, name = "TEST-ONLY Durotar", mapType = 3, parentMapID = 1 },
  }
  C_Map.GetMapInfo = function(id) return __info[id] end
  C_Map.GetMapChildrenInfo = function(id) if id == 1 then return { __info[14], __info[12], __info[13], __info[11], __info[10] } end return {} end
  __levels = { [10] = { 18, 30 }, [11] = { 20, 30 }, [12] = { 10, 20 }, [14] = { 1, 10 } }
  C_Map.GetMapLevels = function(id) if id == 13 then return __wfgWorld.secret(), 30 end local l = __levels[id] if l then return l[1], l[2], 0, 0 end end
  __set, __requested = {}, {}
  C_Map.CanSetUserWaypointOnMap = function(id) return id ~= 99 end
  C_Map.SetUserWaypoint = function(p) __set[#__set + 1] = p end
  C_Map.GetUserWaypoint = function() return nil end
  UiMapPoint = { CreateFromCoordinates = function(id, x, y) return { id, x, y } end }
  __lines = {
    [10] = { { questID = 801, questName = "TEST-ONLY Wolves", x = 0.2, y = 0.2 }, { questID = 802, questName = "TEST-ONLY Bears", x = 0.21, y = 0.22 },
      { questID = 803, questName = "TEST-ONLY Owls", x = 0.23, y = 0.19 }, { questID = 804, questName = "TEST-ONLY Totem", x = 0.6, y = 0.62 } },
    [11] = { { questID = 811, questName = "TEST-ONLY Murlocs", x = 0.4, y = 0.4 } },
  }
  C_QuestLine = { GetAvailableQuestLines = function(id) return __lines[id] or {} end, RequestQuestLinesForMap = function(id) __requested[#__requested + 1] = id end }
  C_QuestLog.GetQuestsOnMap = function() return {} end
  __nodes = {
    [10] = { { name = "TEST-ONLY Astranaar", position = { x = 0.3, y = 0.3 }, faction = 2, isUndiscovered = false },
      { name = "TEST-ONLY Horde Camp", position = { x = 0.7, y = 0.7 }, faction = 1, isUndiscovered = false } },
    [11] = { { name = "TEST-ONLY Menethil", position = { x = 0.1, y = 0.6 }, faction = 0, isUndiscovered = true } },
  }
  C_TaxiMap = { GetTaxiNodesForMap = function(id) return __nodes[id] or {} end }
  __trivial = { [902] = true, [903] = true }
  C_QuestLog.IsQuestTrivial = function(id) return __trivial[id] == true end
  for _, q in ipairs({ { isHeader = true, title = "TEST-ONLY Ashenvale" }, { questID = 901, title = "TEST-ONLY Ash 1", level = 22 },
    { questID = 905, title = "TEST-ONLY Ash 2", level = 23 }, { isHeader = true, title = "TEST-ONLY Westfall" },
    { questID = 902, title = "TEST-ONLY West 1", level = 14 }, { questID = 903, title = "TEST-ONLY West 2", level = 15 },
    { questID = 904, title = "TEST-ONLY West 3", level = 19 }, { isHeader = true, title = "The Deadmines" },
    { questID = 906, title = "TEST-ONLY Defias", level = 22 } }) do __wfgWorld.addQuest(q) end
`;

// The Path card's title and lines (shown ones), and its buttons' labels.
const card = (addon) => addon.eval(`local c, out = Vanguard_PathCard, {}
  for i, fs in ipairs(c.lines) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  local labels = {} for i, b in ipairs(c.buttons) do if b:IsShown() then labels[#labels + 1] = b.text:GetText() end end
  return { shown = c:IsShown(), title = c.title:GetText(), lines = out, buttons = labels }`);

// Path ---------------------------------------------------------------------------------------------

it("path: the card lists the zones that fit your level, busiest first, with quests held, starts by camp and the flight point", () => {
  const addon = loggedIn(WORLD);
  addon.slash("path");
  const c = card(addon);
  expect([c.shown, c.title], "the card, titled with your level").toEqual([true, "Where next · level 24"]);
  expect(c.lines.slice(0, 4), "Ashenvale (2 held, 4 starts at 2 camps, its Alliance point known), then Wetlands (a neutral point not found yet); Westfall and Durotar are too low, a hidden range is never guessed").toEqual([
    "TEST-ONLY Ashenvale · levels 18 to 30", "2 quests held · 4 to pick up at 2 camps · you know the flight point",
    "TEST-ONLY Wetlands · levels 20 to 30", "0 quests held · 1 to pick up at 1 camp · flight point not found yet",
  ]);
  expect(c.lines.slice(4), "the dungeons in range with your quests for each, the zone you have outgrown most, and the note").toEqual([
    "The Deadmines · levels 17 to 26", "1 quest held for it", "Shadowfang Keep · levels 22 to 30", "No quests held for it yet",
    "You have outgrown 2 quests in TEST-ONLY Westfall", "Grey to you now", "From what the game knows, not a written route.",
  ]);
  expect(c.buttons, "Take me on each zone, Board on each dungeon (the group board runs), Show on the outgrown line").toEqual(["Take me", "Take me", "Board", "Board", "Show"]);
  expect(addon.eval("return __requested"), "the listed zones' quest lines are asked for").toEqual([10, 11]);
});

it("path: Take me points at the nearest camp's first pick-up where you stand, the biggest camp elsewhere", () => {
  const addon = loggedIn(WORLD);
  addon.slash("path");
  addon.eval("ns.Links.Open('path:take:1')");
  expect(addon.eval("return __set[1]"), "you stand on Ashenvale at 0.55: the camp near 0.6").toEqual([10, 0.6, 0.62]);
  expect(chatHas(addon, /Waypoint: .*TEST-ONLY Totem/), "chat says where").toBe(true);
  addon.eval("__wfgWorld.zone.mapId = 11 ns.Links.Open('path:take:1')");
  expect(addon.eval("return __set[2]"), "from another map: Ashenvale's biggest camp").toEqual([10, 0.2, 0.2]);
  addon.eval("__set = {} C_Map.CanSetUserWaypointOnMap = function() return false end ns.Links.Open('path:take:2')");
  expect(chatHas(addon, /Can't put a waypoint on TEST-ONLY Wetlands\./), "a map that takes no waypoint says so").toBe(true);
  addon.clearChat();
  addon.eval("ns.Links.Open('path:take:9')");
  expect(chatHas(addon, /Vanguard knows no quest to pick up there\./), "a zone the card doesn't list").toBe(true);
});

it("path: the quest log's Where next button opens the card beside the log, and Show opens the log on an outgrown quest", () => {
  const addon = loggedIn(WORLD);
  addon.slash("quests");
  expect(addon.eval("return Vanguard_QuestLog.whereNext:IsShown()"), "the button shows while Path runs").toBe(true);
  addon.eval('__opened = 0 ns.GetModule("QuestTracker").OpenFolds = function() __opened = __opened + 1 end');
  addon.eval("Vanguard_QuestLog.whereNext:Click()");
  expect(addon.eval("return __opened"), "the zones the game folded are opened, so their quests count").toBe(1);
  expect(addon.eval("local _, rel, point = Vanguard_PathCard:GetPoint(1) return { Vanguard_PathCard:IsShown(), rel == Vanguard_QuestLog, point }"), "beside the log").toEqual([true, true, "TOPRIGHT"]);
  addon.eval("Vanguard_QuestLog.whereNext:Click()");
  expect(addon.eval("return Vanguard_PathCard:IsShown()"), "a second press hides it").toBe(false);
  addon.eval("Vanguard_QuestLog:Hide() ns.Links.Open('path:grey:903')");
  expect(addon.eval("return { Vanguard_QuestLog:IsShown(), ns.GetModule('QuestLog').selected }"), "Show: the log open on that quest").toEqual([true, 903]);
  addon.eval("ns.SetModuleEnabled('Path', false) ns.GetModule('QuestLog').Refresh()");
  expect(addon.eval("return Vanguard_QuestLog.whereNext:IsShown()"), "Path off: no button").toBe(false);
});

it("path: the card follows the quest lines as they come, and says when the game gives no zone levels", () => {
  const addon = loggedIn(WORLD);
  addon.eval("__lines[11][2] = { questID = 812, questName = 'TEST-ONLY Raptors', x = 0.9, y = 0.9 }");
  addon.slash("path");
  addon.eval("__lines[11][3] = { questID = 813, questName = 'TEST-ONLY Crocs', x = 0.91, y = 0.9 }");
  addon.fire("QUESTLINE_UPDATE");
  addon.update(0);
  expect(card(addon).lines[3], "repainted with the new start").toBe("0 quests held · 3 to pick up at 2 camps · flight point not found yet");
  addon.eval("__lines[10], __lines[11][3] = {}, nil");
  expect(addon.eval("local out = {} for _, z in ipairs(ns.Path.Zones(24)) do out[#out + 1] = z.name end return out"), "as much to do in each: the lower zone first").toEqual(["TEST-ONLY Ashenvale", "TEST-ONLY Wetlands"]);
  addon.eval("Vanguard_PathCard:Hide() __levels = {}");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  addon.slash("path");
  expect(card(addon).lines[0], "no zone the client gives a range for").toBe("The game gives no level range for the zones here.");
  addon.eval("C_Map.GetBestMapForUnit = function() return nil end");
  expect(addon.eval("return #ns.Path.Zones(24)"), "the client won't say where you are: no zones").toBe(0);
});

it("path: the level-up card lists the zones for the new level with Zones to open the card", () => {
  const addon = loggedIn(WORLD);
  const lines = addon.eval("return ns.GetModule('LevelUpCard').Lines(23, 24)");
  const zones = lines.find((l) => l.link === "path:");
  expect(zones, "the zones line").toMatchObject({ text: "Where next: TEST-ONLY Ashenvale, TEST-ONLY Wetlands", label: "Zones" });
  addon.eval("ns.Links.Open('path:')");
  expect(addon.eval("return Vanguard_PathCard:IsShown()"), "its button opens the card").toBe(true);
  addon.eval("__levels = {}");
  expect(addon.eval("return ns.Path.LevelLine({ from = 23, to = 24 })"), "no zone: no line").toBeNull();
  addon.eval("ns.SetModuleEnabled('Path', false)");
  expect(addon.eval("return ns.Path.LevelLine({ from = 23, to = 24 })"), "Path off: no line").toBeNull();
  addon.clearChat();
  addon.slash("path");
  expect(chatHas(addon, /Path is off\. Switch it on under Modules > Quests\./), "/vg path says it is off").toBe(true);
});

it("H79-f-2 path: the open card is not repainted on each quest log update of a fight, but once when it ends", () => {
  const addon = loggedIn(WORLD);
  addon.slash("path");
  addon.update(0.1);
  addon.eval("__paints = 0 local paint = ns.Path.Paint ns.Path.Paint = function(...) __paints = __paints + 1 return paint(...) end");
  setCombat(addon, true);
  for (let i = 0; i < 5; i++) { addon.fire("QUEST_LOG_UPDATE"); addon.update(0.05); }
  expect(addon.eval("return __paints"), "nothing in the fight").toBe(0);
  setCombat(addon, false);
  addon.update(0.05);
  expect(addon.eval("return __paints"), "once when it ends").toBe(1);
});

it("path: hidden values are left out: your level, a quest title, a flight point's faction", () => {
  const addon = loggedIn(WORLD);
  addon.eval("__nodes[10] = { { name = 'TEST-ONLY X', position = { x = 0.3, y = 0.3 }, faction = __wfgWorld.secret(), isUndiscovered = false } }");
  expect(addon.eval("return ns.Path.Flight(10)"), "a hidden faction serves no side").toBeNull();
  addon.eval("UnitFactionGroup = function() return __wfgWorld.secret() end");
  expect(addon.eval("return ns.Path.Flight(11)"), "a hidden side: no flight point").toBeNull();
  addon.eval("__wfgWorld.addQuest({ isHeader = true, title = __wfgWorld.secret() }) __wfgWorld.addQuest({ questID = 907, title = 'TEST-ONLY Lost' })");
  expect(addon.eval("local n = 0 for _ in pairs(ns.Path.Log()) do n = n + 1 end return n"), "a hidden header keeps none of its quests").toBe(3);
  addon.eval("UnitLevel = function() return __wfgWorld.secret() end ns.Path.Show()");
  expect(card(addon).title, "a hidden level paints nothing").toBe("");
});

lifecycleCases("Path", (extra) => loggedIn(WORLD, { savedVariables: extra }));

it("path: Retail has no Path, no /vg path and no Where next button", () => {
  const addon = loggedIn(WORLD, { client: RETAIL_CLIENT });
  addon.slash("quests");
  expect(addon.eval("return { ns.GetModule('Path') == nil, Vanguard_QuestLog.whereNext:IsShown() }")).toEqual([true, false]);
});

// Map layers ---------------------------------------------------------------------------------------

// TEST-ONLY world map on map 10 (a 1000 x 700 canvas), its ScrollContainer, two dungeon doors on it, your places and
// finds there, and the client's spell names for the gathering casts.
const MAP = `
  WorldMapFrame = CreateFrame("Frame", "WorldMapFrame", UIParent)
  __canvas = CreateFrame("Frame", nil, WorldMapFrame)
  __canvas:SetSize(1000, 700)
  __mapID = 10
  WorldMapFrame.ScrollContainer = CreateFrame("Frame", nil, WorldMapFrame)
  WorldMapFrame.GetCanvas = function() return __canvas end
  WorldMapFrame.GetMapID = function() return __mapID end
  WorldMapFrame.OnMapChanged = function() end
  WorldMapFrame.OnCanvasScaleChanged = function() end
  WorldMapFrame:Hide()
  C_EncounterJournal = { GetDungeonEntrancesForMap = function(id) return id == 10 and {
    { name = "TEST-ONLY Blackfathom Deeps", position = { x = 0.14, y = 0.14 } }, { name = __wfgWorld.secret(), position = { x = 0.5, y = 0.5 } } } or {} end }
  __spells = { [2366] = "TEST-ONLY Herb Gathering", [2368] = "TEST-ONLY Herb Gathering", [2575] = "TEST-ONLY Mining", [3365] = "TEST-ONLY Opening", [133] = "TEST-ONLY Fireball" }
  C_Spell.GetSpellName = function(id) return __spells[id] end
  __now = 1000000
  time = function() return __now end
`;
// Your places and finds on map 10, and one of each elsewhere.
const KEPT = `
  VanguardDB.places = { next = 4, spots = {
    [1] = { k = "mailbox", z = "TEST-ONLY Ashenvale", m = 10, x = 0.31, y = 0.32, t = 999000 },
    [2] = { k = "flight", n = "TEST-ONLY Daelyth", z = "TEST-ONLY Ashenvale", m = 10, x = 0.3, y = 0.3, t = 999000 },
    [3] = { k = "vendor", n = "TEST-ONLY Elsewhere", z = "TEST-ONLY Wetlands", m = 11, x = 0.3, y = 0.3, t = 999000 } } }
  VanguardDB.finds = { spots = { { k = "herb", n = "TEST-ONLY Peacebloom", m = 10, x = 0.56, y = 0.56, c = 3, t = 999000 },
    { k = "ore", n = "TEST-ONLY Copper Vein", m = 11, x = 0.5, y = 0.5, c = 1, t = 999000 }, { k = "bogus" } } }
`;

// The pins drawn on the world map: [name, detail, x offset, y offset, alpha] each, sorted by name.
const pins = (addon) => addon.eval(`local ML, out = ns.MapLayers, {}
  for i = 1, ML.pins.used do local p = ML.pins[i] local _, _, _, x, y = p:GetPoint(1) out[i] = { p.spot.name, p.spot.detail, math.floor(x + 0.5), math.floor(y + 0.5), select(4, p.icon:GetVertexColor()) } end
  table.sort(out, function(a, b) return a[1] < b[1] end)
  return out`);

// Opens the world map and lets the pins draw.
const openMap = (addon) => { addon.eval("WorldMapFrame:Show()"); addon.update(0); };

it("map layers: the world map shows your side's flight points, dungeon doors, your places and your finds, and a click points the arrow", () => {
  const addon = loggedIn(WORLD + MAP + KEPT + CLICK_LUA);
  openMap(addon);
  expect(pins(addon), "a Horde point, a hidden door name, a flight master's place and other maps' spots are left out").toEqual([
    ["Mailbox (TEST-ONLY Ashenvale)", "Mailbox · last here today", 310, -224, 1],
    ["TEST-ONLY Astranaar", "Flight point", 300, -210, 1],
    ["TEST-ONLY Blackfathom Deeps", "Dungeon entrance", 140, -98, 1],
    ["TEST-ONLY Peacebloom", "Herb · found 3 times", 560, -392, 1],
  ]);
  addon.eval("ns.MapLayers.pins.Reset() WorldMapFrame:OnCanvasScaleChanged()");
  addon.update(0);
  expect(addon.eval("return ns.MapLayers.pins.used"), "a zoom draws them again").toBe(4);
  addon.eval("__mapID = 11 WorldMapFrame:OnMapChanged()");
  addon.update(0);
  expect(pins(addon).map((p) => [p[0], p[1], p[4]]), "a flight point not found yet is faint").toEqual([
    ["TEST-ONLY Copper Vein", "Ore · found once", 1], ["TEST-ONLY Elsewhere (TEST-ONLY Wetlands)", "Your merchant · last here today", 1],
    ["TEST-ONLY Menethil", "Flight point · not found yet", 0.5],
  ]);
  addon.eval("local p = ns.MapLayers.pins[1] p:GetScript('OnEnter')(p)");
  expect(addon.eval("return GameTooltip:IsShown()"), "hover: the tooltip").toBe(true);
  addon.eval("local p = ns.MapLayers.pins[1] p:GetScript('OnLeave')(p) p:Click()");
  expect([addon.eval("return { GameTooltip:IsShown(), __set[1] }")], "click: the arrow on it (the first pin, the flight point)").toEqual([[false, [11, 0.1, 0.6]]]);
});

it("map layers: the Layers menu on the map switches each layer and the coordinates, and so does the Map page", () => {
  const addon = loggedIn(WORLD + MAP + KEPT + CLICK_LUA);
  openMap(addon);
  addon.eval("Vanguard_MapLayers:GetChildren():Click()");
  expect(addon.eval("return Vanguard_MapLayersMenu:IsShown()"), "the menu opens over the button").toBe(true);
  const rows = addon.eval("local out = {} for _, r in ipairs({ Vanguard_MapLayersMenu:GetChildren() }) do out[#out + 1] = r.label:GetText() end return out");
  expect(rows, "one switch per layer").toEqual(["Flight points", "Dungeon doors", "Your places", "Your finds", "On the minimap too", "Coordinates on the world map"]);
  addon.eval("local r = { Vanguard_MapLayersMenu:GetChildren() } r[1]:Click() r[3]:Click() r[6]:Click()");
  addon.update(0.2);
  expect(pins(addon).map((p) => p[0]), "flight points and places off").toEqual(["TEST-ONLY Blackfathom Deeps", "TEST-ONLY Peacebloom"]);
  expect(addon.eval("return ns.GetModule('Waypoints').mapLine:GetText()"), "the coordinates off").toBe("");
  addon.eval("Vanguard_MapLayers:GetChildren():Click()");
  expect(addon.eval("return Vanguard_MapLayersMenu:IsShown()"), "a second press closes it").toBe(false);
  addon.eval('ns.Options.Show("map")');
  expect(addon.texts("Map layers").length > 0, "the Map page has the same card").toBe(true);
});

it("map layers: no pins while OpenMap draws the map, in a fight, or with the module off", () => {
  const addon = loggedIn(WORLD + MAP + KEPT);
  addon.eval("C_AddOns.IsAddOnLoaded = function(name) return name == 'OpenMap' end");
  openMap(addon);
  expect(addon.eval("return ns.MapLayers.pins.used"), "OpenMap").toBe(0);
  addon.eval("C_AddOns.IsAddOnLoaded = function() return false end");
  setCombat(addon, true);
  addon.eval("WorldMapFrame:Hide()");
  openMap(addon);
  expect(addon.eval("return ns.MapLayers.pins.used"), "in a fight").toBe(0);
  setCombat(addon, false);
  addon.update(0.1);
  expect(addon.eval("return ns.MapLayers.pins.used"), "back when the fight ends, the map still open").toBeGreaterThan(0);
  addon.eval("ns.SetModuleEnabled('MapLayers', false)");
  expect(addon.eval("return { ns.MapLayers.pins.used, #ns.MapLayers.Spots(10) }"), "off").toEqual([0, 0]);
  const late = loggedIn(WORLD + KEPT);
  late.eval(MAP);
  late.fire("ADDON_LOADED", "TEST-ONLY Other");
  late.fire("ADDON_LOADED", "Blizzard_WorldMap");
  openMap(late);
  expect(late.eval("return ns.MapLayers.pins.used"), "a map that loads late gets its pins").toBe(4);
});

it("map layers: your gathering is remembered for every character, close finds count up, and the Remembered tab can forget them", () => {
  const addon = loggedIn(WORLD + MAP + CLICK_LUA);
  // One gathering cast: sent at a target, then succeeded.
  const cast = (target, guid, spell) => {
    addon.fire("UNIT_SPELLCAST_SENT", "player", target, guid, spell);
    addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", guid, spell);
  };
  cast("TEST-ONLY Peacebloom", "Cast-1", 2368);
  addon.eval("__wfgWorld.zone.x = 0.553");
  cast("TEST-ONLY Peacebloom", "Cast-2", 2366);
  cast("TEST-ONLY Copper Vein", "Cast-3", 2575);
  cast("TEST-ONLY Fireball target", "Cast-4", 133);
  addon.eval("__wfgWorld.items[5523] = { name = 'TEST-ONLY Lockbox' } __wfgWorld.bags[0][1] = { itemID = 5523, count = 1 }");
  cast("TEST-ONLY Lockbox", "Cast-5", 3365);
  cast("TEST-ONLY Battered Chest", "Cast-6", 3365);
  addon.fire("UNIT_SPELLCAST_SENT", "player", "TEST-ONLY Silverleaf", "Cast-7", 2366);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "Cast-other", 2366);
  addon.eval("__s = __wfgWorld.secret()");
  addon.fire("UNIT_SPELLCAST_SENT", "player", "TEST-ONLY Hidden", addon.eval("return __s"), 2366);
  const finds = addon.eval("local out = {} for _, f in ipairs(VanguardDB.finds.spots) do out[#out + 1] = { f.k, f.n, f.c } end return out");
  expect(finds, "one Peacebloom found twice, the vein, the chest; no other cast, no box from the bags, no unfinished cast").toEqual([
    ["herb", "TEST-ONLY Peacebloom", 2], ["ore", "TEST-ONLY Copper Vein", 1], ["chest", "TEST-ONLY Battered Chest", 1],
  ]);
  setCombat(addon, true);
  cast("TEST-ONLY Earthroot", "Cast-8", 2366);
  setCombat(addon, false);
  addon.eval("__wfgWorld.zone.mapId = nil");
  cast("TEST-ONLY Earthroot", "Cast-9", 2366);
  expect(addon.eval("return #VanguardDB.finds.spots"), "nothing in a fight or where the client won't say where you are").toBe(3);
  addon.slash("remembers");
  expect(addon.texts("Herbs, ore and chests you found: 3").length, "the Remembered tab's line").toBe(1);
  addon.eval("ns.MapFinds.Forget()");
  expect(addon.eval("return ns.MapFinds.Count()"), "forgotten").toBe(0);
});

it("map layers: past the most finds kept, the oldest go", () => {
  const addon = loggedIn(WORLD + MAP);
  addon.eval(`ns.MapFinds.MAX, ns.MapFinds.KEEP = 4, 0.5
    for i = 1, 5 do ns.MapFinds.Remember({ k = "herb", n = "TEST-ONLY Herb " .. i, m = 10, x = i / 10, y = 0.5, c = 1, t = i }) end`);
  expect(addon.eval("local out = {} for _, f in ipairs(VanguardDB.finds.spots) do out[#out + 1] = f.t end return out"), "the newest half kept").toEqual([5, 4]);
});

it("map layers: the minimap marks the spots inside it, rests in a fight, and goes with its switch", () => {
  const addon = loggedIn(WORLD + MAP + KEPT + `
    C_Minimap = C_Minimap or {}
    C_Minimap.GetViewRadius = function() return 200 end
    ns.QuestArrow.WorldSize = function() return 1000, 1000, true end
  `);
  addon.update(1.1);
  // How many minimap marks show.
  const marks = () => addon.eval("local n = 0 for _, m in ipairs(ns.MapLayers.marks) do if m:IsShown() then n = n + 1 end end return n");
  expect(marks(), "the Peacebloom (10 yards off) and Astranaar's point (250 yards: past the edge, no mark)").toBe(1);
  addon.eval("__wfgWorld.zone.x, __wfgWorld.zone.y = 0.32, 0.31");
  addon.update(1.1);
  expect(marks(), "by Astranaar: the point, the mailbox and the door (inside the square minimap's corner); the herb is past the edge").toBe(3);
  setCombat(addon, true);
  addon.eval("__wfgWorld.zone.x, __wfgWorld.zone.y = 0.56, 0.56");
  addon.update(1.1);
  expect(marks(), "in a fight the marks stay").toBe(3);
  setCombat(addon, false);
  addon.eval("ns.Settings('MapLayers').minimap = false ns.MapLayers.MinimapChanged()");
  expect(marks(), "switched off: none").toBe(0);
  addon.eval("ns.Settings('MapLayers').minimap = true __wfgWorld.zone.mapId = 11");
  addon.fire("ZONE_CHANGED_NEW_AREA");
  addon.update(0.3);
  expect(addon.eval("return ns.MapLayers.minimapMap"), "a new zone is read at once").toBe(11);
});

it("H79-f-3 map layers: with 'On the minimap too' off the minimap's tickers stop, and start again with it", () => {
  const addon = loggedIn(WORLD + MAP + KEPT);
  // Whether each minimap ticker job runs: the read, the redraw.
  const jobs = () => addon.eval("local j = ns.ticker.vgJobs return { j['map layers minimap read'] ~= nil, j['map layers minimap'] ~= nil }");
  expect(jobs(), "on: both run").toEqual([true, true]);
  addon.eval("ns.Settings('MapLayers').minimap = false ns.MapLayers.MinimapChanged()");
  addon.eval(`__reads, __draws = 0, 0 local r, d = ns.MapLayers.ReadMinimap, ns.MapLayers.DrawMinimap
    ns.MapLayers.ReadMinimap = function(...) __reads = __reads + 1 return r(...) end
    ns.MapLayers.DrawMinimap = function(...) __draws = __draws + 1 return d(...) end`);
  for (let i = 0; i < 10; i++) addon.update(0.1);
  expect([jobs(), addon.eval("return { __reads, __draws }")], "off: neither runs").toEqual([[false, false], [0, 0]]);
  addon.eval("ns.Settings('MapLayers').minimap = true ns.MapLayers.MinimapChanged() __reads, __draws = 0, 0");
  for (let i = 0; i < 10; i++) addon.update(0.1);
  expect(jobs(), "on again: both run").toEqual([true, true]);
  expect(addon.eval("return __draws") > 0, "and draw").toBe(true);
});

lifecycleCases("MapLayers", (extra) => loggedIn(WORLD + MAP + KEPT, { savedVariables: extra }));
