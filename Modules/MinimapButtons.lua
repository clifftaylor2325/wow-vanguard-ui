-- Other addons' minimap buttons (the LibDBIcon kind that ring the minimap, and the ones an addon makes
-- itself and names as a minimap button) gathered into one drawer beside the map, so the square map stays clean.
-- A small "..." button on the map's left edge opens and closes the drawer
-- (its tooltip counts the buttons; Escape closes it too); it only shows once
-- there's a button to gather. The buttons sit in name order, and the drawer
-- opens on whichever side of the map has room. The buttons stay the
-- addons' own: they still click, drag and show their tooltips. A button an
-- addon makes later (enabled from its settings, or loaded on demand) joins
-- as LibDBIcon makes it; a protected button is never taken.

local ADDON, ns = ...
local L = ns.L

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgGathered = ns.FrameState("vgGathered")

local T = ns.Theme

local MB = ns.Module("MinimapButtons", { defaults = { drawer = true } })

-- A cell is 31 wide, the size LibDBIcon builds its buttons at, so each icon and its tracking ring keep the
-- places the library gave them.
MB.SIZE, MB.GAP, MB.PER_ROW, MB.PAD = 31, 2, 4, T.SPACE.tight
-- Addon minimap buttons: the library's kind, named after it, and the ones an addon makes itself, which by custom
-- end their name in "MinimapButton", "MinimapIcon" or "MapIcon" (the game names none of the map's own children so).
-- One of an addon's own must also be a button about a minimap button's size (UI units across, square within SQUARE):
-- an addon's map pins can carry such a name too, and they are smaller.
MB.NAME = "^LibDBIcon10_"
MB.OWN_NAMES = { "MinimapButton$", "MiniMapButton$", "MinimapIcon$", "MapIcon$" }
MB.BUTTON_SIZE, MB.SQUARE = { 20, 40 }, 4
-- A second look shortly after login, for addons that make their buttons late.
MB.RESCAN_AFTER = 3
-- How many levels a gathered button sits over the drawer, clear of the panel's own frames.
MB.LIFT = 3

MB.buttons = {}

-- Placing ------------------------------------------------------------------------------------

-- Puts the n-th gathered button in its cell of the drawer's grid.
local function cell(b, n)
  local col, row = (n - 1) % MB.PER_ROW, math.floor((n - 1) / MB.PER_ROW)
  b:ClearAllPoints()
  b:SetPoint("TOPLEFT", MB.drawer, "TOPLEFT", MB.PAD + col * (MB.SIZE + MB.GAP), -MB.PAD - row * (MB.SIZE + MB.GAP))
  b:SetSize(MB.SIZE, MB.SIZE)
end

-- The gathered buttons their addons show, in name order: a button its addon has hidden takes no cell.
local function shownButtons()
  local shown = {}
  for _, b in ipairs(MB.buttons) do
    if b:IsShown() then shown[#shown + 1] = b end
  end
  return shown
end

-- Sizes the drawer to its grid, and shows the toggle once there's something in it; with nothing left the drawer shuts.
local function fit()
  local n = #shownButtons()
  local cols, rows = math.min(n, MB.PER_ROW), math.ceil(n / MB.PER_ROW)
  MB.drawer:SetSize(2 * MB.PAD + cols * MB.SIZE + (cols - 1) * MB.GAP, 2 * MB.PAD + rows * MB.SIZE + (rows - 1) * MB.GAP)
  MB.toggle:SetShown(n > 0)
  if n == 0 then MB.drawer:Hide() end
end

-- The pin of a hidden button: it stays where it is until its addon shows it again.
local function noCell() end

-- Sets a gathered button over the drawer's panel (MB.LIFT), so it draws in full and not under the panel's fill.
local function lift(b)
  b:SetFrameLevel((ns.PlainNumber(MB.drawer:GetFrameLevel()) or 0) + MB.LIFT)
end

-- Puts every shown gathered button in its cell, in name order, over the panel, each kept there when its addon moves it again.
local function arrange()
  table.sort(MB.buttons, function(a, b) return vgGathered[a] < vgGathered[b] end)
  for _, b in ipairs(MB.buttons) do ns.Pin(b, noCell) lift(b) end
  for n, b in ipairs(shownButtons()) do ns.Pin(b, function(f) cell(f, n) end) end
  fit()
end

-- Lays the drawer out again next frame (a button's addon showed or hid it).
local function arrangeSoon()
  ns.Soon("minimapbuttons", arrange)
end

-- Lays the drawer out again when an addon shows or hides one of its buttons. OnShow and OnHide would not do: the
-- buttons sit under the drawer, so while it is shut the client runs neither (a frame under a hidden parent gets them only
-- when the parent comes into view); a hook on the calls an addon makes sees every change.
local function watchShown(b)
  for _, method in ipairs({ "Show", "Hide", "SetShown" }) do
    hooksecurefunc(b, method, ns.Guard("minimap drawer button " .. method, arrangeSoon))
  end
end

-- Lets the drawer set a button's strata and level: LibDBIcon fixes both (MEDIUM, level 8), and a fixed button kept
-- them, so it drew under the drawer's panel, dimmed by its fill.
local function unfix(b)
  b:SetFixedFrameStrata(false)
  b:SetFixedFrameLevel(false)
end

-- Takes one addon button into the drawer, keeping its place in the name order (its addon's name without
-- the library's prefix, in lower case); true when it was new.
local function gather(b)
  if vgGathered[b] then return false end
  vgGathered[b] = (b:GetName():gsub(MB.NAME, "")):lower()
  MB.buttons[#MB.buttons + 1] = b
  b:SetParent(MB.drawer)
  unfix(b)
  b:SetFrameStrata(MB.drawer:GetFrameStrata())
  watchShown(b)
  return true
end

-- Whether a name ends as an addon's own minimap button's does (one of MB.OWN_NAMES).
local function ownName(name)
  for _, pattern in ipairs(MB.OWN_NAMES) do
    if name:find(pattern) then return true end
  end
  return false
end

-- Whether a frame is a button about a minimap button's size and square (MB.BUTTON_SIZE, MB.SQUARE), not a map pin.
local function buttonShaped(frame)
  if not (frame.GetObjectType and frame:GetObjectType() == "Button") then return false end
  local w, h = ns.PlainNumber(frame:GetWidth()), ns.PlainNumber(frame:GetHeight())
  return w ~= nil and h ~= nil and w >= MB.BUTTON_SIZE[1] and w <= MB.BUTTON_SIZE[2] and math.abs(w - h) <= MB.SQUARE
end

-- Whether a minimap child is an addon minimap button: the library's by its name, or an addon's own by its name and shape.
function MB.IsAddonButton(child)
  local name = child.GetName and child:GetName()
  if type(name) ~= "string" then return false end
  return name:find(MB.NAME) ~= nil or (ownName(name) and buttonShaped(child))
end

-- Whether the drawer may take a minimap child: an addon button, and not protected (Vanguard can't
-- reparent another addon's secure button in a fight, and doing it at all would taint it).
local function gatherable(child)
  if not MB.IsAddonButton(child) then return false end
  return not (child.IsProtected and child:IsProtected())
end

-- Gathers every addon button on the minimap that isn't in the drawer yet, then lays the drawer out once.
function MB.Scan()
  local added = false
  for _, child in ipairs({ Minimap:GetChildren() }) do
    if gatherable(child) and gather(child) then added = true end
  end
  if added then arrange() end
end

-- Gathers again, now or when the fight ends (a loading screen or a new button can come mid-fight).
local function scanSoon()
  ns.OutOfCombat(MB.Scan, "minimapbuttons")
end

-- Listens for the buttons LibDBIcon makes from now on (LibDBIcon_IconCreated), once an addon has loaded it,
-- and gathers the ones it made before (an addon loaded on demand registers before Vanguard hears of it).
function MB.Hook()
  local lib = type(LibStub) == "table" and LibStub("LibDBIcon-1.0", true)
  if MB.hooked or type(lib) ~= "table" or type(lib.RegisterCallback) ~= "function" then return end
  MB.hooked = true
  lib.RegisterCallback(MB, "LibDBIcon_IconCreated", ns.Guard("minimap drawer new button", scanSoon))
  ns.Off("ADDON_LOADED", MB.Hook)
  scanSoon()
end

-- Building ------------------------------------------------------------------------------------

-- The drawer: a panel beside the minimap (MB.PlaceDrawer picks the side), shut until the toggle opens
-- it; Escape closes it. It is a transient popup, so it draws above the HUD (your buff icons sit level with the
-- map's top, where it opens) and below tooltips.
local function buildDrawer(map)
  MB.map = map
  MB.drawer = T.HudPanel(CreateFrame("Frame", "Vanguard_MinimapDrawer", map))
  MB.drawer:SetFrameStrata("HIGH")
  MB.drawer:SetClampedToScreen(true)
  MB.drawer:Hide()
  ns.CloseOnEscape(MB.drawer)
end

-- The map's left edge in screen pixels (so frames at different scales compare), or nil when it has none yet.
local function leftEdge(frame)
  local v = ns.PlainNumber(frame:GetLeft())
  return v and v * frame:GetEffectiveScale()
end

-- The drawer's anchor on each side of the map: its point, the map's point, and which way the gap goes.
MB.SIDES = { LEFT = { "TOPRIGHT", "TOPLEFT", -1 }, RIGHT = { "TOPLEFT", "TOPRIGHT", 1 } }

-- Sets the drawer beside the map, level with its top, on the side with room: left of it unless that would
-- leave the screen, then right. The drawer is held to the screen, so a map near the bottom pushes it up.
function MB.PlaceDrawer()
  local d, gap = MB.drawer, T.SPACE.tight
  local left = leftEdge(MB.map)
  local side = MB.SIDES[left and left < (d:GetWidth() + gap) * d:GetEffectiveScale() and "RIGHT" or "LEFT"]
  d:ClearAllPoints()
  d:SetPoint(side[1], MB.map, side[2], side[3] * gap, 0)
end

-- Opens the drawer on the side with room (laid out first: a button shown while it was shut did not say), or shuts it.
function MB.Toggle()
  if not MB.drawer:IsShown() then arrange() MB.PlaceDrawer() end
  MB.drawer:SetShown(not MB.drawer:IsShown())
end

-- The toggle's tooltip: how many addon buttons the drawer holds.
function MB.ToggleTip(t)
  GameTooltip:SetOwner(t, "ANCHOR_LEFT")
  GameTooltip:SetText(ns.Format(L["Addon buttons ({count})"], { count = #shownButtons() }), T.RGB("text"))
  GameTooltip:Show()
end

-- Paints the drawer toggle's icon: the accent while the mouse is over it, else the text colour (as the minimap's slot buttons).
local function paintToggle(t, over)
  T.Tint(t.icon, over and "accent" or "text")
end

-- The toggle's click; its tooltip and icon hover are hooked, so T.Button's hover fill stays.
local function wireToggle(t)
  t:SetScript("OnClick", ns.Guard("click minimap button drawer", MB.Toggle))
  t:HookScript("OnEnter", ns.Guard("minimap drawer tip", function(self) paintToggle(self, true) MB.ToggleTip(self) end))
  t:HookScript("OnLeave", ns.Guard("minimap drawer tip", function(self) paintToggle(self, false) GameTooltip:Hide() end))
end

-- The "..." toggle on the map's left edge (hidden until a button is gathered).
local function buildToggle(map)
  local t = T.Button(CreateFrame("Button", "Vanguard_MinimapDrawerToggle", map))
  t:SetSize(16, 16)
  t:SetPoint("LEFT", map, "LEFT", 2, 0)
  t:SetFrameLevel((map:GetFrameLevel() or 1) + 5)
  t.icon = T.Tint(t:CreateTexture(nil, "OVERLAY"), "text")
  t.icon:SetTexture(T.Icon("Waiting"))
  t.icon:SetAllPoints()
  wireToggle(t)
  t:Hide()
  MB.toggle = t
end

-- Builds the drawer beside Vanguard's minimap and gathers (now, and once more a little later).
local function build()
  local map = ns.MoverFrame("minimap")
  if type(map) ~= "table" or type(Minimap) ~= "table" then return end
  buildDrawer(map)
  buildToggle(map)
  MB.Scan()
  ns.On("PLAYER_ENTERING_WORLD", scanSoon)
  if type(C_Timer) == "table" and type(C_Timer.After) == "function" then C_Timer.After(MB.RESCAN_AFTER, ns.Guard("timer minimap button rescan", scanSoon)) end
  ns.On("ADDON_LOADED", MB.Hook)
  MB.Hook()
end

-- Module entry point (Core/Modules.lua): after the minimap is built (it waits out combat too).
function MB.Enable(settings)
  if settings.drawer then ns.OutOfCombat(build) end
end
