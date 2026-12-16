-- `/vg probe party`: one run that asks whether Party ready (a later phase: who is drinking, low on mana, away or out
-- of range, drawn on the party frames between pulls) can read what it needs, for Cliff to run in a dungeon group
-- between pulls before that phase is built. For each party member: the unit, its power type, mana and maximum, the
-- client's secrecy answer for its power, range, away, dead and connected, and the names of its first buffs (a drink
-- shows as one); then whether your first quest can be shared and whether each member is on it. It changes nothing;
-- the lines go to the copy box and to SavedVariables (VanguardDB.probe.party). Every read goes through P.Row
-- (Modules/Probe.lua): called once, in a pcall, a secret printed as "hidden" and never compared.

local ADDON, ns = ...
local L = ns.L

local P = ns.Probe

-- The party's units, and how many of each member's buffs are named.
P.PARTY_UNITS, P.PARTY_BUFFS = { "party1", "party2", "party3", "party4" }, 8

-- A buff's name as the line shows it: the name, "hidden", or "none" past the last buff.
local function buffName(data)
  if ns.IsSecret(data) then return "hidden" end
  if type(data) ~= "table" then return "none" end
  return ns.IsSecret(data.name) and "hidden" or tostring(data.name)
end

-- "party1 buffs: Drink, Arcane Intellect, none": the first P.PARTY_BUFFS buffs' names, or why there are none.
local function buffLine(unit)
  local get = ns.GuideData.Find("C_UnitAuras.GetBuffDataByIndex")
  if not get then return unit .. " buffs: C_UnitAuras.GetBuffDataByIndex missing" end
  local names = {}
  for i = 1, P.PARTY_BUFFS do
    local ok, data = pcall(get, unit, i)
    names[i] = ok and buffName(data) or "error"
  end
  return unit .. " buffs: " .. table.concat(names, ", ")
end

-- One member's lines: power, secrecy, range, away, dead, connected and buffs.
local function unitLines(unit)
  return {
    P.Row("UnitExists", unit), P.Row("UnitPowerType", unit), P.Row("UnitPower", unit, 0), P.Row("UnitPowerMax", unit, 0),
    P.Row("C_Secrets.ShouldUnitPowerBeSecret", unit), P.Row("UnitInRange", unit), P.Row("UnitIsAFK", unit),
    P.Row("UnitIsDeadOrGhost", unit), P.Row("UnitIsConnected", unit), buffLine(unit),
  }
end

-- The quest share reads: whether your first log quest can be shared, and whether each member is on it.
local function questLines()
  local id = ns.GuideData.LogQuests(1)[1]
  if not id then return { "quest share: no quest in your log" } end
  local out = { P.Row("C_QuestLog.IsPushableQuest", id) }
  for _, unit in ipairs(P.PARTY_UNITS) do out[#out + 1] = P.Row("C_QuestLog.IsUnitOnQuest", unit, id) end
  return out
end

-- The whole party report, as lines.
function P.PartyLines()
  local out = { "Vanguard party probe", "in combat: " .. tostring(ns.InCombat()), P.Row("IsInInstance"), P.Row("GetNumGroupMembers") }
  for _, unit in ipairs(P.PARTY_UNITS) do
    for _, line in ipairs(unitLines(unit)) do out[#out + 1] = "  " .. line end
  end
  for _, line in ipairs(questLines()) do out[#out + 1] = "  " .. line end
  return out
end

-- /vg probe party: the report in the copy box, kept in SavedVariables, and the tally in chat.
function P.Party()
  local lines = P.PartyLines()
  VanguardDB.probe = type(VanguardDB.probe) == "table" and VanguardDB.probe or {}
  VanguardDB.probe.party = lines
  ns.ShowText(L["Vanguard party probe  Ctrl+C to copy"], table.concat(lines, "\n"))
  ns.Chat(ns.Format(L["Party probe done: {tally}. Saved in Vanguard.lua (SavedVariables) as probe.party."], { tally = P.Tally(lines) }))
  ns.Witness("33.1164", (IsInGroup() and IsInInstance()) or nil)
end
