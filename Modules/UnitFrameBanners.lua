-- The Standards banners' dress (a part of the UnitFrames module, UF.Banner; Modules/UnitFrameLayouts.lua stands the
-- frames on end and calls here). A big banner (yours and your target's): the level and name centred as one line on a
-- plate over the banner (pointed at both ends, a brass line inside its border, as wide as the two; a name past
-- BN.PLATE.nameMax is cut), a brass crossbar over the top edge with a diamond finial at each end and a tassel hanging
-- from each, a diamond capping the hem's point, and on the cloth a shaded header band that holds the health percent, a
-- brass line under it and another over the hem with a stud in its middle. A small banner (the focus, the pet, the
-- targets' targets): a short crossbar with small finials.
-- Your frame and your target's wear the same dress lying across under Centered and the keep (UF.Plated): the plate
-- over the frame, the crossbar along its top with its finials and tassels, a shaded band at the inner end holding the
-- health percent with a brass line at its edge, a brass line over the power bar, and a diamond capping the shield's
-- point. The keep's wall carries its own trim (Modules/UnitFrameLayouts.lua).
-- Nothing here is masked: every part is a texture of its own over the bars. A bar's fill already carries its two hem
-- masks, and a texture takes three at most.

local ADDON, ns = ...
local T = ns.Theme
local UF = ns.GetModule("UnitFrames")
local LY = UF.Layouts

local BN = {}
UF.Banner = BN

-- The plate's measures, in units: its height, how far its foot stands over the banner's top (clear of the crossbar
-- and its finials), how far it reaches past the level's and the name's ends, the widest a name grows before it is cut,
-- and the level's width until it has been read (two digits in the name's role).
BN.PLATE = { height = 18, lift = 7, pad = 10, nameMax = 170, levelWidth = 14 }
-- The crossbar's: its height, and how far it reaches past each side and how wide its finials are on a big banner and
-- on a small one (a small banner stands four units from the banner beside it, so two small ones meet on one finial).
BN.BAR = { height = 3, big = { overhang = 6, finial = 9 }, small = { overhang = 2, finial = 5 } }
-- A tassel's: its cord's length under a finial's middle, and its weight's width (the diamond capping the hem's point is one too).
BN.TASSEL = { cord = 9, weight = 6 }
-- The cloth's: the header band's height, how far over the hem's shoulders the lower line runs, and its stud's width;
-- lying across, how far the end band reaches past the health text, and its width while that is hidden or empty.
BN.CLOTH = { chief = 20, hemBand = 5, stud = 6, endPad = 6, endLeast = 30 }
-- How far above the health bar the trim's frame stands: over the fill, under the texts and the marks (UF.LAYER_LEVEL).
BN.LEVEL = 2
-- How far past a diamond its edge-coloured outline reaches on each side, in screen pixels.
BN.OUTLINE = 2
-- What stands beside the plate, in units: the gap past its outer end to the raid target icon, and past its inner end
-- to your in-combat badge, and that badge's width here.
BN.BESIDE = { icon = 4, badge = 3, badgeSize = 22 }

-- The plates made, so the layout's shape knows one (weak: a plate lives as long as its frame).
BN.plates = setmetatable({}, { __mode = "k" })

-- The other side from one.
local OTHER = { LEFT = "RIGHT", RIGHT = "LEFT" }

-- Parts ----------------------------------------------------------------------------------------

-- A solid texture on `parent`'s `layer` in a token's colour.
local function solid(parent, layer, token)
  local t = T.Snap(parent:CreateTexture(nil, layer))
  t:SetTexture(T.WHITE)
  return T.Tint(t, token)
end

-- A diamond on `parent` in a token's colour, over a larger one in the edge colour that outlines it (d.back).
local function diamond(parent, token)
  local d, back = parent:CreateTexture(nil, "OVERLAY"), parent:CreateTexture(nil, "ARTWORK")
  d:SetTexture(T.Texture("Diamond"))
  back:SetTexture(T.Texture("Diamond"))
  T.Tint(d, token)
  T.Tint(back, "edge")
  back:SetPoint("CENTER", d)
  d.back = back
  return d
end

-- Sizes a diamond `size` units across in whole pixels, its outline BN.OUTLINE pixels past it on every side.
local function sizeDiamond(f, d, size)
  local across, past = T.PixelRound(f, size), 2 * BN.OUTLINE * T.Pixel(f)
  d:SetSize(across, across)
  d.back:SetSize(across + past, across + past)
end

-- The parts the keep's trim shares (Modules/UnitFrameLayouts.lua).
BN.Solid, BN.Diamond, BN.SizeDiamond = solid, diamond, sizeDiamond

-- The frame a banner's trim is drawn on: the banner's span, over the health fill and under the texts and marks.
local function trimFrame(f)
  local trim = CreateFrame("Frame", nil, f)
  trim:SetAllPoints(f)
  trim:SetFrameLevel(f.health:GetFrameLevel() + BN.LEVEL)
  return trim
end

-- The crossbar's parts: the bar in brass on its edge, and a finial for each end.
local function addBar(b)
  b.barEdge, b.bar = solid(b.trim, "BACKGROUND", "edge"), solid(b.trim, "BORDER", "accent")
  b.finials = { LEFT = diamond(b.trim, "accent"), RIGHT = diamond(b.trim, "accent") }
end

-- A tassel's parts: a cord and the diamond weight at its foot.
local function tassel(trim)
  return { cord = solid(trim, "BORDER", "accentDim"), weight = diamond(trim, "accent") }
end

-- The cloth's parts: the header band's shade and the line under it, the line over the hem and its stud, and the
-- diamond capping the hem's point.
local function addCloth(b)
  b.chief, b.chiefLine = solid(b.trim, "BACKGROUND", "shade"), solid(b.trim, "BORDER", "accentDim")
  b.hemLine, b.stud, b.tip = solid(b.trim, "BORDER", "accentDim"), diamond(b.trim, "accent"), diamond(b.trim, "accent")
end

-- The plate's parts: the band (a frame the plate's height over the banner, pinned to the banner alone, so the crown
-- and the rows over it never hang from a text that changes size in a fight) and the plate itself, a HUD panel with
-- the brass line inside its border, shaped by BN.Shape.
local function addPlate(f, b)
  b.band, b.plate = CreateFrame("Frame", nil, f), CreateFrame("Frame", nil, f)
  BN.plates[b.plate] = true
  T.HudPanel(b.plate, { role = "plate", hair = "accentDim" })
end

-- A banner's dress, made once: the crossbar on its trim frame, and on a big banner the tassels, the cloth's parts
-- and the plate.
local function build(f)
  local b = { trim = trimFrame(f) }
  addBar(b)
  if not LY.Big(f) then return b end
  b.tassels = { LEFT = tassel(b.trim), RIGHT = tassel(b.trim) }
  addCloth(b)
  addPlate(f, b)
  return b
end

-- Placing --------------------------------------------------------------------------------------

-- Puts the crossbar over a banner's top edge, a pixel down over the border and `m.overhang` past each side, the bar
-- a pixel inside its edge, a finial centred on each end.
local function placeBar(f, b, m)
  local px, over = T.Pixel(f), T.PixelRound(f, m.overhang)
  b.barEdge:ClearAllPoints()
  b.barEdge:SetPoint("BOTTOMLEFT", f, "TOPLEFT", -over, -px)
  b.barEdge:SetPoint("BOTTOMRIGHT", f, "TOPRIGHT", over, -px)
  b.barEdge:SetHeight(T.PixelRound(f, BN.BAR.height) + 2 * px)
  b.bar:ClearAllPoints()
  b.bar:SetPoint("TOPLEFT", b.barEdge, "TOPLEFT", px, -px)
  b.bar:SetPoint("BOTTOMRIGHT", b.barEdge, "BOTTOMRIGHT", -px, px)
  for side, d in pairs(b.finials) do sizeDiamond(f, d, m.finial) d:ClearAllPoints() d:SetPoint("CENTER", b.barEdge, side) end
end

-- Hangs a tassel from a finial: its cord a pixel wide down from the finial's middle, its weight centred on the
-- cord's foot.
local function hangTassel(f, t, finial)
  t.cord:ClearAllPoints()
  t.cord:SetPoint("TOP", finial, "CENTER")
  t.cord:SetSize(T.Pixel(f), T.PixelRound(f, BN.TASSEL.cord))
  sizeDiamond(f, t.weight, BN.TASSEL.weight)
  t.weight:ClearAllPoints()
  t.weight:SetPoint("CENTER", t.cord, "BOTTOM")
end

-- Runs a strip `height` tall across a banner a pixel inside its sides, `y` from its `edge` ("TOP" or "BOTTOM").
local function across(f, strip, edge, y, height)
  local px = T.Pixel(f)
  strip:ClearAllPoints()
  strip:SetPoint(edge .. "LEFT", f, edge .. "LEFT", px, y)
  strip:SetPoint(edge .. "RIGHT", f, edge .. "RIGHT", -px, y)
  strip:SetHeight(height)
end

-- Lays the cloth's parts on a banner: the header band's shade under the top border and the line under it, the lower
-- line BN.CLOTH.hemBand over the hem's shoulders with its stud in the middle, and the diamond capping the hem's point
-- from inside (its foot on the point, so it stays clear of the debuff row under the banner).
local function placeCloth(f, b)
  local px, chief = T.Pixel(f), T.PixelRound(f, BN.CLOTH.chief)
  across(f, b.chief, "TOP", -px, chief)
  across(f, b.chiefLine, "TOP", -px - chief, px)
  across(f, b.hemLine, "BOTTOM", LY.HemDepth(f) + T.PixelRound(f, BN.CLOTH.hemBand), px)
  sizeDiamond(f, b.stud, BN.CLOTH.stud)
  sizeDiamond(f, b.tip, BN.TASSEL.weight)
  b.stud:ClearAllPoints()
  b.stud:SetPoint("CENTER", b.hemLine)
  b.tip:ClearAllPoints()
  b.tip:SetPoint("BOTTOM", f, "BOTTOM")
end

-- The lower line along a lying frame's health bar foot (over the power bar), and the diamond capping the shield's
-- point from inside, its outer corner on the point.
local function placeLyingHem(f, b)
  b.hemLine:ClearAllPoints()
  b.hemLine:SetPoint("BOTTOMLEFT", f.health, "BOTTOMLEFT")
  b.hemLine:SetPoint("BOTTOMRIGHT", f.health, "BOTTOMRIGHT")
  b.hemLine:SetHeight(T.Pixel(f))
  sizeDiamond(f, b.tip, BN.TASSEL.weight)
  b.tip:ClearAllPoints()
  b.tip:SetPoint(f.outer, f, f.outer)
end

-- Lays the cloth's parts on a dressed frame lying across: the end band's shade over the health bar's inner end
-- (BN.FitChief gives its width) with the line along its edge, then the lower line and the tip (placeLyingHem).
local function placeLyingCloth(f, b)
  local inner, outer = OTHER[f.outer], f.outer
  b.chief:ClearAllPoints()
  b.chief:SetPoint("TOP" .. inner, f.health, "TOP" .. inner)
  b.chief:SetPoint("BOTTOM" .. inner, f.health, "BOTTOM" .. inner)
  b.chiefLine:ClearAllPoints()
  b.chiefLine:SetPoint("TOP" .. inner, b.chief, "TOP" .. outer)
  b.chiefLine:SetPoint("BOTTOM" .. inner, b.chief, "BOTTOM" .. outer)
  b.chiefLine:SetWidth(T.Pixel(f))
  placeLyingHem(f, b)
end

-- Stands the band BN.PLATE.lift over a banner's top, and spans the plate from the level's left end (the name's,
-- where levels are off) to the name's right, BN.PLATE.pad past each: the texts sit on the band's middle line
-- (BN.FitLabel), so the plate does too, and it follows a name that changes in a fight by itself.
local function placePlate(f, b)
  local m, lift = BN.PLATE, T.PixelRound(f, BN.PLATE.lift)
  b.band:ClearAllPoints()
  b.band:SetPoint("BOTTOMLEFT", f, "TOPLEFT", 0, lift)
  b.band:SetPoint("BOTTOMRIGHT", f, "TOPRIGHT", 0, lift)
  b.band:SetHeight(T.PixelRound(f, m.height))
  b.plate:ClearAllPoints()
  b.plate:SetPoint("LEFT", f.level or f.name, "LEFT", -m.pad, 0)
  b.plate:SetPoint("RIGHT", f.name, "RIGHT", m.pad, 0)
  b.plate:SetHeight(T.PixelRound(f, m.height))
end

-- Whether a frame's shield points from its outer side (the Shield look), so a lying frame's tip has a point to cap.
local function pointed(f)
  return T.CornerLook(f, "TOP" .. f.outer) == "point"
end

-- Places a frame's dress for its size and the scale now: on a big one the cloth's parts standing (a banner) or lying
-- across, the stud only on a banner, the tip on a banner or a shield's point.
local function place(f, b)
  local big, standing = LY.Big(f), UF.Standing(f)
  placeBar(f, b, big and BN.BAR.big or BN.BAR.small)
  if not big then return end
  for side, t in pairs(b.tassels) do hangTassel(f, t, b.finials[side]) end
  b.stud:SetShown(standing) b.tip:SetShown(standing or pointed(f))
  if standing then placeCloth(f, b) else placeLyingCloth(f, b) end
  placePlate(f, b)
end

-- Shows a banner's dress or hides it; the plate stays hidden while the HUD look draws the frame bare (Hairline: no
-- plates), where the name stands outlined over the world.
local function show(f, b, on)
  b.trim:SetShown(on)
  if not b.band then return end
  b.band:SetShown(on)
  b.plate:SetShown(on and not T.BareOf(f))
end

-- Dresses a frame for the HUD layout (UF.PlaceParts, before the crown is placed): a standing one, or your frame or
-- your target's dressed lying across (UF.Plated), gets its dress (made the first time) placed for its size and way;
-- any other loses it.
---@param f table a unit frame
function BN.Apply(f)
  local dressed = UF.Standing(f) or UF.Plated(f)
  if dressed and not f.banner then f.banner = build(f) end
  local b = f.banner
  if not b then return end
  show(f, b, dressed)
  if dressed then place(f, b) end
end

-- The plate's shape for the layout (Modules/UnitFrameLayouts.lua layoutShape): all four corners cut half its height
-- deep in whole pixels with the point art, so each end is a point; nil for any other frame.
---@param frame table a painted frame
---@return table|nil
function BN.Shape(frame)
  if not BN.plates[frame] then return nil end
  local px = T.Pixel(frame)
  local depth = math.floor(T.PixelRound(frame, BN.PLATE.height) / px / 2) * px
  return T.UniformCorners(depth, "point")
end

-- The label ------------------------------------------------------------------------------------

-- The band over a big banner while it is dressed (UF.Crown's top: the rows over the frame stand on the plate), else
-- nil. A plain read: only UF.PlaceParts dresses a frame (BN.Apply), so a layout named in a fight changes nothing here
-- until the frames are laid out for it.
---@param f table a unit frame
---@return table|nil
function BN.Band(f)
  local b = f.banner
  if b and b.band and b.band:IsShown() then return b.band end
  return nil
end

-- How far a dressed big banner's band reaches over the frame's top (units, in whole pixels): the crown's rise while
-- the client hides the frame's own top; nil for any other frame.
---@param f table a unit frame
---@return number|nil
function BN.Rise(f)
  if not BN.Band(f) then return nil end
  return T.PixelRound(f, BN.PLATE.lift) + T.PixelRound(f, BN.PLATE.height)
end

-- How far a plate's band reaches over its frame's top, in units: what stands over a frame dressed lying across rises
-- by it (Modules/UnitFrames.lua UF.CrownLift).
---@return number
function BN.PlateRise()
  return BN.PLATE.lift + BN.PLATE.height
end

-- How far right of the band's middle the name's middle stands, so the level before it and the name read as one
-- centred line: half the level's width and its gap (the width as last read while the client hides it).
local function nameShift(f, b)
  if not f.level then return 0 end
  b.levelWidth = ns.PlainNumber(f.level:GetUnboundedStringWidth()) or b.levelWidth or BN.PLATE.levelWidth
  return (b.levelWidth + UF.TEXT_INSET) / 2
end

-- The widest a name grows on a frame's plate: BN.PLATE.nameMax over a banner; lying across, no wider than keeps the
-- plate (the level, its gap and the pads) inside the frame's width.
local function nameMax(f)
  if UF.Standing(f) then return BN.PLATE.nameMax end
  local level = f.level and (f.banner.levelWidth or BN.PLATE.levelWidth) + UF.TEXT_INSET or 0
  return math.max(UF.NAME_MIN, math.min(BN.PLATE.nameMax, f.vgWidth - 2 * BN.PLATE.pad - level))
end

-- Cuts a name wider than its plate's widest (nameMax) to it (the client ends it with an ellipsis); a shorter one, or
-- one whose width the client hides, takes its own width.
local function fitName(f)
  local width, max = ns.PlainNumber(f.name:GetUnboundedStringWidth()), nameMax(f)
  f.name:SetWidth(width and width > max and max or 0)
end

-- Sets a big banner's name on its plate (the layout, and UF.UpdateName for a new name or level, in a fight too: the
-- texts are ours): cut to the plate's widest, centred on the band with the level before it.
---@param f table a unit frame
function BN.FitLabel(f)
  local band = BN.Band(f)
  if not band then return end
  fitName(f)
  f.name:ClearAllPoints()
  f.name:SetPoint("CENTER", band, "CENTER", nameShift(f, f.banner), 0)
end

-- Stands a region beside the plate, `gap` past its `side` end (the plate reaches BN.PLATE.pad past the texts).
local function beside(f, region, side, gap)
  local reach = BN.PLATE.pad + gap
  region:ClearAllPoints()
  if side == "RIGHT" then return region:SetPoint("LEFT", f.name, "RIGHT", reach, 0) end
  region:SetPoint("RIGHT", f.level or f.name, "LEFT", -reach, 0)
end

-- Your in-combat badge on a banner: larger, beside the plate's inner end (toward your character).
local function placeBadge(f)
  UF.SizeCombat(f, BN.BESIDE.badgeSize)
  beside(f, f.combat, OTHER[f.outer], BN.BESIDE.badge)
end

-- The marks on a big banner: the classification diamond over the crossbar's inner finial and the tag mark over its
-- outer one (the cloth's top holds the health percent, and the crossbar lies over the top corners), the in-combat
-- badge beside the plate.
---@param f table a unit frame
function BN.PlaceMarks(f)
  for key, side in pairs({ class = OTHER[f.outer], tag = f.outer }) do
    local mark = f[key]
    if mark then mark:ClearAllPoints() mark:SetPoint("CENTER", f.banner.finials[side]) end
  end
  if f.combat then placeBadge(f) end
end

-- The raid target icon beside a big banner's plate, past its outer end (over the plate stand the target's buffs and
-- your class rows).
---@param f table a unit frame
function BN.PlaceIcon(f)
  beside(f, f.raidIcon, f.outer, BN.BESIDE.icon)
end

-- Lying across ----------------------------------------------------------------------------------

-- Sizes a dressed lying frame's end band to reach BN.CLOTH.endPad past its health text and the room the text keeps
-- from the end (UF.HealthTextRoom), at least BN.CLOTH.endLeast; the text's width as last read while the client hides
-- it (UF.UpdateHealth calls this, in a fight too: the band is ours). Nothing on any other frame.
---@param f table a unit frame
function BN.FitChief(f)
  local b = f.banner
  if not (b and b.chief and BN.Band(f)) or UF.Standing(f) then return end
  b.textWidth = ns.PlainNumber(f.healthText:GetUnboundedStringWidth()) or b.textWidth or 0
  local reach = (f.vgTextRoom or 0) + b.textWidth + BN.CLOTH.endPad
  b.chief:SetWidth(math.max(BN.CLOTH.endLeast, reach))
end

-- Lays a dressed lying frame's label and marks on its dress (UF.PlaceParts, after its parts lie across): the level
-- and name as one centred line on the plate, the marks on the crossbar's finials, the in-combat badge and the raid
-- target icon beside the plate, the end band sized to the health text.
---@param f table a unit frame
function BN.Lay(f)
  BN.FitLabel(f)
  f.name:SetJustifyH("CENTER")
  if f.level then
    f.vgLevelOff = nil
    f.level:ClearAllPoints() f.level:SetPoint("RIGHT", f.name, "LEFT", -UF.TEXT_INSET, 0) f.level:Show()
  end
  BN.PlaceMarks(f)
  BN.PlaceIcon(f)
  BN.FitChief(f)
end
