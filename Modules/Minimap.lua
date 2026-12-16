-- Minimap: square (or round: Minimap shape), in a themed frame you can move in unlock mode, with the
-- zone name in the zone text role on a see-through band along its top edge
-- (colored by PvP status; hover it for the zone's territory, click it for the
-- world map), the coordinates on a band along its bottom between the tracking
-- and addon slot buttons, accent rules inside both bands, and mouse-wheel zoom. The round
-- border art, the day/night ring (Forever) and zoom buttons are faded out (the zoom buttons take no mouse either), and the game's
-- emptied cluster frame stops taking the mouse and loses its zone button.
-- Nothing is unregistered. The game's small minimap buttons (tracking, mail,
-- dungeon difficulty, Retail's crafting orders, the addon compartment) move from the old minimap spot
-- onto this map's corners. A round map is masked to a disc with an outline over its edge; the bands are
-- masked to it, the corner diamonds are left off and the buttons sit on the rim.

local ADDON, ns = ...
local L = ns.L

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgGlyph = ns.FrameState("vgGlyph")
local vgHover = ns.FrameState("vgHover")
local vgSlot = ns.FrameState("vgSlot")
local vgHybrid = ns.FrameState("vgHybrid")
local vgLit = ns.FrameState("vgLit")

local T = ns.Theme

local MM = ns.Module("Minimap", {
  defaults = { size = 180, coords = true, icons = true, shape = "auto" },
})

-- The game's minimap buttons this map takes onto its corners: where to find
-- each (a path of keys from the global table) and which corner it sits in. The two you
-- click for a menu (tracking, the addon compartment) become slot buttons on
-- the bottom band with the theme's icon (slot); the mail indicator a slot too, on the top band (alert: no clicks,
-- its icon lit in the accent, the game's envelope and its flourish kept out of sight); the others are indicators.
-- On a round map `angle` (degrees, anticlockwise from three o'clock) puts it on the rim instead.
MM.LEFTOVERS = {
  { paths = { { "MinimapCluster", "Tracking" } }, point = "BOTTOMLEFT", x = 3, y = 3, slot = "MinimapTracking", angle = 225 },
  { paths = { { "MinimapCluster", "IndicatorFrame", "MailFrame" } }, point = "TOPRIGHT", x = -3, y = -1, slot = "Mail", alert = true, angle = 45 },
  -- The crafting-order icon (shown while personal orders wait), under the mail, below the top band.
  -- Retail only: WoW Forever's indicator frame has no such child, so first() skips it.
  { paths = { { "MinimapCluster", "IndicatorFrame", "CraftingOrderFrame" } }, point = "TOPRIGHT", x = -2, y = -22, angle = 30 },
  { paths = { { "MinimapCluster", "InstanceDifficulty" } }, point = "TOPLEFT", x = 2, y = -2, angle = 135 },
  -- WoW Forever's event link (shown only while the game has one), smaller, under the dungeon difficulty. It lives
  -- inside the faded MinimapBackdrop, where it would stay clickable but unseen.
  { paths = { { "MinimapBackdrop", "ExternalEventURLButton" } }, point = "TOPLEFT", x = 2, y = -24, scale = 0.6, angle = 160 },
  { paths = { { "AddonCompartmentFrame" } }, point = "BOTTOMRIGHT", x = -3, y = 3, slot = "MinimapAddons", angle = 315 },
  -- The group finder eye (shown while you're queued), smaller, just above the compartment.
  { paths = { { "QueueStatusButton" } }, point = "BOTTOMRIGHT", x = -2, y = 42, scale = 0.6, angle = 345 },
}
-- A slot button on the map (UI units square), and its icon.
MM.BUTTON, MM.GLYPH = 18, 12
-- Minimap buttons that have nothing to show here, on each client: WoW Forever's vanilla content has no expansion
-- page, so its button is put away; Retail keeps it (Modules/RetailLanding.lua puts it on the map's corner).
MM.HIDE = ns.ClientData({ forever = { "ExpansionLandingPageMinimapButton" }, retail = {} })
MM.ICON_SCALE = 0.85
-- The accent diamonds on the map's corners (UI units across), and how near (UI units) the info strip's top must
-- come to the map's foot, and its right edge to the map's, to count as joined on under it.
MM.CORNER, MM.DOCK_SLACK = 8, 3
-- How many frame levels the zone name stands over the overlay (the Standard dress's plate sits one over it).
MM.ZONE_LIFT = 2
-- The bands along the map's top and bottom edges (UI units high), and how
-- solid they are over the map.
MM.BAND = { top = 20, bottom = 24 }
MM.BAND_ALPHA = 0.7
-- Room kept clear of the zone name on each side, for the buttons in the top corners.
MM.ZONE_INSET = 28
-- How far in from a round map's edge the buttons' centres sit (UI units): half a slot button's
-- diagonal and a little more, so a whole button stays inside the outline.
MM.RIM_INSET = 15

-- Zone text color tokens by PvP type (GetZonePVPInfo); gold otherwise.
local ZONE_COLORS = {
  sanctuary = "zoneSanctuary", friendly = "zoneFriendly", hostile = "zoneHostile",
  contested = "zoneContested", combat = "zoneHostile", arena = "zoneHostile",
}

-- What the zone tooltip says of each PvP type.
local PVP_WORDS = {
  sanctuary = L["Sanctuary"], friendly = L["Friendly territory"], hostile = L["Hostile territory"],
  contested = L["Contested territory"], combat = L["Combat zone"], arena = L["Free-for-all territory"],
}

-- Minimap art this module fades out, by path under the global table.
local FADE = {
  { "MinimapCompassTexture" },
  { "MinimapCluster", "BorderTop" },
  { "MinimapCluster", "DielFrame" },
  { "Minimap", "ZoomIn" },
  { "Minimap", "ZoomOut" },
  { "MinimapBackdrop" },
  { "MinimapCluster", "MinimapContainer", "PlayerCoords" },
}

-- The answer a minimap addon loaded before Vanguard gave (a minimap addon may set GetMinimapShape as it loads), if any.
MM.earlierShape = GetMinimapShape

-- Addons that place icons and pins around the minimap (LibDBIcon, HereBeDragons) ask this global for its
-- shape. Vanguard's map is square unless it is built round (and until it is built, at login); with the
-- module off the map is the game's round one, or another minimap addon's, whose own answer stands. A map
-- switched on since login stays the game's until the reload.
function GetMinimapShape()
  if MM.round ~= nil then return MM.round and "ROUND" or "SQUARE" end
  if ns.ModuleLive("Minimap") then return "SQUARE" end
  return type(MM.earlierShape) == "function" and MM.earlierShape() or "ROUND"
end

-- Whether the map is built round: the Minimap shape setting says "round", or says "auto" (the
-- default) and the theme variant asks for it (Classic look).
function MM.IsRound(settings)
  if settings.shape == "round" then return true end
  return settings.shape ~= "square" and (T.Variant() or T.NO_VARIANT).minimapRound == true
end

-- The object at a path under the global table, or nil.
local function lookup(path)
  local obj = _G
  for _, key in ipairs(path) do
    obj = type(obj) == "table" and obj[key] or nil
  end
  return obj
end

-- Fades every listed art piece this client has.
local function fadeArt()
  for _, path in ipairs(FADE) do
    local obj = lookup(path)
    if type(obj) == "table" and obj.SetAlpha then
      obj:SetAlpha(0)
    end
  end
end

-- The zoom buttons, faded with the art, take no mouse either: the game shows them over the map's corner
-- while the mouse is over the map, and faded they still took clicks. The wheel still zooms
-- (Minimap_ZoomIn clicks them from code, which needs no mouse; a disabled button wouldn't click).
local function quietZoom()
  for _, key in ipairs({ "ZoomIn", "ZoomOut" }) do
    local b = Minimap[key]
    if type(b) == "table" and b.EnableMouse then b:EnableMouse(false) end
  end
end

-- The game's cluster frame at the old top-right spot has nothing left to show:
-- it takes no mouse (it ate clicks there, and Edit Mode drew a handle on the
-- empty frame), and its zone button is hidden (faded, it stayed clickable).
local function quietCluster()
  local cluster = _G.MinimapCluster
  if type(cluster) ~= "table" then return end
  cluster:EnableMouse(false)
  local button = cluster.ZoneTextButton
  if type(button) == "table" and button.Hide then button:Hide() end
end

-- The first of several paths this client has, or nil.
local function first(paths)
  for _, path in ipairs(paths) do
    local obj = lookup(path)
    if type(obj) == "table" and obj.SetPoint then return obj end
  end
end

-- Slot buttons -----------------------------------------------------------------------------

-- The part of a minimap button the mouse clicks: the tracking frame's own button (by key on newer
-- clients, $parentButton on older ones), else the frame itself.
local function clickable(obj)
  local name = obj.GetName and obj:GetName()
  local b = obj.Button or (name and _G[name .. "Button"])
  return type(b) == "table" and b.HookScript and b or obj
end

-- Paints a slot button's icon: the accent while the mouse is over it or it is an alert, else the text color.
local function paintGlyph(obj)
  T.Tint(vgGlyph[obj], (vgHover[obj] or vgLit[obj]) and "accent" or "text")
end

-- The slot's accent edge and the icon follow the mouse, as on the menu bar's buttons.
local function slotStates(obj, b)
  b:HookScript("OnEnter", function() vgHover[obj] = true T.SlotState(vgSlot[obj], "hover") paintGlyph(obj) end)
  b:HookScript("OnLeave", function() vgHover[obj] = false T.SlotState(vgSlot[obj], nil) paintGlyph(obj) end)
  b:HookScript("OnMouseDown", function() T.SlotState(vgSlot[obj], "pressed") end)
  b:HookScript("OnMouseUp", function() T.SlotState(vgSlot[obj], vgHover[obj] and "hover" or nil) end)
end

-- The game's tracking and compartment buttons put their round art back on hover, press and while the
-- menu is open (OnButtonStateChanged sets AddTexture's alpha); it is faded again after each change.
local function keepFaded(b)
  if type(b.OnButtonStateChanged) ~= "function" then return end
  hooksecurefunc(b, "OnButtonStateChanged", ns.Guard("hook OnButtonStateChanged", function() T.FadeRegions(b) end))
end

-- The slot tile (a level under the button, so the game's count text draws over it) and the icon on it, made once.
local function addSlot(obj, icon, glyph)
  vgSlot[obj] = T.Slot(CreateFrame("Frame", nil, obj), { noSurface = true })
  vgSlot[obj]:SetAllPoints(obj)
  vgSlot[obj]:SetFrameLevel(math.max(0, obj:GetFrameLevel() - 1))
  vgGlyph[obj] = T.Snap(vgSlot[obj]:CreateTexture(nil, "OVERLAY"))
  vgGlyph[obj]:SetTexture(T.Icon(icon))
  vgGlyph[obj]:SetSize(glyph or MM.GLYPH, glyph or MM.GLYPH)
  vgGlyph[obj]:SetPoint("CENTER")
  paintGlyph(obj)
  T.OnChanged(function() paintGlyph(obj) end)
end

-- The addon compartment's count of addons, faded out: the icon says what the button is, and the
-- count hung off the slot's corner (its tooltip and menu still list the addons).
local function hideCount(obj)
  if type(obj.Text) == "table" and obj.Text.SetAlpha then obj.Text:SetAlpha(0) end
end

-- One of the game's minimap buttons as a slot button like the menu bar's: MM.BUTTON square, the
-- game's art and the compartment's count faded (again whenever the game places it), its click area filling the slot, the theme's icon on it.
-- side (default MM.BUTTON) and glyph (default MM.GLYPH) set other sizes, for the info strip's calendar button.
function MM.SlotButton(obj, icon, side, glyph)
  local b = clickable(obj)
  obj:SetSize(side or MM.BUTTON, side or MM.BUTTON)
  T.FadeRegions(obj)
  if b ~= obj then T.FadeRegions(b) b:ClearAllPoints() b:SetAllPoints(obj) end
  hideCount(obj)
  if vgSlot[obj] then return end
  addSlot(obj, icon, glyph)
  slotStates(obj, b)
  keepFaded(b)
end

-- Keeps every picture of the game's on an indicator out of sight for good: tinted clear (a vertex alpha of 0), which the game's
-- own alpha animations (the mail's flourish when a letter comes) don't set, where a faded region's alpha they would.
local function hush(obj)
  for _, region in ipairs({ obj:GetRegions() }) do
    if region.GetObjectType and region:GetObjectType() == "Texture" then T.Tint(region, "clear") end
  end
end

-- One of the game's indicators (the mail) as a slot like the slot buttons, with the theme's icon lit in the accent:
-- it says something waits. It takes no clicks, so it has no hover or pressed look; the game's tooltip stays.
function MM.AlertSlot(obj, icon)
  obj:SetSize(MM.BUTTON, MM.BUTTON)
  hush(obj)
  if vgSlot[obj] then return end
  vgLit[obj] = true
  addSlot(obj, icon)
end

-- The scale a leftover button is drawn at: slot buttons (and the alert slot) at 1, else its own scale, else MM.ICON_SCALE.
function MM.LeftoverScale(spec)
  return spec.slot and 1 or spec.scale or MM.ICON_SCALE
end

-- SetPoint arguments for a leftover button: its corner of the map, or on a round map the rim at its angle.
-- A frame's offsets are in its own scaled units (the game's SetHeaderUnderneath divides by the container's
-- scale for the same reason), so the rim distance is divided by the scale to land on the rim.
function MM.Spot(spec)
  if not MM.round then return spec.point, MM.overlay, spec.point, spec.x, spec.y end
  local a, rim = math.rad(spec.angle), MM.rim / MM.LeftoverScale(spec)
  return "CENTER", MM.overlay, "CENTER", math.cos(a) * rim, math.sin(a) * rim
end

-- Pins one of the game's minimap buttons to a corner of the map (it stays
-- there when the game lays out its old minimap spot again).
local function placeLeftover(spec)
  local obj = first(spec.paths)
  if not obj then return end
  ns.Pin(obj, function(f)
    f:SetParent(MM.overlay)
    ns.SetScaleRaw(f, MM.LeftoverScale(spec))
    f:ClearAllPoints()
    ns.SetPointRaw(f, MM.Spot(spec))
    if spec.alert then MM.AlertSlot(f, spec.slot) elseif spec.slot then MM.SlotButton(f, spec.slot) end
  end)
end

-- Moves the game's minimap buttons onto the map's corners and puts away the ones with nothing to show.
local function placeLeftovers()
  for _, spec in ipairs(MM.LEFTOVERS) do placeLeftover(spec) end
  for _, name in ipairs(MM.HIDE) do ns.GetModule("UnitFrames").HideBlizzard(name) end
end

-- The game's minimap buttons ask their parent to lay them out again (the mail
-- icon does when mail arrives); on the map's overlay there's nothing to lay out.
function MM.NoLayout() end

-- Zone and coordinates -------------------------------------------------------------------

-- The zone's PvP type ("sanctuary", "contested"...): C_PvP's answer where the
-- client has it (WoW Forever), else the older global; nil when hidden or missing.
local function zonePvP()
  local get = (C_PvP and C_PvP.GetZonePVPInfo) or GetZonePVPInfo
  if type(get) ~= "function" then return nil end
  local pvp = get()
  if ns.IsSecret(pvp) then return nil end
  return pvp
end

-- Sets the zone text and its PvP color.
function MM.UpdateZone()
  local zone = GetMinimapZoneText and GetMinimapZoneText() or ""
  local pvp = zonePvP()
  MM.zone:SetText(zone)
  T.Color(MM.zone, ZONE_COLORS[pvp] or "gold")
  MM.Standard.FitPlate()
end

-- r, g, b of a named color (no alpha, so it can end a tooltip line's arguments).
local function rgb(name)
  local r, g, b = T.RGB(name)
  return r, g, b
end

-- The zone tooltip's closing hints: what a click and the wheel do on the zone name.
MM.ZONE_HINTS = { L["Click: world map"], L["Wheel: zoom"] }
-- The hints where the realm's rules switch the world map off: the click does nothing there, so only the wheel's.
MM.WHEEL_HINTS = { MM.ZONE_HINTS[2] }

-- The hints the zone tooltip ends with: the click's is left off while the world map is off, as the game's own zone
-- button shows no tooltip then (forever Blizzard_Minimap/Mainline/Minimap.lua:96-101, live :126-128; the map's
-- ToggleWorldMap returns at once under the rule, Blizzard_WorldMap.lua:1405-1408 forever, :576-579 live).
local function zoneHints()
  return ns.GameRuleOn("WorldMapDisabled") and MM.WHEEL_HINTS or MM.ZONE_HINTS
end

-- Fills the tooltip for the zone band: the zone, its subzone when it has
-- one, and whose territory it is, in the zone text's color; then what a click and the wheel do.
local function zoneTooltip(button)
  local zone = GetZoneText and GetZoneText() or ""
  local sub, pvp = GetSubZoneText and GetSubZoneText() or "", zonePvP()
  if zone == "" then zone = GetMinimapZoneText and GetMinimapZoneText() or "" end
  GameTooltip:SetOwner(button, "ANCHOR_LEFT")
  GameTooltip:SetText(zone, rgb("text"))
  if sub ~= "" and sub ~= zone then GameTooltip:AddLine(sub, rgb("text2")) end
  if PVP_WORDS[pvp] then GameTooltip:AddLine(PVP_WORDS[pvp], rgb(ZONE_COLORS[pvp])) end
  for _, hint in ipairs(zoneHints()) do GameTooltip:AddLine(hint, rgb("text2")) end
  GameTooltip:Show()
end

-- The map the player is on, or nil.
local function playerMap()
  return C_Map and C_Map.GetBestMapForUnit and C_Map.GetBestMapForUnit("player")
end

-- "x, y" in map percent on mapID (default: the player's map), or "" where the
-- client won't say (instances, secrets).
function MM.CoordsText(mapID)
  mapID = mapID or playerMap()
  local pos = mapID and C_Map.GetPlayerMapPosition(mapID, "player")
  if ns.IsSecret(pos) or not pos or not pos.GetXY then
    return ""
  end
  local x, y = pos:GetXY()
  x, y = ns.PlainNumber(x), ns.PlainNumber(y)
  return x and y and string.format("%.1f, %.1f", x * 100, y * 100) or ""
end

-- Where the coordinates were last read: plain world x and y, continent and map.
local lastSpot = {}

-- Whether the player stands where the coordinates were last read (same map,
-- same plain world position), so the text already shown still holds; notes the spot.
local function unmoved(mapID)
  local x, y, _, instance
  if type(UnitPosition) == "function" then x, y, _, instance = UnitPosition("player") end
  x, y, instance, mapID = ns.PlainNumber(x), ns.PlainNumber(y), ns.PlainNumber(instance), ns.PlainNumber(mapID)
  local same = x ~= nil and y ~= nil and x == lastSpot[1] and y == lastSpot[2] and instance == lastSpot[3] and mapID == lastSpot[4]
  lastSpot[1], lastSpot[2], lastSpot[3], lastSpot[4] = x, y, instance, mapID
  return same
end

-- Refreshes the coordinates at most five times a second, and only after the
-- player moved: standing still asks the client for no new map position, unless
-- the last answer was blank (a map not ready after a loading screen fills in).
local function coordsTicker(frame)
  ns.Every("minimap coords", 0.2, function()
    local mapID = playerMap()
    local shown = unmoved(mapID) and (MM.coords:GetText() or "") ~= ""
    if not shown then MM.coords:SetText(MM.CoordsText(mapID)) end
  end, frame)
end

-- Mouse wheel zooms in and out.
local function onWheel(_, delta)
  local zoom = Minimap:GetZoom() + (delta > 0 and 1 or -1)
  Minimap:SetZoom(math.max(0, math.min(Minimap:GetZoomLevels() - 1, zoom)))
end

-- The wheel over the map zooms: by the game's own handler when the map has one,
-- else by Vanguard's, hooked on (a script set on the game's frame would replace the game's).
local function wheelZoom()
  Minimap:EnableMouseWheel(true)
  if Minimap:GetScript("OnMouseWheel") then return end
  Minimap:HookScript("OnMouseWheel", onWheel)
end

-- Building -------------------------------------------------------------------------------

-- The regions pointed at the map's square, as { region, holder, size }, so a scale change sizes them again.
MM.squares = {}

-- The square's side: the map's size and a screen pixel of the holder's panel edge on each side.
local function squareSide(holder, size)
  return size + 2 * T.Pixel(holder)
end

-- Points a region at the square along the holder's bottom where the map sits (a round map's holder
-- is a strip taller, for the zone name above the disc).
local function onMapSquare(region, holder, size)
  region:SetPoint("BOTTOMLEFT", holder, "BOTTOMLEFT")
  region:SetPoint("BOTTOMRIGHT", holder, "BOTTOMRIGHT")
  region:SetHeight(squareSide(holder, size))
  MM.squares[#MM.squares + 1] = { region, holder, size }
end

-- A round map's backing: a disc in the panel color (it follows the theme).
local function roundBacking(holder, size)
  local disc = holder:CreateTexture(nil, "BACKGROUND")
  disc:SetTexture(T.Texture("RoundDisc"))
  onMapSquare(disc, holder, size)
  T.Tint(disc, "panel")
end

-- Sizes the holder round the map: a screen pixel past it on each side (so the map's own edge is whole pixels), and a
-- round map's a band taller, for the zone name above it.
function MM.SizeHolder(holder, size)
  local side = squareSide(holder, size)
  holder:SetSize(side, side + (MM.round and MM.BAND.top or 0))
end

-- Sizes and places everything built on the map's square again for the pixel now (a UI scale change).
function MM.FitPixels()
  local holder = MM.holder
  if not holder then return end
  MM.SizeHolder(holder, MM.size)
  Minimap:ClearAllPoints()
  Minimap:SetPoint("BOTTOM", holder, "BOTTOM", 0, T.Pixel(holder))
  for _, square in ipairs(MM.squares) do square[1]:SetHeight(squareSide(square[2], square[3])) end
end

-- The map's default spot (its holder's top right), and where a square map's foot sits under it: the y offset of the
-- holder's bottom edge from the screen's top (the map and a screen pixel each side), where the info strip joins on.
MM.HOME = { "TOPRIGHT", "TOPRIGHT", -12, -12 }
---@param settings table the module's settings (its size)
---@return number
function MM.FootY(settings)
  return MM.HOME[4] - settings.size - 2 * T.Pixel(UIParent)
end

-- The themed holder the minimap moves into; a round map's is a band taller, for the zone name above it.
local function createHolder(size)
  local holder = CreateFrame("Frame", "Vanguard_Minimap", UIParent)
  MM.holder = holder
  MM.SizeHolder(holder, size)
  if MM.round then roundBacking(holder, size) else T.HudPanel(holder) end
  ns.Mover(holder, "minimap", L["Minimap"], MM.HOME)
  return holder
end

-- The map's mask: Vanguard's disc on a round map, else the square.
local function applyMask()
  Minimap:SetMaskTexture(MM.round and T.Texture("RoundDisc") or T.WHITE)
end

-- Rotate Minimap (Edit Mode, or the rotateMinimap CVar) runs the cluster's UpdateMinimapConfig, which
-- puts the game's round mask back on the map; Vanguard's goes on again after it.
local function keepMask()
  local cluster = _G.MinimapCluster
  if type(cluster) ~= "table" or type(cluster.UpdateMinimapConfig) ~= "function" then return end
  hooksecurefunc(cluster, "UpdateMinimapConfig", ns.Guard("hook UpdateMinimapConfig", applyMask))
end

-- How many frame levels the map sits over the holder: the game's hybrid map (a map drawn where the ground has
-- no tiles) fits in the level between.
MM.MAP_LEVEL = 2

-- The map's box follows the game's own minimap switch (Toggle Minimap, the new-player tutorial): hidden with the
-- map, back with it. A shown state the client hides (secret) is never handed to the box: it keeps what it shows.
-- A box that must wait (another addon's secure button left on the map makes it protected in a fight) syncs once
-- when the fight ends (keyed, so several toggles in a fight queue one sync).
local function syncShown()
  if ns.FrameWaits(MM.holder) then return ns.OutOfCombat(syncShown, "minimap shown") end
  local shown = Minimap:IsShown()
  if ns.IsSecret(shown) then return end
  MM.holder:SetShown(shown)
end

-- Mirrors the map's shown state onto the box now and whenever the game shows or hides the map. A hook on the
-- calls, not on OnShow and OnHide: with the box hidden the map never shows, so OnShow would not fire to bring it back.
-- A client without hooksecurefunc still gets the box built to the map's state.
local function followMapShown()
  if type(hooksecurefunc) == "function" then
    for _, method in ipairs({ "Show", "Hide", "SetShown" }) do
      hooksecurefunc(Minimap, method, ns.Guard("hook Minimap " .. method, syncShown))
    end
  end
  syncShown()
end

-- Moves the minimap into the holder, square and sized, a screen pixel in from its bottom edge.
local function adoptMinimap(holder, size)
  Minimap:SetParent(holder)
  Minimap:SetFrameLevel(holder:GetFrameLevel() + MM.MAP_LEVEL)
  Minimap:ClearAllPoints()
  Minimap:SetPoint("BOTTOM", holder, "BOTTOM", 0, T.Pixel(holder))
  Minimap:SetSize(size, size)
  applyMask()
  keepMask()
  wheelZoom()
  followMapShown()
  T.OnScale(MM.FitPixels)
end

-- The game's hybrid map is a child of the minimap fixed at BACKGROUND strata, which stays there when the
-- minimap moves into the holder, so it would be drawn under the holder's panel fill and the map would show
-- empty. It goes on the map's strata one level under the map, over the fill.
local function raiseHybrid(hybrid)
  hybrid:SetFrameStrata(Minimap:GetFrameStrata())
  hybrid:SetFrameLevel(math.max(0, Minimap:GetFrameLevel() - 1))
end

-- On a square map the hybrid map's circle mask (the game sets its file once, in XML) is a white square, so the
-- ground-less canvas and its backing fill the map's corners as the map itself does.
local function squareHybridMask(hybrid)
  local mask = hybrid.CircleMask
  if MM.round or type(mask) ~= "table" or type(mask.SetTexture) ~= "function" then return end
  mask:SetTexture(T.WHITE, "CLAMPTOBLACKADDITIVE", "CLAMPTOBLACKADDITIVE")
end

-- Raises the hybrid map, once it is loaded (the game loads it on demand), and again each time it shows.
function MM.WatchHybrid()
  local hybrid = _G.HybridMinimap
  if type(hybrid) ~= "table" or type(hybrid.HookScript) ~= "function" or vgHybrid[hybrid] then return end
  vgHybrid[hybrid] = true
  hybrid:HookScript("OnShow", ns.Guard("show hybrid minimap", raiseHybrid))
  raiseHybrid(hybrid)
  squareHybridMask(hybrid)
end

-- A round map's ring from this drawn size (screen pixels across) is the 256 bake, which has the studs; under it the
-- 128 bake, a bare band.
MM.RING_BAKE_FROM = 160

-- The ring's file (under Media/Textures): the ornate band while window ornaments are on, at the bake the map's
-- drawn size needs (the map and a screen pixel each side, as squareSide draws it), else the plain outline.
function MM.RingArt()
  if not T.OrnamentsOn() then return "RoundRing" end
  local drawn = MM.size * T.PixelsPerUnit() + 2
  return "RoundRingOrnate" .. (drawn >= MM.RING_BAKE_FROM and 256 or 128)
end

-- Paints the ring: its file, and its tint (the ornate band wears the ornament's accentDim, the outline the edge colour).
function MM.PaintRing()
  if not MM.ring then return end
  MM.ring:SetTexture(T.Texture(MM.RingArt()))
  T.Tint(MM.ring, T.OrnamentsOn() and "accentDim" or "edge")
end

-- The ring over the map's rim, painted now and again after a theme, scale or screen change.
local function roundRing(overlay)
  MM.ring = overlay:CreateTexture(nil, "OVERLAY")
  MM.ring:SetAllPoints(overlay)
  MM.PaintRing()
  T.OnChanged(MM.PaintRing)
  T.OnScale(MM.PaintRing)
end

-- On a round map: the disc mask the bands wear (so they stop at the edge) and the ring over the map's rim.
local function roundTrim(overlay)
  MM.mask = overlay:CreateMaskTexture()
  MM.mask:SetTexture(T.Texture("RoundDisc"), "CLAMPTOBLACKADDITIVE", "CLAMPTOBLACKADDITIVE")
  MM.mask:SetAllPoints(overlay)
  roundRing(overlay)
end

-- The overlay frame above the map that holds the bands, the texts, the
-- corner marks and the game's buttons; on the holder the map would cover them.
local function createOverlay(holder, size)
  local overlay = CreateFrame("Frame", nil, holder)
  MM.overlay = overlay
  if MM.round then roundTrim(overlay) end
  overlay.Layout = MM.NoLayout
  onMapSquare(overlay, holder, size)
  overlay:SetFrameLevel((Minimap:GetFrameLevel() or 1) + 2)
  return overlay
end

-- A see-through strip across the top or bottom edge of the map, so the text
-- on it stays readable over bright ground.
local function band(overlay, point, height)
  local t = T.Snap(overlay:CreateTexture(nil, "BACKGROUND"))
  t:SetPoint(point .. "LEFT", overlay, point .. "LEFT")
  t:SetPoint(point .. "RIGHT", overlay, point .. "RIGHT")
  t:SetHeight(height)
  if MM.mask then t:AddMaskTexture(MM.mask) end
  MM.bands[#MM.bands + 1] = t
  return t
end

-- Paints the bands in the panel color, see-through (again after every theme change).
local function paintBands()
  local r, g, b = T.PanelColor()
  for _, t in ipairs(MM.bands) do t:SetColorTexture(r, g, b, MM.BAND_ALPHA) end
end

-- A one-pixel accent rule along a band's inner edge (side: the band's edge it runs along).
local function rule(overlay, bandTexture, side)
  local t = T.Snap(overlay:CreateTexture(nil, "BORDER"))
  t:SetPoint(side .. "LEFT", bandTexture, side .. "LEFT")
  t:SetPoint(side .. "RIGHT", bandTexture, side .. "RIGHT")
  T.PixelHeight(t, overlay)
  if MM.mask then t:AddMaskTexture(MM.mask) end
  return t
end

-- Paints the bands in the panel color, see-through, and their rules in the accent (again after every theme change).
local function paintChrome()
  paintBands()
  for _, t in ipairs(MM.rules) do T.Tint(t, "accent") end
end

-- The bands along the map's top and bottom edges (the top one only on a square map, the bottom one,
-- which holds the coordinates and the slot buttons, only with coordinates on), each with an
-- accent rule on its inner edge; they follow the panel color and accent live.
local function addBands(overlay, settings)
  MM.bands = {}
  MM.top = band(overlay, "TOP", MM.BAND.top)
  MM.bottom = band(overlay, "BOTTOM", MM.BAND.bottom)
  MM.bottom:SetShown(settings.coords ~= false)
  MM.rules = { rule(overlay, MM.top, "BOTTOM"), rule(overlay, MM.bottom, "TOP") }
  MM.rules[2]:SetShown(settings.coords ~= false)
  MM.top:SetShown(not MM.round)
  MM.rules[1]:SetShown(not MM.round)
  paintChrome()
  T.OnChanged(paintChrome)
end

-- How wide the zone name may run: the room between the top corner buttons, or on a round map the
-- whole width of the strip above the disc.
function MM.ZoneWidth(size)
  if not MM.round then return size - 2 * MM.ZONE_INSET end
  return size
end

-- The zone name centered on its button (the top band, or the strip above a round map) in the zone
-- role (a bold 13 that keeps Fira Sans when the faction look sets the display font on window titles),
-- kept to the button's width (a long name is cut short rather than run under the corner buttons), and
-- the coordinates centered on the bottom band (inside the map, so a map in a
-- screen corner never pushes them off screen). The zone name stands on a frame MM.ZONE_LIFT levels over the overlay,
-- so the Standard dress's plate (MinimapStandard.lua) fits between the band and the name.
local function addTexts(overlay, size)
  MM.zoneLift = CreateFrame("Frame", nil, overlay)
  MM.zoneLift:SetAllPoints(overlay)
  MM.zoneLift:SetFrameLevel(overlay:GetFrameLevel() + MM.ZONE_LIFT)
  MM.zone = T.Text(MM.zoneLift:CreateFontString(nil, "OVERLAY"), "zone", false)
  MM.zone:SetPoint("CENTER", MM.zoneButton, "CENTER")
  MM.zone:SetWidth(MM.ZoneWidth(size))
  MM.zone:SetWordWrap(false)
  MM.coords = T.Text(overlay:CreateFontString(nil, "OVERLAY"), "small")
  MM.coords:SetPoint("CENTER", MM.bottom, "CENTER")
  T.Color(MM.coords, "text")
end

-- Opens or closes the world map, unless a fight is on (the game refuses Vanguard there).
local function toggleWorldMap()
  if ns.WindowWaitsForCombat(L["The world map"]) then return end
  if type(ToggleWorldMap) == "function" then ToggleWorldMap() end
end

-- The zone name takes the mouse: a click opens (or closes) the world map,
-- hovering names the zone and its territory, and the wheel still zooms. It
-- stops short of the top corners, so the buttons there keep their clicks. It runs along the holder's
-- top: over the top band, or on a round map over the strip above the disc.
local function zoneButton(overlay, size)
  local b = CreateFrame("Button", "Vanguard_MinimapZone", overlay)
  local inset = (size - MM.ZoneWidth(size)) / 2
  b:SetPoint("TOPLEFT", MM.holder, "TOPLEFT", inset, 0)
  b:SetPoint("TOPRIGHT", MM.holder, "TOPRIGHT", -inset, 0)
  b:SetHeight(MM.BAND.top)
  b:SetScript("OnClick", ns.Guard("click minimap world map", toggleWorldMap))
  b:SetScript("OnEnter", zoneTooltip)
  b:SetScript("OnLeave", function() GameTooltip:Hide() end)
  b:EnableMouseWheel(true) b:SetScript("OnMouseWheel", onWheel)
  MM.zoneButton = b
end

-- Tints the corner diamonds in the accent (again after every theme change).
local function paintCorners()
  for _, d in ipairs(MM.corners) do T.Tint(d, "accent") end
end

-- One accent diamond centered on a corner of a frame (the map's overlay, under the game buttons that sit in that
-- corner, or the info strip's foot).
local function cornerMark(frame, point)
  local d = T.Snap(frame:CreateTexture(nil, "OVERLAY"))
  d:SetTexture(T.Texture("Diamond"))
  d:SetSize(MM.CORNER, MM.CORNER)
  d:SetPoint("CENTER", frame, point)
  return d
end

-- The four corner diamonds (none on a round map); they follow the accent live. The bottom two are MM.foot.
local function addCorners(overlay)
  MM.corners = {}
  if MM.round then return end
  for _, point in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do MM.corners[#MM.corners + 1] = cornerMark(overlay, point) end
  MM.foot = { MM.corners[3], MM.corners[4] }
  paintCorners()
  T.OnChanged(paintCorners)
end

-- A frame's top, bottom and right edges in screen pixels (frames at different scales compare), or nil before it has any.
local function edges(frame)
  local scale = frame:GetEffectiveScale()
  local top, bottom, right = ns.PlainNumber(frame:GetTop()), ns.PlainNumber(frame:GetBottom()), ns.PlainNumber(frame:GetRight())
  if not (top and bottom and right) then return nil end
  return top * scale, bottom * scale, right * scale
end

-- Whether a frame is in sight: shown, and not faded to nothing (On mouseover and the Calm HUD fade by alpha).
local function inSight(frame)
  return frame:IsShown() and (ns.PlainNumber(frame:GetAlpha()) or 1) > 0
end

-- Whether the info strip sits joined on under the square map (its spot by default): its top on the map's foot and
-- the two right edges level, within MM.DOCK_SLACK. False on a round map, with the strip off, or while either is out of sight.
function MM.StripDocked()
  local strip = ns.MoverFrame("infostrip")
  if MM.round or not (MM.holder and strip and inSight(strip) and inSight(MM.holder)) then return false end
  local top, _, right = edges(strip)
  local _, foot, mapRight = edges(MM.holder)
  if not (top and foot) then return false end
  local slack = MM.DOCK_SLACK * MM.holder:GetEffectiveScale()
  return math.abs(top - foot) <= slack and math.abs(right - mapRight) <= slack
end

-- The two diamonds of the joined card's foot, on the info strip's bottom corners (made the first time it joins on).
local function stripFoot(strip)
  if not MM.stripFoot then
    MM.stripFoot = { cornerMark(strip, "BOTTOMLEFT"), cornerMark(strip, "BOTTOMRIGHT") }
    for _, d in ipairs(MM.stripFoot) do MM.corners[#MM.corners + 1] = d end
    paintCorners()
  end
  return MM.stripFoot
end

-- The map's bottom corners, square where the strip joins on under it.
MM.SEAM = { BOTTOMLEFT = true, BOTTOMRIGHT = true }

-- Joins the map and the strip at the seam (squared corners, the strip held to the map's width) or parts them.
local function joinStrip(docked)
  T.SetSquare(MM.holder, docked and MM.SEAM or nil)
  local info, strip = ns.GetModule("InfoStrip"), ns.MoverFrame("infostrip")
  if not (info and strip) then return end
  info.JoinUnder(docked and MM.holder:GetWidth() * MM.holder:GetEffectiveScale() / strip:GetEffectiveScale() or nil)
end

-- Shows the corner diamonds for how the card stands: all four on the map alone; joined on, the top two on the map and
-- the bottom two on the strip's foot; none under the Standard dress, which trims the card itself.
local function showCorners(docked, dressed)
  for i = 1, 2 do MM.corners[i]:SetShown(not dressed) end
  for _, d in ipairs(MM.foot) do d:SetShown(not docked) end
  if MM.stripFoot or docked then
    for _, d in ipairs(stripFoot(ns.MoverFrame("infostrip"))) do d:SetShown(docked and not dressed) end
  end
end

-- Puts the card together for where the map and the strip stand: joined (the strip held to the map's width, square
-- where they meet) or parted, the Standard dress on a joined card (MinimapStandard.lua), and the corner diamonds.
-- Again after a drag, a reset, a show or hide, a scale change and a theme change.
function MM.PlaceFoot()
  if not MM.foot then return end
  local docked = MM.StripDocked()
  local dressed = docked and MM.Standard.Allowed()
  joinStrip(docked)
  MM.Standard.Apply(dressed)
  showCorners(docked, dressed)
end

-- Dresses the overlay: the bands, the texts on them, the zone button and the corner marks.
local function dress(overlay, settings)
  addBands(overlay, settings)
  zoneButton(overlay, settings.size)
  addTexts(overlay, settings.size)
  addCorners(overlay)
end

-- Shows or hides the coordinates under the map at once: their band and rule, their text and the ticker that reads them.
function MM.ApplyCoords()
  if not MM.bottom then return end
  local on = MM.settings.coords ~= false
  MM.bottom:SetShown(on)
  MM.rules[2]:SetShown(on)
  MM.coords:SetShown(on)
  if on then coordsTicker(MM.holder) else ns.Every("minimap coords", nil) end
end

-- How far the top and bottom bands (and the zone name and coordinates on them) reach in from the map's edge, 0 for a
-- band that isn't there (Vanguard's minimap off, no top band on a round map, no coordinates). For marks that keep clear of them.
---@return number top
---@return number bottom
function MM.EdgeInsets()
  if not MM.enabled or not MM.top then return 0, 0 end
  return MM.top:IsShown() and MM.BAND.top or 0, MM.bottom:IsShown() and MM.BAND.bottom or 0
end

-- Builds the minimap frame. Out of combat, since it moves Blizzard frames.
local function build(settings)
  MM.round, MM.rim, MM.size = MM.IsRound(settings), settings.size / 2 - MM.RIM_INSET, settings.size
  local holder = createHolder(settings.size)
  adoptMinimap(holder, settings.size)
  dress(createOverlay(holder, settings.size), settings)
  fadeArt()
  quietZoom()
  quietCluster()
  if settings.icons then placeLeftovers() end
  if settings.coords then coordsTicker(holder) end
  MM.UpdateZone()
end

-- The mover keys whose placing can join the strip on under the map or part them.
MM.FOOT_MOVERS = { minimap = true, infostrip = true }

-- Whether each watched frame was in sight at its last alpha: a fade sets the alpha every frame, and only a frame that
-- comes into sight or goes out of it moves the foot.
MM.sighted = setmetatable({}, { __mode = "k" })

-- A watched frame showed or hid: notes whether it is in sight now and places the foot again.
local function resight(frame)
  MM.sighted[frame] = inSight(frame)
  MM.PlaceFoot()
end

-- A watched frame's alpha changed: places the foot again only when the frame came into sight or went out of it.
local function onAlpha(frame)
  if MM.sighted[frame] ~= inSight(frame) then resight(frame) end
end

-- Places the foot again whenever a frame shows, hides or fades to nothing and back (its visibility sets its alpha);
-- a client without hooksecurefunc follows shows and hides only.
local function footFollows(frame)
  frame:HookScript("OnShow", ns.Guard("minimap foot on show", resight))
  frame:HookScript("OnHide", ns.Guard("minimap foot on hide", resight))
  MM.sighted[frame] = inSight(frame)
  if type(hooksecurefunc) == "function" then hooksecurefunc(frame, "SetAlpha", ns.Guard("minimap foot on alpha", onAlpha)) end
end

-- The info strip's part, a frame on: the strip builds after the map at login (it loads later), and not at all when off.
local function watchStripFoot()
  local strip = ns.MoverFrame("infostrip")
  if strip then footFollows(strip) end
  MM.PlaceFoot()
end

-- Keeps the bottom diamonds on the card's foot: from the next frame on, after the map or the strip is placed again,
-- after a scale change, and when either shows or hides (the strip's visibility, the game's minimap switch).
function MM.WatchFoot()
  ns.OnMoverPlaced(function(key) if MM.FOOT_MOVERS[key] then MM.PlaceFoot() end end)
  T.OnScale(MM.PlaceFoot)
  T.OnChanged(MM.PlaceFoot)
  footFollows(MM.holder)
  ns.Soon("minimap foot", watchStripFoot)
end

-- Module entry point (Core/Modules.lua).
function MM.Enable(settings)
  MM.settings = settings
  ns.OutOfCombat(function() build(settings) MM.WatchHybrid() MM.WatchFoot() ns.Visibility.Calm(MM.holder, "minimap") end)
  for _, event in ipairs({ "ZONE_CHANGED", "ZONE_CHANGED_INDOORS", "ZONE_CHANGED_NEW_AREA", "PLAYER_ENTERING_WORLD" }) do
    ns.On(event, function() if MM.zone then MM.UpdateZone() end end)
  end
  ns.On("ADDON_LOADED", function(_, name) if name == "Blizzard_HybridMinimap" then MM.WatchHybrid() end end)
end
