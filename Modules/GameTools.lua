-- The game's own new tools in the Vanguard look, and placed to fit the
-- Centered layout:
--   * the Cooldown Manager's rows (in the game's look too: its own spots for
--     them lie on Vanguard's bars) sit in the gap between the player and
--     target frames, above the swing timer (on a screen taller than 768 units
--     the main row gets a wider line of its own under your frames), a row
--     wider than its spot shrunk
--     to fit it (down to half size), with square icons in thin borders
--     and their numbers (charges, stacks, cooldown timers) in the theme font;
--     one switch (off by default) turns the game's Cooldown Manager on, so its
--     essential row shows there without a trip to the game's options;
--   * the damage meter sits in the bottom-right corner above the menu strip,
--     on a flat panel with theme bars and text.
-- Each one stays the game's own (Edit Mode settings, what it tracks, how it
-- counts); Vanguard only restyles it and gives it a spot you can move with
-- /vg unlock. While Edit Mode is open, Vanguard stands aside (Core/Movers.lua
-- pauses every pin) and puts things back when it closes. A client without
-- one of these tools simply has nothing to style.

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgSkinned = ns.FrameState("vgSkinned")

local T = ns.Theme
local L = ns.L

local GT = ns.Module("GameTools", { defaults = { cooldowns = true, meter = true, place = true, cdmHint = true, essential = false } })

-- Each placed frame's mover: key, label, default point, and the spot's size
-- (UI units; the rows fit the 240-unit gap between the unit frames). The main row is part of the block under your
-- frames: on a screen with room (Core/Layout.lua, HudRoom) it rises a row less than they do and takes a line for
-- itself, `roomy` wide.
GT.SPOTS = {
  EssentialCooldownViewer = { "cdm_essential", L["Cooldowns"], { "BOTTOM", "BOTTOM", 0, 210, underFrames = true }, 236, 32,
    roomy = ns.Layout.HUD.roomyRow },
  UtilityCooldownViewer = { "cdm_utility", L["Utility cooldowns"], { "BOTTOM", "BOTTOM", 0, 248 }, 206, 24 },
  BuffIconCooldownViewer = { "cdm_buffs", L["Tracked buffs"], { "BOTTOM", "BOTTOM", 0, 278 }, 206, 24 },
  DamageMeter = { "damagemeter", L["Damage meter"], { "BOTTOMRIGHT", "BOTTOMRIGHT", -16, 118 }, 300, 78 },
}
-- The Cooldown Manager's rows, in the order they're placed (the buff bars are styled only).
GT.VIEWERS = { "EssentialCooldownViewer", "UtilityCooldownViewer", "BuffIconCooldownViewer", "BuffBarCooldownViewer" }

-- Placing -------------------------------------------------------------------------------------

-- A frame's SetPoint: on an Edit Mode system, the client's own method the game keeps aside as SetPointBase,
-- not Edit Mode's Lua override (it marks Edit Mode's anchors dirty, and that flag written from addon code
-- taints what Edit Mode reads when it next opens). ClearAllPoints stays Edit Mode's own, which also drops a
-- snap the frame had to another system, so Edit Mode never keeps a stale one.
local function setPointOf(frame)
  return frame.SetPointBase or frame.SetPoint
end

-- Puts one of the game's frames centered on its spot (a cooldown row sizes itself to its icons).
function GT.FitCenter(frame, spot)
  local set = setPointOf(frame)
  frame:ClearAllPoints()
  set(frame, "CENTER", spot, "CENTER")
end

-- The smallest a Cooldown Manager row is shrunk to fit its spot: a row that would need more keeps this size
-- and runs past the spot's edges, as icons any smaller can't be read.
GT.MIN_FIT = 0.5

-- The scale that fits a row `width` wide into `room`: 1 when it fits, else room / width, never under GT.MIN_FIT.
function GT.FitScale(width, room)
  local w = ns.PlainNumber(width)
  if not w or w <= room then return 1 end
  return math.max(GT.MIN_FIT, room / w)
end

-- Spots whose frame follows the spot's scale: spot -> { frame = the game's frame, scale = the spot's scale when
-- the frame last took it }. GT.FitScaled fits the frame again when the spot's scale moves on.
GT.scaledSpots = {}

-- Sets a game frame's scale to its spot's scale times `own` (the scale the game gives the frame itself), so a scaled
-- spot scales what sits on it (a managed row's parent is the game's container, laid out at UIParent's scale). Set through the client's own method,
-- kept aside as SetScaleBase on an Edit Mode system: Edit Mode's override moves the frame to keep its corner in place.
function GT.ScaleWithSpot(frame, spot, own)
  local setScale = frame.SetScaleBase or frame.SetScale
  setScale(frame, spot:GetScale() * own)
  GT.scaledSpots[spot] = { frame = frame, scale = spot:GetScale() }
end

-- After a scale change (T.OnScale): each frame whose spot was scaled since it last fitted fits again.
function GT.FitScaled()
  for spot, held in pairs(GT.scaledSpots) do
    if spot:GetScale() ~= held.scale then ns.Repin(held.frame) end
  end
end
ns.Theme.OnScale(GT.FitScaled)

-- Puts a Cooldown Manager row centered on its spot, shrunk to the spot's width when it's wider (it grows with
-- what it tracks and Edit Mode's icon size), at the spot's scale: the room is the spot's width in the row's units.
-- A width the client hides (in a fight) keeps the scale the row has, as it can't tell whether the row fits. Only
-- anchors and scale: it runs inside the game's managed layout in a fight, so it never shows, hides or reparents.
function GT.FitRow(frame, spot)
  local width = ns.PlainNumber(frame:GetWidth())
  if width then GT.ScaleWithSpot(frame, spot, GT.FitScale(width, spot:GetWidth())) end
  GT.RepaintItems(frame)
  GT.FitCenter(frame, spot)
end

-- Puts one of the game's frames over its spot, filling it (the damage meter).
function GT.FitFill(frame, spot)
  local set = setPointOf(frame)
  frame:ClearAllPoints()
  set(frame, "TOPLEFT", spot, "TOPLEFT")
  set(frame, "BOTTOMRIGHT", spot, "BOTTOMRIGHT")
end

-- A spot's width on this screen: its roomy width (the main cooldown row's) when the screen has room for its own
-- line under your frames, else its own.
function GT.SpotWidth(spot)
  local roomy = spot.roomy and ns.Layout.HudRoom(ns.PlainNumber(UIParent:GetHeight()))
  return roomy and spot.roomy or spot[4]
end

-- Holders whose width depends on the screen (a roomy spot's): holder -> { spot = its SPOTS row, frame = the
-- game's frame kept on it }.
GT.roomyHolders = {}

-- After a UI scale or screen change: each roomy spot takes its width for the new screen, and the row on it
-- fits again. Only a holder whose width changed is touched, as placing runs this again (T.OnScale).
function GT.FitRoomy()
  for holder, roomy in pairs(GT.roomyHolders) do
    local width = GT.SpotWidth(roomy.spot)
    if holder:GetWidth() ~= width then
      holder:SetWidth(width)
      ns.Repin(roomy.frame)
    end
  end
end
ns.Theme.OnScale(GT.FitRoomy)

-- A movable spot (its SPOTS row or the alert's) for one of the game's frames, with the frame kept on it by `fit`,
-- in a fight too: none of these frames is protected on either client (TalkingHeadUI.xml, CooldownViewer.xml,
-- DamageMeter.xml, LossOfControlFrame.xml), and `fit` only sets its anchors and scale; one the client calls
-- protected all the same waits for the fight to end (ns.PinLive).
function GT.PlaceSpot(name, spot, fit)
  local f = _G[name]
  if type(f) ~= "table" or not f.SetPoint or not spot then return end
  local holder = CreateFrame("Frame", "Vanguard_" .. name .. "Spot", UIParent)
  holder:SetSize(GT.SpotWidth(spot), spot[5])
  if spot.roomy then GT.roomyHolders[holder] = { spot = spot, frame = f } end
  ns.Mover(holder, spot[1], spot[2], spot[3])
  ns.PinLive(f, function(frame) fit(frame, holder) end)
end

-- Fits a cooldown row to its spot again each time the game lays it out.
local function refitOnLayout(viewer)
  if type(viewer) ~= "table" or type(viewer.RefreshLayout) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(viewer, "RefreshLayout", ns.Guard("hook RefreshLayout", ns.Repin))
end

-- A movable spot for one of the game's frames, with the frame kept on it: the meter fills its spot, and a
-- cooldown row is centered on its own and fitted to it whenever it's laid out again.
local function place(name)
  if name == "DamageMeter" then return GT.PlaceSpot(name, GT.SPOTS[name], GT.FitFill) end
  if not GT.SPOTS[name] then return end
  GT.PlaceSpot(name, GT.SPOTS[name], GT.FitRow)
  refitOnLayout(_G[name])
end

-- Cooldown Manager ---------------------------------------------------------------------------

-- An item's icon texture (buff bar items keep theirs inside an Icon frame).
local function iconOf(item)
  local icon = item.Icon
  if type(icon) == "table" and type(icon.Icon) == "table" then return icon.Icon end
  return icon
end

-- The number texts an item has: charges, stacks, and a buff bar's name and time.
function GT.Texts(item)
  local out = {}
  -- Adds holder[key] when the item has it.
  local function add(holder, key) if type(holder) == "table" and type(holder[key]) == "table" then out[#out + 1] = holder[key] end end
  add(item.ChargeCount, "Current")
  add(item.Applications, "Applications")
  add(item.Icon, "Applications")
  add(item.Bar, "Name")
  add(item.Bar, "Duration")
  return out
end

-- A square icon inset one pixel inside a thin theme border.
local function frameIcon(item, icon)
  local px = T.Pixel(item)
  T.HudPanel(item, { inset = true, size = "square" })
  icon:ClearAllPoints()
  icon:SetPoint("TOPLEFT", item, "TOPLEFT", px, -px)
  icon:SetPoint("BOTTOMRIGHT", item, "BOTTOMRIGHT", -px, px)
end

-- An item's cooldown timer numbers in the theme's timer font (where the client hands them over).
local function themeTimer(item)
  local cd = item.Cooldown
  local fs = type(cd) == "table" and ns.Client.Has("countdownText") and cd:GetCountdownFontString()
  if fs then T.Text(fs, "cooldown", "white") end
end

-- Frames a skinned item's icon again at the pixel size now (not a buff bar's: it has no framed icon).
local function reframeIcon(item)
  local icon = iconOf(item)
  if not item.Bar and type(icon) == "table" and icon.SetPoint then frameIcon(item, icon) end
end

-- One cooldown or buff item in the theme: icon cropped and framed (a buff bar
-- gets the theme's bar instead), its numbers in the theme font. Once per item;
-- one skinned already is framed again, as its scale may have changed (a row shrunk to fit, Edit Mode's icon size).
function GT.SkinItem(item)
  if vgSkinned[item] then return reframeIcon(item) end
  vgSkinned[item] = true
  local icon = iconOf(item)
  if type(icon) == "table" and icon.SetTexCoord then T.Crop(icon) end
  if type(item.Bar) == "table" then T.StyleBar(item.Bar)
  elseif type(icon) == "table" and icon.SetPoint then frameIcon(item, icon) end
  for _, fs in ipairs(GT.Texts(item)) do T.Text(fs, item.Bar and "barSmall" or "auraCount", false) end
  if not item.Bar then themeTimer(item) end
end

-- Frames every skinned icon of a cooldown row again at the pixel size now (the row's scale changed).
function GT.RepaintItems(viewer)
  local items = type(viewer.GetItemFrames) == "function" and viewer:GetItemFrames()
  if type(items) ~= "table" then return end
  for _, item in ipairs(items) do
    if vgSkinned[item] then reframeIcon(item) end
  end
end

-- Every item a cooldown row shows right now, in the theme.
function GT.SkinViewer(viewer)
  local items = type(viewer.GetItemFrames) == "function" and viewer:GetItemFrames()
  if type(items) ~= "table" then return end
  for _, item in ipairs(items) do GT.SkinItem(item) end
end

-- Styles a cooldown row now and each time the game lays it out again (it
-- makes its items as you set what it tracks).
local function watchViewer(name)
  local viewer = _G[name]
  if type(viewer) ~= "table" then return end
  GT.SkinViewer(viewer)
  if type(viewer.RefreshLayout) == "function" and type(hooksecurefunc) == "function" then hooksecurefunc(viewer, "RefreshLayout", ns.Guard("hook RefreshLayout", GT.SkinViewer)) end
end

-- Damage meter -------------------------------------------------------------------------------

-- Hides a meter line's background art. The game sets it back to full alpha each
-- time it sets a pooled line up again (SetBackgroundAlpha calls UpdateBackground).
local function fadeBackground(entry)
  local regions = entry.StatusBar.BackgroundRegions
  if type(regions) ~= "table" then return end
  for _, region in ipairs(regions) do region:SetAlpha(0) end
end

-- Fades a line's background each time the game resets it, where the line and the client allow a hook.
local function keepBackgroundFaded(entry)
  if type(entry.UpdateBackground) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(entry, "UpdateBackground", ns.Guard("hook UpdateBackground", fadeBackground))
end

-- One meter line (a player or a spell): the theme's bar over a dark inset, its
-- name and amount in the theme font, its icon cropped, its background kept faded.
-- Once per line.
function GT.SkinEntry(entry)
  local bar = entry.StatusBar
  if vgSkinned[entry] or type(bar) ~= "table" then return end
  vgSkinned[entry] = true
  T.StyleBar(bar)
  fadeBackground(entry)
  keepBackgroundFaded(entry)
  T.HudPanel(bar, { inset = true })
  for _, key in ipairs({ "Name", "Value" }) do if type(bar[key]) == "table" then T.Text(bar[key], "small", false) end end
  if type(entry.Icon) == "table" and type(entry.Icon.Icon) == "table" then T.Crop(entry.Icon.Icon) end
end

-- A meter window's list and own-player line. A session window keeps them in its MinimizeContainer and
-- hands them out by getter; the breakdown window has no GetLocalPlayerEntry and holds them itself.
local function meterList(win)
  if type(win.GetScrollBox) ~= "function" then return win.ScrollBox, win.LocalPlayerEntry end
  local entry = type(win.GetLocalPlayerEntry) == "function" and win:GetLocalPlayerEntry() or win.LocalPlayerEntry
  return win:GetScrollBox(), entry
end

-- Every line a meter window's list shows right now.
local function skinLines(win)
  local box, entry = meterList(win)
  if type(box) == "table" and box.ForEachFrame then box:ForEachFrame(GT.SkinEntry) end
  if type(entry) == "table" then GT.SkinEntry(entry) end
end

-- A meter list's lines (a session window's or the breakdown's) in the theme now and whenever it redraws.
local function watchLines(win)
  skinLines(win)
  local box = meterList(win)
  if type(box) == "table" and type(box.Update) == "function" then hooksecurefunc(box, "Update", ns.Guard("hook Update", function() skinLines(win) end)) end
end

-- The minimise button's glyph for the window's state: Maximize (expand it) while it is minimised, else
-- Minimize. The game swaps its own art in SetMinimized, which this follows.
local function pointMinimize(win)
  local glyph = T.ControlGlyph(win.MinimizeButton)
  local minimized = type(win.IsMinimized) == "function" and win:IsMinimized() == true
  if glyph then glyph:SetTexture(T.Icon(minimized and "Maximize" or "Minimize")) end
end

-- The minimise button as a window control (art only: its click stays the game's), its glyph following the window.
local function skinMinimize(win)
  local button = win.MinimizeButton
  if type(button) ~= "table" or not button.CreateTexture then return end
  T.WindowControl(button, "Minimize")
  pointMinimize(win)
  if type(win.SetMinimized) == "function" then hooksecurefunc(win, "SetMinimized", ns.Guard("hook SetMinimized", pointMinimize)) end
end

-- The header's controls: the minimise button, the settings cog on a flat plate, the segment drop-down
-- flat, and the meter type's arrow in the theme (its text stays the game's).
local function skinControls(win)
  local GW, kind = ns.GetModule("Windows"), win.DamageMeterTypeDropdown
  skinMinimize(win)
  GW.SkinPlate(win.SettingsDropdown)
  GW.SkinDropdown(win.SessionDropdown)
  if type(kind) == "table" then GW.DropArrow(kind, kind.Arrow) end
end

-- A meter scroll bar as the theme's thin line (art only).
local function skinScrollBar(bar)
  if type(bar) == "table" then T.ScrollBar(bar) end
end

-- The breakdown window (a click on a line): its art faded under a flat panel, its lines like the meter's,
-- the theme's scroll bar and close button. Once.
local function skinBreakdown(src)
  if type(src) ~= "table" or vgSkinned[src] then return end
  vgSkinned[src] = true
  if type(src.Background) == "table" then src.Background:SetAlpha(0) end
  T.HudPanel(src, { alpha = 0.9 })
  skinScrollBar(src.ScrollBar)
  if type(src.CloseButton) == "table" and src.CloseButton.CreateTexture then T.CloseButton(src.CloseButton) end
  watchLines(src)
end

-- One meter window in the theme: its header art faded, a flat panel, its header controls, its lines restyled
-- whenever the list redraws, its scroll bar and its breakdown window. Once per window.
function GT.SkinWindow(win)
  if vgSkinned[win] then return end
  vgSkinned[win] = true
  if type(win.Header) == "table" then win.Header:SetAlpha(0) end
  T.HudPanel(win, { alpha = 0.9 })
  skinControls(win)
  watchLines(win)
  local container = win.MinimizeContainer
  if type(container) ~= "table" then return end
  skinScrollBar(container.ScrollBar)
  skinBreakdown(container.SourceWindow)
end

-- Every meter window, now and whenever the game opens another.
local function watchMeter()
  local meter = _G.DamageMeter
  if type(meter) ~= "table" or type(meter.ForEachSessionWindow) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  meter:ForEachSessionWindow(GT.SkinWindow)
  if type(meter.SetupSessionWindow) == "function" then
    hooksecurefunc(meter, "SetupSessionWindow", ns.Guard("hook SetupSessionWindow", function(self) self:ForEachSessionWindow(GT.SkinWindow) end))
  end
end

-- Where to turn the Cooldown Manager on, said once when it's off.
GT.HINT = L["The game's Cooldown Manager is off. Turn it on in Options > Gameplay Enhancements > Enable Cooldown Manager, and Vanguard places it between your frames."]

-- True when this client has the Cooldown Manager but it's switched off.
function GT.CooldownsOff()
  local viewer, cvar = C_CooldownViewer, C_CVar
  local available = type(viewer) == "table" and type(viewer.IsCooldownViewerAvailable) == "function" and viewer.IsCooldownViewerAvailable()
  if available ~= true or type(cvar) ~= "table" or type(cvar.GetCVarBool) ~= "function" then return false end
  return cvar.GetCVarBool("cooldownViewerEnabled") == false
end

-- Says where to turn the Cooldown Manager on, once (per profile), while it's off, through the notice lane.
function GT.Hint(settings)
  if not settings.cdmHint or not GT.CooldownsOff() then return end
  settings.cdmHint = false
  ns.Notices.Say({ title = L["The game's tools"], text = GT.HINT, link = "page:cooldowns" })
end

-- Turns the game's Cooldown Manager on or off (its own setting, the one its
-- Options checkbox sets), where the client has one; out of combat.
function GT.SetCooldownManager(on)
  local set = C_CVar and C_CVar.SetCVar
  if not ns.Client.Has("cooldownViewer") or type(set) ~= "function" then return end
  ns.OutOfCombat(function() set("cooldownViewerEnabled", on and "1" or "0") end, "cooldownmanager")
end

-- Module entry point (Core/Modules.lua): style what's switched on, then place
-- it (out of combat: the cooldown rows are laid out by the game's frame manager).
function GT.Enable(settings)
  if settings.essential then GT.SetCooldownManager(true) end
  if settings.cooldowns then ns.On("PLAYER_ENTERING_WORLD", function() GT.Hint(settings) end) end
  if settings.cooldowns then for _, name in ipairs(GT.VIEWERS) do watchViewer(name) end end
  if settings.meter then watchMeter() end
  if not settings.place then return end
  ns.OutOfCombat(function()
    -- The rows in the game's look too: its own spots for them were drawn over its action bars, where Vanguard's stand.
    for _, name in ipairs(GT.VIEWERS) do place(name) end
    if settings.meter then place("DamageMeter") end
  end)
end
