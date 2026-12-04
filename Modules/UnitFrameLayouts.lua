-- The HUD layouts' parts of the unit frames (a part of the UnitFrames module, UF.Layouts; Core/HudLayout.lua names
-- the layouts and holds their spots and sizes). The keep: one wall (a plate behind your frame, the bars and your
-- target's frame, on the background strata) with a brass parapet along its top and a gatehouse rising from the
-- middle around your cast bar, the crest on its peak (not under the swing timer), and its trim: merlons along the
-- parapet, a tower at each end and studs along its foot. Standards: your frame and your
-- target's stood on end as banners, health rising from the foot to a pointed hem, power a line down the outer side,
-- the level and name on a plate over the banner, the health percent in the header band at the top inside; the focus,
-- pet and target of target as small banners with their bars alone. Modules/UnitFrameBanners.lua dresses them (the
-- plate, the crossbar and its finials, the tassels and the cloth's bands).

local ADDON, ns = ...
local T = ns.Theme
local UF = ns.GetModule("UnitFrames")

local LY = {}
UF.Layouts = LY

-- The keep -------------------------------------------------------------------------------------

-- The keep's small frames: they stand under the big ones, so under the Tabs look they wear no tab (a tab would cover
-- the frame or cast bar over them) and keep their name on the bar.
LY.KEEP_SMALL = { focus = true, pet = true, targettarget = true }

-- Whether a frame is one of the keep's small frames while the keep holds.
---@param f table a unit frame
---@return boolean
function LY.Stacked(f)
  return LY.KEEP_SMALL[f.key] == true and ns.HudLayout() == "fort" and ns.LayoutHolds()
end

-- The movers the keep is pinned to, by the edge each holds up. A spot you dragged one to answers per edge: your
-- frame, your target's, the focus, the target of target or the target's cast bar moved hides the wall and gatehouse;
-- bar 1 moved puts the wall's top on your frame (and hides the gatehouse, which stands on the bar); your cast bar
-- moved hides the gatehouse; the swing timer moved off it gives the gatehouse its full height and crest back.
LY.KEEP_PINS = {
  uf_player = "wall", uf_target = "wall", uf_focus = "wall", uf_targettarget = "wall", cast_target = "wall",
  bar1 = "parapet", cast_player = "gate", swing = "gate",
}

-- Whether a frame the wall's sides or foot are pinned to has a spot you dragged it to.
local function wallMoved()
  for key, edge in pairs(LY.KEEP_PINS) do
    if edge == "wall" and ns.MoverSaved(key) then return true end
  end
  return false
end

-- Whether the keep's wall shows: the layout in force on a canvas it holds on, with your frame and your target's
-- built and the frames it stands on in the layout's spots.
local function keepShown()
  local built = UF.frames.player ~= nil and UF.frames.target ~= nil
  return ns.HudLayout() == "fort" and ns.LayoutHolds() and built and not wallMoved()
end

-- The bottom bar stack's first bar while it stands in its own spot, else nil.
local function parapetBar()
  if ns.MoverSaved("bar1") then return nil end
  return ns.MoverFrame("bar1")
end

-- The frame the wall's top follows: the first bar in its own spot, else your frame.
local function parapetFrame()
  return parapetBar() or UF.frames.player
end

-- Pins the wall ns.KEEP.pad past the outermost and lowest frames it holds: the focus's left edge (your frame's, scaled
-- by your role, stands inside it), the target's cast bar's right edge (else your target's), the bars' top and the
-- target of target's bottom (else the focus's), each the frame itself while it is built, else the one it stands for.
local function anchorWall(w)
  local pad, f = ns.KEEP.pad, UF.frames
  w:ClearAllPoints()
  w:SetPoint("LEFT", f.focus or f.player, "LEFT", -pad, 0)
  w:SetPoint("RIGHT", ns.MoverFrame("cast_target") or f.target, "RIGHT", pad, 0)
  w:SetPoint("TOP", parapetFrame(), "TOP", 0, pad)
  w:SetPoint("BOTTOM", f.targettarget or f.focus or f.player, "BOTTOM", 0, -pad)
end

-- Your cast bar while the gatehouse can hold it: in its own spot over the first bar the wall's top follows; else nil.
local function gateCast()
  if ns.MoverSaved("cast_player") or not parapetBar() then return nil end
  return ns.MoverFrame("cast_player")
end

-- How far the gatehouse's top stands over your cast bar, and whether it carries its crest: ns.KEEP.pad and the crest,
-- or (WoW Forever, while the swing timer is built for you in its own spot, SW.ABOVE_CAST over your cast bar) a unit
-- under the swing rows' foot and no crest, which the rows would cover.
local function gateTop()
  local SW = ns.GetModule("SwingTimer")
  local swingOver = SW ~= nil and SW.holder ~= nil and ns.ModuleLive("SwingTimer") and not ns.MoverSaved("swing")
  if swingOver then return SW.ABOVE_CAST - 1, false end
  return ns.KEEP.pad, true
end

-- Pins the gatehouse ns.KEEP.pad around your cast bar and its spell icon, which stands out to the bar's left (its top
-- under the swing timer while that stands over it), its foot two pixels down over the wall's top border and parapet
-- hairline so the two join; hidden while your cast bar isn't there to hold.
local function anchorGate(w)
  local cast, pad, g = gateCast(), ns.KEEP.pad, w.gate
  g:SetShown(cast ~= nil)
  if not cast then return end
  local top, crest = gateTop()
  g.crest:SetShown(crest)
  g:ClearAllPoints()
  g:SetPoint("LEFT", cast.icon and cast.icon:IsShown() and cast.icon or cast, "LEFT", -pad, 0)
  g:SetPoint("RIGHT", cast, "RIGHT", pad, 0)
  g:SetPoint("TOP", cast, "TOP", 0, top)
  g:SetPoint("BOTTOM", w, "TOP", 0, -2 * T.Pixel(w))
end

-- The gatehouse: a HUD panel in the tool role on the wall, the parapet line along its top, open at the bottom where it
-- meets the wall, the crest centred on its peak.
local function gatehouse(w)
  local g = CreateFrame("Frame", nil, w)
  T.HudPanel(g, { role = "tool", hair = ns.KEEP.parapet, hairSides = { top = true }, open = { bottom = true } })
  g.crest = T.Logo(g, UF.DECK.crest)
  g.crest:SetPoint("CENTER", g, "TOP")
  return g
end

-- The keep's trim, in units (the heraldic dress the frames wear, Modules/UnitFrameBanners.lua): merlons along the
-- parapet either side of the gatehouse (their width, height and spacing, and the gap they keep from the gatehouse), a
-- tower at each end of the wall (inside the pad the wall keeps round the frames) rising over the parapet with a brass
-- cap and a diamond on it, and this many brass studs spread evenly along the wall's foot.
LY.TRIM = {
  merlon = { width = 14, height = 7, step = 26, gap = 6 }, tower = { width = 10, rise = 12, cap = 2 }, finial = 8,
  stud = 4, studs = 4,
}

-- A merlon: its outline in the edge colour, `fill` inside (the wall's own fill when none is named), the parapet's line
-- along its top.
local function merlon(trim, fill)
  local m = CreateFrame("Frame", nil, trim)
  m.back, m.fill = UF.Banner.Solid(m, "BACKGROUND", "edge"), UF.Banner.Solid(m, "BORDER", fill or "panel")
  m.line = UF.Banner.Solid(m, "ARTWORK", ns.KEEP.parapet)
  return m
end

-- A tower for one end of the wall: a merlon's parts on a raised fill, so it stands out of the wall, with a brass cap
-- and a diamond finial on top.
local function tower(trim)
  local t = merlon(trim, "raised")
  T.Tint(t.line, "accent")
  t.finial = UF.Banner.Diamond(t, "accent")
  return t
end

-- The wall's trim, made once: a frame over the wall holding the towers, the merlons (made as needed) and, on a frame
-- of their own, the studs.
local function trimOf(w)
  local trim = CreateFrame("Frame", nil, w)
  trim:SetAllPoints(w)
  trim:SetFrameLevel(w:GetFrameLevel() + 2)
  trim.towers, trim.merlons, trim.studs = { LEFT = tower(trim), RIGHT = tower(trim) }, {}, {}
  trim.foot = CreateFrame("Frame", nil, trim)
  trim.foot:SetAllPoints(trim)
  for i = 1, LY.TRIM.studs do trim.studs[i] = UF.Banner.Diamond(trim.foot, "accent") end
  return trim
end

-- The wall: a HUD panel in the tool role on the background strata (under everything between the frames, as the deck
-- is), the brass parapet along its top edge only, with its gatehouse and its trim.
local function wall()
  local w = CreateFrame("Frame", "Vanguard_Keep", UIParent)
  w:SetFrameStrata("BACKGROUND")
  T.HudPanel(w, { role = "tool", hair = ns.KEEP.parapet, hairSides = { top = true } })
  w.gate = gatehouse(w)
  w.trim = trimOf(w)
  return w
end

-- Lays a merlon's or tower's parts inside it: the outline a pixel past it on every side but the foot, the fill, and
-- the line along its top `line` units tall.
local function layBlock(m, line)
  local px = T.Pixel(m)
  m.back:ClearAllPoints() m.fill:ClearAllPoints() m.line:ClearAllPoints()
  m.back:SetPoint("TOPLEFT", -px, px) m.back:SetPoint("BOTTOMRIGHT", px, 0)
  m.fill:SetAllPoints(m)
  m.line:SetPoint("TOPLEFT") m.line:SetPoint("TOPRIGHT")
  m.line:SetHeight(math.max(px, T.PixelRound(m, line)))
end

-- Stands a tower over the wall's `side` end: from a pixel over the wall's foot (so the foot's border runs unbroken)
-- to LY.TRIM.tower.rise over its top, its cap along the top and its finial on the cap's middle.
local function placeTower(w, t, side)
  local m = LY.TRIM.tower
  t:ClearAllPoints()
  t:SetPoint("TOP" .. side, w, "TOP" .. side, 0, T.PixelRound(w, m.rise))
  t:SetPoint("BOTTOM" .. side, w, "BOTTOM" .. side, 0, T.Pixel(w))
  t:SetWidth(T.PixelRound(w, m.width))
  layBlock(t, m.cap)
  UF.Banner.SizeDiamond(t, t.finial, LY.TRIM.finial)
  t.finial:ClearAllPoints() t.finial:SetPoint("CENTER", t, "TOP")
end

-- Sets the studs along the wall's foot, spread evenly (each in the middle of its share of the width), in the middle
-- of the pad under the frames.
local function placeStuds(w, width)
  local count = LY.TRIM.studs
  for i, d in ipairs(w.trim.studs) do
    UF.Banner.SizeDiamond(w, d, LY.TRIM.stud)
    d:ClearAllPoints()
    d:SetPoint("CENTER", w, "BOTTOMLEFT", width * (2 * i - 1) / (2 * count), ns.KEEP.pad / 2)
  end
end

-- The span along the wall's top the merlons keep off: the gatehouse's, LY.TRIM.merlon.gap past each side, from the
-- wall's left (left, right); nothing while the gatehouse is hidden or the client hides where it stands.
local function gateSpan(w)
  local left, gl, gr = ns.PlainNumber(w:GetLeft()), ns.PlainNumber(w.gate:GetLeft()), ns.PlainNumber(w.gate:GetRight())
  if not (w.gate:IsShown() and left and gl and gr) then return math.huge, -math.huge end
  return gl - left - LY.TRIM.merlon.gap, gr - left + LY.TRIM.merlon.gap
end

-- The `i`th merlon (made the first time it is wanted), stood with its left edge `x` from the wall's left on its top.
local function placeMerlon(w, i, x)
  local trim, m = w.trim, LY.TRIM.merlon
  trim.merlons[i] = trim.merlons[i] or merlon(trim)
  local b = trim.merlons[i]
  b:ClearAllPoints()
  b:SetPoint("BOTTOMLEFT", w, "TOPLEFT", x, -T.Pixel(w))
  b:SetSize(T.PixelRound(w, m.width), T.PixelRound(w, m.height))
  layBlock(b, 0)
  b:Show()
end

-- Lays the merlons along the wall's top every LY.TRIM.merlon.step units between the towers, clear of the gatehouse;
-- the ones not wanted now hide.
local function layMerlons(w, width)
  local m, inside, used = LY.TRIM.merlon, LY.TRIM.tower.width + LY.TRIM.merlon.gap, 0
  local gateLeft, gateRight = gateSpan(w)
  for x = inside, width - inside - m.width, m.step do
    local clear = x + m.width <= gateLeft or x >= gateRight
    if clear then used = used + 1 placeMerlon(w, used, x) end
  end
  for i = used + 1, #w.trim.merlons do w.trim.merlons[i]:Hide() end
end

-- Lays the wall's trim for where it stands now: the towers, the studs and the merlons (none of the last two while the
-- client hides the wall's width).
local function placeTrim(w)
  for side, t in pairs(w.trim.towers) do placeTower(w, t, side) end
  local width = ns.PlainNumber(w:GetWidth())
  w.trim.foot:SetShown(width ~= nil)
  if not width then return layMerlons(w, 0) end
  placeStuds(w, width)
  layMerlons(w, width)
end

-- Shows the keep's wall and gatehouse for the layout (made the first time they show), pinned to the frames as they
-- stand now, or hides them.
function LY.ApplyKeep()
  local on = keepShown()
  if on and not UF.keep then UF.keep = wall() end
  if not UF.keep then return end
  UF.keep:SetShown(on)
  if on then anchorWall(UF.keep) anchorGate(UF.keep) placeTrim(UF.keep) end
end

-- Standards ------------------------------------------------------------------------------------

-- A banner's measures, in units: the power line's width down the outer side, how far a small banner's (hidden) name
-- sits over its top, the health number's inset from the top (centred in the header band, UF.Banner.CLOTH.chief), and
-- how far a small banner's raid target icon stands over its crossbar.
LY.STANDARD = { power = 4, labelLift = 2, numberInset = 4, iconLift = 4 }

-- Whether a frame is one of the big banners (yours and your target's), which carry a name plate and a health number;
-- the small ones (focus, pet, target of target) carry only their bars.
---@param f table a unit frame
---@return boolean
function LY.Big(f)
  return f.key == "player" or f.key == "target"
end

-- The other side from one.
local OTHER = { LEFT = "RIGHT", RIGHT = "LEFT" }

-- An offset `x` pointing in from `side`.
local function inward(side, x)
  if side == "RIGHT" then return -x end
  return x
end

-- How deep a banner's hem is cut (units): half the frame's width in whole pixels. From the width the frame was given:
-- a fight may hide the one it reports.
---@param frame table a unit frame
---@return number
function LY.HemDepth(frame)
  local px = T.Pixel(frame)
  return math.floor(frame.vgWidth / px / 2) * px
end

-- A banner's hem: both bottom corners cut LY.HemDepth deep (the point art), meeting at a point under the middle; the
-- top corners square; both bars' masks on the bottom corners. Nil (square) while the frame has no width.
local function hemGeometry(frame)
  local depth = LY.HemDepth(frame)
  if depth <= 0 then return nil end
  local hem = { "BOTTOMLEFT", "BOTTOMRIGHT" }
  local r = { TOPLEFT = 0, TOPRIGHT = 0, BOTTOMLEFT = depth, BOTTOMRIGHT = depth }
  return { r = r, art = { BOTTOMLEFT = "point", BOTTOMRIGHT = "point" }, sides = { TOP = hem, BOTTOM = hem } }
end

-- The corner geometry the HUD layout gives a painted frame (Core/HudLook.lua T.HudCorners asks first): a banner's hem
-- for one of the frames while they stand, a banner's name plate its two points (UF.Banner.Shape), nil otherwise (the
-- look's own corners).
local function layoutShape(frame)
  if frame.key and UF.frames[frame.key] == frame and UF.Standing(frame) then return hemGeometry(frame) end
  return UF.Banner.Shape(frame)
end

-- What the parts riding a frame learn from a banner: the health bar's width (UF.BarWidth, the banner less its edges
-- and the power line) and that the portrait has no room (UF.Portrait.Measure finds none on a standing frame); then they
-- place themselves, each staying off while the frame stands.
local function placeRiders(f)
  f.vgBarWidth = f.vgWidth - 2 * T.Pixel(f) - LY.STANDARD.power
  UF.Portrait.Measure(f)
  UF.PlaceExtras(f)
end

-- Stands a banner's bars on end: the power line down the outer side a pixel in from the edge, the health bar filling
-- the rest, both rising from the foot.
local function layoutStandard(f)
  local px, outer, inner = T.Pixel(f), f.outer, OTHER[f.outer]
  f.health:SetOrientation("VERTICAL") f.power:SetOrientation("VERTICAL")
  f.health:SetReverseFill(false) f.power:SetReverseFill(false)
  f.power:ClearAllPoints() f.health:ClearAllPoints()
  f.power:SetPoint("TOP" .. outer, f, "TOP" .. outer, inward(outer, px), -px)
  f.power:SetPoint("BOTTOM" .. outer, f, "BOTTOM" .. outer, inward(outer, px), px)
  f.power:SetWidth(LY.STANDARD.power)
  f.health:SetPoint("TOP" .. inner, f, "TOP" .. inner, inward(inner, px), -px)
  f.health:SetPoint("BOTTOM" .. outer, f.power, "BOTTOM" .. inner, inward(outer, px), 0)
end

-- A banner's label: on a big one the level before the name, the two centred on the plate (UF.Banner.FitLabel); the
-- small banners show no name.
local function placeLabel(f)
  local big = LY.Big(f)
  f.name:ClearAllPoints()
  f.name:SetPoint("BOTTOM", f, "TOP", 0, LY.STANDARD.labelLift)
  f.name:SetJustifyH("CENTER")
  f.name:SetShown(big)
  UF.Banner.FitLabel(f)
  if not f.level then return end
  f.level:ClearAllPoints()
  f.level:SetPoint("RIGHT", f.name, "LEFT", -UF.TEXT_INSET, 0)
  f.level:SetShown(big)
end

-- A big banner's health number centred in the header band at the top inside; the small banners show none.
local function placeNumber(f)
  f.healthText:ClearAllPoints()
  f.healthText:SetPoint("TOP", f.health, "TOP", 0, -LY.STANDARD.numberInset)
  f.healthText:SetJustifyH("CENTER")
  f.healthText:SetShown(LY.Big(f))
end

-- The raid target icon by a banner: beside the plate's outer end on a big one, over the crossbar of a small one.
local function placeIcon(f)
  if LY.Big(f) then return UF.Banner.PlaceIcon(f) end
  f.raidIcon:ClearAllPoints()
  f.raidIcon:SetPoint("CENTER", f, "TOP", 0, UF.RAID_ICON / 2 + LY.STANDARD.iconLift)
end

-- The marks on a banner: over the crossbar's finials on a big one (UF.Banner.PlaceMarks), at the inner top corner of
-- a small one.
local function placeMarks(f)
  if LY.Big(f) then return UF.Banner.PlaceMarks(f) end
  UF.PlaceMarks(f, f.outer)
end

-- Lays a banner's parts out (UF.PlaceParts, while the frame stands, dressed and the texts in their roles already):
-- the bars on end, the label on its plate and the health number (big banners), the marks, the raid target icon.
-- A banner carries no power number (shown again when the frame lies across).
function LY.PlaceStandard(f)
  layoutStandard(f)
  placeLabel(f)
  placeNumber(f)
  f.powerText:Hide()
  placeMarks(f)
  placeIcon(f)
  placeRiders(f)
end

-- After a canvas or scale change the keep may hold now or no longer (it needs a wide canvas): the frames take their
-- sizes again and the wall follows. Never the whole layout here: UF.ApplyLook re-places a mover, which asks for a
-- rescale, and a rescale calls back here, so that would run every frame for good.
local function onScale()
  UF.ApplySizes()
  LY.ApplyKeep()
end

-- A mover was placed again (a drag, a nudge, a reset): the keep answers when it is one the keep is pinned to.
local function keepPinMoved(key)
  if LY.KEEP_PINS[key] then LY.ApplyKeep() end
end

-- Part entry point (UF.Enable): the layout's shape for the frames, the wall after the world is entered (your cast bar
-- is a mover by then) and after a canvas change.
function LY.Enable()
  T.SetLayoutShape(layoutShape)
  ns.On("PLAYER_ENTERING_WORLD", LY.ApplyKeep)
  ns.OnMoverPlaced(keepPinMoved)
  ns.OnLayoutChanged(UF.ApplyLayout)
  T.OnScale(onScale)
end
