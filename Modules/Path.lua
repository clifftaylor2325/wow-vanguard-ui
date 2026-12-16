-- Path: one card that answers "where do I go now", from what the game knows, live (no route from anyone else, so it
-- will not match a written levelling guide). It lists the zones of your continent whose level range (the client's
-- map levels) fits your level, and for each: the quests you hold there (the quest log's header for the zone), the
-- quests the game says start there that you have not taken (Quest guidance's quest-start pins), grouped by camp,
-- and whether you know its flight point. Take me points the arrow at the first pick-up of the nearest camp (the
-- biggest when you are in another zone). Under the zones: the dungeons in range (the group board's own table) with
-- the quests you hold for each, and the zone where you have outgrown the most quests (grey to you now).
-- The quest log's Where next button, the level-up card's Zones line and /vg path open it. Nothing is stored; a value
-- the client hides is left out, and a zone the client gives no level range for is never guessed. WoW Forever only.

local ADDON, ns = ...
local L = ns.L

local PA = ns.Module("Path", { clients = { forever = true }, defaults = {}, live = true })
ns.Path = PA

ns.Options.MODULE_INFO.Path = { L["Path"],
  L["Where next: the zones that fit your level, with your quests, the quests to pick up and the flight point, the dungeons in range and the quests you have outgrown."] }

-- WoW Forever only: on another client the module isn't registered and the rest of this file doesn't load.
if not ns.ClientAllows(PA) then return end

-- How many levels above you a zone may start and still fit; how many zones and dungeons the card lists; how far
-- apart (a share of the map) two quest starts may be and count as one camp; how many maps up the continent is looked for.
PA.AHEAD, PA.ZONES, PA.DUNGEONS, PA.CAMP, PA.MAP_STEPS = 2, 4, 2, 0.05, 4
-- The map types (Enum.UIMapType): a continent, and a zone.
PA.CONTINENT, PA.ZONE = 2, 3

-- The map -----------------------------------------------------------------------------------------

-- A map's info as a plain table, nil when the client gives none.
local function mapInfo(map)
  return ns.PlainTable(ns.CallIf(C_Map, "GetMapInfo", map))
end

-- The continent a map lies on: the map itself or the first of its parents of the continent type, nil when none is
-- found within PA.MAP_STEPS maps up.
function PA.Continent(map)
  for _ = 1, PA.MAP_STEPS do
    local info = map and mapInfo(map)
    if not info then return nil end
    if ns.PlainNumber(info.mapType) == PA.CONTINENT then return map end
    map = ns.PlainNumber(info.parentMapID)
  end
end

-- A zone's level range as the client gives it (low, high), nil when it gives none or hides it.
function PA.Levels(mapID)
  local low, high = ns.CallIf(C_Map, "GetMapLevels", mapID)
  low, high = ns.PlainNumber(low), ns.PlainNumber(high)
  if low and high and low >= 1 and high >= low then return low, high end
end

-- Whether a level range fits a level: it starts at most PA.AHEAD levels above it and has a level left above it.
function PA.Fits(low, high, level)
  return low <= level + PA.AHEAD and high > level
end

-- Your quest log ----------------------------------------------------------------------------------

-- The entry for a header title, made the first time (nil for a title the client hides).
local function headerFor(out, title)
  if not title then return nil end
  out[title] = out[title] or { held = 0, grey = {} }
  return out[title]
end

-- The quest log by its headers: { [header title] = { held = quests under it, grey = their ids the game calls trivial } }.
function PA.Log()
  local out, under = {}, nil
  for i = 1, ns.PlainNumber(ns.CallIf(C_QuestLog, "GetNumQuestLogEntries")) or 0 do
    local info = ns.PlainTable(ns.CallIf(C_QuestLog, "GetInfo", i))
    if info and ns.IsTrue(info.isHeader) then under = headerFor(out, ns.PlainText(info.title))
    elseif under and info and not ns.IsTrue(info.isHidden) then PA.Count(under, ns.PlainNumber(info.questID)) end
  end
  return out
end

-- Counts one quest under its header: held, and grey when the game calls it trivial for you.
function PA.Count(header, questID)
  header.held = header.held + 1
  if questID and ns.IsTrue(ns.CallIf(C_QuestLog, "IsQuestTrivial", questID)) then header.grey[#header.grey + 1] = questID end
end

-- How many quests you hold under a header (0 for none).
local function held(log, title)
  return log[title] and log[title].held or 0
end

-- Quest starts and camps --------------------------------------------------------------------------

-- Whether a start lies within PA.CAMP of a camp's first start.
local function near(camp, s)
  local dx, dy = camp[1].x - s.x, camp[1].y - s.y
  return dx * dx + dy * dy <= PA.CAMP * PA.CAMP
end

-- The quest starts grouped by camp: each start joins the first camp near it, else starts one; biggest camp first.
function PA.Camps(starts)
  local camps = {}
  for _, s in ipairs(starts) do
    local camp
    for _, c in ipairs(camps) do camp = camp or (near(c, s) and c) end
    if camp then camp[#camp + 1] = s else camps[#camps + 1] = { s } end
  end
  table.sort(camps, function(a, b) return #a > #b end)
  return camps
end

-- The quests the game says start on a zone's map that you have not taken (Quest guidance's own list).
local function starts(mapID)
  return ns.QuestGuide.Starts(mapID)
end

-- Flight points -----------------------------------------------------------------------------------

-- A flight point's state merged into what was found so far: "known" once one is found, "new" for one not found yet.
function PA.FlightState(undiscovered, found)
  if ns.IsSecret(undiscovered) or undiscovered == nil then return found end
  return undiscovered and found ~= "known" and "new" or "known"
end

-- Your side's flight point on a zone (Map layers says which serve your side): "known" when you have found one, "new"
-- when there is one you have not, nil when the zone has none for you or the client won't say.
function PA.Flight(mapID)
  local ML, found = ns.MapLayers, nil
  local side = ML.Side()
  for _, node in ipairs(side and ns.CallIf(C_TaxiMap, "GetTaxiNodesForMap", mapID) or {}) do
    if type(node) == "table" and ML.Serves(node, side) then found = PA.FlightState(node.isUndiscovered, found) end
    if found == "known" then return found end
  end
  return found
end

-- The zones ---------------------------------------------------------------------------------------

-- One zone of the continent for your level: { mapID, name, low, high, held, starts, camps, flight }, nil when it
-- doesn't fit or the client gives no level range or name for it.
function PA.Zone(info, level, log)
  local mapID, name = ns.PlainNumber(info.mapID), ns.PlainText(info.name)
  if not (mapID and name) then return nil end
  local low, high = PA.Levels(mapID)
  if not (low and PA.Fits(low, high, level)) then return nil end
  local list = starts(mapID)
  return { mapID = mapID, name = name, low = low, high = high, held = held(log, name), starts = list, camps = PA.Camps(list), flight = PA.Flight(mapID) }
end

-- Zones with more to do first (quests held and to pick up), then the lowest.
local function busier(a, b)
  local wa, wb = a.held + #a.starts, b.held + #b.starts
  if wa ~= wb then return wa > wb end
  return a.low < b.low
end

-- The continent's zones that fit a level, busiest first, at most PA.ZONES; none when the client won't say where you are.
function PA.Zones(level, log)
  local continent, out = PA.Continent(ns.PlainNumber(ns.CallIf(C_Map, "GetBestMapForUnit", "player"))), {}
  for _, info in ipairs(continent and ns.CallIf(C_Map, "GetMapChildrenInfo", continent, PA.ZONE) or {}) do
    local zone = type(info) == "table" and PA.Zone(info, level, log or PA.Log())
    if zone then out[#out + 1] = zone end
  end
  table.sort(out, busier)
  for i = #out, PA.ZONES + 1, -1 do out[i] = nil end
  return out
end

-- Asks the client for the quest lines of each zone listed (they come back as QUESTLINE_UPDATE).
function PA.Request(zones)
  for _, zone in ipairs(zones) do ns.CallIf(C_QuestLine, "RequestQuestLinesForMap", zone.mapID) end
end

-- Take me -----------------------------------------------------------------------------------------

-- The camp to go to on a zone: the one nearest you when you stand on that map, else the biggest.
function PA.Camp(zone)
  local map, x, y = ns.Places.Here()
  if map ~= zone.mapID then return zone.camps[1] end
  local best, far
  for _, camp in ipairs(zone.camps) do
    local d = (camp[1].x - x) ^ 2 + (camp[1].y - y) ^ 2
    if not far or d < far then best, far = camp, d end
  end
  return best
end

-- Points the arrow at the first pick-up of a zone's camp (chat says where); chat says why when it can't.
function PA.TakeMe(i)
  local zone = PA.shown and PA.shown[tonumber(i)]
  local camp = zone and PA.Camp(zone)
  if not camp then return ns.Chat(L["Vanguard knows no quest to pick up there."]) end
  local s = camp[1]
  if not ns.GetModule("Waypoints").PointAt(zone.mapID, s.x, s.y, s.name or zone.name) then
    ns.Chat(ns.Format(L["Can't put a waypoint on {place}."], { place = zone.name }))
  end
  ns.Witness("33.1276")
end

-- The card's lines ---------------------------------------------------------------------------------

-- Town run's count words (Modules/TownRun.lua).
local function counted(n, one, many, values)
  return ns.GetModule("TownRun").Counted(n, one, many, values)
end

-- "levels 18 to 30" for a range.
local function levels(low, high)
  return ns.Format(L["levels {low} to {high}"], { low = low, high = high })
end

-- What a flight point state says.
PA.FLIGHT = { known = L["you know the flight point"], new = L["flight point not found yet"] }

-- Under a zone: "4 quests held · 9 to pick up at 3 camps · you know the flight point".
local function zoneDetail(zone)
  local parts = { counted(zone.held, L["1 quest held"], L["{count} quests held"]) }
  if #zone.starts > 0 then
    parts[2] = counted(#zone.starts, L["1 to pick up"], L["{count} to pick up"]) .. " " .. counted(#zone.camps, L["at 1 camp"], L["at {count} camps"])
  end
  parts[#parts + 1] = PA.FLIGHT[zone.flight]
  return table.concat(parts, " · ")
end

-- A zone's line: its name and level range, what there is to do, and Take me while it has a start to point at.
local function zoneLine(zone, i)
  local line = { text = zone.name .. " · " .. levels(zone.low, zone.high), detail = zoneDetail(zone) }
  if #zone.camps > 0 then line.link, line.label = "path:take:" .. i, L["Take me"] end
  return line
end

-- The dungeons in range of a level (the group board's table; its raids, one level only, left out), at most PA.DUNGEONS.
local function dungeonsFor(level)
  local out = {}
  for _, d in ipairs(ns.GetModule("GroupBoard").DUNGEONS) do
    if d[2] < d[3] and PA.Fits(d[2], d[3], level) and #out < PA.DUNGEONS then out[#out + 1] = d end
  end
  return out
end

-- A dungeon's line: its name and range, the quests you hold for it, and Board while the group board runs.
local function dungeonLine(d, log)
  local n = held(log, d[1])
  local line = { text = d[1] .. " · " .. levels(d[2], d[3]) }
  line.detail = n > 0 and counted(n, L["1 quest held for it"], L["{count} quests held for it"]) or L["No quests held for it yet"]
  if ns.GetModule("GroupBoard").Active() then line.link, line.label = "run:lfg", L["Board"] end
  return line
end

-- The zone where you have outgrown the most quests, as its title and header; nil when none is grey to you.
local function mostGrey(log)
  local best, at
  for title, header in pairs(log) do
    if #header.grey > 0 and (not best or #header.grey > #best.grey or (#header.grey == #best.grey and title < at)) then best, at = header, title end
  end
  return at, best
end

-- "You have outgrown 3 quests in Westfall", with Show to open the quest log on the first of them.
local function outgrownLine(log)
  local title, header = mostGrey(log)
  if not title then return nil end
  local text = counted(#header.grey, L["You have outgrown 1 quest in {zone}"], L["You have outgrown {count} quests in {zone}"], { zone = title })
  return { text = text, detail = L["Grey to you now"], link = "path:grey:" .. header.grey[1], label = L["Show"] }
end

-- Every line of the card for a level: the zones (or why there are none), the dungeons, the outgrown quests, the note.
function PA.Lines(level)
  local log, out = PA.Log(), {}
  PA.shown = PA.Zones(level, log)
  for i, zone in ipairs(PA.shown) do out[#out + 1] = zoneLine(zone, i) end
  if #out == 0 then out[1] = { text = L["The game gives no level range for the zones here."] } end
  for _, d in ipairs(dungeonsFor(level)) do out[#out + 1] = dungeonLine(d, log) end
  out[#out + 1] = outgrownLine(log)
  out[#out + 1] = { text = L["From what the game knows, not a written route."] }
  return out
end

-- The card ----------------------------------------------------------------------------------------

-- Your level, or nil when the client hides it.
local function myLevel()
  return ns.PlainNumber(ns.Client.Call("UnitLevel", "player"))
end

-- Paints the card for your level, when the client says it.
function PA.Paint()
  local level = myLevel()
  if not level then return end
  ns.LineCard.Paint(PA.card, ns.Format(L["Where next · level {level}"], { level = level }), PA.Lines(level))
end

-- The card's spot (from the screen's middle) when the quest log is closed.
PA.SPOT = { 240, 80 }

-- Places the card beside the quest log while it shows, else right of the screen's middle.
local function place(card)
  local log = _G.Vanguard_QuestLog
  card:ClearAllPoints()
  if log and log:IsShown() then return card:SetPoint("TOPLEFT", log, "TOPRIGHT", ns.Theme.SPACE.gap, 0) end
  card:SetPoint("CENTER", UIParent, "CENTER", PA.SPOT[1], PA.SPOT[2])
end

-- Shows the card (asking for the listed zones' quest lines, which repaint it as they come); nothing while the module is off.
-- The zones the game folded are opened first (QT.OpenFolds), as the quest log does, since a folded zone hides its quests.
function PA.Show()
  if not (PA.card and PA.scope:Running()) then return ns.Chat(L["Path is off. Switch it on under Modules > Quests."]) end
  ns.GetModule("QuestTracker").OpenFolds()
  PA.Paint()
  PA.Request(PA.shown or {})
  place(PA.card)
  PA.card:Show()
  ns.Witness("33.1275", PA.card:IsShown())
end

-- The quest log's Where next button: shows the card, or hides it when it shows.
function PA.Toggle()
  if PA.card and PA.card:IsShown() then return PA.card:Hide() end
  PA.Show()
end

-- Something the card reads changed (quest lines, the log, your level): repainted next frame while it shows, and not
-- in a fight (a kill can update the log on every frame of one; nothing on the card is needed mid-fight): the fight's
-- end (PLAYER_REGEN_ENABLED) repaints it once.
function PA.Changed()
  if PA.card:IsShown() and not ns.InCombat() then ns.Soon("path card", PA.Paint) end
end

-- Opens the quest log on a quest (the outgrown line's Show).
function PA.ShowQuest(questID)
  local QL = ns.GetModule("QuestLog")
  if not QL.frame then return ns.Chat(L["Vanguard's quest log is off."]) end
  QL.frame:Show()
  QL.Refresh()
  QL.Select(questID)
end

-- The card's links: "path:" shows it, "path:take:<i>" points at zone i's camp, "path:grey:<id>" opens the quest log.
function PA.Link(arg)
  local action, value = (arg or ""):match("^(%a*):?(.*)$")
  if action == "take" then return PA.TakeMe(value) end
  if action == "grey" then return PA.ShowQuest(tonumber(value)) end
  PA.Show()
end
ns.Links.Register("path", PA.Link)

-- The level-up card's line: the zones that fit your new level, with Zones to open the card; nil when none does.
function PA.LevelLine(span)
  if not (PA.scope and PA.scope:Running()) then return nil end
  local names = {}
  for _, zone in ipairs(PA.Zones(span.to)) do names[#names + 1] = zone.name end
  if #names == 0 then return nil end
  return { text = ns.Format(L["Where next: {zones}"], { zones = ns.GetModule("TownRun").Names(names) }), link = "path:", label = L["Zones"] }
end

-- Module entry point (Core/Modules.lua): the card (made once a session) and what repaints it, through the scope.
function PA.Enable(settings, scope)
  PA.settings, PA.scope = settings, scope
  PA.card = scope:Frame(PA.card or ns.LineCard.Build("Vanguard_PathCard"))
  for _, event in ipairs({ "QUESTLINE_UPDATE", "QUEST_LOG_UPDATE", "PLAYER_LEVEL_UP", "PLAYER_REGEN_ENABLED" }) do scope:On(event, PA.Changed) end
end
