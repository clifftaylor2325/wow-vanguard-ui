-- `/vg probe journal`, `/vg probe zones` and `/vg probe groups`: three runs that ask the client what three later
-- features would be built on, for Cliff to run once each before they are. journal: whether the game's dungeon
-- journal holds anything on WoW Forever (its tiers, its dungeons and raids, the bosses on this map, the doors on it,
-- and one dungeon's first boss and loot), for a "what drops for me" list. zones: the level range the client gives
-- each zone of this continent, and this map's quest lines, quests, flight points and dungeon doors, for a "where to
-- level next" list and the map. groups: what the game's own group list gives (its categories and activities, your
-- listing, and the search results it holds), for a group board that reads it beside chat. The search and listing
-- calls are only looked for, never called: the client restricts them. Each read is made in a pcall; a secret is
-- printed as "hidden" and never compared, and a table by its fields. journal selects one dungeon in the journal
-- (while its window is closed), which is all any of them changes; the lines go to the copy box and to
-- SavedVariables (VanguardDB.probe.journal, .zones, .groups).

local ADDON, ns = ...
local L = ns.L

local P = ns.Probe

-- How many fields of a structure a line shows, the most zones listed, the most dungeons or raids counted, the group
-- categories and held search results read, and how many maps up the continent is looked for.
P.WORLD_FIELDS, P.ZONE_CAP, P.JOURNAL_CAP, P.GROUP_CATEGORIES, P.GROUP_RESULTS, P.MAP_STEPS = 12, 60, 80, 8, 3, 4
-- A continent's map type (Enum.UIMapType.Continent), and the game's journal addon.
P.CONTINENT, P.JOURNAL_ADDON = 2, "Blizzard_EncounterJournal"
-- The names only looked for: the journal's other selectors, and the group list's restricted and older calls.
P.JOURNAL_HAVE = { "EJ_SelectEncounter", "EJ_SetLootFilter", "EJ_SetDifficulty", "EJ_GetInstanceInfo", "C_EncounterJournal.GetLootInfo",
  "C_EncounterJournal.GetSlotFilter" }
P.GROUP_HAVE = { "C_LFGList.Search", "C_LFGList.CreateListing", "C_LFGList.UpdateListing", "C_LFGList.RemoveListing", "C_LFGList.ApplyToGroup",
  "C_LFGList.ClearSearchResults", "C_LFGList.SetSearchToActivity" }
-- The reads of one map that answer with a list: its quest lines, quests, flight points, points of interest and doors.
P.MAP_LISTS = { "C_QuestLine.GetAvailableQuestLines", "C_QuestLog.GetQuestsOnMap", "C_TaxiMap.GetTaxiNodesForMap", "C_AreaPoiInfo.GetAreaPOIForMap",
  "C_EncounterJournal.GetDungeonEntrancesForMap" }
-- The game's own group windows looked for.
P.GROUP_FRAMES = { "LFGListFrame", "PVEFrame", "GroupFinderFrame", "LFGParentFrame" }

-- Text -------------------------------------------------------------------------------------------------------------

-- A value inside a line: a secret as "hidden", a string quoted, a table by its length, the rest as it prints.
local function brief(v)
  if ns.IsSecret(v) then return "hidden" end
  if type(v) == "string" then return "'" .. v:sub(1, 40) .. "'" end
  return type(v) == "table" and ("table of " .. #v) or tostring(v)
end

-- The names of a plain table's fields, sorted.
local function fieldNames(t)
  local keys = {}
  for key in pairs(t) do
    if type(key) == "string" then keys[#keys + 1] = key end
  end
  table.sort(keys)
  return keys
end

-- A structure's fields as text, at most P.WORLD_FIELDS of them: "minLevel=17, name='Deadmines'".
local function fieldsText(t)
  local keys, out = fieldNames(t), {}
  for i = 1, math.min(#keys, P.WORLD_FIELDS) do out[i] = keys[i] .. "=" .. brief(t[keys[i]]) end
  return #out > 0 and table.concat(out, ", ") or "empty table"
end

-- A plain table as text: a list by its length and its first entry, a structure by its fields.
local function tableText(t)
  if #t == 0 then return fieldsText(t) end
  local first = ns.PlainTable(t[1])
  return #t .. " listed, first: " .. (first and fieldsText(first) or brief(t[1]))
end

-- Reads -------------------------------------------------------------------------------------------------------------

-- A read made in a pcall: whether it could be made (false when the client lacks it or it failed), then its answers.
local function ask(name, ...)
  local fn = ns.GuideData.Find(name)
  if not fn then return false end
  return pcall(fn, ...)
end

-- One line for a read that answers with a table (a list or a structure): missing, the error, or what it holds; then
-- the plain table itself for the caller's next read (nil without one).
local function tableRow(name, ...)
  local label = P.Label(name, { ... })
  if not ns.GuideData.Find(name) then return label .. ": missing" end
  local ok, value = ask(name, ...)
  if not ok then return label .. ": present, error " .. P.ErrText(value) end
  local plain = ns.PlainTable(value)
  return label .. ": present, " .. (plain and tableText(plain) or brief(value)), plain
end

-- A line to a report, indented.
local function add(out, line)
  out[#out + 1] = "  " .. line
end

-- The lines saying whether each of some names exists, to a report.
local function addHave(out, names)
  for _, name in ipairs(names) do add(out, P.Has(name)) end
end

-- A finished run of the probe named `key` (the word typed): the report in the copy box and kept in SavedVariables
-- under it, and its tally in chat.
local function publish(key, lines)
  VanguardDB.probe = type(VanguardDB.probe) == "table" and VanguardDB.probe or {}
  VanguardDB.probe[key] = lines
  ns.ShowText(ns.Format(L["Vanguard {name} probe  Ctrl+C to copy"], { name = key }), table.concat(lines, "\n"))
  ns.Chat(ns.Format(L["The {name} probe is done: {tally}. Saved in Vanguard.lua (SavedVariables) as probe.{name}."], { name = key, tally = P.Tally(lines) }))
end

-- The map the player is on as a plain number, nil when the client gives none or hides it.
local function playerMap()
  local ok, map = ask("C_Map.GetBestMapForUnit", "player")
  return ok and ns.PlainNumber(map) or nil
end

-- Journal -----------------------------------------------------------------------------------------------------------

-- How many dungeons (or raids) the journal lists: EJ_GetInstanceByIndex counted until it gives no plain id.
local function journalCount(raids)
  local count = 0
  for i = 1, P.JOURNAL_CAP do
    local ok, id = ask("EJ_GetInstanceByIndex", i, raids)
    if not (ok and ns.PlainNumber(id)) then break end
    count = i
  end
  return count
end

-- The journal's id for the instance the player is in, nil outside one or when the client hides it. The journal
-- answers 0 for a map that is no instance of its own (a continent), which is none too.
local function hereInstance()
  local ok, _, _, _, _, _, _, _, mapID = ask("GetInstanceInfo")
  local plain = ok and ns.PlainNumber(mapID)
  if not plain then return nil end
  local found, id = ask("C_EncounterJournal.GetInstanceForGameMap", plain)
  local here = found and ns.PlainNumber(id)
  return here and here > 0 and here or nil
end

-- The instance the selection reads ask about: the one the player is in (third answer true), else the journal's
-- first dungeon.
local function journalInstance()
  local here = hereInstance()
  if here then return here, "the instance you are in", true end
  local ok, id = ask("EJ_GetInstanceByIndex", 1, false)
  return ok and ns.PlainNumber(id) or nil, "the journal's first dungeon"
end

-- Whether the game's journal window is open (its selection is then the player's, and left alone).
local function journalOpen()
  local frame = _G.EncounterJournal
  return type(frame) == "table" and type(frame.IsShown) == "function" and ns.IsTrue(frame:IsShown())
end

-- The journal's shape: its addon, its tiers and how many dungeons and raids it lists.
local function journalShape(out)
  add(out, P.Row("C_AddOns.IsAddOnLoaded", P.JOURNAL_ADDON))
  add(out, P.Row("EJ_GetNumTiers"))
  add(out, P.Row("EJ_GetCurrentTier"))
  add(out, P.Row("EJ_GetTierInfo", 1))
  add(out, P.Row("EJ_GetInstanceByIndex", 1, false))
  add(out, P.Row("EJ_GetInstanceByIndex", 1, true))
  add(out, string.format("journal lists: %d dungeons, %d raids", journalCount(false), journalCount(true)))
end

-- What the journal says of where the player is: the instance, the bosses and the dungeon doors on this map.
local function journalHere(out)
  local map = playerMap()
  add(out, P.Row("GetInstanceInfo"))
  add(out, "map: " .. tostring(map))
  if not map then return end
  add(out, (tableRow("C_EncounterJournal.GetEncountersOnMap", map)))
  add(out, (tableRow("C_EncounterJournal.GetDungeonEntrancesForMap", map)))
end

-- The first boss's section of the selected instance: its line, then the section's own (its root section is the
-- fourth answer of EJ_GetEncounterInfoByIndex).
local function journalBoss(out)
  local ok, _, _, _, section = ask("EJ_GetEncounterInfoByIndex", 1)
  local plain = ok and ns.PlainNumber(section)
  add(out, P.Row("EJ_GetEncounterInfoByIndex", 1))
  add(out, plain and (tableRow("C_EncounterJournal.GetSectionInfo", plain)) or "C_EncounterJournal.GetSectionInfo: not called (no plain section)")
end

-- One instance selected in the journal, then its first boss and its loot.
local function journalSelected(out, id)
  add(out, P.Row("C_EncounterJournal.InstanceHasLoot", id))
  add(out, P.Row("EJ_SelectInstance", id))
  journalBoss(out)
  add(out, P.Row("EJ_GetNumLoot"))
  add(out, (tableRow("C_EncounterJournal.GetLootInfoByIndex", 1)))
  add(out, (tableRow("C_EncounterJournal.GetLootInfoByIndex", 1, 1)))
end

-- The selection part of the journal report: skipped with the journal window open, or with no instance to ask about.
-- True when it was made for the instance the player is in.
local function journalSelection(out)
  if journalOpen() then return add(out, "selection: not made (the journal window is open; close it and type this again)") end
  local id, which, inside = journalInstance()
  if not id then return add(out, "selection: not made (no plain instance id)") end
  add(out, "selection: " .. which .. " (" .. id .. ")")
  journalSelected(out, id)
  return inside
end

-- The whole journal report, as lines, and whether its selection was made for the instance the player is in.
function P.JournalLines()
  local out = { "Vanguard journal probe", "in combat: " .. tostring(ns.InCombat()) }
  journalShape(out)
  journalHere(out)
  local inside = journalSelection(out)
  addHave(out, P.JOURNAL_HAVE)
  return out, inside
end

-- /vg probe journal: the report in the copy box, kept in SavedVariables, and the tally in chat. The step is the run
-- inside a dungeon, so only a selection made for the instance the player is in counts as its check.
function P.Journal()
  local lines, inside = P.JournalLines()
  publish("journal", lines)
  ns.Witness("33.1260", inside or nil)
end

-- Zones -------------------------------------------------------------------------------------------------------------

-- A map's info as a plain table, nil when the client gives none.
local function mapInfo(map)
  local ok, info = ask("C_Map.GetMapInfo", map)
  return ok and ns.PlainTable(info) or nil
end

-- The continent a map lies on: the map itself or the first of its parents of the continent type, nil when none is
-- found within P.MAP_STEPS maps up.
local function continentOf(map)
  for _ = 1, P.MAP_STEPS do
    local info = map and mapInfo(map)
    if not info then return nil end
    if ns.PlainNumber(info.mapType) == P.CONTINENT then return map end
    map = ns.PlainNumber(info.parentMapID)
  end
end

-- "levels 10 to 20", "levels: returned nothing" or the error: what C_Map.GetMapLevels says of a map.
local function levelsText(map)
  local ok, low, high = ask("C_Map.GetMapLevels", map)
  if not ok then return "levels: missing or error" end
  if not ns.IsSecret(low) and low == nil then return "levels: returned nothing" end
  return "levels " .. brief(low) .. " to " .. brief(high)
end

-- "zone 'Westfall' (52, type 3): levels 10 to 20": one child map of the continent.
local function zoneLine(info)
  local id = ns.PlainNumber(info.mapID)
  local levels = id and levelsText(id) or "levels: not asked (no plain id)"
  return string.format("zone %s (%s, type %s): %s", brief(info.name), tostring(id), brief(info.mapType), levels)
end

-- The continent's zones, each with its level range, at most P.ZONE_CAP of them.
local function zoneLines(out, continent)
  local line, zones = tableRow("C_Map.GetMapChildrenInfo", continent)
  add(out, line)
  for i = 1, math.min(zones and #zones or 0, P.ZONE_CAP) do
    local info = ns.PlainTable(zones[i])
    add(out, info and zoneLine(info) or "zone " .. i .. ": " .. brief(zones[i]))
  end
end

-- Whether the world map can say where the cursor is on it (looked for, never called).
local function cursorLine()
  local map = _G.WorldMapFrame
  local has = type(map) == "table" and type(map.GetNormalizedCursorPosition) == "function"
  return "WorldMapFrame.GetNormalizedCursorPosition: " .. (has and "present (not called)" or "missing")
end

-- What this map holds for a route: its level range, quest lines, quests, flight points, points of interest and
-- dungeon doors.
local function mapLines(out, map)
  add(out, (tableRow("C_Map.GetMapInfo", map)))
  add(out, P.Row("C_Map.GetMapLevels", map))
  add(out, P.Row("C_QuestLine.RequestQuestLinesForMap", map))
  for _, name in ipairs(P.MAP_LISTS) do add(out, (tableRow(name, map))) end
end

-- The whole zones report, as lines.
function P.ZoneLines()
  local out = { "Vanguard zones probe", "in combat: " .. tostring(ns.InCombat()) }
  local map = playerMap()
  local continent = continentOf(map)
  add(out, P.Row("UnitLevel", "player"))
  add(out, "map: " .. tostring(map) .. ", continent: " .. tostring(continent))
  if map then mapLines(out, map) end
  if continent then zoneLines(out, continent) end
  add(out, cursorLine())
  return out, continent
end

-- /vg probe zones: the report in the copy box, kept in SavedVariables, and the tally in chat.
function P.Zones()
  local lines, continent = P.ZoneLines()
  publish("zones", lines)
  ns.Witness("33.1261", continent ~= nil or nil)
end

-- Groups ------------------------------------------------------------------------------------------------------------

-- One category's lines: its info, the activities it lists, and the first activity's info.
local function categoryLines(out, id)
  add(out, (tableRow("C_LFGList.GetLfgCategoryInfo", id)))
  local line, activities = tableRow("C_LFGList.GetAvailableActivities", id)
  add(out, line)
  local first = activities and ns.PlainNumber(activities[1])
  if first then add(out, (tableRow("C_LFGList.GetActivityInfoTable", first))) end
end

-- The group list's categories, at most P.GROUP_CATEGORIES of them, each with its activities.
local function categoriesLines(out)
  local line, categories = tableRow("C_LFGList.GetAvailableCategories")
  add(out, line)
  for i = 1, math.min(categories and #categories or 0, P.GROUP_CATEGORIES) do
    local id = ns.PlainNumber(categories[i])
    if id then categoryLines(out, id) end
  end
end

-- The search results the client holds (from the player's own last search in the game's window): how many, and the
-- first P.GROUP_RESULTS groups and their leaders. Returns how many it holds.
local function resultLines(out)
  local ok, _, ids = ask("C_LFGList.GetSearchResults")
  local held = ok and ns.PlainTable(ids) or {}
  add(out, P.Row("C_LFGList.GetSearchResults"))
  for i = 1, math.min(#held, P.GROUP_RESULTS) do
    local id = ns.PlainNumber(held[i])
    if id then add(out, (tableRow("C_LFGList.GetSearchResultInfo", id))) end
    if id then add(out, (tableRow("C_LFGList.GetSearchResultLeaderInfo", id))) end
  end
  return #held
end

-- Whether the game's group list is on for this character, and which of its windows exist.
local function groupSwitches(out)
  add(out, P.Row("C_LFGList.IsPremadeGroupFinderEnabled"))
  add(out, P.Row("C_LFGList.GetPremadeGroupFinderStyle"))
  add(out, P.Row("C_LFGInfo.CanPlayerUsePremadeGroup"))
  add(out, P.Row("C_LFGList.IsPlayerAuthenticatedForLFG"))
  for _, name in ipairs(P.GROUP_FRAMES) do add(out, P.Frame(name)) end
end

-- The whole groups report, as lines, and how many search results the client held.
function P.GroupLines()
  local out = { "Vanguard groups probe", "in combat: " .. tostring(ns.InCombat()) }
  groupSwitches(out)
  categoriesLines(out)
  add(out, P.Row("C_LFGList.HasActiveEntryInfo"))
  add(out, (tableRow("C_LFGList.GetActiveEntryInfo")))
  local held = resultLines(out)
  if held == 0 then add(out, "no search results held: open the game's group window, search once, and type this again") end
  addHave(out, P.GROUP_HAVE)
  return out, held
end

-- /vg probe groups: the report in the copy box, kept in SavedVariables, and the tally in chat.
function P.Groups()
  local lines, held = P.GroupLines()
  publish("groups", lines)
  ns.Witness("33.1262", held > 0 or nil)
end
