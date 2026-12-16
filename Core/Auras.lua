-- Aura icons for the unit frames, raid frames and nameplates.
--
-- Modules describe what they want as a container spec: where it sits, which
-- way it grows, how wide a row may get, and a list of groups (a client filter
-- such as "HARMFUL|PLAYER", how many icons, their size). A.Container builds
-- it on one of two backends:
--   * the engine (Core/AuraEngine.lua): the client's own AuraContainer, which
--     reads, sorts, lays out and times the auras itself, hidden values and all;
--   * the fallback (Core/AuraLegacy.lua): Vanguard's own icons, for a client
--     without AuraContainer.
-- Both dress every icon the same way (A.Dress): a 1 px edge, the icon inset
-- and cropped, a dark sweep that empties as time runs out, stacks above the
-- sweep, an edge in the debuff's type color, and a timer only where asked.
-- Nothing here compares or computes with a value the client hides.
-- A filter word the client rejects is dropped for the session and reported once (A.Filter).

local ADDON, ns = ...

local T = ns.Theme

local A = {}
ns.Auras = A

-- How many refused aura reads (A.Get) one pass over a unit steps past before it gives
-- up: a vanilla unit's 16 debuff slots, so a unit the client hides whole costs 17 reads.
A.REFUSED_LIMIT = 16

-- Debuff type -> color token (anything else, including no type, is "bad").
A.DISPEL_TOKENS = { Magic = "magic", Curse = "curse", Disease = "disease", Poison = "poison" }

-- The client's dispel type indexes, for the color curve that colors a hidden type.
local DISPEL_INDEXES = { None = 0, Magic = 1, Curse = 2, Disease = 3, Poison = 4, Enrage = 9, Bleed = 11 }

-- Reading --------------------------------------------------------------------------------

-- Filter string -> the filter this client accepts for it, and probe string -> whether
-- the client takes it: each distinct string is probed once per session.
local knownFilters, knownTokens = {}, {}

-- Whether the client's aura read takes `filter`; an error means a word it doesn't know.
-- Only pcall's verdict is used: the aura (possibly hidden) is never read; it is
-- kept, so no string is probed twice.
local function accepts(get, filter)
  if knownTokens[filter] == nil then knownTokens[filter] = (pcall(get, "player", 1, filter)) end
  return knownTokens[filter]
end

-- `filter` with every word the client rejects dropped. The first word (HELPFUL or
-- HARMFUL) is probed alone and each later one together with it, so a word that
-- only qualifies another is never taken for an unknown one.
local function strip(get, filter)
  local kept = {}
  for token in filter:gmatch("[^|]+") do
    local probe = kept[1] and (kept[1] .. "|" .. token) or token
    if accepts(get, probe) then kept[#kept + 1] = token end
  end
  return table.concat(kept, "|")
end

-- Notes a filter the client rejects, once per filter, saying what is read instead.
local function reportFilter(filter, used)
  local what = used == "" and "no part of it is known to this client" or ("this client rejects it; reading " .. used)
  ns.Report("aura filter " .. filter, what)
end

-- The filter the client accepts for `filter`: itself, or the same with the rejected
-- words dropped (reported). When it rejects every word the filter stays as it is, so
-- the read keeps failing safely to "no auras".
local function probe(get, filter)
  if accepts(get, filter) then return filter end
  local used = strip(get, filter)
  reportFilter(filter, used)
  return used ~= "" and used or filter
end

-- The filter the client accepts for `filter`, probed once per session (see probe);
-- a nil filter, or a client without the read, passes through unchanged. While the
-- client hides auras it may refuse the probe's read, which would take every word for
-- an unknown one: the filter passes through unprobed until auras can be read again.
function A.Filter(filter)
  local get = C_UnitAuras and C_UnitAuras.GetAuraDataByIndex
  if type(filter) ~= "string" or type(get) ~= "function" then return filter end
  if knownFilters[filter] == nil and not ns.AurasSecret() then knownFilters[filter] = probe(get, filter) end
  return knownFilters[filter] or filter
end

-- The i-th aura on a unit through a client filter (with the words this client
-- rejects dropped, see A.Filter), or nil (no API, or no aura there). A read the
-- client refuses (an aura it hides from addons raises an error) gives nil, true:
-- a refused index is not the end of the list.
function A.Get(unit, i, filter)
  local get = C_UnitAuras and C_UnitAuras.GetAuraDataByIndex
  if type(get) ~= "function" then return nil end
  local ok, aura = pcall(get, unit, i, A.Filter(filter))
  if not ok then return nil, true end
  if type(aura) ~= "table" then return nil end
  return aura
end

-- Whether a UNIT_AURA's update info says every aura changed, or hides whether it did: in a fight in an instance the
-- flag is a secret boolean, which is never tested for truth, so a hidden one counts as a full update.
---@param info table
---@return boolean
function A.FullUpdate(info)
  return ns.IsSecret(info.isFullUpdate) or info.isFullUpdate == true
end

-- The color token for a debuff type name ("Magic"...); "bad" for none or unknown.
function A.DispelToken(kind)
  if ns.IsSecret(kind) or type(kind) ~= "string" then return "bad" end
  return A.DISPEL_TOKENS[kind] or "bad"
end

local dispelCurve

-- A step curve from dispel type index to its theme color, made once (nil if the client has none).
local function curve()
  if dispelCurve ~= nil or not (C_CurveUtil and C_CurveUtil.CreateColorCurve and CreateColor) then return dispelCurve end
  dispelCurve = C_CurveUtil.CreateColorCurve()
  if Enum and Enum.LuaCurveType then dispelCurve:SetType(Enum.LuaCurveType.Step) end
  for name, index in pairs(DISPEL_INDEXES) do dispelCurve:AddPoint(index, CreateColor(T.RGB(A.DispelToken(name)))) end
  return dispelCurve
end

-- A theme change (a variant that turns Safer colours on or off) colors the types anew: build the curve again.
T.OnChanged(function() dispelCurve = nil end)

-- r, g, b for a debuff's edge: its type's color. A hidden type is colored by
-- the client through the curve (the result may itself be hidden: widgets take it).
-- The client asks by the aura's id, which an addon may pass only when it is plain.
function A.DispelColor(unit, aura)
  local get, id = C_UnitAuras and C_UnitAuras.GetAuraDispelTypeColor, ns.PlainNumber(aura.auraInstanceID)
  if ns.IsSecret(aura.dispelName) and id and type(get) == "function" and curve() then
    local ok, color = ns.Quiet("aura dispel color", get, unit, id, curve())
    if ok and color then return color:GetRGB() end
  end
  return T.RGB(A.DispelToken(aura.dispelName))
end

-- The stack text: the client's own (it formats hidden counts; asked by a plain id only), else plain counts above 1.
function A.StackText(unit, aura)
  local get, id = C_UnitAuras and C_UnitAuras.GetAuraApplicationDisplayCount, ns.PlainNumber(aura.auraInstanceID)
  if type(get) == "function" and id then
    local ok, text = ns.Quiet("aura stack text", get, unit, id, 2, 99)
    if ok then return text end
  end
  local stacks = ns.PlainNumber(aura.applications)
  return stacks and stacks > 1 and tostring(stacks) or ""
end

-- Dressing ---------------------------------------------------------------------------------

-- The four strips of the type-colored debuff edge (one pixel wide: place), hidden until a debuff shows.
local function ring(f)
  local strips = {}
  for i, side in ipairs({ { "TOPLEFT", "TOPRIGHT" }, { "BOTTOMLEFT", "BOTTOMRIGHT" }, { "TOPLEFT", "BOTTOMLEFT" }, { "TOPRIGHT", "BOTTOMRIGHT" } }) do
    local t = T.Snap(f:CreateTexture(nil, "OVERLAY", nil, 7))
    t:SetTexture(T.WHITE)
    t:SetPoint(side[1]); t:SetPoint(side[2])
    t:Hide()
    strips[i] = t
  end
  return strips
end

-- Dispel type -> its badge glyph under Media/Icons (#235): a letter, so a type reads without its hue.
A.DISPEL_GLYPHS = { Magic = "DispelMagic", Curse = "DispelCurse", Disease = "DispelDisease", Poison = "DispelPoison" }
-- The badge's side: a share of the icon's, and the least it may be (UI units); its backing's alpha.
A.BADGE, A.BADGE_MIN, A.BADGE_SHADE = 0.45, 8, 0.8
-- Icons narrower than this (UI units) draw their stack count in the smaller role, so two digits stay inside the icon.
A.SMALL_ICON = 14

-- One badge letter on the badge's backing, in its type's color, hidden until shown.
local function letter(f, back, kind)
  local t = T.Tint(T.Snap(f:CreateTexture(nil, "OVERLAY", nil, 7), "icon"), A.DispelToken(kind))
  t:SetTexture(T.Icon(A.DISPEL_GLYPHS[kind]))
  t:SetAllPoints(back)
  t:Hide()
  return t
end

-- A debuff icon's type badge (#235) in its top-left corner: a dark backing and one letter per
-- type, all hidden until a typed debuff shows. { back, letters = { type -> texture } }.
local function badge(f, size)
  -- The backing's alpha is the texture's own, not its color's: the client's engine recolors it without alpha.
  local back = T.Tint(T.Snap(f:CreateTexture(nil, "OVERLAY", nil, 6)), "shade", 1)
  back:SetAlpha(A.BADGE_SHADE)
  back:SetTexture(T.WHITE)
  back:SetSize(math.max(A.BADGE_MIN, size * A.BADGE), math.max(A.BADGE_MIN, size * A.BADGE))
  back:SetPoint("TOPLEFT")
  back:Hide()
  local letters = {}
  for kind in pairs(A.DISPEL_GLYPHS) do letters[kind] = letter(f, back, kind) end
  return { back = back, letters = letters }
end

-- Shows a debuff's type badge for a type it can read, or hides it (no type, or a hidden one).
function A.ShowBadge(b, kind)
  local known = not ns.IsSecret(kind) and type(kind) == "string" and b.letters[kind] ~= nil
  b.back:SetShown(known)
  for k, t in pairs(b.letters) do t:SetShown(known and k == kind) end
end

-- The dark sweep (one pixel in: place): empties clockwise as the aura runs out, no edge line, no flash.
local function sweep(f)
  local cd = CreateFrame("Cooldown", nil, f, "CooldownFrameTemplate")
  cd:SetReverse(true)
  cd:SetDrawEdge(false)
  cd:SetDrawBling(false)
  cd:SetSwipeColor(T.RGB("sweep"))
  cd:SetHideCountdownNumbers(true)
  return cd
end

-- Text above the sweep: stacks top right, and the timer (at the bottom edge, clear of the type badge) when asked for.
local function texts(f, cd, size, timer)
  local carrier = CreateFrame("Frame", nil, f)
  carrier:SetAllPoints()
  carrier:SetFrameLevel(cd:GetFrameLevel() + 2)
  local count = T.Text(carrier:CreateFontString(nil, "OVERLAY"), size < A.SMALL_ICON and "auraCountSmall" or "auraCount", "white")
  count:SetPoint("TOPRIGHT", -1, -1)
  local clock = timer and T.Text(carrier:CreateFontString(nil, "OVERLAY"), size >= 20 and "auraTimer" or "auraTimerSmall", "white") or nil
  if clock then clock:SetPoint("BOTTOM", 0, 1) end
  return count, clock
end

-- The 1 px theme edge around an icon, on a frame of our own (so a theme
-- repaint never touches a client-owned button); no edge when a skinning library skins it.
local function frameEdge(f, masque)
  local skin = CreateFrame("Frame", nil, f)
  skin:SetAllPoints()
  if ns.Masque.Group(masque) then return skin end
  return T.Panel(skin, { noBg = true, size = "square" })
end

-- Dressed icons by the frame that holds them (an aura container's) -> { icon frame -> its parts }, so
-- a holder the client has rescaled can put its icons back on whole pixels (A.Refit). Weak, as the frames.
local dressed = setmetatable({}, { __mode = "k" })

-- Puts an icon's pixel-sized parts on whole pixels for the effective scale `scale`, read once by the
-- caller (the icon and sweep one pixel in, the type edge one pixel wide, its own edge painted again), and
-- notes that scale (none when it is hidden, so a later compare never meets it and the next plain one refits).
local function place(parts, scale)
  local px = T.PixelAtScale(scale)
  for _, region in ipairs({ parts.icon, parts.cooldown }) do
    region:ClearAllPoints()
    region:SetPoint("TOPLEFT", px, -px); region:SetPoint("BOTTOMRIGHT", -px, px)
  end
  for i, t in ipairs(parts.ring or {}) do if i <= 2 then t:SetHeight(px) else t:SetWidth(px) end end
  T.RepaintFrame(parts.skin)
  parts.scale = ns.PlainNumber(scale)
end

-- Notes a dressed icon's parts under the holder its style names (nothing when it names none); returns the parts.
local function remember(f, parts, holder)
  if not holder then return parts end
  dressed[holder] = dressed[holder] or setmetatable({}, { __mode = "k" })
  dressed[holder][f] = parts
  return parts
end

-- Dresses an icon frame (an engine button or one of ours). style: size, debuff
-- (type-colored edge and type badge), dim (desaturated: others' auras), timer, masque (the
-- skinning group that skins it, when the library is loaded), holder (the container frame it sits in,
-- for A.Refit). Returns its parts.
function A.Dress(f, style)
  f:SetSize(style.size, style.size)
  local skin = frameEdge(f, style.masque)
  local icon = T.Snap(T.Crop(f:CreateTexture(nil, "ARTWORK")))
  icon:SetDesaturated(style.dim == true)
  local cd = sweep(f)
  local count, clock = texts(f, cd, style.size, style.timer)
  ns.Masque.Add(style.masque, f, { Icon = icon, Cooldown = cd, Count = count }, "Aura")
  local parts = { icon = icon, cooldown = cd, count = count, timer = clock, skin = skin, ring = style.debuff and ring(skin) or nil, badge = style.debuff and badge(skin, style.size) or nil }
  place(parts, f:GetEffectiveScale())
  return remember(f, parts, style.holder)
end

-- A region's parent (nil at the top), or false when the client refuses addon code the region for now: it holds
-- an aura container and its buttons back while aura information is secret (a fight), and their IsForbidden
-- still says no then. CanBeAccessedInContext is the client's answer; a refused GetParent says the same.
local function parentOrRefused(region)
  if region.CanBeAccessedInContext and not ns.IsTrue(region:CanBeAccessedInContext()) then return false end
  local ok, parent = pcall(region.GetParent, region)
  return ok and parent
end

-- How the client keeps `region`, or anything it hangs from, from addons: "closed" for good (IsForbidden: a
-- plate it keeps for itself), "held" for now (refused while aura information is secret), or nil when addon
-- code may touch it. Each frame up the chain is asked, and none is called once the client has refused one.
---@param region table
---@return string|nil shut
function A.ShutFrom(region)
  while region do
    if region:IsForbidden() then return "closed" end
    region = parentOrRefused(region)
  end
  return region == false and "held" or nil
end

-- How the client keeps a dressed icon from addons (A.ShutFrom's answers): its icon and everything above it
-- (its button, the holder, the plate), its sweep or its edge frame. Touching one then is a taint error.
local function shutParts(parts)
  local shut = A.ShutFrom(parts.icon)
  if shut then return shut end
  return (parts.cooldown:IsForbidden() or parts.skin:IsForbidden()) and "closed" or nil
end

-- Puts one icon back on whole pixels. One the client holds for now is left for the next try (the scale poll
-- comes round again, or A.CatchUp once the client lets it go). One it has closed for good, or that fails to place, is forgotten, so the poll doesn't
-- try it every half second. A refusal the checks above missed is kept for /vg errors (with its stack) but
-- not printed: the icon is the client's now, and nothing is lost but its edge.
local function refitIcon(icons, f, parts, scale)
  local shut = shutParts(parts)
  if shut == "held" then return end
  if shut or not ns.Quiet("aura icon pixels", place, parts, scale) then icons[f] = nil end
end

-- Puts the icons a holder holds back on whole pixels where its scale has moved since they were placed,
-- as `holds(scale, placed)` judges (true: still right). The client makes an icon when an aura first needs
-- it, at whatever scale it has the holder then: on a nameplate it hands over at about 0.01, a one-pixel
-- edge placed then is some 50 units thick once the plate grows, a dark square around the icon. The
-- holder's scale is read once for all its icons (each icon is placed at its holder's scale, as before). A holder
-- the client keeps from addons (A.ShutFrom) is not asked: one held for a fight is refit at the next call after it.
-- A holder with no icon dressed yet (a row of 0 icons) costs nothing, not even a table: plates poll twice a second.
---@param holder table
---@param holds function
function A.Refit(holder, holds)
  local icons = dressed[holder]
  if not icons or A.ShutFrom(holder) then return end
  local scale = holder:GetEffectiveScale()
  for f, parts in pairs(icons) do
    if not holds(scale, parts.scale) then refitIcon(icons, f, parts, scale) end
  end
end

-- How near two effective scales must be to count as one (the client rounds scales to 32-bit floats).
A.SCALE_EPSILON = 0.0001

-- Whether an icon placed at the scale `placed` is still on whole pixels at its holder's scale now (a hidden
-- scale now counts as unchanged; one placed at a hidden scale, kept as nil, as changed).
---@param scale number
---@param placed number|nil
---@return boolean
function A.SameScale(scale, placed)
  scale, placed = ns.PlainNumber(scale), ns.PlainNumber(placed)
  return scale == nil or (placed ~= nil and math.abs(scale - placed) < A.SCALE_EPSILON)
end

-- The holders whose icons follow the scale (A.Follow): a set, weak as the frames.
A.followed = setmetatable({}, { __mode = "k" })

-- Keeps the icons a holder holds (an aura container's frame) on whole pixels from now on: refit after each scale
-- change, and again once the client lets go of an icon it held back meanwhile (A.CatchUp).
---@param holder table
function A.Follow(holder)
  A.followed[holder] = true
end

-- Puts the icons of every followed holder back on whole pixels where their scale moved, each holder under ns.Try.
function A.RefitFollowed()
  for holder in pairs(A.followed) do ns.Try("aura refit", A.Refit, holder, A.SameScale) end
end

-- Once aura information is plain again, an icon held back at the last scale change (refitIcon left it) is put right.
function A.CatchUp()
  if ns.AurasSecret() then return end
  A.RefitFollowed()
end

T.OnScale(A.RefitFollowed)
-- A restriction on addons changed: looked at on the next frame (during the event the client reports none active,
-- RestrictedActionsDocumentation.lua IsAddOnRestrictionActive).
ns.On("ADDON_RESTRICTION_STATE_CHANGED", function() ns.Soon("aura refit", A.CatchUp) end)

-- Containers -------------------------------------------------------------------------------

-- The icon style for one group of a container spec.
function A.Style(spec, def)
  return { size = def.size, debuff = def.debuff, dim = def.dim, pandemic = def.pandemic, register = def.register, timer = spec.timer, mouse = spec.mouse, cancel = spec.cancel, masque = spec.masque }
end

-- The backend in use: the engine when the client has AuraContainer, else the
-- fallback. A container can't be made in combat, so one needed then (a new
-- nameplate) gets the fallback. Asked afresh every time, never cached: the
-- engine's answer turns false for the session once the client refuses a
-- container (Core/AuraEngine.lua), and this is where that switch is read.
function A.Backend()
  return not ns.InCombat() and ns.AuraEngine.Available() and ns.AuraEngine or ns.AuraLegacy
end

-- What of a spec Vanguard keeps fixed once its container is made (it never reshapes a group), as one string: the row width, the timer, and each
-- group's filter, count and icon size. A container whose signature still reads the same needs no remaking;
-- where it sits is not part of it (a container can be moved).
---@param spec table
---@return string
function A.Signature(spec)
  local parts = { spec.lineSize, tostring(spec.timer == true) }
  for _, def in ipairs(spec.groups) do parts[#parts + 1] = def.filter .. ":" .. def.max .. ":" .. def.size end
  return table.concat(parts, " ")
end

-- Puts a container away to be shown again (a module switched off): emptied, hidden and out of the follow set. One the
-- client keeps from addons, for good or for now (A.ShutFrom), is left as it is; false then, so the caller keeps it.
-- It stays in the theme's walks, so a later look change still repaints it once it is shown.
---@param c table  a container from A.Container
---@return boolean put
function A.Park(c)
  if A.ShutFrom(c.frame) then return false end
  c:SetUnit(nil)
  c.frame:Hide()
  A.followed[c.frame] = nil
  return true
end

-- Puts a container away for good (a setting asked for other icons): parked, and out of the theme's walks (T.Forget).
-- The game never frees the frame, so a hidden one would be repainted on every theme change.
---@param c table  a container from A.Container
---@return boolean put
function A.Retire(c)
  if not A.Park(c) then return false end
  ns.Try("aura retire forget", T.Forget, c.frame)
  return true
end

-- "engine" or "fallback", for /vg status: the session's backend, the engine while the client's aura container is in
-- use, in a fight too (where A.Backend gives a container made now the fallback).
function A.BackendName()
  return ns.AuraEngine.Available() and "engine" or "fallback"
end

-- Builds a container from a spec (see the top of this file) on the backend in
-- use, showing `unit`'s auras. Returns an object with :SetUnit and :Refresh.
-- spec.level sets its frame level; a group's `register(button)` runs on each
-- engine button as it is made (to hand the client more regions to drive).
function A.Container(parent, spec, unit)
  return A.Backend().Create(parent, spec, unit)
end
