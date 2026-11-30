// TEST-ONLY Lua that turns a fresh login's SavedVariables into a lived-in player's, run inside a released
// version by scripts/savedvariables-fixture.mjs --lived-in: every boolean and number of the Default
// profile moved off its default, movers placed, long lists, two more profiles (one with half the modules
// off), a profile per talent group, and a second character on another realm. Strings are left as they are:
// most are choices from a list, and a value the list lacks is not a setting a player could have saved.

// Moves every boolean and number under t off the value it has (a whole number one down, or up from 0 and 1;
// a fraction halved), keeping each in the range its slider allows; the format stamp is left.
export const PERTURB = `
local SKIP = { format = true }
local function off(v)
  if type(v) == "boolean" then return not v end
  if v == math.floor(v) then return v > 1 and v - 1 or v + 1 end
  return v / 2
end
local function perturb(t)
  for k, v in pairs(t) do
    if type(v) == "table" then perturb(v)
    elseif not SKIP[k] and (type(v) == "boolean" or type(v) == "number") then t[k] = off(v) end
  end
end
perturb(VanguardDB.profiles.Default)`;

// Movers placed: every known mover key the version has gets a point of its own.
export const MOVERS = `
local KEYS = { "bar", "chat", "chatwatch", "infostrip", "menustrip", "minimap", "playerauras", "questtracker", "raid", "swing", "tooltip", "vehicleexit", "player", "target", "focus", "pet", "party", "targettarget", "castbar" }
for i, key in ipairs(KEYS) do
  if ns.MoverFrame(key) then ns.SetMoverPoint(key, "TOPLEFT", "TOPLEFT", 10 * i, -12 * i) end
end`;

// Long lists: 200 items on the sell list, 60 kept stocked, the most chat keywords and phrases the
// modules take, ten bag categories of 25 items each.
export const LISTS = `
local sell, stock = {}, {}
for i = 1, 200 do sell[1000 + i] = true end
for i = 1, 60 do stock[2000 + i] = i end
VanguardCharDB.sellList, VanguardCharDB.stockList = sell, stock
local p = VanguardDB.profiles.Default
local keywords, phrases = {}, {}
for i = 1, 30 do keywords[i] = "TEST-ONLY word " .. i end
for i = 1, 20 do phrases[i] = "TEST-ONLY phrase " .. i end
if type(p.ChatFilter) == "table" then p.ChatFilter.keywords = keywords end
if type(p.ChatWatch) == "table" then p.ChatWatch.phrases = phrases end
if type(p.Bags) == "table" then
  local cats = {}
  for c = 1, 10 do
    local items = {}
    for i = 1, 25 do items[3000 + c * 100 + i] = true end
    cats[c] = { name = "TEST-ONLY category " .. c, items = items }
  end
  p.Bags.categories = cats
end`;

// Two more profiles copied from Default as a load upgraded it: Raid (every other module switched off) and
// Healer; the character picks Raid (staged for the next load), and each of its two talent groups has a profile.
export const PROFILES = `
local raid, healer = ns.Copy(VanguardDB.profiles.Default), ns.Copy(VanguardDB.profiles.Default)
raid.modules = {}
for i, name in ipairs(ns.ModuleNames()) do
  if i % 2 == 0 then raid.modules[name] = false end
end
VanguardDB.profiles.Raid, VanguardDB.profiles.Healer = raid, healer
ns.UseProfile("Raid")
VanguardCharDB.specProfiles = { [1] = "Raid", [2] = "Healer" }`;

// The first session's changes, in order.
export const LIVED_IN = [MOVERS, PERTURB, LISTS].join("\n");

// Before the alt's login: another name on another realm.
export const ALT = '__wfgWorld.realm = "TEST-ONLY Area 52" __wfgWorld.units.player.name = "Alt"';
