-- The fallback aura backend: Vanguard's own icons, for a client without the
-- engine's AuraContainer (Core/AuraEngine.lua). Each container reads its
-- unit's auras through the client's filters on UNIT_AURA, fills its groups in
-- order (an aura an earlier group shows is skipped) and flows the icons into
-- rows. Each group reads its filter as written, "!" (not) words included: the
-- client's aura reads take them (AuraFilters, Blizzard_FrameXMLUtil/AuraUtil.lua:294-296),
-- and a word one rejects is dropped by A.Filter's probe. Values the client hides go to
-- the widgets as they are.

local ADDON, ns = ...

local T = ns.Theme
local A = ns.Auras

local L = {}
ns.AuraLegacy = L

-- Icons -----------------------------------------------------------------------------------

-- The client's countdown numbers on an icon, in the theme's font (timer icons only).
function A.Countdown(cd, size)
  cd:SetHideCountdownNumbers(false)
  local fs = ns.Client.Has("countdownText") and cd:GetCountdownFontString()
  if fs then T.Text(fs, size >= 20 and "auraTimer" or "auraTimerSmall", "white") end
end

-- Moves an aura icon's countdown numbers to its bottom edge, where the engine icons' timer sits, clear of
-- the type badge in the top left corner.
function A.CountdownAtEdge(cd)
  local fs = ns.Client.Has("countdownText") and cd:GetCountdownFontString()
  if not fs then return end
  fs:ClearAllPoints()
  fs:SetPoint("BOTTOM", cd, "BOTTOM", 0, 1)
end

-- An icon frame, dressed (A.Dress, noted under `parent` for A.Refit) and hidden until used. style:
-- size, debuff, dim, timer (the client's countdown numbers), as A.Style gives.
function A.Icon(parent, size, style)
  style = style or { size = size }
  local f = CreateFrame("Frame", nil, parent)
  local parts = A.Dress(f, { size = size, debuff = style.debuff, dim = style.dim, masque = style.masque, holder = parent })
  f.icon, f.cooldown, f.count, f.ring, f.badge = parts.icon, parts.cooldown, parts.count, parts.ring, parts.badge
  if style.timer then A.Countdown(f.cooldown, size) A.CountdownAtEdge(f.cooldown) end
  f:Hide()
  return f
end

-- The timer sweep: a duration object where the client offers one (asked by a
-- plain aura id only), plain numbers otherwise, no sweep when the values are hidden.
function A.Sweep(cd, unit, aura)
  local getDuration, id = C_UnitAuras and C_UnitAuras.GetAuraDuration, ns.PlainNumber(aura.auraInstanceID)
  if type(getDuration) == "function" and cd.SetCooldownFromDurationObject and id then
    local ok, duration = ns.Quiet("aura duration", getDuration, unit, id)
    if ok and duration then return ns.Quiet("aura sweep", cd.SetCooldownFromDurationObject, cd, duration) end
  end
  local exp, dur = ns.PlainNumber(aura.expirationTime), ns.PlainNumber(aura.duration)
  if exp and dur and dur > 0 then cd:SetCooldown(exp - dur, dur) else cd:Clear() end
end

-- Colors and shows a debuff icon's type edge, and its type badge where the type can be read.
local function paintRing(f, unit, aura)
  local r, g, b = A.DispelColor(unit, aura)
  for _, t in ipairs(f.ring) do
    t:SetVertexColor(r, g, b)
    t:Show()
  end
  A.ShowBadge(f.badge, aura.dispelName)
end

-- Fills an icon from an aura, or hides it when there is none.
function A.Show(f, unit, aura)
  f:SetShown(aura ~= nil)
  if not aura then return end
  f.icon:SetTexture(aura.icon)
  A.Sweep(f.cooldown, unit, aura)
  f.count:SetText(A.StackText(unit, aura))
  if f.ring then paintRing(f, unit, aura) end
end

-- Containers ------------------------------------------------------------------------------

local Container = {}
Container.__index = Container

-- One group's icon: its size, and whether it starts a new row (the group's first, when asked), kept on it for the layout.
local function groupIcon(frame, spec, def, i)
  local icon = A.Icon(frame, def.size, A.Style(spec, def))
  icon.vgSize, icon.vgNewLine = def.size, i == 1 and def.newLine
  return icon
end

-- The icons for each group of a spec. Each filter is probed now (A.Filter), while the container is made: one
-- first read in a fight, with aura information hidden, would pass unprobed.
local function build(frame, spec)
  local groups = {}
  for g, def in ipairs(spec.groups) do
    A.Filter(def.filter)
    groups[g] = { def = def, filter = def.filter, icons = {} }
    for i = 1, def.max do groups[g].icons[i] = groupIcon(frame, spec, def, i) end
  end
  return groups
end

-- Which way icons flow from the anchor corner, and how far apart.
local function flow(spec)
  local dx = spec.grow == "LEFT" and -1 or 1
  local dy = spec.growY == "DOWN" and -1 or 1
  return { anchor = spec.point[1], dx = dx, dy = dy, gap = spec.gap or 2, line = spec.lineSize }
end

-- A container of our own icons at spec.point, showing `unit`'s auras.
function L.Create(parent, spec, unit)
  local frame = CreateFrame("Frame", nil, parent)
  frame:SetPoint(unpack(spec.point))
  frame:SetSize(1, 1)
  if spec.level then frame:SetFrameLevel(spec.level) end
  local c = setmetatable({ frame = frame, flow = flow(spec), groups = build(frame, spec), ids = {}, placed = {} }, Container)
  c.events = ns.OnUnit("UNIT_AURA", function(_, _, info) c:Refresh(info) end)
  c:SetUnit(unit)
  return c
end

-- Shows another unit's auras (nil: none), refreshed on its UNIT_AURA (ns.OnUnit, the unit's only).
function Container:SetUnit(unit)
  self.unit = unit
  ns.SetUnits(self.events, unit)
  self:Refresh()
end

-- Scratch tables every refresh reuses (one runs at a time): the aura ids
-- already shown, one group's auras, and the icons shown, in order.
local seen, auras, shown, NONE = {}, {}, {}, {}

-- Empties a table in place.
local function clear(t)
  for k in pairs(t) do t[k] = nil end
end

-- True the first time an aura is seen (by its instance id; a hidden id always counts as new).
local function fresh(aura)
  local id = ns.PlainNumber(aura.auraInstanceID)
  if not id then return true end
  if seen[id] then return false end
  seen[id] = true
  return true
end

-- How many of a unit's auras a sorted group reads to find the soonest to end (a unit holds fewer than this).
local SORTED_READS = 40

-- How many auras `g` reads: its icons, or more for a sorted group, which picks the best of them.
local function reads(g)
  return g.def.sort == "ExpirationOnly" and SORTED_READS or #g.icons
end

-- When an aura ends, for ordering: a plain time after 0, else (permanent or hidden) last, as the client's own sort puts them.
local function endsAt(aura)
  local at = ns.PlainNumber(aura.expirationTime)
  return at and at > 0 and at or math.huge
end

-- Whether `a` ends before `b`; equal ends keep the client's order by instance id (a hidden id is no tiebreak).
local function endsFirst(a, b)
  local x, y = endsAt(a), endsAt(b)
  if x ~= y then return x < y end
  local i, j = ns.PlainNumber(a.auraInstanceID), ns.PlainNumber(b.auraInstanceID)
  return i ~= nil and j ~= nil and i < j
end

-- Keeps the soonest to end of `auras` that a sorted group has room for (the client's ExpirationOnly order,
-- AuraUtil.ExpirationOnlyAuraCompare in Blizzard_FrameXMLUtil); the rest are left for later groups to show.
local function keepSoonest(g)
  table.sort(auras, endsFirst)
  for i = #g.icons + 1, #auras do
    seen[ns.PlainNumber(auras[i].auraInstanceID) or 0] = nil
    auras[i] = nil
  end
end

-- Up to `max` auras through a group's filter that no earlier group shows, into `auras` (a sorted group: the
-- soonest to end of those it reads). An index the client refuses is stepped over (up to A.REFUSED_LIMIT of
-- them), so the auras after it still show; the first index with no aura ends the list.
local function collect(unit, g)
  clear(auras)
  local i, refusals = 1, 0
  while unit and #auras < reads(g) and refusals <= A.REFUSED_LIMIT do
    local aura, refused = A.Get(unit, i, g.filter)
    if aura == nil and not refused then break end
    if refused then refusals = refusals + 1 elseif fresh(aura) then auras[#auras + 1] = aura end
    i = i + 1
  end
  if g.def.sort == "ExpirationOnly" then keepSoonest(g) end
end

-- Notes a shown aura's id on the container (a hidden id: it can't tell, so every update counts).
local function remember(c, aura)
  local id = ns.PlainNumber(aura.auraInstanceID)
  if id then c.ids[id] = true else c.anyHidden = true end
end

-- Fills one group's icons; adds the shown ones to `shown` for the layout.
local function fill(c, g)
  collect(c.unit, g)
  for i, icon in ipairs(g.icons) do
    A.Show(icon, c.unit, auras[i])
    if auras[i] then shown[#shown + 1] = icon remember(c, auras[i]) end
  end
end

-- Whether the shown icons differ (in order) from those last placed; remembers them.
local function reordered(c)
  local placed = c.placed
  local changed = #placed ~= #shown
  for i, icon in ipairs(shown) do
    changed = changed or placed[i] ~= icon
    placed[i] = icon
  end
  for i = #shown + 1, #placed do placed[i] = nil end
  return changed
end

-- Flows the shown icons into rows from the anchor corner, wrapping at the line size.
local function place(c)
  local f, x, y, lineH = c.flow, 0, 0, 0
  for _, icon in ipairs(shown) do
    local size = icon.vgSize
    if x > 0 and (icon.vgNewLine or (f.line and x + size > f.line)) then x, y, lineH = 0, y + lineH + f.gap, 0 end
    icon:ClearAllPoints()
    icon:SetPoint(f.anchor, c.frame, f.anchor, x * f.dx, y * f.dy)
    x, lineH = x + size + f.gap, math.max(lineH, size)
  end
end

-- True when one of the ids (UNIT_AURA's updated or removed list) is shown
-- here, or is hidden from addons (then it can't be ruled out).
local function touches(c, ids)
  for _, id in ipairs(ids or NONE) do
    local plain = ns.PlainNumber(id)
    if not plain or c.ids[plain] then return true end
  end
  return false
end

-- The client draws aura instance ids anew when a boss fight, a keystone or a PvP match starts (12.1),
-- so an id a container noted before then may name another aura now. Each start begins a new round, and
-- a container whose ids are from an earlier round reads again in full on its next update.
local round = 0

-- Begins a new round of aura ids.
local function newRound()
  round = round + 1
end
for _, event in ipairs({ "ENCOUNTER_START", "CHALLENGE_MODE_START", "PVP_MATCH_ACTIVE" }) do ns.On(event, newRound) end

-- Whether a UNIT_AURA's update info says every aura changed, or hides whether it did: in a fight in an instance the
-- flag is a secret boolean, which is never tested for truth, so hidden counts as a full update.
local function fullUpdate(info)
  return ns.IsSecret(info.isFullUpdate) or info.isFullUpdate
end

-- True when a UNIT_AURA's update info can't change what the container shows:
-- not a full update, nothing added, and nothing it shows updated or removed.
-- Without update info (an older client, or a unit change), or with ids from
-- an earlier round, it reads again.
local function untouched(c, info)
  if type(info) ~= "table" or fullUpdate(info) or c.anyHidden or c.round ~= round then return false end
  if info.addedAuras and #info.addedAuras > 0 then return false end
  return not touches(c, info.updatedAuraInstanceIDs) and not touches(c, info.removedAuraInstanceIDs)
end

-- Reads the unit's auras again and lays the icons out (re-anchoring them
-- only when the icons shown, or their order, changed). `info` is UNIT_AURA's
-- update info: an update that can't change what shows is skipped.
function Container:Refresh(info)
  if untouched(self, info) then return end
  clear(seen) clear(shown) clear(self.ids)
  self.anyHidden, self.round = false, round
  for _, g in ipairs(self.groups) do fill(self, g) end
  if reordered(self) then place(self) end
  clear(auras)
end

-- Wraps the rows at a new width: forgets where the icons were put, so the refresh lays them all out again.
---@param size number
function Container:SetLineSize(size)
  self.flow.line = size
  clear(self.placed)
  self:Refresh()
end
