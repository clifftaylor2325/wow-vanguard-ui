-- Raid frames: up to 40 players in a grid, filled five at a time in group order (or sorted
-- by role), built on the client's secure group header so the roster can
-- change in combat. Each button shows class-colored health (softened into
-- the panel color by default, so the outlined name stays readable), a role
-- mark (a shield for tanks, a cross for healers) and the name on the top row, then Dead / Offline or the missing
-- health on the second, and a thin power bar along the bottom. With
-- showInParty on, these frames also cover your party (and the party frames
-- in UnitFrames aren't built).
--
-- All 40 buttons are created up front, out of combat, so click casting and
-- hover keys (Modules/ClickCast.lua) can be set on every one of them safely.
--
-- The frames grow up from a movable holder (just above your player frame, default;
-- a raid of more than 10 stacks its groups as rows at the left of your character,
-- see RF.SPOT_BIG). In bigger raids the whole grid is drawn smaller (compact), so 40
-- players fit beside the unit frames at any UI scale; each tile keeps its layout.

local ADDON, ns = ...

local T = ns.Theme
local L = ns.L

local RF = ns.Module("RaidFrames", {
  defaults = { width = 100, height = 48, spacing = 4, showInParty = true, showPlayer = true, sortByRole = false, hideBlizzard = true, look = "soft", showPower = true, compact = true, layout = "columns", stackBig = true },
})

-- The tile width, tile height and gap the Width and Height sliders and the migration below both read, in px, as
-- { lowest, highest } (spacing has no control: its range is the action bars').
RF.LIMITS = { width = { 72, 120 }, height = { 36, 56 }, spacing = { 0, 10 } }

-- Group size -> how large the grid is drawn when compact: up to 10 full size, up to 25 at 80%, more at 72%.
RF.COMPACT = { { 10, 1 }, { 25, 0.8 }, { 40, 0.72 } }
-- The most players a grid grows for when the raid mover's Scale is above 100% (the Healing preset's 115%):
-- a bigger raid keeps its compact size so its grid stays clear of the main tanks and the raid tools.
RF.GROW_MAX = 25
-- Tiles in one column (or row): five, a full group. A short group lets the next group's players fill the rest.
RF.GROUP = 5
-- More players than this is a big raid (Stack big raids moves its grid left of your character).
RF.BIG_RAID = 10
-- Where the grid starts by default: a party or a raid of 10 right over your player frame; a bigger raid
-- (with Stack big raids on) left of your character, as healers keep it, so the boss and your own frames stay in
-- view, its left edge 500 units left of the screen's middle, 344 up and clear of the frames around your character
-- and, on a UI 1296 wide or more, of the roll tracker and the boss column at the left edge. On a narrower UI the
-- left edge stays at RF.CLEAR_LEFT instead (RF.BigSpotFor), so the grid keeps on screen and clear of the roll tracker.
RF.SPOT = { "BOTTOM", "BOTTOM", -240, 344 }
RF.SPOT_BIG = { "BOTTOMLEFT", "BOTTOM", -500, 344 }
-- How far from the screen's left edge a big raid's grid may start: the roll tracker's 6 + 136 + 6 units.
RF.CLEAR_LEFT = 148
-- The big-raid spots made for narrow or short canvases, by their x and y, so the same canvas gets the same table (RF.PlaceFor compares them).
RF.narrowSpots = {}
-- The party and ten-player spot raised for the Tabs look (RF.Lift), by spot and lift, for the same reason.
RF.raisedSpots = {}
-- How large the grid is drawn now: the compact size for the group times the raid mover's Scale (RF.Fit sets it).
RF.tileScale = 1
-- How close two scales must be to count as the same: the client keeps a scale as a float32, so GetScale
-- comes back a hair off what SetScale was given (0.8 reads 0.80000001192093).
RF.SCALE_EPSILON = 0.0001

local MAX_UNITS = 40
-- The class color's share of a softened bar; the rest is the panel color.
local SOFT = 0.7
-- The brightest a softened bar gets (relative luminance): the light name on it keeps 3:1, so a Priest's near-white bar is a light gray.
local SOFT_MAX_LUMA = 0.3
-- Role marks: a shield for tanks and a cross for healers; damage dealers get none.
RF.ROLE_MARKS = { TANK = T.Icon("RoleTank"), HEALER = T.Icon("RoleHealer") }
local BLIZZARD_FRAMES = { "CompactRaidFrameManager", "CompactRaidFrameContainer", "CompactPartyFrame" }

-- Runs in the secure environment for every button the header creates: size
-- and default clicks, then the insecure setup below via CallMethod.
RF.INIT = [[
  local header = self:GetParent()
  self:SetWidth(header:GetAttribute("vg-width"))
  self:SetHeight(header:GetAttribute("vg-height"))
  self:SetAttribute("*type1", "target")
  self:SetAttribute("*type2", "togglemenu")
  header:CallMethod("initialConfigFunction", self:GetName())
]]

RF.buttons = {}
-- Other modules add to a raid button here: setupHooks(b) once per button,
-- updateHooks(b, unit) on every refresh (Modules/RaidAuras.lua uses both).
-- healthHooks(b, unit) after a health event (only what follows health).
-- emptyHooks(b) when a tile's unit goes away (the group shrank).
-- sizeHooks() after the tiles take a new width and height (RF.ApplySize, out of combat).
RF.setupHooks, RF.updateHooks, RF.healthHooks, RF.emptyHooks, RF.sizeHooks = {}, {}, {}, {}, {}
-- Tiles by the unit token the group header gave them (see RF.ForUnit).
RF.byUnit = {}
-- The player each tile last drew, by GUID (weak keys; see showsAlready).
RF.drawnFor = setmetatable({}, { __mode = "k" })

-- Values ----------------------------------------------------------------------------------

-- The unit frames module's helpers (class/reaction color, health text).
local function unitFrames()
  return ns.GetModule("UnitFrames")
end

-- The raid's main tank and main assist get the shield in these colors, in this order: a player
-- who is both takes the main tank's.
RF.ASSIGNMENTS = { { "MAINTANK", "accent" }, { "MAINASSIST", "text2" } }

-- The color for a unit the raid assigned as main tank or main assist, or nil.
local function assignment(unit)
  if type(GetPartyAssignment) ~= "function" then return nil end
  for _, a in ipairs(RF.ASSIGNMENTS) do
    local yes = GetPartyAssignment(a[1], unit)
    if ns.IsTrue(yes) then return a[2] end
  end
end

-- The role mark (an icon path) and its color for a unit: a shield for tanks
-- (accent for the main tank), a cross for healers; nil for anyone else, or
-- when the client keeps the role hidden.
function RF.RoleMark(unit)
  local assigned = assignment(unit)
  if assigned then return RF.ROLE_MARKS.TANK, assigned end
  local role = type(UnitGroupRolesAssigned) == "function" and UnitGroupRolesAssigned(unit)
  if ns.IsSecret(role) then return nil end
  role = role or "NONE"
  return RF.ROLE_MARKS[role], RF.ROLE_MARKS[role] and "text2"
end

-- Missing health as text ("-1234") from plain numbers; "" at full health. The same look as RF.SecretDeficit's.
function RF.DeficitText(health, max)
  if health >= max then return "" end
  return "-" .. math.floor(max - health)
end

-- The client's own missing health made into "-1234" ("" at full health) by its string calls, which take a
-- secret and give one back. Nothing here compares, joins or truth-tests the value.
local function clientDeficit(unit)
  local strings = C_StringUtil
  return strings.WrapString(strings.TruncateWhenZero(UnitHealthMissing(unit)), "-")
end

-- A unit's missing health while the client keeps its health secret (instanced combat): the text is
-- secret too and only goes to SetText. "" on a client without these calls.
function RF.SecretDeficit(unit)
  local ok, text = pcall(clientDeficit, unit)
  if not ok then return "" end
  return text
end

-- A unit's missing health as text; "" at full health.
function RF.Deficit(unit)
  local health, max = ns.PlainNumber(UnitHealth(unit)), ns.PlainNumber(UnitHealthMax(unit))
  if not health or not max then return RF.SecretDeficit(unit) end
  return RF.DeficitText(health, max)
end

-- True when two unit tokens name the same unit (a hidden answer counts as no).
function RF.Same(a, b)
  local same = type(UnitIsUnit) == "function" and UnitIsUnit(a, b)
  return ns.IsTrue(same)
end

-- True when a unit is your target (a hidden answer counts as no).
local function isTarget(unit)
  return RF.Same(unit, "target")
end

-- Relative luminance (0 to 1, as WCAG defines it) of an r, g, b color.
function RF.Luminance(r, g, b)
  -- One sRGB channel as linear light.
  local function linear(c) return c <= 0.03928 and c / 12.92 or ((c + 0.055) / 1.055) ^ 2.4 end
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
end

-- A class color mixed into the panel color (SOFT of the class color), dimmed
-- where it is still brighter than SOFT_MAX_LUMA so the light name stays readable.
function RF.Soften(r, g, b)
  local pr, pg, pb = T.RGB("panel")
  r, g, b = r * SOFT + pr * (1 - SOFT), g * SOFT + pg * (1 - SOFT), b * SOFT + pb * (1 - SOFT)
  local luma = RF.Luminance(r, g, b)
  local k = luma > SOFT_MAX_LUMA and (SOFT_MAX_LUMA / luma) ^ (1 / 2.2) or 1
  return r * k, g * k, b * k
end

-- The status line's font size in tile units, for a tile h tall drawn at scale:
-- the barSmall role grown or shrunk with the tile's height (against the
-- default) and the grid's scale, but never under the theme's smallest text
-- (tiny) on screen, so the missing health on a 40-player grid stays readable.
function RF.StatusSize(h, scale)
  local onScreen = math.floor(T.RoleSize("barSmall") * h / RF.defaults.height * scale + 0.5)
  return math.max(T.RoleSize("tiny"), onScreen) / scale
end

-- Updating ---------------------------------------------------------------------------------

-- Shows a role mark texture with the mark, or hides it.
local function showRoleTexture(t, mark)
  t:SetShown(mark ~= nil)
  if mark then t:SetTexture(mark) end
end

-- Paints a role mark (an icon path, with its shadow) in a color, or none. With no
-- mark it narrows to one unit, so the name anchored after it starts near the row's
-- start. Nothing is re-anchored, so this is safe in combat (the game's raid frames do the same).
function RF.PaintRole(b, mark, color)
  showRoleTexture(b.role, mark)
  showRoleTexture(b.roleShadow, mark)
  if color then T.Tint(b.role, color) end
  b.role:SetWidth(mark and b.roleSize or 1)
end

-- The unit's role mark (with its shadow), or none.
local function updateRole(b, unit)
  RF.PaintRole(b, RF.RoleMark(unit))
end

-- How far under the tile's middle the Dead / Offline word sits at least, in units (downZone lowers it on a short tile).
RF.DOWN_DROP = 4

-- Paints the status: down ("Dead" / "Ghost" / "Offline") said whole in the middle of the tile (b.downText), else the
-- deficit text on the status line. Each text is emptied, never hidden, so the centre marks (Modules/RaidStatus.lua)
-- keep the say over what shows.
function RF.PaintStatus(b, down, deficit)
  b.down = down ~= nil
  b.status:SetText(down and "" or deficit)
  b.downText:SetText(down or "")
  T.Color(b.downText, unitFrames().DownToken(down))
end

-- Dead / Offline, else the missing health, on the status line.
local function updateStatus(b, unit)
  -- DownState, not the health text: that text can be a secret string, and
  -- comparing a secret errors ("attempt to compare ... a secret string value").
  local down = unitFrames().DownState(unit)
  RF.PaintStatus(b, down, not down and RF.Deficit(unit))
end

-- Paints the health bar and name from a class color r, g, bl by look: softened
-- class bars (default) or bright ones, both with light names; or dark bars with
-- class-colored names. The dead and offline (b.down) get a dark bar.
function RF.PaintColors(b, r, g, bl)
  local dark = RF.settings.look == "dark"
  if dark then T.ColorRGB(b.name, r, g, bl) else T.Color(b.name, "text") end
  if b.down or dark then return T.BarColor(b.health, "darkBar") end
  if RF.settings.look == "soft" then r, g, bl = RF.Soften(r, g, bl) end
  b.health:SetStatusBarColor(r, g, bl)
end

-- The health bar and name in the unit's colors.
local function paintHealth(b, unit)
  RF.PaintColors(b, unitFrames().HealthColor(unit))
end

-- The health bar, the status line under the name, and the colors.
local function updateHealth(b, unit)
  b.health:SetMinMaxValues(0, UnitHealthMax(unit))
  T.SetBarValue(b.health, UnitHealth(unit))
  updateStatus(b, unit)
  paintHealth(b, unit)
end

-- Shows the thin power bar, or hides it when turned off; true when shown.
function RF.ShowPower(b)
  b.power:SetShown(RF.settings.showPower == true)
  return RF.settings.showPower == true
end

-- Paints the power bar: value of max, in r, g, bl.
function RF.PaintPower(b, value, max, r, g, bl)
  b.power:SetMinMaxValues(0, max)
  b.power:SetValue(value)
  b.power:SetStatusBarColor(r, g, bl)
end

-- The thin power bar: value, maximum and power color, or hidden when turned off.
function RF.UpdatePower(b, unit)
  if not RF.ShowPower(b) then return end
  RF.PaintPower(b, UnitPower(unit), UnitPowerMax(unit), unitFrames().PowerColor(unit))
end

-- The unit a tile shows, when it exists; else nil.
local function tileUnit(b)
  local unit = b:GetAttribute("unit")
  if unit and ns.IsTrue(UnitExists(unit)) then return unit end
  return nil
end

-- The class pill in a class color (r, g, bl) down the health bar's left, in the
-- softened look only (softened, close class colors such as shaman and mage
-- blues read alike).
function RF.PaintTopLine(b, r, g, bl)
  local on = RF.settings.look == "soft"
  b.topLine:SetShown(on)
  if on then b.topLine:SetVertexColor(r, g, bl) end
end

-- The class pill in the unit's class color. Its class doesn't change with
-- health, so it is painted on a full update only.
local function paintTopLine(b, unit)
  RF.PaintTopLine(b, unitFrames().HealthColor(unit))
end

-- A tile with no unit (the group shrank): every module's part lets go of the old one.
function RF.Emptied(b)
  for _, hook in ipairs(RF.emptyHooks) do hook(b) end
end

-- Everything on one tile: name, role, health, power, edge, class pill and every
-- module's part (RF.updateHooks). For a roster change, a new tile, or a setting.
function RF.Update(b)
  local unit = tileUnit(b)
  if not unit then RF.Emptied(b) return end
  b.name:SetText(UnitName(unit))
  updateRole(b, unit)
  paintTopLine(b, unit)
  updateHealth(b, unit)
  RF.UpdatePower(b, unit)
  RF.PaintEdge(b, unit)
  for _, hook in ipairs(RF.updateHooks) do hook(b, unit) end
end

-- A health event: the bar, status and colors, then the parts that follow
-- health (RF.healthHooks). A unit that just died, came back or went offline
-- gets everything, since other parts hide on the dead.
function RF.UpdateHealth(b, unit)
  local wasDown = b.down
  updateHealth(b, unit)
  if b.down ~= wasDown then return RF.Update(b) end
  for _, hook in ipairs(RF.healthHooks) do hook(b, unit) end
  if ns.InCombat() then ns.Witness("6.2b") end
end

-- The role marks on one tile (roles were assigned).
RF.UpdateRole = updateRole

-- Your target's ring: an accent outline one pixel out past the tile's black edge, following its shaped corners, so it
-- never reads as the dispel edge inside the tile. Shown or hidden only when that changes (b.isTarget remembers it).
function RF.PaintEdge(b, unit)
  local on = isTarget(unit)
  if on == b.isTarget then return end
  b.isTarget = on
  for _, ring in ipairs(T.CueRing(b, "target", "accent")) do ring:SetShown(on) end
end

-- One tile of a walk over the tiles: fn(b, ...) under pcall, so a tile that fails leaves the later ones refreshed.
-- Gives back the walk's first error so far (`failed`, or this tile's), or nil.
function RF.TryTile(failed, fn, b, ...)
  local ok, err = pcall(fn, b, ...)
  return failed or (not ok and err) or nil
end

-- Ends a walk over the tiles: its first error goes on to the guard around the walk (same site, same error budget),
-- once, after every tile had its turn.
function RF.EndWalk(failed)
  if failed then error(failed, 0) end
end

-- Every button currently showing a unit.
function RF.UpdateAll()
  local failed
  for _, b in ipairs(RF.buttons) do
    if b:IsShown() then failed = RF.TryTile(failed, RF.Update, b) end
  end
  RF.EndWalk(failed)
end

-- Runs fn(tile, unit) on every shown tile with an existing unit.
function RF.EachTile(fn)
  local failed
  for _, b in ipairs(RF.buttons) do
    local unit = b:IsShown() and tileUnit(b)
    if unit then failed = RF.TryTile(failed, fn, b, unit) end
  end
  RF.EndWalk(failed)
end

-- Runs fn(tile, unit) for the shown tile showing this unit token, if any.
-- The client sends a unit event for each token that names the unit (raid3,
-- target...), so the tile's own token is enough, as for the game's raid frames.
function RF.ForUnit(unit, fn)
  local b = unit and RF.byUnit[unit]
  if b and b:IsShown() then fn(b, unit) end
end

-- Unit event -> the part of the tile it refreshes (rare ones refresh all of it). Each tile listens
-- for its own unit only (ns.OnUnit, RegisterUnitEvent), so a nameplate's or the target's health
-- never reaches a tile.
RF.UNIT_EVENTS = {
  UNIT_HEALTH = "UpdateHealth", UNIT_MAXHEALTH = "UpdateHealth",
  UNIT_POWER_UPDATE = "UpdatePower", UNIT_MAXPOWER = "UpdatePower", UNIT_DISPLAYPOWER = "UpdatePower",
  UNIT_CONNECTION = "Update", UNIT_NAME_UPDATE = "Update", UNIT_FACTION = "Update",
}

-- A unit event on tile b: its part, while the tile shows and its unit still exists.
function RF.OnTileEvent(b, event)
  local unit = b:IsShown() and tileUnit(b)
  if unit then RF[RF.UNIT_EVENTS[event]](b, unit) end
end

-- A tile's own unit-event subscription, pointed at its unit by track.
local function listen(b)
  local events = {}
  for event in pairs(RF.UNIT_EVENTS) do events[#events + 1] = event end
  b.unitEvents = ns.OnUnit(events, function(event) RF.OnTileEvent(b, event) end)
end

-- Zones ------------------------------------------------------------------------------------
-- A tile is laid out in zones that never overlap (tested at several sizes and
-- text scales): the name row at the top, the missing-buff mark in the top-right
-- corner, the status line under the name (or at the name row's right when the
-- tile is too short), debuffs bottom left, your HoTs bottom right, the power
-- bar along the bottom. Ready check and resurrection come and go in the center.
-- Rects are { x, y, w, h } from the tile's top-left, y growing down.

RF.POWER = 3
-- How far above the health bar the texts sit (the heal bars are one level above it).
RF.TEXT_LEVEL = 5
-- How many frame levels above the tile the hover overlay sits.
RF.OVERLAY_LEVEL = 20
-- The icon strip: an icon is a share of the tile's height, kept between min and max px, and perSide icons at most sit each side.
RF.STRIP = { min = 10, max = 18, share = 0.3, perSide = 3 }
local CORNER = 10

-- A text role's line height: its size (text scale included) and a pixel of air each side.
local function lineHeight(role)
  return T.RoleSize(role) + 2
end

-- The icon strip: icon size from the tile's height, how many fit each side, and its top.
local function strip(w, h)
  local icon = math.max(RF.STRIP.min, math.min(RF.STRIP.max, math.floor(h * RF.STRIP.share)))
  local per = math.max(1, math.min(RF.STRIP.perSide, math.floor((w / 2 - 3) / (icon + 1))))
  return icon, per, h - 1 - RF.POWER - 1 - icon
end

-- The widest the status gets when it sits at the right of the name row (a four-digit "-1440" at 10 px on screen;
-- Dead and Offline are said in the middle of the tile instead, RF.PaintStatus), and the most of a narrow tile it takes,
-- so the name keeps the rest: 31 units after the role mark on a 25 or 40 player tile, enough for a 7 letter name.
RF.STATUS_W, RF.STATUS_SHARE = 36, 0.4
-- The gaps on the name row when the status sits at its right: name to status, and status to the missing-buff mark.
RF.ROW_GAP = 2
-- The room the name keeps after the role mark and its gap (4 + 10 + 3 units in): about seven letters. The
-- status at the name row's right gives way to it, so on the narrowest tiles it is cut sooner.
RF.NAME_MIN, RF.NAME_START = 31, 17

-- The name row and status line (its text `size` tall, a pixel of air each
-- side): status under the name when it fits above the icon strip, else at the
-- right of the name row, no taller than the room above the strip. The fifth
-- field is its justification; z.statusSize is the size it ends up with.
local function textZones(z, w, top, size)
  local nameH = lineHeight("barName")
  if top - (4 + nameH) >= size + 2 then
    z.name, z.status = { 4, 4, w - 20, nameH }, { 4, 4 + nameH, w - 8, size + 2, "CENTER" }
  else
    size = math.min(size, top - 6)
    local right = w - 3 - CORNER - RF.ROW_GAP
    local room = math.max(0, math.min(RF.STATUS_W, math.floor(w * RF.STATUS_SHARE), right - RF.ROW_GAP - RF.NAME_START - RF.NAME_MIN))
    z.name, z.status = { 4, 4, right - RF.ROW_GAP - room - 4, nameH }, { right - room, 4, room, size + 2, "RIGHT" }
  end
  z.statusSize = size
end

-- The Dead / Offline word's zone: { how far under the tile's middle its centre sits, its size }. It sits RF.DOWN_DROP
-- under the middle unless that puts its top over the name row (a short tile, larger text), when it is lowered to the
-- name row's bottom, and it never grows taller than the room from there to the power bar.
local function downZone(z, h)
  local nameBottom, powerTop = z.name[2] + z.name[4], h - 1 - RF.POWER
  local size = math.max(1, math.min(z.statusSize, powerTop - nameBottom))
  return { math.max(RF.DOWN_DROP, nameBottom + size / 2 - h / 2), size }
end

-- Every zone of a w x h tile, drawn at scale (1 when not given): the status
-- text keeps a readable size on screen (RF.StatusSize), so the texts make room for it.
function RF.Zones(w, h, scale)
  local icon, per, top = strip(w, h)
  local rowW = per * (icon + 1) - 1
  local z = { width = w, height = h, icon = icon, per = per, missing = { w - 3 - CORNER, 3, CORNER, CORNER }, power = { 1, h - 1 - RF.POWER, w - 2, RF.POWER } }
  z.debuffs, z.hots = { 2, top, rowW, icon }, { w - 2 - rowW, top, rowW, icon }
  textZones(z, w, top, RF.StatusSize(h, scale or 1))
  z.down = downZone(z, h)
  return z
end

-- The zones of the tiles at the size they have now (RF.ApplySize sets it) and the grid's current scale.
function RF.TileZones()
  return RF.Zones(RF.builtSize.width, RF.builtSize.height, RF.tileScale)
end

-- Building ---------------------------------------------------------------------------------

-- Places the role mark at the name row's start and its shadow one screen pixel (`px`, at the grid's scale now) down
-- and right of it. Again whenever that scale changes (RF.PlaceAllTexts).
local function placeRoleMark(b, z, px)
  local x, y = z.name[1], -z.name[2] - 1
  b.role:SetPoint("TOPLEFT", b, "TOPLEFT", x, y)
  b.roleShadow:SetPoint("TOPLEFT", b, "TOPLEFT", x + px, y - px)
end

-- The role mark at the name row's start, as tall as the name's letters, with a
-- dark copy one pixel down and right under it, so it reads on a bright bar as
-- the outlined name does.
local function addRoleMark(b, z)
  local size = T.RoleSize("barName") - 1
  b.roleSize = size
  b.roleShadow = T.Tint(T.Snap(b.texts:CreateTexture(nil, "OVERLAY", nil, 1)), "textShadow")
  b.role = T.Tint(T.Snap(b.texts:CreateTexture(nil, "OVERLAY", nil, 2)), "text2")
  b.role:SetSize(size, size)
  b.roleShadow:SetSize(size, size)
  placeRoleMark(b, z, T.Pixel(b))
end

-- Top row: the role mark, then the name, which stops at its zone's edge
-- (placeTexts) and ends in "..." when it's too long (outlined over the bar).
local function addTopRow(b, z)
  addRoleMark(b, z)
  b.name = T.Text(b.texts:CreateFontString(nil, "OVERLAY"), "barName")
  b.name:SetPoint("TOPLEFT", b.role, "TOPRIGHT", 3, 1)
  b.name:SetJustifyH("LEFT")
  b.name:SetWordWrap(false)
end

-- The class pill: a class-coloured strip down the health bar's left edge (sized by placeTexts, painted by
-- paintTopLine; under the role mark, which starts past it), so close class colours still tell apart.
local function addTopLine(b)
  b.topLine = T.Snap(b.health:CreateTexture(nil, "OVERLAY", nil, -1), "border")
  b.topLine:SetTexture(T.WHITE)
  b.topLine:SetPoint("TOPLEFT", b.health, "TOPLEFT")
  b.topLine:SetPoint("BOTTOMLEFT", b.health, "BOTTOMLEFT")
  b.topLine:Hide()
end

-- The class pill's width in units, never under two screen pixels (`px`, one at the grid's scale now).
RF.PILL = 2

-- The class pill's width for a pixel `px`: RF.PILL units, at least two pixels.
function RF.PillWidth(px)
  return math.max(RF.PILL, 2 * px)
end

-- Pins the health bar one screen pixel (`px`, at the grid's scale now) in from the tile's edge.
local function placeInset(b, px)
  b.health:SetPoint("TOPLEFT", px, -px)
  b.health:SetPoint("BOTTOMRIGHT", -px, px)
end

-- Puts the Dead / Offline word at its zone: the middle of the tile, z.down[1] under it, z.down[2] tall.
function RF.PlaceDown(b, z)
  b.downText:ClearAllPoints()
  b.downText:SetPoint("CENTER", b, "CENTER", 0, -z.down[1])
  T.TextSize(b.downText, z.down[2])
  b.downText:SetWidth(z.width - 8)
end

-- Lays a tile's texts out in its zones: where the name stops, the status
-- line's spot, width, justification and size, the Dead / Offline word's size, and the class pill's width at the grid's
-- scale (RF.PillWidth). Again whenever that scale changes.
local function placeTexts(b, z)
  b.name:SetPoint("TOPRIGHT", b, "TOPLEFT", z.name[1] + z.name[3], -z.name[2])
  b.status:ClearAllPoints()
  b.status:SetPoint("TOPLEFT", b, "TOPLEFT", z.status[1], -z.status[2])
  b.status:SetWidth(z.status[3])
  b.status:SetJustifyH(z.status[5])
  T.TextSize(b.status, z.statusSize)
  RF.PlaceDown(b, z)
  b.topLine:SetWidth(RF.PillWidth(T.Pixel(b)))
end
-- Lays one tile out for its zones `z` and one screen pixel `px` at its scale now: the health inset, the role mark and
-- the texts. Shared with the preview tiles (Modules/RaidPreview.lua), whose scale changes with the size previewed.
function RF.PlaceTile(b, z, px)
  placeInset(b, px)
  placeRoleMark(b, z, px)
  placeTexts(b, z)
end

-- The tile's texts: the top row, the status line (Dead / Offline or the
-- missing health) and the top line, laid out in their zones.
local function addTexts(b, z)
  addTopRow(b, z)
  b.status = ns.SingleLine(T.Text(b.texts:CreateFontString(nil, "OVERLAY"), "barSmall", "text2"))
  b.downText = ns.SingleLine(T.Text(b.texts:CreateFontString(nil, "OVERLAY"), "barSmall", "text2"))
  b.downText:SetJustifyH("CENTER")
  addTopLine(b)
  placeTexts(b, z)
end

-- Lays every tile's health inset, role mark and texts out again for the grid's current scale (out of combat: after
-- a fit, which sets the compact scale, and a theme or UI scale change). The tiles share the header's scale, so a
-- pixel is worked out once for all of them.
function RF.PlaceAllTexts()
  if not RF.header then return end
  local z, px = RF.TileZones(), T.PixelAtScale(RF.header:GetEffectiveScale())
  for _, b in ipairs(RF.buttons) do RF.PlaceTile(b, z, px) end
end

-- The layer above everything on the tile (auras included) for marks, and a
-- faint wash while the mouse is over the tile.
local function addOverlay(b)
  b.overlay = CreateFrame("Frame", nil, b)
  b.overlay:SetAllPoints()
  b.overlay:SetFrameLevel(b:GetFrameLevel() + RF.OVERLAY_LEVEL)
  b.hover = T.Tint(T.Snap(b.overlay:CreateTexture(nil, "BACKGROUND")), "hover")
  b.hover:SetTexture(T.WHITE)
  b.hover:SetAllPoints(b.health)
  b.hover:Hide()
end

-- A 3 px power bar along the bottom edge.
local function addPower(b)
  b.power = T.StyleBar(CreateFrame("StatusBar", nil, b.health))
  b.power:SetPoint("BOTTOMLEFT")
  b.power:SetPoint("BOTTOMRIGHT")
  b.power:SetHeight(3)
end

-- The layer the tile's texts sit on: above the incoming-heal and shield bars
-- (child frames of the health bar, which would otherwise cover the name) and
-- under the status marks on the overlay.
local function addTextLayer(b)
  b.texts = CreateFrame("Frame", nil, b.health)
  b.texts:SetAllPoints()
  b.texts:SetFrameLevel(b.health:GetFrameLevel() + RF.TEXT_LEVEL)
end

-- The health bar filling the button, with its texts, power bar and overlay.
local function addParts(b)
  local z = RF.TileZones()
  b.health = T.StyleBar(CreateFrame("StatusBar", nil, b))
  placeInset(b, T.Pixel(b))
  addTextLayer(b)
  addTexts(b, z)
  addPower(b)
  addOverlay(b)
end

-- Moves a tile to its new unit token in RF.byUnit. The tile showing you is
-- also filed under "player", since your own events name you that way.
local function track(b, unit)
  if b.tracked and RF.byUnit[b.tracked] == b then RF.byUnit[b.tracked] = nil end
  if RF.byUnit.player == b then RF.byUnit.player = nil end
  b.tracked = unit
  if unit then RF.byUnit[unit] = b end
  local isPlayer = unit and RF.Same(unit, "player")
  if isPlayer then RF.byUnit.player = b end
  ns.SetUnits(b.unitEvents, unit, isPlayer and "player" or nil)
  for _, sub in ipairs(b.moreEvents or {}) do ns.SetUnits(sub, unit, isPlayer and "player" or nil) end
end

-- Every tile files itself again under its unit (and "player" when it shows you): a roster change can move you to
-- another tile without changing any tile's unit token. Touches only our own tables and subscriptions, so it is
-- safe in combat.
local function retrackAll()
  for _, b in ipairs(RF.buttons) do track(b, b:GetAttribute("unit")) end
end

-- Another module's unit events on a tile, for the tile's own unit only (as the tile's own events: nobody else's
-- aura, heal or threat reaches it): fn(b, unit, event, ...) while the tile shows. It follows the tile's unit (track).
---@param b Frame  a raid tile
---@param events string|string[]
---@param fn fun(b: Frame, unit: string, event: string, ...)
---@return Frame sub  the subscription, for RF.PauseTileUnit
function RF.OnTileUnit(b, events, fn)
  local sub = ns.OnUnit(events, function(event, unit, ...) if b:IsShown() then fn(b, unit, event, ...) end end)
  RF.ResumeTileUnit(b, sub)
  return sub
end

-- Stops a tile's subscription (from RF.OnTileUnit) and takes it off the tile, so a roster change doesn't point it
-- at a unit again: a module that stops stops its tiles' events (RF.ResumeTileUnit gives it back).
---@param b Frame  a raid tile
---@param sub Frame  from RF.OnTileUnit
function RF.PauseTileUnit(b, sub)
  for i, s in ipairs(b.moreEvents or {}) do
    if s == sub then table.remove(b.moreEvents, i) break end
  end
  ns.SetUnits(sub, nil)
end

-- Puts a tile's subscription (back) on the tile, following its unit from now on.
---@param b Frame  a raid tile
---@param sub Frame  from RF.OnTileUnit
function RF.ResumeTileUnit(b, sub)
  b.moreEvents = b.moreEvents or {}
  b.moreEvents[#b.moreEvents + 1] = sub
  ns.SetUnits(sub, b.tracked, RF.byUnit.player == b and "player" or nil)
end

-- Whether a tile already shows this unit token for the same player, noting the player for next time: the raid
-- header sets every tile's unit on each pass, and a roster change can hand a token to someone else (a GUID the client
-- hides counts as a change). An empty tile that stays empty is the same too: the header sets nil on every unused tile.
local function showsAlready(b, unit)
  if unit == nil then RF.drawnFor[b] = nil return b.tracked == nil end
  local guid = unit and ns.PlainText(UnitGUID(unit))
  local same = unit == b.tracked and guid ~= nil and guid == RF.drawnFor[b]
  RF.drawnFor[b] = guid
  return same
end

-- A button's unit changed (roster change): track it and refresh it.
local function onAttributeChanged(b, name, value)
  if name ~= "unit" or showsAlready(b, value) then return end
  track(b, value)
  RF.Update(b)
end

-- The tiles that show their unit's tooltip (RF.UnitTooltip), so a pull can hide the one a tile owns.
RF.tooltipTiles = {}

-- Shows a tile's unit in the game's tooltip, out of combat only (a forbidden tooltip is left alone).
local function showTileTooltip(b)
  local tt, unit = GameTooltip, b:GetAttribute("unit")
  if ns.InCombat() or not unit or tt:IsForbidden() then return end
  GameTooltip_SetDefaultAnchor(tt, b)
  tt:SetUnit(unit)
end

-- A fight starts: a tooltip a tile shows goes, so it never covers the tiles while you heal.
local function hideTooltipInFight()
  local tt = GameTooltip
  if not tt:IsForbidden() and RF.tooltipTiles[tt:GetOwner()] then tt:Hide() end
end

-- Gives a tile (a raid or main tank tile) its unit's tooltip on hover, out of combat; post-hooks only,
-- so the secure clicks and click casting's wrap are untouched.
function RF.UnitTooltip(b)
  if not RF.tooltipInFight then ns.On("PLAYER_REGEN_DISABLED", hideTooltipInFight) end
  RF.tooltipInFight, RF.tooltipTiles[b] = true, true
  b:HookScript("OnEnter", ns.Guard("raid tile tooltip", showTileTooltip))
  b:HookScript("OnLeave", ns.Guard("raid tile tooltip", function() unitFrames().HideTooltip(b) end))
end

-- A button's scripts: clicks, follow its unit, refresh on show, light on hover, its unit's tooltip.
local function addScripts(b)
  b:RegisterForClicks("AnyUp")
  b:HookScript("OnAttributeChanged", ns.Guard("raid tile unit", onAttributeChanged))
  b:HookScript("OnShow", ns.Guard("raid tile show", RF.Update))
  b:HookScript("OnEnter", ns.Guard("raid tile hover", function() b.hover:Show() end))
  b:HookScript("OnLeave", ns.Guard("raid tile hover", function() b.hover:Hide() end))
  RF.UnitTooltip(b)
end

-- The panel and every part of a tile (bars, texts, marks, overlay): on a button
-- the header made, and on the preview's tiles (Modules/RaidPreview.lua).
function RF.Dress(b)
  T.HudPanel(b, { size = "square", role = "raid" })
  addParts(b)
  RF.ShapeBars(b)
end

-- Cuts a tile's own bar textures to the corners its HUD look shapes (Core/HudLook.lua role "raid": Shield's two cut
-- left corners, Rimmed's round ones): the health fill, the class pill and the hover wash at the tile's top corners
-- set, the power fill at its bottom one (the sets name the same two corners under Shield). The side sets the dispel
-- edges take (Modules/RaidAuras.lua) are made here too, so the tile is the same with that module off.
function RF.ShapeBars(b)
  T.ShieldMask(b, { b.health:GetStatusBarTexture(), b.topLine }, "TOP")
  T.ShieldMask(b, { b.hover }, "TOP")
  T.ShieldMask(b, { b.power:GetStatusBarTexture() }, "BOTTOM")
  T.ShieldSets(b, b.health, { "LEFT", "RIGHT" })
end

-- Insecure setup for a button the header created (called from RF.INIT).
function RF.Setup(b)
  RF.Dress(b)
  addScripts(b)
  listen(b)
  RF.buttons[#RF.buttons + 1] = b
  track(b, b:GetAttribute("unit"))
  for _, hook in ipairs(RF.setupHooks) do hook(b) end
  if RF.OnButtonCreated then RF.OnButtonCreated(b) end
end

-- Where the header grows for each layout: columns filled five at a time, side by side
-- (growing up), or rows of five stacked upward (wide, for big healing raids).
RF.GROW = {
  columns = { point = "BOTTOM", columnAnchorPoint = "LEFT", xOffset = 0, yOffset = 4 },
  rows = { point = "LEFT", columnAnchorPoint = "BOTTOM", xOffset = 4, yOffset = 0 },
}

-- Whether a group of n players is drawn as a big raid: more than 10, with Stack big raids on.
local function big(n)
  return n > RF.BIG_RAID and RF.settings.stackBig == true
end

-- The groups' direction for n players: your Groups as choice, except that a big raid stacks its
-- groups as rows (five across, one above the next), which is shorter and clear of your frames.
function RF.LayoutFor(n)
  return (RF.settings.layout == "rows" or big(n)) and "rows" or "columns"
end

-- How far below the canvas's top the Main tanks column's foot is, plus a margin (Modules/MainTanks.lua: its spot is 20
-- down, four tiles 22 high and 4 apart), and the lowest a big raid's grid is put (still over the frames around your
-- character) on a canvas too short to hold a 40 player grid under that column.
RF.TANKS_FOOT, RF.BIG_FLOOR_Y = 124, 200
-- The big-raid spot's x on a canvas `width` wide: RF.SPOT_BIG's, or on a canvas too narrow for it (the grid's left edge
-- would pass the roll tracker, or leave the screen) moved right so the edge sits at RF.CLEAR_LEFT.
local function bigSpotX(width)
  if type(width) ~= "number" or width <= 0 then return RF.SPOT_BIG[3] end
  return math.max(RF.SPOT_BIG[3], math.ceil(RF.CLEAR_LEFT - width / 2))
end

-- How tall a 40 player grid stands on screen: its rows of tiles at the compact scale and the raid mover's look.
local function bigGridHeight()
  local s, rows = RF.settings, math.ceil(MAX_UNITS / RF.GROUP)
  return (rows * (s.height + s.spacing) - s.spacing) * RF.Scale(MAX_UNITS) * RF.LookScale(MAX_UNITS)
end

-- The lowest a big raid's grid stands under the Standards HUD layout, whose player banner reaches higher than the
-- other layouts' frames and stands inside the grid's columns: the banner's top (Core/HudLayout.lua: 196 up, 192 tall),
-- its name plate over it (Modules/UnitFrameBanners.lua BN.PLATE: 7 + 18) and a 5 unit gap.
RF.STANDARDS_FLOOR = 418

-- The big-raid spot's y on a canvas `height` high: RF.SPOT_BIG's, or lower on a canvas where a 40 player grid from
-- there would reach the Main tanks column (never below RF.BIG_FLOOR_Y).
local function tanksClearY(height)
  if type(height) ~= "number" or height <= 0 then return RF.SPOT_BIG[4] end
  return math.min(RF.SPOT_BIG[4], math.max(RF.BIG_FLOOR_Y, math.floor(height - RF.TANKS_FOOT - bigGridHeight())))
end

-- The big-raid spot's y (tanksClearY), raised over the player banner under the Standards layout: a grid on your own
-- frame is worse than one that meets the Main tanks column on a short canvas.
local function bigSpotY(height)
  local y = tanksClearY(height)
  if ns.HudLayout() == "standards" and ns.LayoutHolds() then return math.max(y, RF.STANDARDS_FLOOR) end
  return y
end

-- The big-raid spot on a canvas `width` wide and `height` high: RF.SPOT_BIG moved right on a narrow canvas and
-- down on a short one, one table per spot so the same canvas gets the same table.
function RF.BigSpotFor(width, height)
  local x, y = bigSpotX(width), bigSpotY(height)
  if x == RF.SPOT_BIG[3] and y == RF.SPOT_BIG[4] then return RF.SPOT_BIG end
  local key = x .. "," .. y
  RF.narrowSpots[key] = RF.narrowSpots[key] or { RF.SPOT_BIG[1], RF.SPOT_BIG[2], x, y }
  return RF.narrowSpots[key]
end

-- How far the grid's spot over your player frame (RF.SPOT: a party, a raid of ten) stands higher under the Tabs look:
-- as far as the party column's foot (Modules/UnitFrames.lua UF.TAB.partyClear) while the focus wears its tab, so the
-- focus's cast bar, which the tab lifts, stays clear of the grid's foot. A big raid's spot keeps its place: raised, its
-- grid's top would meet the main tanks at 1365 x 768.
---@return number
function RF.Lift()
  local UF = ns.GetModule("UnitFrames")
  return UF and UF.CrownLift(UF.frames.focus) > 0 and UF.TAB.partyClear or 0
end

-- The spot raised lift units, made once per spot and lift (RF.raisedSpots); with no lift, the spot itself.
local function raisedSpot(spot, lift)
  if lift == 0 then return spot end
  RF.raisedSpots[spot] = RF.raisedSpots[spot] or {}
  RF.raisedSpots[spot][lift] = RF.raisedSpots[spot][lift] or ns.RaisedDefault(spot, lift)
  return RF.raisedSpots[spot][lift]
end

-- The grid's default spot for n players under the HUD look now (a saved spot wins over it).
function RF.SpotFor(n)
  if big(n) then return RF.BigSpotFor(UIParent:GetWidth(), UIParent:GetHeight()) end
  return raisedSpot(RF.SPOT, RF.Lift())
end

-- Takes every tile's anchors off (out of combat: the tiles are secure), so the header's next update anchors them anew.
local function clearTileAnchors()
  for _, b in ipairs(RF.buttons) do b:ClearAllPoints() end
end

-- Sets the groups' direction (grow). The client's header only adds anchors to the tiles it shows
-- (SecureGroupHeaders.lua, configureChildren), so a tile would keep its old point beside the new one: each
-- direction attribute that changes is set on tiles with none, and the update that change runs anchors them all.
local function setDirection(header, grow)
  for _, key in ipairs({ "columnAnchorPoint", "point" }) do
    if header:GetAttribute(key) ~= grow[key] then clearTileAnchors() end
    header:SetAttribute(key, grow[key])
  end
end

-- Layout attributes: five at a time in group order (or sorted by role), as columns or rows (kind).
local function layout(header, s, kind)
  local grow = RF.GROW[kind] or RF.GROW.columns
  setDirection(header, grow)
  header:SetAttribute("groupBy", s.sortByRole and "ASSIGNEDROLE" or "GROUP")
  header:SetAttribute("groupingOrder", s.sortByRole and "TANK,HEALER,DAMAGER,NONE" or "1,2,3,4,5,6,7,8")
  header:SetAttribute("maxColumns", 8)
  header:SetAttribute("unitsPerColumn", RF.GROUP)
  header:SetAttribute("columnSpacing", s.spacing)
  header:SetAttribute("xOffset", grow.xOffset > 0 and s.spacing or 0)
  header:SetAttribute("yOffset", grow.yOffset > 0 and s.spacing or 0)
end

-- Which groups show: raid always, party and yourself by setting.
local function membership(header, s)
  header:SetAttribute("showRaid", true)
  header:SetAttribute("showParty", s.showInParty)
  header:SetAttribute("showPlayer", s.showPlayer)
  header:SetAttribute("showSolo", false)
  RegisterAttributeDriver(header, "state-visibility", s.showInParty and "[group:raid] show; [group:party] show; hide" or "[group:raid] show; hide")
end

-- Creates all 40 buttons now, out of combat (shown briefly with a negative start index, then back as
-- it was: a header the visibility driver hid stays hidden). Call it once the header is configured
-- (membership), so the first SecureGroupHeader_Update it triggers sees the final attributes.
local function precreate(header)
  local shown = header:IsShown()
  header:SetAttribute("startingIndex", 1 - MAX_UNITS)
  header:Show()
  header:SetAttribute("startingIndex", 1)
  header:SetShown(shown)
end

-- The secure group header, its button template and setup hook.
local function createHeader(s)
  local header = CreateFrame("Frame", "Vanguard_Raid", UIParent, "SecureGroupHeaderTemplate")
  -- A big raid's rows grow up from the holder: near the top they would run off the screen.
  header:SetClampedToScreen(true)
  header:SetAttribute("template", "SecureUnitButtonTemplate")
  header:SetAttribute("vg-width", s.width)
  header:SetAttribute("vg-height", s.height)
  -- Called by RF.INIT (CallMethod) with the new button's name.
  header.initialConfigFunction = function(_, name) RF.Setup(_G[name]) end
  if ns.Client.ProbeSnippets() ~= false then header:SetAttribute("initialConfigFunction", RF.INIT) end
  RF.layoutKey = RF.LayoutFor(0)
  layout(header, s, RF.layoutKey)
  return header
end

-- Sets up the raid buttons the header made without its init snippet (out of combat).
function RF.SetupButtons()
  ns.Client.SetupHeaderButtons(RF.header, RF.Setup)
end

-- The raid header on a client that can't run snippets: the header copies the
-- clicks, the buttons are made (again) and set up from here, now and on every
-- roster change, out of combat.
function RF.WithoutSnippets()
  ns.Client.HeaderWithoutSnippets(RF.header)
  precreate(RF.header)
  RF.SetupButtons()
  ns.On("GROUP_ROSTER_UPDATE", function() ns.OutOfCombat(RF.SetupButtons, "raidbuttons") end)
end

local hiddenParent

-- Hides a default raid/party frame by parenting it to a hidden frame, and
-- silences it (no events), so it does no work while hidden (out of combat, from build).
local function hideBlizzard(name)
  local f = _G[name]
  if type(f) ~= "table" or not f.SetParent then return end
  hiddenParent = hiddenParent or CreateFrame("Frame")
  hiddenParent:Hide()
  if f.UnregisterAllEvents then f:UnregisterAllEvents() end
  f:SetParent(hiddenParent)
  ns.EditModeReplaced(f)
end

-- Sizing and placing the grid ------------------------------------------------------------

-- How large the grid is drawn for a group of n players (always 1 with compact off).
function RF.Scale(n)
  if not RF.settings.compact then return 1 end
  for _, step in ipairs(RF.COMPACT) do
    if n <= step[1] then return step[2] end
  end
  return RF.COMPACT[#RF.COMPACT][2]
end

-- The header's point on the holder: the holder's own side (left, right or
-- center), at the bottom, so the grid grows up and away from that side.
local function headerPoint()
  local point = ns.MoverPoint("raid") or "BOTTOM"
  return point:find("LEFT") and "BOTTOMLEFT" or point:find("RIGHT") and "BOTTOMRIGHT" or "BOTTOM"
end
RF.HeaderPoint = headerPoint

-- How large the raid mover's Scale draws the grid for n players: as set up to RF.GROW_MAX players, and for a
-- bigger raid no larger than the compact size (a smaller Scale still shrinks it).
function RF.LookScale(n)
  local scale = ns.MoverLook("raid")
  return n > RF.GROW_MAX and math.min(scale, 1) or scale
end

-- Tells the tile modules (RF.sizeHooks) that the tiles' zones moved, each under ns.Try: after a new width or height,
-- and after a new grid scale (RF.TileZones takes RF.tileScale: the status text's zone grows as the grid shrinks).
local function runSizeHooks()
  for _, hook in ipairs(RF.sizeHooks) do ns.Try("raid tile size", hook) end
end

-- Sets the grid's scale and the mover's Opacity (the header is the holder's sibling, not its child, so it
-- inherits neither); when the scale changed, borders and pixel sizes are worked out again for it and the tile
-- modules lay their parts out again (out of combat, as fitFor runs).
local function scaleHeader()
  RF.header:SetAlpha(select(2, ns.MoverLook("raid")))
  if math.abs(RF.header:GetScale() - RF.tileScale) < RF.SCALE_EPSILON then return end
  RF.header:SetScale(RF.tileScale)
  T.Rescale()
  runSizeHooks()
end

-- Fits the grid for n players now (out of combat), then the raid preview while it is on, so the
-- preview keeps its own spot and the mover's look.
local function fitFor(n)
  RF.tileScale = RF.Scale(n) * RF.LookScale(n)
  RF.Arrange(n)
  scaleHeader()
  RF.header:ClearAllPoints()
  RF.header:SetPoint(headerPoint(), RF.holder, headerPoint())
  RF.PlaceAllTexts()
  if ns.RaidPreview then ns.RaidPreview.Refresh() end
end

-- Scales the grid to the group's size, pins it to the holder and lays the
-- tiles' texts out for that scale (out of combat).
function RF.Fit()
  if not RF.header then return end
  local n = type(GetNumGroupMembers) == "function" and ns.PlainNumber(GetNumGroupMembers()) or 0
  ns.OutOfCombat(function() fitFor(n or 0) end, "raidfit")
end

-- Sizes the holder f for one group in a layout: a column of RF.GROUP tiles tall, or a row of them wide.
function RF.SizeHolder(f, s, key)
  local across = RF.GROUP * (s.width + s.spacing) - s.spacing
  if key == "rows" then f:SetSize(across, s.height) else f:SetSize(s.width, RF.GROUP * (s.height + s.spacing) - s.spacing) end
end

-- Moves the holder to the default spot for n players when that changed (a saved spot still wins), and keeps n for
-- RF.PlaceAgain.
function RF.PlaceFor(n)
  local spot = RF.SpotFor(n)
  RF.placedFor = n
  if spot ~= RF.spot then RF.spot = spot ns.SetMoverDefault("raid", spot) end
end

-- Moves the holder to its default spot for the group it was last placed for, under the HUD look now (a look change).
-- Out of combat only: the secure header is anchored to the holder.
function RF.PlaceAgain()
  if RF.placedFor then RF.PlaceFor(RF.placedFor) end
end

-- Sets the groups' direction and the holder's size for n players when the layout changed, then the
-- default spot (out of combat: the header is secure).
function RF.Arrange(n)
  local key = RF.LayoutFor(n)
  if key ~= RF.layoutKey then
    RF.layoutKey = key
    layout(RF.header, RF.settings, key)
    RF.SizeHolder(RF.holder, RF.builtSize, key)
  end
  RF.PlaceFor(n)
end

-- Lays the grid out again for the Groups as and Sort by role settings now, out of combat (in a fight it waits for
-- it to end): with the layout key cleared, RF.Arrange sets the groups' direction and sorting and the holder's size,
-- the path a roster change already takes.
function RF.ApplyLayout()
  if not RF.header then return end
  ns.OutOfCombat(function()
    RF.layoutKey = nil
    RF.Fit()
  end, "raidlayout")
end

-- The movable holder, where the grid starts: one group's size (a column of
-- five tall, or a row of five wide).
local function holder(s)
  local f = CreateFrame("Frame", "Vanguard_RaidHolder", UIParent)
  RF.SizeHolder(f, s, RF.LayoutFor(0))
  RF.spot = RF.SPOT
  ns.Mover(f, "raid", L["Raid frames"], RF.SPOT)
  return f
end

-- Gives the header, its tiles and the holder the width and height now set (the tiles and the header are secure:
-- out of combat only), lays the grid out again, then tells the tile modules (RF.sizeHooks), each under ns.Try.
-- The tiles are sized before the header's attributes: each attribute change has the client's header measure its
-- first tile to size itself (SecureGroupHeaders.lua, configureChildren), so it must see the new size.
local function resize()
  local s = RF.settings
  RF.builtSize = { width = s.width, height = s.height, spacing = s.spacing }
  for _, b in ipairs(RF.buttons) do b:SetSize(s.width, s.height) end
  RF.header:SetAttribute("vg-width", s.width)
  RF.header:SetAttribute("vg-height", s.height)
  RF.SizeHolder(RF.holder, RF.builtSize, RF.layoutKey)
  RF.Fit()
  runSizeHooks()
end

-- Applies the width and height now set, out of combat (resize); the tiles' icons follow through RF.sizeHooks.
function RF.ApplySize()
  if not RF.header then return end
  ns.OutOfCombat(resize, "raidsize")
end

-- Builds the header, precreates its buttons and replaces the default frames.
local function build(s)
  RF.builtSize = { width = s.width, height = s.height, spacing = s.spacing }
  RF.holder, RF.header = holder(s), createHeader(s)
  RF.Fit()
  membership(RF.header, s)
  precreate(RF.header)
  ns.Client.WhenSnippetsKnown(function(worked) if worked == false then RF.WithoutSnippets() end end)
  if s.hideBlizzard then
    for _, name in ipairs(BLIZZARD_FRAMES) do hideBlizzard(name) end
  end
end

-- Carries a dark style chosen before `look` existed over to `look`, then drops
-- the old key (so this runs once per profile).
local function migrateStyle(s)
  if s.style == "dark" then s.look = "dark" end
  s.style = nil
end

-- Drops a saved width, height or spacing that is not a number inside RF.LIMITS (a hand-edited file or a crafted
-- string; NaN fails both comparisons), so the default fills it in.
local function cleanSizes(saved)
  for key, limits in pairs(RF.LIMITS) do
    local v = saved[key]
    if v ~= nil and not (type(v) == "number" and v >= limits[1] and v <= limits[2]) then saved[key] = nil end
  end
end

-- Every upgrade of saved raid frame settings, at login and for an imported string.
ns.Migrate("RaidFrames", function(saved)
  migrateStyle(saved)
  cleanSizes(saved)
end)

-- Test mode's 6.1: in a party (not a raid), Vanguard's tiles show its members.
function RF.WitnessParty()
  if not ns.TestMode.Active() or not IsInGroup() or IsInRaid() then return end
  for _, b in ipairs(RF.buttons) do
    if b:IsShown() and tileUnit(b) then return ns.Witness("6.1") end
  end
end

-- The roster changed (or you zoned in): the grid is fitted to the group, and every tile is refreshed (the marks
-- and heal parts with the tiles), each once on the next frame however many roster events come in this one. The
-- fit is asked for first, so it runs before the tiles refresh; in a fight it waits for the fight to end (RF.Fit).
function RF.RosterChanged()
  ns.Soon("raidfit", RF.Fit)
  ns.Soon("raidtrack", retrackAll)
  ns.Soon("raidtiles", RF.UpdateAll)
  ns.Soon("raid test mode", RF.WitnessParty)
end

-- Event -> what it refreshes on every tile: the edge for a new target, the role marks for roles.
local TILE_EVENTS = { PLAYER_TARGET_CHANGED = "PaintEdge", PLAYER_ROLES_ASSIGNED = "UpdateRole" }

-- Module entry point (Core/Modules.lua): build out of combat, then listen.
function RF.Enable(settings)
  RF.settings = settings
  ns.OutOfCombat(function() build(settings) end)
  for e, part in pairs(TILE_EVENTS) do ns.On(e, function() RF.EachTile(RF[part]) end) end
  for _, e in ipairs({ "GROUP_ROSTER_UPDATE", "PLAYER_ENTERING_WORLD" }) do ns.On(e, RF.RosterChanged) end
  -- A drag, a nudge or a reset of the raid frames' spot: the grid is pinned to the spot's new side.
  ns.OnMoverPlaced(function(key) if key == "raid" then RF.Fit() end end)
  -- A new text size or UI scale: the texts' sizes and the top line's pixel follow.
  T.OnChanged(function() ns.OutOfCombat(RF.PlaceAllTexts, "raidtexts") end)
  -- A new HUD look: the party and ten-player spot rises or comes down with the Tabs look (RF.Lift).
  T.OnChanged(function() ns.OutOfCombat(RF.PlaceAgain, "raid look") end)
  -- A new HUD layout: the focus wears its tab or not (UF.CrownLift), so the spot rises or comes down the same way.
  ns.OnLayoutChanged(function() ns.OutOfCombat(RF.PlaceAgain, "raid layout") end)
end
