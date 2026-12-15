-- Map layers ("The map knows"): pins on the world map, and marks on the minimap (Modules/MapLayersMinimap.lua), for
-- what the game and Vanguard know about the map you look at, each layer a switch in one menu (the Layers button on
-- the world map's bottom edge, and the Map page):
--   * flight points: your side's and neutral ones, those you have not found yet marked and faint;
--   * dungeon doors: where each dungeon's entrance is;
--   * your places: the merchants, trainers, banks, auction houses and mailboxes you used (Modules/Places.lua);
--   * your finds: where your characters gathered herbs, mined ore and opened chests (Modules/MapFinds.lua);
--   * the cursor's coordinates along the map's bottom (Modules/Waypoints.lua's line).
-- Hover a pin for what it is; click it to point the arrow there. Open world only: the game keeps positions to itself
-- inside a dungeon. While OpenMap draws the world map its canvas isn't the zone the map names, so the pins stay off
-- (as Quest guidance's do) and the minimap marks still show. Nothing is read in a fight; a hidden value is skipped.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets
local QP = ns.QuestParts

local ML = ns.Module("MapLayers", { defaults = { flights = true, doors = true, places = true, finds = true, minimap = true }, live = true })
ns.MapLayers = ML

ns.Options.MODULE_INFO.MapLayers = { L["Map layers"],
  L["Flight points, dungeon doors, your places and your finds on the world map and the minimap, each a switch in one menu."] }

-- A pin's size on the world map (units), and the most pins drawn on one map.
ML.PIN, ML.MAX = 14, 200
-- The flight point factions (Enum.FlightPathFaction): a neutral one serves both sides.
ML.FACTIONS = { Neutral = 0, Horde = 1, Alliance = 2 }
-- How each kind of spot looks: its theme icon and colour. A place's kind is its service's (Modules/Places.lua).
ML.LOOKS = {
  flight = { "Map", "accent" }, door = { "Group", "gold" }, herb = { "Professions", "good" }, ore = { "Professions", "text2" },
  chest = { "Professions", "gold" }, vendor = { "Shop", "text" }, auction = { "Shop", "gold" }, trainer = { "Spellbook", "text" },
  bank = { "House", "text" }, mailbox = { "Social", "text" },
}
-- How a find's kind reads on its tooltip.
ML.FIND_KINDS = { herb = L["Herb"], ore = L["Ore"], chest = L["Chest"] }
-- How faint a flight point you have not found is.
ML.FAINT = 0.5

-- Reading the map ---------------------------------------------------------------------------------

-- A position's x and y: the game's vector answers GetXY, a plain table has x and y; nil when either is hidden.
function ML.XY(position)
  if type(position) ~= "table" then return nil end
  local x, y
  if type(position.GetXY) == "function" then x, y = position:GetXY() else x, y = position.x, position.y end
  x, y = ns.PlainNumber(x), ns.PlainNumber(y)
  if x and y then return x, y end
end

-- Adds a spot { kind, x, y, name, detail, faint } at a position, unless its name or position is hidden.
local function add(out, kind, position, name, detail, faint)
  local x, y = ML.XY(position)
  name = ns.PlainText(name)
  if x and name then out[#out + 1] = { kind = kind, x = x, y = y, name = name, detail = detail, faint = faint } end
end

-- Whether a flight point serves your side (side is ML.FACTIONS' number for it): a neutral one, or your faction's.
function ML.Serves(node, side)
  local faction = ns.PlainNumber(node.faction)
  return faction ~= nil and (faction == ML.FACTIONS.Neutral or faction == side)
end

-- Your side as ML.FACTIONS' number, nil when the client hides it.
function ML.Side()
  return ML.FACTIONS[ns.PlainText(ns.Client.Call("UnitFactionGroup", "player")) or ""]
end

-- Your side's flight points on a map: found ones plain, the others faint.
local function flights(mapID, out)
  local side = ML.Side()
  for _, node in ipairs(side and ns.CallIf(C_TaxiMap, "GetTaxiNodesForMap", mapID) or {}) do
    if type(node) == "table" and ML.Serves(node, side) then
      local new = ns.IsTrue(node.isUndiscovered)
      add(out, "flight", node.position, node.name, new and L["Flight point · not found yet"] or L["Flight point"], new)
    end
  end
end

-- The dungeon doors on a map.
local function doors(mapID, out)
  for _, door in ipairs(ns.CallIf(C_EncounterJournal, "GetDungeonEntrancesForMap", mapID) or {}) do
    if type(door) == "table" then add(out, "door", door.position, door.name, L["Dungeon entrance"]) end
  end
end

-- "Mailbox · last here 3 days ago" for a place.
local function placeDetail(spot)
  return ns.Places.KINDS[spot.k] .. " · " .. ns.Format(L["last here {when}"], { when = ns.AuctionPrices.Ago(spot.t) })
end

-- Your places on a map (a flight master's is left to the flight points).
local function places(mapID, out)
  for _, spot in ipairs(ns.Places.On(mapID)) do
    if spot.k ~= "flight" then out[#out + 1] = { kind = spot.k, x = spot.x, y = spot.y, name = ns.Places.Title(spot), detail = placeDetail(spot) } end
  end
end

-- Your characters' finds on a map: "Herb · found 3 times".
local function finds(mapID, out)
  for _, f in ipairs(ns.MapFinds.On(mapID)) do
    local times = f.c == 1 and L["found once"] or ns.Format(L["found {count} times"], { count = f.c })
    out[#out + 1] = { kind = f.k, x = f.x, y = f.y, name = f.n, detail = ML.FIND_KINDS[f.k] .. " · " .. times }
  end
end

-- The layers in the menu's order: the setting that switches each, and what it reads.
ML.LAYERS = { { "flights", flights }, { "doors", doors }, { "places", places }, { "finds", finds } }

-- The spots of every layer switched on, on a map, at most ML.MAX; none in a fight or with the module off.
function ML.Spots(mapID)
  local out = {}
  if not (ML.Running() and mapID) or ns.InCombat() then return out end
  for _, layer in ipairs(ML.LAYERS) do
    if ML.settings[layer[1]] then layer[2](mapID, out) end
  end
  for i = #out, ML.MAX + 1, -1 do out[i] = nil end
  return out
end

-- Whether the module runs now.
function ML.Running()
  return ML.scope ~= nil and ML.scope:Running()
end

-- Pins on the world map ---------------------------------------------------------------------------

-- A spot's icon, tint and alpha on a texture (faint for a flight point you have not found).
function ML.Dress(icon, spot)
  local look = ML.LOOKS[spot.kind]
  icon:SetTexture(T.Icon(look[1]))
  T.Tint(icon, spot.faint and "warn" or look[2], spot.faint and ML.FAINT or 1)
end

-- A pin's tooltip: the spot's name, what it is, and what a click does.
function ML.PinTooltip(pin)
  local tip, spot = GameTooltip, pin.spot
  if not (tip and spot) then return end
  tip:SetOwner(pin, "ANCHOR_RIGHT")
  tip:SetText(spot.name, T.RGB("text"))
  tip:AddLine(spot.detail, T.RGB("text2"))
  tip:AddLine(T.Paint(L["Click: point the arrow here"], "text2"))
  tip:Show()
end

-- A click on a pin: the arrow on its spot (chat says where).
function ML.OnPin(pin)
  ns.GetModule("Waypoints").PointAt(pin.mapID, pin.spot.x, pin.spot.y, pin.spot.name)
  ns.Witness("33.1278")
end

-- A pin on the map's canvas: a small inset square with the kind's icon.
local function makePin(canvas)
  local p = T.Panel(CreateFrame("Button", nil, canvas), { inset = true, noSheen = true })
  p:SetSize(ML.PIN, ML.PIN)
  p.icon = QP.Square(p:CreateTexture(nil, "ARTWORK"), ML.PIN - 2)
  p.icon:SetPoint("CENTER")
  p:SetScript("OnEnter", ns.Guard("map layer pin tooltip", ML.PinTooltip))
  p:SetScript("OnLeave", ns.Guard("map layer pin leave", function() if GameTooltip then GameTooltip:Hide() end end))
  p:SetScript("OnClick", ns.Guard("click map layer pin", ML.OnPin))
  return p
end

-- Puts the next pin of the pool on a spot of the map shown.
local function pin(map, mapID, spot)
  local p = ML.pins.Next()
  p.spot, p.mapID = spot, mapID
  ML.Dress(p.icon, spot)
  QP.PlaceOnCanvas(p, map, spot.x, spot.y)
end

-- Draws the pins for the map the world map shows; none while OpenMap draws it.
function ML.Refresh()
  local map = _G.WorldMapFrame
  if not (ML.pins and map and map:IsShown()) then return end
  ML.pins.Reset()
  if ns.GetModule("Waypoints").OpenMapDraws() then return end
  local mapID = ns.PlainNumber(map:GetMapID())
  for _, spot in ipairs(ML.Spots(mapID)) do pin(map, mapID, spot) end
end

-- The map changed, zoomed or opened, or a layer was switched: the pins redrawn next frame.
function ML.Changed()
  ns.Soon("map layers", ML.Refresh)
end

-- The menu ----------------------------------------------------------------------------------------

-- get/set for one of the module's settings (also while it is off): a change redraws the pins and the minimap marks.
local function setting(key)
  return function() return ns.Settings("MapLayers", ML.defaults)[key] end,
    function(v) ns.Settings("MapLayers", ML.defaults)[key] = v if ML.Running() then ML.Changed() ML.MinimapChanged() end end, ML.defaults[key]
end

-- get/set for the coordinates line along the world map's bottom, yours and the cursor's (Modules/Waypoints.lua's line,
-- which reads the switch as it paints).
local function coordsSetting()
  return function() return ns.Settings("Waypoints", ns.GetModule("Waypoints").defaults).mapCoords end,
    function(v) ns.Settings("Waypoints", ns.GetModule("Waypoints").defaults).mapCoords = v end, true
end

-- The switches, in the menu's and the Map page's order: { caption, get, set, default } each.
function ML.Switches()
  return {
    { L["Flight points"], setting("flights") }, { L["Dungeon doors"], setting("doors") }, { L["Your places"], setting("places") },
    { L["Your finds"], setting("finds") }, { L["On the minimap too"], setting("minimap") }, { L["Coordinates on the world map"], coordsSetting() },
  }
end

-- The menu's width.
ML.MENU_W = 240

-- Stacks one switch row per layer on the menu; returns how tall they are with the menu's padding.
local function addSwitches(m)
  local y = T.SPACE.tight
  for _, s in ipairs(ML.Switches()) do
    local r = W.Check(m, s[1], s[2], s[3], ML.MENU_W - 2 * T.SPACE.tight)
    r:SetPoint("TOPLEFT", T.SPACE.tight, -y)
    y = y + W.GrowRow(r)
  end
  return y + T.SPACE.tight
end

-- The menu: a small panel over the Layers button with one switch row per layer, made once a session.
local function buildMenu(button)
  local m = T.Panel(CreateFrame("Frame", "Vanguard_MapLayersMenu", button), { shadow = true })
  m:SetPoint("BOTTOMLEFT", button, "TOPLEFT", 0, T.SPACE.tight)
  m:SetFrameStrata("DIALOG")
  m:SetSize(ML.MENU_W, addSwitches(m))
  m:Hide()
  return m
end

-- The Layers button: shows the menu, or hides it when it shows.
function ML.ToggleMenu()
  ML.menu = ML.menu or buildMenu(ML.button)
  ML.menu:SetShown(not ML.menu:IsShown())
  ns.Witness("33.1277", ML.menu:IsShown())
end

-- The Layers button on the world map's bottom left edge, over the map (the module's frame: it goes with the module).
local function buildButton(map)
  local holder = CreateFrame("Frame", "Vanguard_MapLayers", map)
  holder:SetAllPoints(map.ScrollContainer or map)
  ML.button = ns.WidenToLabel(ns.DialogButton(holder, L["Layers"], 80))
  ML.button:SetPoint("BOTTOMLEFT", holder, "BOTTOMLEFT", T.SPACE.gap, 6)
  ML.button:SetScript("OnClick", ns.Guard("map layers menu", ML.ToggleMenu))
  return holder
end

-- The Map page's card: the same switches.
function ML.Rows()
  local rows = { { "header", L["Map layers"] } }
  for _, s in ipairs(ML.Switches()) do rows[#rows + 1] = { "check", s[1], s[2], s[3], s[4] } end
  return rows
end
ns.Options.AddRows("map", ML.Rows)

-- Following the world map -------------------------------------------------------------------------

-- Hooks the world map: its map changes, its zoom and its showing (through gates: installed once a session, inert
-- while the module is off).
local function hookMap(map)
  local scope = ML.scope
  if type(map.OnMapChanged) == "function" then
    scope:Gate("map changed", ML.Changed, function(gate) hooksecurefunc(map, "OnMapChanged", ns.Guard("hook map layers changed", gate)) end)
  end
  if type(map.OnCanvasScaleChanged) == "function" then
    scope:Gate("map zoom", ML.Changed, function(gate) hooksecurefunc(map, "OnCanvasScaleChanged", ns.Guard("hook map layers zoom", gate)) end)
  end
  scope:Gate("map shown", ML.Changed, function(gate) map:HookScript("OnShow", ns.Guard("hook map layers shown", gate)) end)
end

-- Follows the world map: the pin pool on its canvas and the Layers button (made once a session) and its hooks.
local function followMap(map)
  if not (map.GetCanvas and map.GetMapID) then return end
  ML.pins = ML.pins or QP.Pool(map:GetCanvas(), makePin)
  ML.holder = ML.holder or buildButton(map)
  ML.scope:Frame(ML.holder):Show()
  hookMap(map)
end

-- The game's world map has loaded (when it wasn't there at login).
function ML.OnLoaded(_, name)
  if name == "Blizzard_WorldMap" and _G.WorldMapFrame then followMap(_G.WorldMapFrame) end
end

-- Module entry point (Core/Modules.lua): your finds noted, the world map followed (now or once it loads), the
-- minimap's marks and the pins redrawn when a fight ends (none are drawn in one), all through the scope.
function ML.Enable(settings, scope)
  ML.settings, ML.scope = settings, scope
  ns.MapFinds.Enable(scope)
  if _G.WorldMapFrame then followMap(_G.WorldMapFrame) else scope:On("ADDON_LOADED", ML.OnLoaded) end
  ML.EnableMinimap(scope)
  scope:On("PLAYER_REGEN_ENABLED", ML.Changed)
end

-- Switched off: the pins come off the world map (the pool's pins hide; the scope hides the button and the marks).
function ML.Disable()
  if ML.pins then ML.pins.Reset() end
end
