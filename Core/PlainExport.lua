-- Settings and your character as text (the Profiles page's Share card), for a person or an assistant to read:
-- Copy settings as text writes every setting the options window has as a plain line (Core/PlainSettings.lua), each
-- with what it takes after a # ("on or off", the choices, a slider's range and steps), so an assistant can answer
-- "healer layout, big raid frames, quiet chat" with lines to paste into the import box. Copy character as text
-- writes your level, class, where you are, money, bag space, the quests you hold and the flight points you know on
-- this continent, then how a plan is written (Modules/Plan.lua), so an assistant can write a plan for this
-- character. Only what the client says plainly is written; anything it hides is left out.

local ADDON, ns = ...
local L = ns.L

local PS = ns.PlainSettings
local PX = {}
ns.PlainExport = PX

-- Settings ---------------------------------------------------------------------------------------------------

-- What a setting takes, in words.
local function takes(setting)
  if setting.kind == "check" then return L["on or off"] end
  if setting.kind == "slider" then return PS.RangeWords(setting.row[3]) end
  local names = {}
  for _, choice in ipairs(PS.Choices(setting.row)) do names[#names + 1] = PS.ChoiceWords(choice) end
  return ns.Format(L["one of: {choices}"], { choices = table.concat(names, "; ") })
end

-- One setting's line: "Raid frames > Size > Width = 120  # 80 to 300, in steps of 5".
function PX.Line(setting)
  return setting.name .. " = " .. PS.Words(setting, PS.Get(setting)) .. "  # " .. takes(setting)
end

-- The notes at the top of the settings text: which profile and version, and how to use the lines.
local function settingsHead()
  local get = (C_AddOns and C_AddOns.GetAddOnMetadata) or GetAddOnMetadata
  local version = type(get) == "function" and get(ADDON, "Version") or "?"
  return {
    "# " .. ns.Format(L["Vanguard settings as plain lines: profile {profile}, Vanguard {version}."], { profile = ns.ProfileName(), version = version }),
    "# " .. L["Change a value and paste the line into the import box (/vg import, or Import on the Profiles page). Only the lines you change are needed."],
    "# " .. L["One setting a line: name = value. After # is what it takes. Vanguard shows what would change before anything does."],
  }
end

-- Every setting as a plain line, after the notes.
local function settingsText()
  local out = settingsHead()
  for _, setting in ipairs(PS.Index().list) do out[#out + 1] = PX.Line(setting) end
  return table.concat(out, "\n")
end

-- The settings text with the profile's own values, an active Situations override left out (ns.OwnValues,
-- Modules/Situations.lua), as an export writes them.
function PX.SettingsText()
  if ns.OwnValues then return ns.OwnValues(settingsText) end
  return settingsText()
end

-- Your character ---------------------------------------------------------------------------------------------

-- What the client says plainly for a call, or nil.
local function said(name, ...)
  return ns.PlainText(ns.Client.Call(name, ...))
end

-- "Level 23 Human Warrior, Alliance" (each part the client hides left out).
local function whoLine()
  local level = ns.PlainNumber(ns.Client.Call("UnitLevel", "player"))
  local parts, wanted = {}, { level and ns.Format(L["Level {level}"], { level = level }) or false, said("UnitRace", "player") or false }
  wanted[3] = said("UnitClass", "player") or false
  for _, part in ipairs(wanted) do
    if part then parts[#parts + 1] = part end
  end
  local side = said("UnitFactionGroup", "player")
  return table.concat(parts, " ") .. (side and ", " .. side or "")
end

-- "In Westfall (Sentinel Hill), map 52 at 56.2, 47.8", or nil when the client won't say where you are.
local function whereLine()
  local zone, sub = said("GetZoneText"), said("GetSubZoneText")
  if not zone then return nil end
  local line = ns.Format(L["In {zone}"], { zone = zone })
  if sub and sub ~= "" and sub ~= zone then line = ns.Format(L["In {zone} ({place})"], { zone = zone, place = sub }) end
  local map, x, y = ns.Places.Here()
  if not map then return line end
  return line .. ", " .. ns.Format(L["map {map} at {x}, {y}"], { map = map, x = string.format("%.1f", x * 100), y = string.format("%.1f", y * 100) })
end

-- "Money: 12g 30s 0c" and "Bags: 14 slots free", each nil when the client won't say.
local function moneyAndBags()
  local copper, free = ns.PlainNumber(ns.Client.Call("GetMoney")), ns.GetModule("MenuStrip").FreeSlots()
  local money = copper and ns.Format(L["Money: {money}"], { money = ns.GetModule("InfoStrip").Money(copper) })
  return money, free and ns.Format(L["Bags: {count} slots free"], { count = free })
end

-- A quest of the log as a line: "The Defias Brotherhood [155], ready to hand in".
local function questLine(info)
  local id, title = ns.PlainNumber(info.questID), ns.PlainText(info.title)
  if not (id and title) then return nil end
  local line = title .. " [" .. id .. "]"
  if ns.IsTrue(ns.CallIf(C_QuestLog, "IsComplete", id)) then line = line .. ", " .. L["ready to hand in"] end
  return "- " .. line
end

-- The quests you hold, one line each, under a heading; just the heading when you hold none.
function PX.QuestLines()
  local out = { L["Quests held:"] }
  for i = 1, ns.PlainNumber(ns.CallIf(C_QuestLog, "GetNumQuestLogEntries")) or 0 do
    local info = ns.PlainTable(ns.CallIf(C_QuestLog, "GetInfo", i))
    local line = info and not ns.IsTrue(info.isHeader) and not ns.IsTrue(info.isHidden) and questLine(info)
    if line then out[#out + 1] = line end
  end
  return out
end

-- The flight points you have found on one map, for your side (Map layers says which serve it), added to out.
local function knownOn(mapID, side, out)
  for _, node in ipairs(ns.CallIf(C_TaxiMap, "GetTaxiNodesForMap", mapID) or {}) do
    local name = type(node) == "table" and ns.PlainText(node.name)
    if name and node.isUndiscovered == false and ns.MapLayers.Serves(node, side) then out[name] = true end
  end
end

-- The flight points you know on this continent, by name, sorted; empty when the client won't say.
function PX.Flights()
  local continent, side, found = ns.Path and ns.Path.Continent and ns.Path.Continent(ns.Places.Here()), ns.MapLayers.Side(), {}
  for _, info in ipairs((continent and side) and ns.CallIf(C_Map, "GetMapChildrenInfo", continent, ns.Path.ZONE) or {}) do
    if type(info) == "table" and ns.PlainNumber(info.mapID) then knownOn(info.mapID, side, found) end
  end
  local names = {}
  for name in pairs(found) do names[#names + 1] = name end
  table.sort(names)
  return names
end

-- "Flight points known on this continent: Goldshire, Stormwind".
local function flightLine()
  local flights = PX.Flights()
  local names = #flights > 0 and table.concat(flights, ", ") or L["none the game names"]
  return ns.Format(L["Flight points known on this continent: {names}"], { names = names })
end

-- How a plan is written, for whoever writes one (the words Modules/Plan.lua reads).
PX.PLAN_HELP = {
  L["Vanguard runs a plan written as plain lines, one step a line (Profiles > Import, or /vg import):"],
  "- go to <zone> <x> <y>",
  "- take <quest>, do <quest>, hand in <quest> (" .. L["a quest by its name or [id]"] .. ")",
  "- reach level <n>",
  "- stock <n> <item>",
  "- " .. L["any other line is a step the player ticks by hand"],
  L["Add \"at <zone> <x> <y>\" to a step to point the arrow there. Vanguard ticks a step when the game shows it done."],
}

-- Your character as text: who, where, money and bags, quests, flight points, then how a plan is written.
function PX.CharacterText()
  local out = { "# " .. L["My character in WoW, for a plan"], whoLine() }
  local money, bags = moneyAndBags()
  for _, line in ipairs({ whereLine() or false, money or false, bags or false }) do
    if line then out[#out + 1] = line end
  end
  for _, line in ipairs(PX.QuestLines()) do out[#out + 1] = line end
  out[#out + 1] = flightLine()
  for _, line in ipairs(PX.PLAN_HELP) do out[#out + 1] = line end
  return table.concat(out, "\n")
end

-- The Share card's buttons: each text in the copy box.
function PX.CopySettings()
  ns.ShowText(L["Your settings as text  Ctrl+C to copy"], PX.SettingsText())
  ns.Witness("33.1298")
end

-- Copy character as text.
function PX.CopyCharacter()
  ns.ShowText(L["Your character as text  Ctrl+C to copy"], PX.CharacterText())
  ns.Witness("33.1302")
end
