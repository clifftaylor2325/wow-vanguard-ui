-- Nameplates in the Vanguard look: a flat health bar in the unit's class
-- or reaction color (or its threat color while you have aggro), the name
-- above it with its level (colored by how hard it is for you), your debuffs over the name, the raid target icon to the left,
-- a cast bar under it, an accent border and glow on your target, a faint wash on
-- the plate under the mouse, a player's buffs right of the bar (defensives and
-- important ones, and yours on friends), the health percent and value on enemy plates while the
-- game's own Info display setting asks for them, and a gold "!" by the name of units
-- your quests need (when the client says so plainly, or the unit's tooltip data lists one of your quests). The game's personal
-- resource display (its health and power bars under your character, with its
-- nameplateShowSelf setting on) takes the same look: the theme's bar texture on
-- flat panels, texts in the plate font; its colours, values and place stay the game's.
--
-- The bar's width and height, how many debuffs and buffs show and how large their icons are are
-- sliders on the Nameplates page; every one applies without a reload, out of combat: the plates on
-- screen are sized at once, and each plate's aura rows are made again where their icons changed (a
-- client aura container's groups are fixed once made), a few plates a frame.
--
-- Vanguard draws its own frame on each nameplate the client gives it and
-- hides the default one; the client still places, sizes and stacks the
-- plates. Plates the client keeps from addons (forbidden ones, such as
-- friendly players' plates in dungeons and raids) are left as they are (the
-- page's names-only row for friendly players is the game's own way to quiet
-- them), and so are the
-- plates of units the client shows only a widget for (its own frame draws the
-- widget). The game's soft-target icon sits on the frame hidden here, so
-- Vanguard draws it on its own plate, when and as the game would.
--
-- The mouse hits a plate only inside its hit-test points, which the client's
-- own frame sets around its own name and bar (and clears for name-only friendly
-- players). That frame is hidden here, so Vanguard sets them around its own
-- name and bar instead, and has the client stack plates by that same box. A
-- name-only plate has them cleared, as the game does (the unit is still clicked
-- in the world); it follows when the unit turns hostile or friendly, but in a
-- fight only when the fight ends or the plate next gets its unit, as the client allows.
--
-- Written for WoW Forever. Health goes to the bar as the client gives it,
-- hidden or not. Threat and names are only read when they are plain.

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgHooked = ns.FrameState("vgHooked")
local vgStacked = ns.FrameState("vgStacked")
local vgPlate = ns.FrameState("vgPlate")
local vgOwned = ns.FrameState("vgOwned")

local T = ns.Theme
local L = ns.L
local CB = ns.GetModule("CastBars")
local RS = ns.GetModule("RaidStatus")
local UF = ns.GetModule("UnitFrames")

local NP = ns.Module("Nameplates", {
  defaults = { width = 130, height = 10, level = true, threat = true, castBar = true, debuffs = 4, buffs = 3, targetBorder = true, timers = true,
    questMarks = true, tagMarks = true, auraSize = 18, nameSize = 100, healthSize = 100,
    targetScale = 100, friendlyNames = false },
})

-- The sliders' ranges (the Nameplates page). A saved number is kept inside its range (readLayout), since a
-- crafted or hand-edited profile can hold any; each range holds the sizes the fixed choices before it offered.
NP.RANGES = {
  width = { min = 80, max = 200, step = 2 }, height = { min = 6, max = 16, step = 1 },
  debuffs = { min = 0, max = 8, step = 1 }, buffs = { min = 0, max = 6, step = 1 }, auraSize = { min = 12, max = 28, step = 1 },
}
-- A slider's text for a value that is a percent.
function NP.Percent(v) return string.format("%d%%", v) end
-- The text sizes are shares (percent) of the theme's own sizes for those texts, so the sizes themselves stay the theme's.
NP.RANGES.nameSize = { min = 80, max = 160, step = 5, format = NP.Percent }
NP.RANGES.healthSize = { min = 80, max = 160, step = 5, format = NP.Percent }
-- How large your target's plate is drawn, as a share of the other plates' size (100: no larger).
NP.RANGES.targetScale = { min = 100, max = 150, step = 5, format = NP.Percent }
-- The raid target icon's size, left of the bar.
NP.RAID_ICON = 18
-- A player's buff icons, right of the bar, are this much smaller than the debuff icons (the Aura icon size).
NP.BUFF_LESS = 2
-- The name sits this far above the bar, and the debuff row this far above the name (and the soft-target
-- icon this far above the debuff row).
NP.NAME_GAP, NP.ROW_GAP = 3, 2
-- How long (seconds) a changed size or count holds still before every plate built follows it.
NP.SETTLE = 0.3
-- What a name-only plate keeps in view (the keys on Vanguard's frame): the name, the quest mark by it, the
-- raid target icon and the game's soft-target icon (the speech bubble over someone you can talk to).
NP.NAME_ONLY_KEEPS = { "name", "quest", "raidIcon", "soft" }
-- The layout's number: each plate notes the one it was last sized and given rows for (f.version).
NP.version = 0
-- How far the click area reaches past each side of the bar (as the client's own plates).
NP.HIT_PAD = 10
-- The mouseover wash's opacity over the bar.
NP.HOVER = 0.2
-- How often (seconds) a shown wash checks that the mouse is still over a unit.
NP.HOVER_POLL = 0.1
-- The target marker's size (a diamond right of your target's plate).
NP.MARKER = 8
-- The quest mark's size (a "!" right of the name).
NP.QUEST = 12
-- How many screen pixels the accent glow around your target's plate reaches out.
NP.GLOW = 2
-- How far a plate's scale may drift (as a ratio, either way) from the one its border and glow were
-- painted at before they are painted again. The client scales plates as it likes, and hands some
-- over at a tiny scale (about 0.01): a one-pixel border painted then is some 50 units thick once
-- the plate grows, and its four black edges draw a dark box over and around the bar.
NP.SCALE_SLACK = 1.2
-- How often (seconds) every plate's scale is looked at again.
NP.SCALE_POLL = 0.5
-- The soft-target icon's size (the game's own is 24 square); it sits clear of one row of debuffs (sizePlate).
NP.SOFT = 24
-- The soft targets whose icon the game draws over a plate, in the order of their switches among
-- its icon arguments (enemy, friend, interact), as its own plates check them.
NP.SOFT_UNITS = { "softenemy", "softfriend", "softinteract" }
-- The game's soft-target icon arguments as last given (size, then the three switches); none yet
-- counts as off.
NP.softIcons = {}
-- The game's Info display setting (its Nameplates options), whose health percent and
-- value bits Vanguard's enemy plates follow; NP.info holds them as last read.
NP.INFO_CVAR = "nameplateInfoDisplay"
NP.info = { percent = false, value = false }
-- The game's names-only setting for friendly players' plates. Inside dungeons and raids the game draws those plates
-- itself and keeps them from addons (forbidden plates), so this is the one way to quiet them there.
NP.FRIEND_NAMES_CVAR = "nameplateShowOnlyNameForFriendlyPlayerUnits"
-- Plates shorter than this have no room for the health numbers.
NP.NUMBERS_MIN_HEIGHT = 10

NP.plates = {}
-- Every frame we built for a plate (the client reuses plates, so each keeps one).
NP.built = {}
-- How many plate frames are built ahead, after login: a pull that brings 30
-- plates at once then builds none (each is some 20 frames). They are built
-- NP.POOL_STEP a frame (each takes the client some 20 ms), not all at login.
NP.POOL, NP.POOL_STEP = 40, 2
-- The frames built ahead that no plate has taken yet.
NP.pool = {}
-- Fallback aura rows put away after a fight, for the next plate drawn in one (by row).
NP.spare = { debuffs = {}, buffs = {} }
-- A plate's aura rows, in the order they are made: its debuffs, a player's buffs.
NP.ROWS = { "debuffs", "buffs" }

-- Values -----------------------------------------------------------------------------------

-- The client's nameplate for a unit, or nil (none, or kept from addons).
function NP.PlateFor(unit)
  local api = _G.C_NamePlate
  local plate = type(api) == "table" and api.GetNamePlateForUnit and api.GetNamePlateForUnit(unit)
  if type(plate) ~= "table" or (plate.IsForbidden and plate:IsForbidden()) then return nil end
  return plate
end

-- Your threat color on a unit, or nil when you have none (or it is hidden).
function NP.ThreatColor(unit)
  local level = ns.ThreatLevel("player", unit)
  return level and T.TOKENS["threat" .. level]
end

-- The bar color: grey on a mob another player has tagged (while the tag marks are on), else threat
-- while you have aggro (if on), else class or reaction.
function NP.Color(unit)
  if NP.settings.tagMarks == true and UF.TagState(unit) == "theirs" then return T.RGB("tapped") end
  local threat = NP.settings.threat and NP.ThreatColor(unit)
  if threat then return threat[1], threat[2], threat[3] end
  return UF.UnitColor(unit)
end

-- True when the line is a quest title or a quest objective of the unit's tooltip (a hidden line or type counts as no).
local function questLine(line)
  if ns.IsSecret(line) or type(line) ~= "table" or ns.IsSecret(line.type) then return false end
  local kinds = Enum.TooltipDataLineType
  return line.type == kinds.QuestObjective or line.type == kinds.QuestTitle
end

-- The lines of the unit's tooltip data from the client, or nil (no call, no data, a hidden answer).
local function tooltipLines(unit)
  local get = type(C_TooltipInfo) == "table" and C_TooltipInfo.GetUnit
  if type(get) ~= "function" or type(Enum) ~= "table" or type(Enum.TooltipDataLineType) ~= "table" then return nil end
  local ok, data = pcall(get, unit)
  if not ok or ns.IsSecret(data) or type(data) ~= "table" or ns.IsSecret(data.lines) then return nil end
  return type(data.lines) == "table" and data.lines or nil
end

-- True when the unit's tooltip carries a quest line of yours (its title or an objective).
function NP.QuestTooltip(unit)
  for _, line in ipairs(tooltipLines(unit) or {}) do
    if questLine(line) then return true end
  end
  return false
end

-- True when the unit is another player (a hidden answer counts as no): no quest of yours needs one.
local function isPlayer(unit)
  local player = type(UnitIsPlayer) == "function" and UnitIsPlayer(unit)
  return not ns.IsSecret(player) and player == true
end

-- True when one of your active quests needs the unit: the client's own answer when it says so plainly,
-- else a quest title or objective line in the unit's tooltip (a hidden answer counts as no). A player is
-- never one, and their tooltip is not read: the client builds a fresh table for each read, and a busy
-- city adds player plates all the time.
function NP.QuestUnit(unit)
  if isPlayer(unit) then return false end
  local fn = C_QuestLog and C_QuestLog.UnitIsRelatedToActiveQuest
  local related = type(fn) == "function" and fn(unit)
  if not ns.IsSecret(related) and related == true then return true end
  return NP.QuestTooltip(unit)
end

-- True when the unit is `other` (your target, the mouseover; hidden counts as no).
local function isUnit(unit, other)
  local same = UnitIsUnit(unit, other)
  return not ns.IsSecret(same) and same == true
end

-- The unit whose buffs a plate shows: its own when it is a player, else nil
-- (a hidden answer counts as not a player).
function NP.BuffUnit(unit)
  if unit and isPlayer(unit) then return unit end
  return nil
end

-- Building ---------------------------------------------------------------------------------

-- An accent diamond just right of the plate and an accent glow around it,
-- shown on your target's plate.
local function addMarker(f)
  f.glow = T.Glow(f, NP.GLOW)
  f.marker = T.Snap(f:CreateTexture(nil, "OVERLAY"))
  f.marker:SetTexture(T.Texture("Diamond"))
  f.marker:SetSize(NP.MARKER, NP.MARKER)
  f.marker:SetPoint("LEFT", f, "RIGHT", 4, 0)
  f.marker:Hide()
end

-- The game's soft-target icon (its cursor icon for the unit: a speech bubble, a sword), above the
-- debuffs; the client draws its art (NP.PaintSoftTarget).
local function addSoftTarget(f)
  f.soft = f:CreateTexture(nil, "OVERLAY")
  f.soft:SetSize(NP.SOFT, NP.SOFT)
  f.soft:Hide()
end

-- A gold quest "!" (Vanguard's QuestBang mark) just right of the name, shown on units your quests need.
local function addQuestMark(f)
  f.quest = f:CreateTexture(nil, "OVERLAY")
  f.quest:SetTexture(T.Icon("QuestBang"))
  f.quest:SetSize(NP.QUEST, NP.QUEST)
  f.quest:SetPoint("LEFT", f.name, "RIGHT", 2, 0)
  T.Tint(f.quest, "gold")
  f.quest:Hide()
end

-- The tag mark just left of the level: a green check on mobs you have tagged, a grey X on another player's.
local function addTagMark(f)
  f.tag = f:CreateTexture(nil, "OVERLAY")
  f.tag:SetSize(NP.QUEST, NP.QUEST)
  f.tag:SetPoint("RIGHT", f.level, "LEFT", -2, 0)
  f.tag:Hide()
end

-- The name above the bar (its level just left of it, the quest mark just
-- right), the raid icon to its left and the target marker to its right.
local function addTexts(f)
  f.name = T.Text(f:CreateFontString(nil, "OVERLAY"), "world")
  f.name:SetPoint("BOTTOM", f, "TOP", 0, 3)
  f.level = T.Text(f:CreateFontString(nil, "OVERLAY"), "world")
  f.level:SetPoint("RIGHT", f.name, "LEFT", -3, 0)
  f.raidIcon = f:CreateTexture(nil, "OVERLAY")
  f.raidIcon:SetSize(NP.RAID_ICON, NP.RAID_ICON)
  f.raidIcon:SetPoint("RIGHT", f, "LEFT", -4, 0)
  f.raidIcon:Hide()
  addMarker(f)
  addQuestMark(f)
end

-- The health numbers at the bar's right end (shown on enemy plates while the game's
-- Info display asks): the percent, and the value left of it. Never measured.
local function addNumbers(f)
  f.healthPercent = T.Text(f:CreateFontString(nil, "OVERLAY"), "barSmall")
  f.healthPercent:SetPoint("RIGHT", f, "RIGHT", -2, 0)
  f.healthValue = T.Text(f:CreateFontString(nil, "OVERLAY"), "barSmall")
  f.healthPercent:Hide()
  f.healthValue:Hide()
end

-- The box the mouse hits and the client stacks by (nothing drawn, no mouse of
-- its own): from the top of the name to half a bar under the bar, reaching
-- NP.HIT_PAD past each side of it, as the client's own plates do (sizePlate gives it its width and bottom).
local function addHitArea(f)
  f.hit = CreateFrame("Frame", nil, f)
  f.hit:SetPoint("TOP", f.name, "TOP", 0, 0)
end

-- A faint white wash over the bar, shown while the mouse is over the plate's unit.
local function addHover(f)
  f.hover = T.Snap(f:CreateTexture(nil, "OVERLAY"))
  f.hover:SetTexture(T.WHITE)
  f.hover:SetAllPoints(f)
  T.Tint(f.hover, "hover", NP.HOVER)
  f.hover:Hide()
end

-- Your debuffs in a row over the name, soonest to expire first, with timers
-- (a plate is where you watch your damage over time): an aura container that
-- follows the plate's unit (Core/Auras.lua). `l` is the layout (readLayout).
function NP.DebuffSpec(f, l)
  return { point = { "BOTTOMLEFT", f, "TOPLEFT", 0, l.rise }, grow = "RIGHT", growY = "UP", lineSize = l.width, gap = 2, timer = l.timers, mouse = false,
    groups = { { filter = "HARMFUL|PLAYER|!CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY", max = l.debuffs, size = l.auraSize, debuff = true, sort = "ExpirationOnly" },
      { filter = "HARMFUL|PLAYER|CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY", max = l.debuffs > 0 and 1 or 0, size = l.auraSize, debuff = true } } }
end

-- A player's buffs in a row right of the bar, past the target marker: big
-- defensives, then external ones, then important buffs (immunities, major
-- cooldowns), then yours (none on an enemy). A container's groups are fixed
-- and a plate is reused for friend and foe, so the same groups serve both;
-- each leaves out what an earlier one shows. Up to l.buffs a row; a player
-- with more gets a row above.
function NP.BuffSpec(f, l)
  local gap, size = 2, l.auraSize - NP.BUFF_LESS
  -- One group of up to l.buffs icons through `filter`.
  local function group(filter) return { filter = filter .. "|INCLUDE_NAME_PLATE_ONLY", max = l.buffs, size = size } end
  return { point = { "BOTTOMLEFT", f, "BOTTOMRIGHT", NP.MARKER + 8, (l.height - size) / 2 }, grow = "RIGHT", growY = "UP",
    lineSize = l.buffs * (size + gap), gap = gap, timer = l.timers, mouse = false,
    groups = { group("HELPFUL|BIG_DEFENSIVE"), group("HELPFUL|EXTERNAL_DEFENSIVE|!BIG_DEFENSIVE"),
      group("HELPFUL|IMPORTANT|!BIG_DEFENSIVE|!EXTERNAL_DEFENSIVE"),
      group("HELPFUL|PLAYER|!IMPORTANT|!BIG_DEFENSIVE|!EXTERNAL_DEFENSIVE") } }
end

-- The cast bar under the health bar; its icon (left of it) lines up with the plate's left edge.
local function addCastBar(f, l)
  f.cast = CB.Build(CreateFrame("StatusBar", nil, f), l.width - l.height - 3, l.height)
  f.cast:SetPoint("TOPRIGHT", f, "BOTTOMRIGHT", 0, -4)
end

-- A plate's cast bar at the plate's size now: made the first time the Cast bar switch is on for this
-- plate, and hidden while it is off.
local function sizeCast(f, l)
  if l.castBar and not f.cast then addCastBar(f, l) end
  if not f.cast then return end
  f.cast:SetSize(l.width - l.height - 3, l.height)
  f.cast.icon:SetSize(l.height, l.height)
  CB.SizeTexts(f.cast, l.height)
  if not l.castBar then f.cast:Hide() end
end

-- A plate's name and level, and its health numbers, at the layout's text sizes; nothing when the plate has
-- them already. At 100 the theme's own size is put back (nil), which follows the theme's Text size by itself.
local function sizeTexts(f, l)
  local name, health = l.nameSize ~= 100 and l.nameText or nil, l.healthSize ~= 100 and l.healthText or nil
  if name == f.nameText and health == f.healthText then return end
  f.nameText, f.healthText = name, health
  for _, fs in ipairs({ f.name, f.level }) do T.TextSize(fs, name) end
  for _, fs in ipairs({ f.healthPercent, f.healthValue }) do T.TextSize(fs, health) end
end

-- Sizes a plate and the parts that follow its size: the bar, the click area around it, the soft-target
-- icon (clear of one row of debuffs), the texts and the cast bar. A new plate and a changed setting both
-- come through here, so a plate reads the same either way.
local function sizePlate(f, l)
  sizeTexts(f, l)
  f:SetSize(l.width, l.height)
  f.hit:SetPoint("BOTTOM", f, "BOTTOM", 0, -l.height / 2)
  f.hit:SetWidth(l.width + 2 * NP.HIT_PAD)
  f.soft:SetPoint("BOTTOM", f, "TOP", 0, l.rise + l.auraSize + NP.ROW_GAP)
  sizeCast(f, l)
end

-- A plate's aura rows (its debuffs, a player's buffs) -> the NP function giving each one's spec.
local ROW_SPECS = { debuffs = "DebuffSpec", buffs = "BuffSpec" }

-- The spec of one of a plate's rows at the layout now, or nil for a row that is switched off (buffs at 0).
local function rowSpec(f, key)
  if key == "buffs" and NP.layout.buffs == 0 then return nil end
  return NP[ROW_SPECS[key]](f, NP.layout)
end

-- The unit a plate's row follows while the plate shows `unit` (buffs only on players).
local function rowUnit(key, unit)
  if key == "buffs" then return NP.BuffUnit(unit) end
  return unit
end

-- A fallback row put away after a fight whose icons are what the layout asks for now (its signature), or
-- nil; one made for other settings is dropped (it stays hidden).
local function takeSpare(key, sig)
  local row = table.remove(NP.spare[key])
  while row and row.sig ~= sig do row = table.remove(NP.spare[key]) end
  return row
end

-- A fallback row put away after a fight, moved over another plate's frame.
local function reuseRow(row, f, spec)
  row.frame:SetParent(f)
  row.frame:ClearAllPoints()
  row.frame:SetPoint(unpack(spec.point))
  row.frame:Show()
  return row
end

-- One of a plate's aura rows on the backend in use, noting its signature (what of it is fixed once made,
-- Core/Auras.lua) and whether that was the client's engine (a plate first drawn in combat gets the
-- fallback: a row put away after an earlier fight when there is one, else a new one). The row is followed
-- (Core/Auras.lua A.Follow), so icons the client held back at a scale change are refit once it lets them go.
local function addRow(f, key, spec)
  local sig = ns.Auras.Signature(spec)
  local spare = ns.Auras.Backend() ~= ns.AuraEngine and takeSpare(key, sig)
  f[key] = spare and reuseRow(spare, f, spec) or ns.Auras.Container(f, spec, rowUnit(key, f.unit))
  f[key].sig, f[key .. "OnEngine"] = sig, ns.Auras.Backend() == ns.AuraEngine
  ns.Auras.Follow(f[key].frame)
end

-- A plate's texts, tag mark, soft-target icon, click area and mouseover wash.
local function addOverlays(f)
  addTexts(f)
  addSoftTarget(f)
  addNumbers(f)
  addTagMark(f)
  addHitArea(f)
  addHover(f)
end

-- A plate's debuff row, and its buff row unless switched off.
local function addRows(f)
  for _, key in ipairs(NP.ROWS) do
    local spec = rowSpec(f, key)
    if spec then addRow(f, key, spec) end
  end
end

-- A plate's own unit-event handler: the error budget counts a site by its function (Core/Events.lua), so a plate
-- that keeps failing is paused alone, and the others keep their updates. It holds its plate, so each is a closure
-- of its own on any Lua (5.2 and 5.3, the harness's, may hand back one closure for calls whose upvalues all match).
local function plateHandler(f)
  -- Hands the plate's unit event on to the shared handler.
  return function(event, unit) NP.OnUnitEvent(event, unit, f) end
end

-- Our frame for a client nameplate: health bar, texts, click area, mouseover
-- wash, debuffs, a player's buffs, cast bar, and its own unit events
-- (ns.SetUnits points them at the plate's unit), at the layout now. `parent` is the plate, or the
-- hidden holder of the frames built ahead.
local function build(parent)
  local f = CreateFrame("StatusBar", nil, parent)
  f:SetSize(NP.layout.width, NP.layout.height)
  f:SetPoint("CENTER")
  T.HudPanel(T.StyleBar(f), { inset = true })
  addOverlays(f)
  addRows(f)
  sizePlate(f, NP.layout)
  f.events, f.version, NP.built[#NP.built + 1] = ns.OnUnit(NP.UNIT_EVENTS, plateHandler(f)), NP.version, f
  return f
end

-- Whether the client keeps a frame, or anything it hangs from, from addons: closed for good, or held while
-- aura information is secret (Core/Auras.lua, A.ShutFrom). Either way it is left alone and tried again later.
local function closed(frame)
  return ns.Auras.ShutFrom(frame) ~= nil
end

-- Swaps one of a plate's rows for the one the layout asks for now (none, for a row switched off). The
-- old row is put away, a fallback row for the next plate drawn in a fight. False when the client has
-- closed the old row to addons: it stays, and the plate is tried again later.
local function replaceRow(f, key)
  local old, spec = f[key], rowSpec(f, key)
  if old and (closed(old.frame) or not ns.Auras.Retire(old)) then return false end
  if old and not f[key .. "OnEngine"] then table.insert(NP.spare[key], old) end
  f[key] = nil
  if spec then addRow(f, key, spec) end
  NP.UpdateAuras(f, f.unit)
  return true
end

-- Whether one of a plate's rows is still Vanguard's fallback row (the plate was first drawn in a fight).
local function onFallback(f, key)
  return f[key] ~= nil and not f[key .. "OnEngine"]
end

-- One plate's fallback rows swapped for the client's own containers.
local function upgradePlate(f)
  for _, key in ipairs(NP.ROWS) do
    if onFallback(f, key) then replaceRow(f, key) end
  end
end

-- One frame's share of the upgrade after a fight: up to NP.POOL_STEP plates with a fallback row get the
-- client's containers (each plate on its own: one the client refuses stops no other). True while plates are left.
local function upgradeSome()
  local done = 0
  while done < NP.POOL_STEP and NP.upgradeAt <= #NP.built do
    local f = NP.built[NP.upgradeAt]
    if onFallback(f, "debuffs") or onFallback(f, "buffs") then ns.Try("nameplate rows", upgradePlate, f) done = done + 1 end
    NP.upgradeAt = NP.upgradeAt + 1
  end
  return NP.upgradeAt <= #NP.built
end

-- After a fight: plates first drawn in it got the fallback icons, so give them the client's own aura
-- containers now that they can be made, a few a frame as NP.CatchUp does (each plate's rows take the client
-- some 20 ms); ns.Spread waits out a new fight, and the fallback rows keep working meanwhile.
local function upgradeRows()
  if not ns.AuraEngine.Available() then return end
  NP.upgradeAt = 1
  ns.Spread("nameplate rows", upgradeSome)
end

-- Whether a plate's row is not the one the layout asks for now, by its signature (counts, icon size,
-- filters, timers, row width); a row it lacks, or has and should not, counts.
local function staleRow(f, key)
  local spec = rowSpec(f, key)
  return (f[key] and f[key].sig) ~= (spec and ns.Auras.Signature(spec))
end

-- Moves one of a plate's rows to where the layout puts it now. False for a row the client has closed
-- to addons (it is left where it is).
local function placeRow(f, key)
  local row, spec = f[key], rowSpec(f, key)
  if not row or not spec then return true end
  if closed(row.frame) then return false end
  row.frame:ClearAllPoints()
  row.frame:SetPoint(unpack(spec.point))
  return true
end

-- One of a plate's rows brought up to the layout: made again where its icons changed, else moved to
-- its place. False when a row the client has closed had to stay as it was.
local function catchUpRow(f, key)
  if staleRow(f, key) then return replaceRow(f, key) end
  return placeRow(f, key)
end

-- Brings one plate up to the layout now: its sizes, then its rows. It counts as up to date (f.version)
-- unless a row had to stay as it was.
local function catchUp(f)
  local current = true
  sizePlate(f, NP.layout)
  for _, key in ipairs(NP.ROWS) do current = catchUpRow(f, key) and current end
  if current then f.version = NP.version end
end

-- Whether a plate may be brought up to the layout now: one still waiting among the frames built ahead,
-- or one Vanguard is drawing on a plate the client has not closed to addons. A plate put away sits on
-- a client plate that may be closed by now, so it waits until it is next drawn (onAdded).
local function reachable(f)
  local parent = f:GetParent()
  return parent == NP.holder or (f.unit ~= nil and not closed(parent))
end

-- One frame's share of the frames built ahead: up to NP.POOL_STEP more, hidden until a plate
-- takes one. True while the pool is short.
local function fillSome()
  for _ = 1, NP.POOL_STEP do
    if #NP.pool >= NP.POOL then return false end
    NP.pool[#NP.pool + 1] = build(NP.holder)
  end
  return #NP.pool < NP.POOL
end

-- Builds the plate frames ahead, a few a frame after login (out of combat: a fight pauses it);
-- none on a client without nameplates for addons.
function NP.FillPool()
  if type(_G.C_NamePlate) ~= "table" then return end
  NP.holder = NP.holder or CreateFrame("Frame")
  NP.holder:Hide()
  ns.Spread("nameplate pool", fillSome)
end

-- A frame for a plate: one built ahead while any is left, else a new one, moved onto the plate.
local function claim(plate)
  local f = table.remove(NP.pool) or build(plate)
  f:SetParent(plate)
  f:ClearAllPoints()
  f:SetPoint("CENTER", plate)
  return f
end

-- Points a plate's click area at our name and bar (f.hit), where the client
-- lets it change now: for addon code in combat, only on the tick a unit is
-- first given to the plate. The client clamps it to the plate's own bounds
-- (some 230 wide, 152 in the classic style), so at the widest bar on classic
-- plates the outer few pixels can't be clicked. A name-only plate has its click
-- area cleared instead, as the client's own name-only plates do (Blizzard_NamePlates/
-- Blizzard_NamePlateUnitFrame.lua, UpdateHitTestArea). Nothing on a client without it.
function NP.ApplyHitArea(plate)
  local f = plate and vgPlate[plate]
  if not f or not f.unit or type(plate.CanChangeHitTestPoints) ~= "function" or not plate:CanChangeHitTestPoints() then return end
  if f.vgNameOnly and type(plate.ClearAllHitTestPoints) == "function" then ns.Try("nameplate click area", plate.ClearAllHitTestPoints, plate)
  elseif not f.vgNameOnly then ns.Try("nameplate click area", plate.SetAllHitTestPoints, plate, f.hit) end
end

-- Has the client stack a plate by our name and bar rather than its own taller
-- frame; tried again on the plate's next unit if the client refused it.
local function stackByHitArea(plate)
  if vgStacked[plate] or type(plate.SetStackingBoundsFrame) ~= "function" then return end
  vgStacked[plate] = (pcall(plate.SetStackingBoundsFrame, plate, vgPlate[plate].hit))
end

-- A plate given a unit: the client stacks it by our box, and clicks land in it.
local function takeHitArea(plate)
  stackByHitArea(plate)
  NP.ApplyHitArea(plate)
end

-- The client's own frame set its plate's click area around its own (hidden)
-- name and bar, or cleared it for a name-only friendly player: put ours back.
-- The client moves its frames between plates, so the plate is asked each time.
local function reapplyHitArea(uf)
  NP.ApplyHitArea(type(uf.GetNamePlateFrame) == "function" and uf:GetNamePlateFrame() or uf:GetParent())
end

-- The client's own frame showed: hidden again while Vanguard dresses its plate. The client
-- pools these frames, so the same one may next show on a plate left to the game.
local function keepHidden(uf)
  if vgOwned[uf] then uf:Hide() end
end

-- Hides the client's own frame on a plate, keeps it hidden while Vanguard owns it, and its
-- click area ours; returns that frame (nil when the plate has none).
local function hideDefault(plate)
  local uf = plate.UnitFrame
  if type(uf) ~= "table" or not uf.Hide then return nil end
  vgOwned[uf] = true
  uf:Hide()
  if not vgHooked[uf] then
    vgHooked[uf] = true
    uf:HookScript("OnShow", keepHidden)
    if type(uf.UpdateHitTestArea) == "function" then hooksecurefunc(uf, "UpdateHitTestArea", ns.Guard("hook UpdateHitTestArea", reapplyHitArea)) end
  end
  return uf
end

-- Personal resource display ----------------------------------------------------------------

-- The bars of the game's personal resource display (PersonalResourceDisplayFrame, the health
-- and power bars under your character with the game's nameplateShowSelf setting on): the keys
-- from the display to each bar.
NP.PRD_BARS = { { "HealthBarsContainer", "healthBar" }, { "PowerBar" }, { "AlternatePowerBar" } }
-- The value texts on each of those bars (the game's TextStatusBar template).
NP.PRD_TEXTS = { "TextString", "LeftText", "RightText" }

-- A bar's content textures, kept as its art fades: the fill, and the heal, absorb and cost
-- predictions the game draws over it (everything but its background layer, which is the art).
local function barContent(bar)
  local keep = {}
  for _, region in ipairs({ bar:GetRegions() }) do
    if region.GetDrawLayer and region:GetDrawLayer() ~= "BACKGROUND" then keep[region] = true end
  end
  return keep
end

-- One of the display's bars in the plate look: its backdrop art faded, the theme's bar texture
-- on a flat inset panel, its value texts in the plate font. The game keeps its colour, values and size.
local function dressResourceBar(bar)
  T.FadeRegions(bar, barContent(bar))
  T.HudPanel(T.StyleBar(bar), { inset = true })
  for _, key in ipairs(NP.PRD_TEXTS) do
    if type(bar[key]) == "table" and bar[key].SetFont then T.Text(bar[key], "world", false) end
  end
end

-- One of the display's bars by its keys, or nil where this client's display lacks it.
local function resourceBar(frame, keys)
  local bar = frame[keys[1]]
  if keys[2] and type(bar) == "table" then bar = bar[keys[2]] end
  if type(bar) == "table" and bar.SetStatusBarTexture then return bar end
  return nil
end

-- The game's personal resource display in the plate look: each bar this client has. Safe to
-- run again and cheap, so it runs on every show in case a client resets a bar's art between fights.
function NP.SkinPersonalResources(frame)
  for _, keys in ipairs(NP.PRD_BARS) do
    local bar = resourceBar(frame, keys)
    if bar then dressResourceBar(bar) end
  end
end

-- Dresses the game's personal resource display (where this client has it) now and on every show.
local function watchPersonalResources()
  local frame = _G.PersonalResourceDisplayFrame
  if type(frame) ~= "table" or not frame.HookScript then return end
  NP.SkinPersonalResources(frame)
  frame:HookScript("OnShow", ns.Guard("show personal resources", NP.SkinPersonalResources))
end

-- Updating ---------------------------------------------------------------------------------

-- The level left of the name, where it's switched on.
local function updateLevel(f, unit)
  if NP.settings.level then return UF.PaintLevel(f.level, unit) end
  f.level:SetText("")
end

-- The health numbers' text, on a plate that shows them (NP.PaintNumbers decides that): the
-- health path reads no setting and makes no closure. Hidden numbers go to the text as they are.
function NP.UpdateNumbers(f, unit)
  if not f.vgNumbers then return end
  if NP.info.percent then f.healthPercent:SetText(UF.PercentText(unit)) end
  if NP.info.value then f.healthValue:SetText(UF.ShortNumber(UnitHealth(unit))) end
end

-- The bar's fill (health goes to the bar as the client gives it, hidden or not), and the numbers on it.
function NP.UpdateHealth(f, unit)
  f:SetMinMaxValues(0, UnitHealthMax(unit))
  T.SetBarValue(f, UnitHealth(unit))
  NP.UpdateNumbers(f, unit)
end

-- Whether a plate shows health numbers: a unit you can attack (a hidden answer counts as no),
-- with one of the game's bits on, on a plate tall enough. Looked up as UnitFrames' TagState does.
local function wantsNumbers(unit)
  local can = type(UnitCanAttack) == "function" and UnitCanAttack("player", unit)
  local enemy = not ns.IsSecret(can) and can == true
  return enemy and (NP.info.percent or NP.info.value) and NP.layout.height >= NP.NUMBERS_MIN_HEIGHT
end

-- The value sits at the bar's right end, or left of the percent while that shows.
local function placeValue(f)
  f.healthValue:ClearAllPoints()
  if NP.info.percent then return f.healthValue:SetPoint("RIGHT", f.healthPercent, "LEFT", -3, 0) end
  f.healthValue:SetPoint("RIGHT", f, "RIGHT", -2, 0)
end

-- Works out whether a plate shows health numbers (when it is drawn, its unit's faction or flags
-- change, or the game's setting does) and places and shows them; NP.UpdateNumbers fills them in.
function NP.ShowNumbers(f, unit)
  f.vgNumbers = wantsNumbers(unit) == true
  f.healthPercent:SetShown(f.vgNumbers and NP.info.percent)
  f.healthValue:SetShown(f.vgNumbers and NP.info.value)
  placeValue(f)
end

-- Shows or hides a plate's health numbers as above, and fills them in.
function NP.PaintNumbers(f, unit)
  NP.ShowNumbers(f, unit)
  NP.UpdateNumbers(f, unit)
end

-- The bar's color: tapped grey, threat, class or reaction (see NP.Color).
function NP.UpdateColor(f, unit)
  f:SetStatusBarColor(NP.Color(unit))
end

-- The name, and the level left of it.
function NP.UpdateName(f, unit)
  f.name:SetText(UnitName(unit))
  updateLevel(f, unit)
end

-- The raid target icon left of the plate.
function NP.UpdateIcon(f, unit)
  RS.PaintIcon(f.raidIcon, RS.RaidIcon(unit))
end

-- Whether a plate's unit is one of the game's soft targets whose icon is switched on, as the game's
-- own plates check: a size above 0, then enemy, friend or interact (a hidden answer counts as no).
local function softTargeted(unit)
  local size = ns.PlainNumber(NP.softIcons[1])
  if not size or size <= 0 then return false end
  for i, token in ipairs(NP.SOFT_UNITS) do
    if NP.softIcons[i + 1] == true and isUnit(unit, token) then return true end
  end
  return false
end

-- What the game's plates pass SetUnitCursorTexture after the texture and the unit, as Blizzard_NamePlates.lua's
-- UpdateSoftTargetIconInternal does: style, low priority, then prefer-the-gamepad-icon on Forever and on Retail
-- from 12.1.7 (GAMEPAD_ICON_FROM, its interface number); nothing on Retail 12.1.5, whose call has no such argument.
NP.CURSOR_ARGS = { gamepad = { n = 3, nil, nil, true }, plain = { n = 0 } }
NP.GAMEPAD_ICON_FROM = 120107

-- The SetUnitCursorTexture arguments this client's own plates pass.
local function cursorArgs()
  local iface = select(4, GetBuildInfo())
  local gamepad = ns.IsForever() or type(iface) == "number" and iface >= NP.GAMEPAD_ICON_FROM
  return NP.CURSOR_ARGS[gamepad and "gamepad" or "plain"]
end

-- The soft-target icon above a plate while its unit is a soft target the game shows one for, in
-- the art the client gives it; hidden when the client has none for the unit.
function NP.PaintSoftTarget(f, unit)
  local args = cursorArgs()
  f.soft:SetShown(softTargeted(unit) and ns.IsTrue(SetUnitCursorTexture(f.soft, unit, unpack(args, 1, args.n))))
end

-- The colour of the border and diamond for your target and, quieter and with no glow, your focus.
NP.MARK_COLORS = { target = "accent", focus = "text2" }

-- What a plate marks while the target border is on: "target" for your target (isTarget, asked once by the
-- caller), "focus" for your focus (when it isn't your target too), or false.
local function targetShown(unit, isTarget)
  if not NP.settings.targetBorder then return false end
  return isTarget and "target" or isUnit(unit, "focus") and "focus" or false
end

-- Paints a plate's target or focus border, the target's glow and the marker for `mark` (targetShown), and
-- records the state and the plate's scale (read once by the caller) they show. A hidden scale is kept as none, so
-- a later compare never meets it and the next plain scale paints again.
local function paintTarget(f, mark, scale)
  f.vgTarget, f.vgScale = mark, ns.PlainNumber(scale)
  T.SetBorder(f, mark and NP.MARK_COLORS[mark] or nil)
  T.SizeGlow(f.glow, f, NP.GLOW)
  T.ShowGlow(f.glow, mark == "target")
  f.marker:SetShown(mark ~= false)
  if mark then T.Tint(f.marker, NP.MARK_COLORS[mark]) end
end

-- True when a plate's scale now is within NP.SCALE_SLACK of the scale its border and glow were
-- painted at (none yet counts as no), so they still look their pixel size. A hidden scale now counts as yes,
-- a hidden one painted at as none.
function NP.ScaleHolds(scale, painted)
  scale, painted = ns.PlainNumber(scale), ns.PlainNumber(painted)
  if not scale then return true end
  if not painted or painted <= 0 then return false end
  local ratio = scale / painted
  return ratio <= NP.SCALE_SLACK and ratio * NP.SCALE_SLACK >= 1
end

-- True when a plate's scale now is the very one its aura icons were placed at (a hidden scale counts as
-- yes; one placed at a hidden scale as no): the test after Vanguard itself rescaled the plate, where the slack above
-- would let a 15% step pass.
function NP.ScaleSame(scale, placed)
  scale = ns.PlainNumber(scale)
  return scale == nil or scale == ns.PlainNumber(placed)
end

-- Draws a plate at `scale` times its size (your target's, by the Target plate size setting; 1 for any
-- other), around its centre. True when that changed: its aura icons are put back on whole pixels here
-- (Core/Auras.lua leaves an icon the client has closed alone), and the caller paints its border again.
local function emphasize(f, scale)
  if scale == (f.vgEmphasis or 1) then return false end
  f.vgEmphasis = scale
  f:SetScale(scale)
  for _, key in ipairs(NP.ROWS) do
    if f[key] then ns.Auras.Refit(f[key].frame, NP.ScaleSame) end
  end
  return true
end

-- Your target's plate at its larger size, and its accent border, glow and marker (your focus's quieter border
-- and marker). They are repainted only when the plate's size, its target or focus state changed or its
-- scale (the pixel size of the edge and the glow) left NP.SCALE_SLACK of the one they were painted at.
function NP.UpdateTarget(f, unit)
  local isTarget = isUnit(unit, "target")
  local resized = emphasize(f, isTarget and NP.layout.targetScale / 100 or 1)
  local target, scale = targetShown(unit, isTarget), f:GetEffectiveScale()
  if not resized and target == f.vgTarget and NP.ScaleHolds(scale, f.vgScale) then return end
  paintTarget(f, target, scale)
end


-- Health bar, color, name and level, raid icon, and your target's border, glow and marker.
function NP.Update(f, unit)
  NP.UpdateHealth(f, unit)
  NP.UpdateColor(f, unit)
  NP.UpdateName(f, unit)
  NP.UpdateIcon(f, unit)
  NP.UpdateTarget(f, unit)
  if ns.InCombat() then ns.Witness("7.3") end
end

-- Shows a plate's quest mark while the unit is one your quests need (and the marks are on).
function NP.PaintQuest(f, unit)
  f.quest:SetShown(NP.settings.questMarks == true and NP.QuestUnit(unit))
end

-- Paints a plate's tag mark for whoever tagged its unit (none while the marks are off), and its bar,
-- which goes grey on another player's mob.
function NP.PaintTag(f, unit)
  UF.PaintTagMark(f.tag, NP.settings.tagMarks == true and UF.TagState(unit) or nil)
  NP.UpdateColor(f, unit)
end

-- Whether a plate shows only its unit's name: the Names only switch on, on a unit you can't attack. A
-- hidden answer, or a client without the call, counts as one you can: an enemy's bar is never put away on a guess.
local function nameOnly(unit)
  if NP.settings.friendlyNames ~= true or type(UnitCanAttack) ~= "function" then return false end
  local can = UnitCanAttack("player", unit)
  return not ns.IsSecret(can) and can == false
end

-- How far a name-only plate's raid icon stands over its name (the game's own: Blizzard_NamePlateUnitFrame.lua, where
-- IsShowOnlyName anchors RaidTargetFrame BOTTOM to the name's TOP, 10 up).
NP.RAID_ICON_NAME_GAP = 10

-- A plate's raid icon over its name while the plate shows only the name, else left of the bar's end.
local function placeRaidIcon(f, only)
  f.raidIcon:ClearAllPoints()
  if only then f.raidIcon:SetPoint("BOTTOM", f.name, "TOP", 0, NP.RAID_ICON_NAME_GAP)
  else f.raidIcon:SetPoint("RIGHT", f, "LEFT", -4, 0) end
end

-- Makes a plate name-only, or whole again. Name-only, Vanguard's frame is drawn at no opacity, so the bar,
-- its border and glow, the level, marks, numbers, aura icons and cast bar all go with it, and the parts in
-- NP.NAME_ONLY_KEEPS are told not to follow it; the name takes the bar's colour (class or reaction).
local function setNameOnly(f, unit, only)
  f.vgNameOnly = only
  f:SetAlpha(only and 0 or 1)
  for _, key in ipairs(NP.NAME_ONLY_KEEPS) do f[key]:SetIgnoreParentAlpha(only) end
  placeRaidIcon(f, only)
  if only then T.ColorRGB(f.name, UF.UnitColor(unit)) else T.Color(f.name, "text") end
end

-- Paints a plate name-only or whole for its unit now (when it is drawn, its unit's faction or flags change,
-- or the switch does). A plate that is whole and stays whole is not touched. True when it changed, and
-- then its click area follows (cleared for a name, ours for a bar).
function NP.PaintNameOnly(f, unit)
  local only, was = nameOnly(unit), f.vgNameOnly == true
  if only or was then setNameOnly(f, unit, only) end
  if only ~= was then NP.ApplyHitArea(f:GetParent()) end
  return only ~= was
end

-- One of a plate's rows, or nil when it has none or the client has closed its frame to addons (touching
-- it then raises; it stays as the client keeps it, and placeRow and replaceRow leave it alone too).
local function openRow(f, key)
  local row = f[key]
  if row and not closed(row.frame) then return row end
  return nil
end

-- Points the debuff row at the plate's unit (the client reuses plates for
-- other units), and the buff row at it while it is a player; the buff row is
-- hidden otherwise. A nil unit, or a name-only plate, empties both. A row the client has closed is skipped.
function NP.UpdateAuras(f, unit)
  if f.vgNameOnly then unit = nil end
  local debuffs, buffs = openRow(f, "debuffs"), openRow(f, "buffs")
  if debuffs then debuffs:SetUnit(unit) end
  if not buffs then return end
  local player = NP.BuffUnit(unit)
  buffs:SetUnit(player)
  buffs.frame:SetShown(player ~= nil)
end

-- Shows a plate's mouseover wash while the mouse is over its unit; true when shown.
function NP.UpdateHover(f, unit)
  local on = isUnit(unit, "mouseover")
  f.hover:SetShown(on)
  return on
end

-- Shows the unit's cast under its plate, while plates have a cast bar.
local function showCast(f, unit)
  if f.cast and NP.layout.castBar then CB.Show(f.cast, unit) end
end

-- Everything on one plate (a plate under the mouse wakes the mouseover watch).
local function refresh(f, unit)
  NP.PaintNameOnly(f, unit)
  NP.ShowNumbers(f, unit)
  NP.Update(f, unit)
  NP.PaintQuest(f, unit)
  NP.PaintTag(f, unit)
  NP.UpdateAuras(f, unit)
  if NP.UpdateHover(f, unit) then NP.WatchHover(true) end
  showCast(f, unit)
  NP.PaintSoftTarget(f, unit)
end

-- Runs fn(frame, unit) for every plate we drew on, each plate on its own (ns.Try): a plate whose paint fails is
-- reported and the rest are still painted, and a repeating job (the scale poll, which keeps aura icons off
-- the dark blocks of a shrunk plate) is never paused for one plate.
local function each(fn)
  for unit, f in pairs(NP.plates) do ns.Try("nameplate", fn, f, unit) end
end

-- Repaints everything on every plate on screen, as a live setting changed (levels,
-- threat colors, the target border, quest marks): the options and Situations call it.
function NP.RefreshAll()
  each(refresh)
end

-- A plate's aura icons back on whole pixels where the client has rescaled the plate since it made them.
local function refitAuras(f)
  for _, key in ipairs(NP.ROWS) do
    if f[key] then ns.Auras.Refit(f[key].frame, NP.ScaleHolds) end
  end
end

-- Layout -----------------------------------------------------------------------------------

-- A text role's size at a share (percent) of the theme's size for it now.
local function textSize(role, percent)
  return math.floor(T.RoleSize(role) * percent / 100 + 0.5)
end

-- The sizes the plates are built at, read from the settings: each number kept to its slider's range as a whole
-- number (the aura counts go to the client's aura container, which takes only whole ones), the
-- timers and the cast bar, the name's and the health numbers' text sizes (shares of the theme's, which
-- follow its Text size), and how far the debuff row sits above the bar: clear of the name. Plates read
-- this, not the settings, so they change only out of combat.
local function readLayout(s)
  local l = { timers = s.timers == true, castBar = s.castBar == true }
  for key, range in pairs(NP.RANGES) do l[key] = math.floor(math.max(range.min, math.min(range.max, s[key])) + 0.5) end
  l.nameText, l.healthText = textSize("world", l.nameSize), textSize("barSmall", l.healthSize)
  l.rise = NP.NAME_GAP + l.nameText + NP.ROW_GAP
  return l
end

-- Whether two layouts read the same (both hold the same keys).
local function sameLayout(a, b)
  for key, value in pairs(a) do
    if b[key] ~= value then return false end
  end
  return true
end

-- A plate on screen sized for the layout at once, its rows moved to their places; a row whose icons
-- changed is made again in the catch-up.
local function sizeShown(f)
  if not reachable(f) then return end
  sizePlate(f, NP.layout)
  for _, key in ipairs(NP.ROWS) do placeRow(f, key) end
end

-- One frame's share of a catch-up: up to NP.POOL_STEP plates that are behind the layout brought up to it
-- (each makes frames where its rows changed). True while there are plates left to look at.
local function catchUpSome()
  local done = 0
  while done < NP.POOL_STEP and NP.cursor <= #NP.built do
    local f = NP.built[NP.cursor]
    if f.version ~= NP.version and reachable(f) then ns.Try("nameplate layout", catchUp, f) done = done + 1 end
    NP.cursor = NP.cursor + 1
  end
  return NP.cursor <= #NP.built
end

-- Brings every plate built up to the layout, a few a frame and out of combat (ns.Spread waits out a fight,
-- under its own key in the after-combat queue: the same key as ApplyLayout's would replace that work).
function NP.CatchUp()
  NP.cursor = 1
  ns.Spread("nameplate catch-up", catchUpSome)
end

-- Reads the layout again. When it changed, the plates on screen are sized at once, and every plate
-- built follows once the setting has held still for NP.SETTLE seconds: a slider being dragged asks many
-- times a second, and a row with other icons is a new container.
local function relayout()
  local l = readLayout(NP.settings)
  if sameLayout(l, NP.layout) then return end
  NP.layout, NP.version = l, NP.version + 1
  each(sizeShown)
  NP.RefreshAll()
  ns.AfterStill("nameplate settle", NP.SETTLE, NP.CatchUp)
end

-- A size, count, timer or cast bar setting changed, or the theme's text size (the Nameplates page and
-- the theme call this): the plates follow out of combat, since rows can't be made in a fight and a
-- plate holds client-run aura containers. Nothing while the module is off.
function NP.ApplyLayout()
  if NP.layout then ns.OutOfCombat(relayout, "nameplate layout") end
end

-- One plate's scale check: its border and glow, and its aura icons.
local function checkScale(f, unit)
  NP.UpdateTarget(f, unit)
  refitAuras(f)
end

-- Every NP.SCALE_POLL seconds: each plate's border and glow painted again where the client has
-- since rescaled the plate (no event says so), and where its target state changed; its aura icons too.
function NP.CheckScales()
  each(checkScale)
end

-- The client's bit index for one of the Info display's boxes ("CurrentHealthPercent"), or nil on a client without it.
local function infoIndex(key)
  local kinds = Enum and Enum.NamePlateInfoDisplay
  return type(kinds) == "table" and kinds[key] or nil
end

-- One of the game's Info display bits: true, false, or nil on a client without the setting.
local function readInfoBit(key)
  local get, index = C_CVar and C_CVar.GetCVarBitfield, infoIndex(key)
  if type(get) ~= "function" or not index then return nil end
  return get(NP.INFO_CVAR, index)
end

-- Whether one of the game's Info display bits is on; a client without the setting, or no answer, is off.
local function infoBit(key)
  return readInfoBit(key) == true
end

-- Reads the game's health number bits again (at login, after Vanguard's own rows write them,
-- and when the game says the setting changed) and repaints the numbers on every plate.
function NP.ReadInfoDisplay()
  NP.info.percent, NP.info.value = infoBit("CurrentHealthPercent"), infoBit("CurrentHealthValue")
  each(NP.PaintNumbers)
end

-- A game setting changed: re-read the bits when it was the Info display (the client sends
-- every setting's change; the name comes as registered, matched without case to be safe).
local function onSettingChanged(_, name)
  if type(name) == "string" and name:lower() == NP.INFO_CVAR:lower() then NP.ReadInfoDisplay() end
end

-- Events -----------------------------------------------------------------------------------

-- True when the client shows only a widget on the unit's plate (a hidden answer counts as no).
function NP.WidgetsOnly(unit)
  return ns.PlainCall("UnitNameplateShowsWidgetsOnly", unit) == true
end

-- A pooled plate left to the client (a widgets-only unit) that Vanguard once stacked by its own box, now hidden:
-- stacked by the plate's own frame again. The client takes no nil here and the game never sets it itself, so the
-- plate is the nearest to its own bounds; tried again on the next such unit if the client refused it.
local function stackByPlate(plate)
  if not (plate and vgStacked[plate]) then return end
  vgStacked[plate] = not pcall(plate.SetStackingBoundsFrame, plate, plate)
end

-- Vanguard's frame on a plate given `unit` (one built ahead, the first time), noted as that unit's, with
-- the client's own frame hidden.
local function frameFor(plate, unit)
  local f = vgPlate[plate] or claim(plate)
  vgPlate[plate] = f
  f.gameFrame = hideDefault(plate)
  NP.plates[unit], f.unit = f, unit
  return f
end

-- A nameplate appeared: draw on it (once per plate, with a frame built ahead) and fill it in. A
-- unit the client shows only a widget for keeps the client's own plate. A frame put away while the
-- layout changed is brought up to it first, out of combat.
local function onAdded(_, unit)
  local plate = NP.PlateFor(unit)
  if not plate or NP.WidgetsOnly(unit) then return stackByPlate(plate) end
  local f = frameFor(plate, unit)
  if f.version ~= NP.version and not ns.InCombat() then catchUp(f) end
  takeHitArea(plate)
  ns.SetUnits(f.events, unit)
  f:Show()
  refresh(f, unit)
end

-- A plate's frame put away as its unit goes: hidden, its rows and events emptied, and the client's
-- frame it hid let go (the client hands that frame to a later plate, maybe one it keeps).
local function putAway(f)
  if f.gameFrame then vgOwned[f.gameFrame] = nil end
  f:Hide()
  f.unit, f.gameFrame = nil, nil
  NP.UpdateAuras(f, nil)
  ns.SetUnits(f.events)
end

-- A nameplate went away: forget it (the client reuses the plate).
local function onRemoved(_, unit)
  local f = NP.plates[unit]
  if f then putAway(f) end
  NP.plates[unit] = nil
end

-- After a login or reload: pick up the plates already on screen.
local function scan()
  for i = 1, 40 do
    local unit = "nameplate" .. i
    if ns.IsTrue(UnitExists(unit)) and not NP.plates[unit] then onAdded(nil, unit) end
  end
end

-- A plate's unit event -> what it repaints on that plate. Each plate asks the
-- client for its own unit's events only (ns.OnUnit), so 30 plates don't each
-- hear the other 29 (or the raid's).
-- A plate's unit changed faction or flags: its tag mark and bar, and whether it shows health numbers
-- (it may now be an enemy, or no longer one).
local function onFaction(f, unit)
  NP.PaintTag(f, unit)
  NP.PaintNumbers(f, unit)
  if NP.PaintNameOnly(f, unit) then NP.UpdateAuras(f, unit) end
end

-- A plate's unit name came from the name cache (so its class did): the name and the bar's class colour, and on a
-- name-only plate the name's class colour too.
local function onNameUpdate(f, unit)
  NP.UpdateName(f, unit)
  NP.UpdateColor(f, unit)
  if f.vgNameOnly then T.ColorRGB(f.name, UF.UnitColor(unit)) end
end

-- Health moves the fill and its numbers only; threat, flags and faction (a tap change can come as any) repaint the tag mark and the bar.
local UNIT_HANDLERS = {
  UNIT_HEALTH = NP.UpdateHealth, UNIT_MAXHEALTH = NP.UpdateHealth, UNIT_NAME_UPDATE = onNameUpdate,
  UNIT_FACTION = onFaction, UNIT_THREAT_LIST_UPDATE = NP.PaintTag,
  UNIT_FLAGS = onFaction, UNIT_LEVEL = NP.UpdateName,
}
for _, event in ipairs(CB.EVENTS) do UNIT_HANDLERS[event] = showCast end
NP.UNIT_EVENTS = {}
for event in pairs(UNIT_HANDLERS) do table.insert(NP.UNIT_EVENTS, event) end

-- A unit event for a plate's unit: repaint what it changed on that plate.
function NP.OnUnitEvent(event, unit)
  local f = NP.plates[unit]
  if f then UNIT_HANDLERS[event](f, unit) end
end

-- The mouse moved onto a unit: wash the plate it is over (if any), and watch
-- for it leaving, which the client sends no event for.
local function onMouseover()
  local any = false
  for unit, f in pairs(NP.plates) do any = NP.UpdateHover(f, unit) or any end
  NP.WatchHover(any)
end

-- Hides a plate's mouseover wash.
local function hideHover(f)
  f.hover:Hide()
end

-- While a wash shows: clears the washes once the mouse is over no unit (a
-- hidden answer counts as none), and stops watching.
local function pollHover()
  local over = UnitExists("mouseover")
  if not ns.IsSecret(over) and over == true then return end
  each(hideHover)
  NP.WatchHover(false)
end

-- Starts (or stops) the mouseover watch: a look every NP.HOVER_POLL seconds.
function NP.WatchHover(on)
  ns.Every("nameplate hover", on and NP.HOVER_POLL or nil, pollHover)
end

-- Your quests changed (the log, or a unit's quest progress): repaint every plate's quest mark on the next frame.
function NP.QuestsChanged()
  ns.Soon("nameplate quest marks", function() each(NP.PaintQuest) end)
end

-- The game updated its soft-target icon on one of its plates (a soft target changed, or the plate
-- got a unit): its icon arguments noted for plates drawn later, and ours repainted on that plate
-- while Vanguard dresses it. The plate is only looked up, never asked: it may be a forbidden one.
local function onSoftTargetIcon(_, plate, size, enemy, friend, interact)
  local on = NP.softIcons
  on[1], on[2], on[3], on[4] = size, enemy, friend, interact
  local f = vgPlate[plate]
  if f and f.unit then NP.PaintSoftTarget(f, f.unit) end
end

-- Follows the game's soft-target icon updates (its plate driver's), where this client has them.
local function watchSoftTargets()
  local driver = _G.NamePlateDriverFrame
  if type(driver) ~= "table" or type(driver.UpdateSoftTargetIconInternal) ~= "function" or type(SetUnitCursorTexture) ~= "function" then return end
  hooksecurefunc(driver, "UpdateSoftTargetIconInternal", ns.Guard("hook soft target", onSoftTargetIcon))
end

-- A plate's click area again, as its unit's name-only state now has it: a change made in a fight was refused.
local function reapplyArea(f)
  NP.ApplyHitArea(f:GetParent())
end

-- Event -> handler.
local EVENTS = {
  PLAYER_ENTERING_WORLD = scan,
  NAME_PLATE_UNIT_ADDED = onAdded, NAME_PLATE_UNIT_REMOVED = onRemoved,
  PLAYER_TARGET_CHANGED = function() each(NP.UpdateTarget) end, PLAYER_FOCUS_CHANGED = function() each(NP.UpdateTarget) end, RAID_TARGET_UPDATE = function() each(NP.UpdateIcon) end,
  -- Your new level changes how hard every unit is for you (after it applies: PLAYER_LEVEL_UP comes before).
  PLAYER_LEVEL_CHANGED = function() each(NP.UpdateName) end,
  -- After a fight: the client's containers for plates first drawn in it, any plate still behind the layout, and
  -- the click area of a plate that turned name-only or whole in it.
  PLAYER_REGEN_ENABLED = function() upgradeRows() NP.CatchUp() each(reapplyArea) end, UPDATE_MOUSEOVER_UNIT = onMouseover,
  -- Joining or leaving the tagger's group changes who tagged each mob.
  GROUP_ROSTER_UPDATE = function() each(NP.PaintTag) end,
  -- Your quests changed: which units they need may have too.
  QUEST_LOG_UPDATE = NP.QuestsChanged, UNIT_QUEST_LOG_CHANGED = NP.QuestsChanged,
  CVAR_UPDATE = onSettingChanged,
}

-- Repaints a plate's look after a theme change: its target border and glow, and its bar's colour
-- (tapped, threat, class or reaction follow the colour variant, and a quiet plate gets no event to repaint it).
-- A name-only plate's name is painted with T.ColorRGB, which T.RefreshText skips, so it is repainted here too.
local function repaintLook(f, unit)
  paintTarget(f, targetShown(unit, isUnit(unit, "target")), f:GetEffectiveScale())
  NP.UpdateColor(f, unit)
  if f.vgNameOnly then T.ColorRGB(f.name, UF.UnitColor(unit)) end
end

-- Module entry point (Core/Modules.lua): builds the plate frames ahead, out of combat, and
-- dresses the game's personal resource display.
function NP.Enable(settings)
  NP.settings, NP.layout = settings, readLayout(settings)
  NP.ReadInfoDisplay()
  ns.OutOfCombat(NP.FillPool)
  NP.EnemyPlatesOnce()
  watchPersonalResources()
  watchSoftTargets()
  for event, fn in pairs(EVENTS) do ns.On(event, fn) end
  T.OnChanged(function() each(repaintLook) NP.ApplyLayout() end)
  ns.Every("nameplate scale", NP.SCALE_POLL, NP.CheckScales)
end

-- Slash -------------------------------------------------------------------------------------

-- A game setting as "on", "off" or "unknown" (a client without it, or a hidden answer).
local function cvarState(name)
  local v = type(GetCVar) == "function" and GetCVar(name) or nil
  if ns.IsSecret(v) or v == nil then return "unknown" end
  return (v == "1" or v == 1) and "on" or "off"
end

-- How many plates we dressed, and how many of those are units you can attack.
local function countPlates()
  local total, enemies = 0, 0
  for unit in pairs(NP.plates) do
    total = total + 1
    local can = UnitCanAttack("player", unit)
    if not ns.IsSecret(can) and can == true then enemies = enemies + 1 end
  end
  return total, enemies
end

-- Sets one of the game's own plate settings (a CVar) to on or off, once out of combat;
-- a client without SetCVar changes nothing.
local function setGameSetting(name, on)
  if type(SetCVar) ~= "function" then return end
  ns.OutOfCombat(function() SetCVar(name, on and 1 or 0) end, "plates " .. name)
end

-- /vg plates enemies on|off: the game's own enemy plate setting, once out of combat.
local function setEnemies(on)
  setGameSetting("nameplateShowEnemies", on)
  local said = on and L["Enemy nameplates on."] or L["Enemy nameplates off."]
  if ns.InCombat() then said = on and L["Enemy nameplates on after the fight."] or L["Enemy nameplates off after the fight."] end
  ns.Chat(said)
end

-- The offer below was answered (No, or closed): it is not made again on this character. An offer another
-- question replaced before an answer (ns.Ask tells its No "replaced") counts as unanswered, and comes back at a later login.
---@param how string|nil
function NP.EnemyPlatesAnswered(how)
  if how == "replaced" then return end
  VanguardCharDB.enemyPlatesSet = true
end

-- The offer's Turn on: the game's enemy plates on (once out of combat), and the offer answered.
function NP.EnemyPlatesOn()
  NP.EnemyPlatesAnswered()
  setGameSetting("nameplateShowEnemies", true)
end

-- Offers once per character to turn the game's enemy plates on while they are off (#377: the game ships
-- them off, so Vanguard had nothing to dress). The game's setting changes only on the player's yes; after
-- that the V key and the Nameplates page decide. Waits for a login after setup, with no other question open.
function NP.EnemyPlatesOnce()
  if type(VanguardCharDB) ~= "table" or VanguardCharDB.enemyPlatesSet then return end
  if ns.SetupOwed() or ns.Asking() then return end
  if cvarState("nameplateShowEnemies") ~= "off" then VanguardCharDB.enemyPlatesSet = true return end
  local ask = L["The game's enemy nameplates are off, so Vanguard has none to dress. Turn them on? The V key and the Nameplates page change it later."]
  ns.Ask(ask, L["Turn on"], NP.EnemyPlatesOn, NP.EnemyPlatesAnswered)
end

-- get/set for a check row on one of the game's own plate settings (the V and Shift-V keys).
function NP.GameSetting(name)
  return function() return cvarState(name) == "on" end, function(v) setGameSetting(name, v) end
end

-- A game setting's state as the player reads it: on, off or unknown.
local function stateText(name)
  local words = { on = L["on"], off = L["off"], unknown = L["unknown"] }
  return words[cvarState(name)]
end

-- The /vg plates count line: plates drawn, the ones you can attack, and the game's four plate settings.
local function platesLine(total, enemies)
  return ns.Format(L["Plates: {total} drawn, {enemies} of them units you can attack. Game's Enemy nameplates {enemyPlates}, Friendly players {friendlyPlayers}, Friendly NPCs {friendlyNPCs}, Show all {showAll}."], {
    total = total, enemies = enemies, enemyPlates = stateText("nameplateShowEnemies"), friendlyPlayers = stateText("nameplateShowFriendlyPlayers"),
    friendlyNPCs = stateText("nameplateShowFriendlyNPCs"), showAll = stateText("nameplateShowAll"),
  })
end

-- /vg plates: what the game's plate settings are and how many plates Vanguard drew (#377).
-- Vanguard dresses every plate the game makes, so no enemy plate means the game made none.
function NP.Command(rest)
  local word = (rest or ""):lower():match("^enemies%s+(%a+)$")
  if word == "on" or word == "off" then return setEnemies(word == "on") end
  ns.Chat(platesLine(countPlates()))
  if cvarState("nameplateShowEnemies") == "off" then
    ns.Chat(L["The game draws no enemy plates, so there is nothing to dress. Turn on Enemy nameplates in /vg > Nameplates, or press V."])
  end
end

-- Options ------------------------------------------------------------------------------------

-- get/set for one of this module's settings, and its default; after runs once the value is set.
local function setting(key, after)
  return ns.Options.Tag(function() return ns.Settings("Nameplates", NP.defaults)[key] end, "Nameplates", key),
    function(v)
      ns.Settings("Nameplates", NP.defaults)[key] = v
      after()
    end, NP.defaults[key]
end

-- Whether the client has the game's Info display setting (a client without it gets no rows for
-- it): reading one of its bits answers nil there.
local function hasInfoDisplay()
  return readInfoBit("CurrentHealthPercent") ~= nil
end

-- Sets one of the game's Info display bits, once out of combat, then reads them all again: the
-- plates follow at once whether or not the client sends CVAR_UPDATE for an addon's write.
-- Vanguard writes it only when you tick its row.
local function setInfoBit(key, on)
  local set, index = C_CVar and C_CVar.SetCVarBitfield, infoIndex(key)
  if type(set) ~= "function" or not index then return end
  ns.OutOfCombat(function() set(NP.INFO_CVAR, index, on); NP.ReadInfoDisplay() end, "plates " .. key)
end

-- get/set for a check row on one of the game's Info display bits.
function NP.InfoSetting(key)
  return function() return infoBit(key) end, function(v) setInfoBit(key, v) end
end

-- The row for the game's names-only setting on friendly players, with a tip that says why it matters in dungeons.
function NP.FriendNamesRow()
  local row = { "check", L["Friendly players as names only (the game's setting)"], NP.GameSetting(NP.FRIEND_NAMES_CVAR) }
  row.tip = L["In dungeons and raids the game draws friendly players' plates itself and keeps them from addons. On, they show only the name there."]
  return row
end

-- The game's own plate settings Vanguard mirrors: which plates it draws (the V and Shift-V keys), its names-only
-- mode for friendly players and, where the client has them, the Info display's health numbers.
function NP.GameRows()
  local rows = {
    { "check", L["Enemy nameplates (the game's setting)"], NP.GameSetting("nameplateShowEnemies") },
    { "check", L["Friendly players' nameplates (the game's setting)"], NP.GameSetting("nameplateShowFriendlyPlayers") },
    NP.FriendNamesRow(),
    { "check", L["Friendly NPCs' nameplates (the game's setting)"], NP.GameSetting("nameplateShowFriendlyNPCs") },
  }
  if not hasInfoDisplay() then return rows end
  rows[#rows + 1] = { "check", L["Health percent on enemy plates (the game's setting)"], NP.InfoSetting("CurrentHealthPercent") }
  rows[#rows + 1] = { "check", L["Health value on enemy plates (the game's setting)"], NP.InfoSetting("CurrentHealthValue") }
  return rows
end

-- What a plate shows: each switch repaints the plates at once (the cast bar through the layout).
local function displayRows()
  return {
    { "header", L["Display"] },
    { "subhead", L["Every plate"] },
    { "check", L["Levels, colored by difficulty"], setting("level", NP.RefreshAll) },
    { "check", L["Threat colors while you have aggro"], setting("threat", NP.RefreshAll) },
    { "check", L["Cast bar"], setting("castBar", NP.ApplyLayout) },
    { "check", L["A gold ! by units your quests need"], setting("questMarks", NP.RefreshAll) }, { "check", L["Tag marks"], setting("tagMarks", NP.RefreshAll) },
    { "subhead", L["Your target and friends"] }, { "check", L["Mark your target's plate"], setting("targetBorder", NP.RefreshAll) },
    { "check", L["Names only on friendly plates"], setting("friendlyNames", NP.RefreshAll) },
  }
end

-- A slider row on one of this module's sizes or counts (its range is NP.RANGES'), applied through the layout.
local function slider(caption, key)
  return { "slider", caption, NP.RANGES[key], setting(key, NP.ApplyLayout) }
end

-- The bar's size, and the sizes of the texts on it.
local function sizeRows()
  return {
    { "header", L["Size"] }, slider(L["Width"], "width"), slider(L["Height"], "height"),
    slider(L["Name text size"], "nameSize"), slider(L["Health text size"], "healthSize"),
    slider(L["Target plate size"], "targetScale"),
  }
end

-- The aura rows: how many of your debuffs and of a player's buffs, how large, and the timers.
local function auraRows()
  return {
    { "header", L["Auras"] }, slider(L["Your debuffs shown"], "debuffs"), slider(L["Buffs on players"], "buffs"),
    slider(L["Aura icon size"], "auraSize"), { "check", L["Timer numbers on your debuffs"], setting("timers", NP.ApplyLayout) },
  }
end

-- The Nameplates page: the game's plate settings it mirrors, then this module's own, a card each for
-- what a plate shows, its size and its auras. Every row applies without a reload.
function NP.OptionRows()
  local rows = { { "header", L["Nameplates"] }, { "text", L["Turn the whole module off under Modules to keep the default plates."] } }
  for _, card in ipairs({ NP.GameRows(), displayRows(), sizeRows(), auraRows() }) do
    for _, row in ipairs(card) do rows[#rows + 1] = row end
  end
  return rows
end

ns.Options.AddPage({
  key = "nameplates",
  title = L["Nameplates"],
  icon = "NavNameplates",
  order = 50,
  rows = function() return NP.OptionRows() end,
})
