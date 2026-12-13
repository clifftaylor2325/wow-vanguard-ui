-- The Map page (/vg): the minimap and waypoints, the info strip under the
-- minimap and other addons' data feeds. Your buffs and debuffs moved to the
-- Unit frames page (Core/OptionsFrames.lua); a note here points there.
-- Core/Options.lua has the helpers and the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local reloadSetting, liveMethod, check, append = O.ReloadSetting, O.LiveMethod, O.Check, O.Append

-- The minimap's coordinates, icons and drawer, and map waypoints.
local function minimapRows()
  return {
    { "header", L["Minimap and waypoints"] },
    { "subhead", L["Minimap"] },
    { "cycle", L["Minimap shape (reload)"], { { "auto", L["Follow the theme"] }, { "square", L["Square"] }, { "round", L["Round"] } }, reloadSetting("Minimap", "shape") },
    check(L["Coordinates under the minimap"], liveMethod("Minimap", "coords", "ApplyCoords")), check(L["Icons on the minimap's corners (reload)"], reloadSetting("Minimap", "icons")),
    check(L["Minimap button drawer (reload)"], reloadSetting("MinimapButtons", "drawer")),
    { "subhead", L["Waypoints"] },
    check(L["Coordinates on the world map (reload)"], reloadSetting("Waypoints", "mapCoords")), check(L["The /way command (reload)"], reloadSetting("Waypoints", "slash")),
    check(L["Vanguard look on the waypoint pin (reload)"], reloadSetting("Waypoints", "pin")),
  }
end

-- get/set for one info strip block, which shows or hides at once.
local function stripSetting(key)
  return liveMethod("InfoStrip", key, "UpdateAll")
end

-- The info strip's auction sales (the sales ledger, Modules/AuctionLedger.lua, off until switched on) and the town
-- run's count (Modules/TownRun.lua), beside the gold.
local function ledgerRows()
  return { check(L["Your auction sales this session"], stripSetting("ahgold")), check(L["Reasons to go to town"], stripSetting("town")) }
end

-- One info strip switch for a class supply (ammo, soul shards), only where the client draws it. The strip
-- loads after the options files, so its supply table is read at call time.
local function supplyRows(key, label)
  local strip = ns.GetModule("InfoStrip")
  if not (strip and strip.CLASS_SUPPLY and strip.CLASS_SUPPLY[key]) then return {} end
  return { check(label, stripSetting(key)) }
end

-- The info strip under the minimap: when it shows, then one switch per block in four groups (your character's
-- supplies, gold, the time and the system, the rates and fights).
local function stripRows()
  local stripVisibility, stripWhen = O.VisibilityRows(L["Strip visibility"], "InfoStrip", "visibility", "showWhen")
  local rows = { { "header", L["Strip under the minimap"] }, stripVisibility, stripWhen,
    { "subhead", L["Your character"] }, check(L["Durability"], stripSetting("durability")), check(L["Free bag slots"], stripSetting("bags")) }
  append(append(rows, supplyRows("ammo", L["Ammo (hunters, warriors, rogues)"])), supplyRows("shards", L["Soul shards (warlocks)"]))
  append(append(rows, { { "subhead", L["Gold"] }, check(L["Gold"], stripSetting("gold")), check(L["Gold per hour this session"], stripSetting("goldrate")) }), ledgerRows())
  append(rows, { { "subhead", L["Time and system"] }, check(L["Frame rate and latency"], stripSetting("system")),
    check(L["Clock (reload)"], reloadSetting("InfoStrip", "clock")), check(L["Day, date and calendar button"], stripSetting("date")) })
  return append(rows, { { "subhead", L["Rates and fights"] },
    check(L["XP per hour this session"], stripSetting("xprate")), check(L["Time to the next level"], stripSetting("leveltime")),
    check(L["Your DPS in the last fight"], stripSetting("dps")), check(L["Your DPS place in the group"], stripSetting("rank")) })
end

-- Other addons' data feeds for the broker strip: one switch per feed, while any addon shares one.
local function brokerRows()
  local BS = ns.GetModule("BrokerStrip")
  local sources, rows = BS.Sources(), { { "header", L["Data from other addons"] } }
  if #sources == 0 then return { rows[1], { "text", L["No addon shares data through LibDataBroker right now."] } } end
  rows[2] = { "text", ns.Format(L["Picked feeds show in the broker strip along the top edge (up to {count}, in the order picked)."], { count = BS.MAX }) }
  for _, name in ipairs(sources) do rows[#rows + 1] = check(name, function() return BS.Chosen(name) end, function(v) BS.Choose(name, v) end) end
  return rows
end

-- Where your buffs and debuffs settings went (they sat on this page before). Marked intro though it leads into no row:
-- it is not about the drawer switch above it, so it stays a line rather than that switch's tooltip (O.IsHint).
local AURAS_MOVED = { "text", L["Your buffs and debuffs are on the Unit frames page."], "note", intro = true }

-- The Map page: the minimap and waypoints, the note on your buffs, the info strip and other addons' feeds.
local function mapPageRows()
  return append(append(append(minimapRows(), { AURAS_MOVED }), stripRows()), brokerRows())
end

O.AddPage({ key = "map", title = L["Map"], icon = "NavMap", order = 81, rows = mapPageRows })
