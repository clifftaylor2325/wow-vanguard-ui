-- The minimap's Standard dress (a part of the Minimap module, MM.Standard; Minimap.lua's MM.PlaceFoot puts it on and
-- takes it off). While the info strip is joined on under the square map, the two hang like the Standards banners: the
-- zone name on a plate pointed at both ends, a brass line inside the plate's, the map's and the strip's borders, a brass crossbar across the seam with a
-- diamond finial past each side and a tassel hanging from each, and the strip as the cloth, its hem's corners cut to
-- points (InfoStrip.lua IS.SetHem) with a brass line over them, a stud in its middle and a diamond on the hem's foot.
-- The parts and their measures are the banners' own (Modules/UnitFrameBanners.lua). High contrast drops the dress.

local ADDON, ns = ...
local T = ns.Theme
local MM = ns.GetModule("Minimap")
local BN = ns.GetModule("UnitFrames").Banner

local MS = {}
MM.Standard = MS

-- The zone plate's height and how far it reaches past the zone name's ends, in units, and how many frame levels the
-- crossbar and the hem's parts stand over the strip (over its texts' frame, under the buttons on it).
MS.PLATE = { height = 16, pad = 10 }
MS.LEVEL = 3

-- The plate's shape: all four corners cut half its height deep with the point art, so each end is a point.
---@param frame table the plate
---@return table
function MS.PlateShape(frame)
  local px = T.Pixel(frame)
  local depth = math.floor(T.PixelRound(frame, MS.PLATE.height) / px / 2) * px
  return T.UniformCorners(depth, "point")
end

-- The zone plate, made once: a HUD plate with the brass line inside its border, on the overlay under the zone name
-- (MM.zoneLift) and over the top band.
local function addPlate()
  local plate = T.HudPanel(CreateFrame("Frame", nil, MM.overlay), { role = "plate", hair = "accentDim" })
  plate:SetFrameLevel(MM.overlay:GetFrameLevel() + 1)
  T.SetShape(plate, MS.PlateShape)
  MS.plate = plate
end

-- The trim on the strip, made once: the crossbar (its edge, the brass bar and a finial for each end), a tassel per
-- finial, and the hem's line, stud and foot diamond.
local function addTrim(strip)
  local trim = CreateFrame("Frame", nil, strip)
  trim:SetAllPoints(strip)
  trim:SetFrameLevel(strip:GetFrameLevel() + MS.LEVEL)
  MS.trim, MS.barEdge, MS.bar = trim, BN.Solid(trim, "BACKGROUND", "edge"), BN.Solid(trim, "BORDER", "accent")
  MS.finials = { LEFT = BN.Diamond(trim, "accent"), RIGHT = BN.Diamond(trim, "accent") }
  MS.tassels = { LEFT = { cord = BN.Solid(trim, "BORDER", "accentDim"), weight = BN.Diamond(trim, "accent") } }
  MS.tassels.RIGHT = { cord = BN.Solid(trim, "BORDER", "accentDim"), weight = BN.Diamond(trim, "accent") }
  MS.hemLine, MS.stud, MS.tip = BN.Solid(trim, "BORDER", "accentDim"), BN.Diamond(trim, "accent"), BN.Diamond(trim, "accent")
end

-- Spans the plate over the zone name's ends, MS.PLATE.pad past each, kept to the name's room (MM.ZoneWidth), centred
-- on the top band. Again after every zone change (MM.UpdateZone).
function MS.FitPlate()
  if not MS.plate then return end
  local shown = ns.PlainNumber(MM.zone:GetStringWidth()) or 0
  local width = math.min(shown, MM.ZoneWidth(MM.size)) + 2 * MS.PLATE.pad
  MS.plate:ClearAllPoints()
  MS.plate:SetPoint("CENTER", MM.top, "CENTER")
  MS.plate:SetSize(T.PixelRound(MS.plate, width), T.PixelRound(MS.plate, MS.PLATE.height))
end

-- Lays the crossbar across the seam (the strip's top edge, centred on it), the banners' overhang past each side, the
-- bar a pixel inside its edge and a finial centred on each end.
local function placeBar(strip)
  local px, m = T.Pixel(strip), BN.BAR.big
  local over = T.PixelRound(strip, m.overhang)
  MS.barEdge:ClearAllPoints()
  MS.barEdge:SetPoint("LEFT", strip, "TOPLEFT", -over, 0)
  MS.barEdge:SetPoint("RIGHT", strip, "TOPRIGHT", over, 0)
  MS.barEdge:SetHeight(T.PixelRound(strip, BN.BAR.height) + 2 * px)
  MS.bar:ClearAllPoints()
  MS.bar:SetPoint("TOPLEFT", MS.barEdge, "TOPLEFT", px, -px)
  MS.bar:SetPoint("BOTTOMRIGHT", MS.barEdge, "BOTTOMRIGHT", -px, px)
end

-- Sizes the finials on the bar's ends and hangs a tassel from each: its cord a pixel wide down from the finial's
-- middle, its weight centred on the cord's foot.
local function hangTassels(strip)
  for side, finial in pairs(MS.finials) do
    BN.SizeDiamond(strip, finial, BN.BAR.big.finial)
    finial:ClearAllPoints() finial:SetPoint("CENTER", MS.barEdge, side)
    local t = MS.tassels[side]
    t.cord:ClearAllPoints() t.cord:SetPoint("TOP", finial, "CENTER")
    t.cord:SetSize(T.Pixel(strip), T.PixelRound(strip, BN.TASSEL.cord))
    BN.SizeDiamond(strip, t.weight, BN.TASSEL.weight)
    t.weight:ClearAllPoints() t.weight:SetPoint("CENTER", t.cord, "BOTTOM")
  end
end

-- Lays the hem's parts: the line a pixel inside the sides at the cut corners' shoulders, the stud in its middle, and
-- the diamond centred on the hem's foot.
local function placeHem(strip, info)
  local px = T.Pixel(strip)
  MS.hemLine:ClearAllPoints()
  MS.hemLine:SetPoint("BOTTOMLEFT", strip, "BOTTOMLEFT", px, T.PixelRound(strip, info.HEM.depth))
  MS.hemLine:SetPoint("BOTTOMRIGHT", strip, "BOTTOMRIGHT", -px, T.PixelRound(strip, info.HEM.depth))
  MS.hemLine:SetHeight(px)
  BN.SizeDiamond(strip, MS.stud, BN.CLOTH.stud)
  MS.stud:ClearAllPoints() MS.stud:SetPoint("CENTER", MS.hemLine)
  BN.SizeDiamond(strip, MS.tip, BN.TASSEL.weight)
  MS.tip:ClearAllPoints() MS.tip:SetPoint("CENTER", strip, "BOTTOM")
end

-- The brass line inside the map's border and the strip's (a token, or nil to give them back to the HUD look's).
function MS.Rim(token)
  T.SetHairline(MM.holder, token)
  local strip = ns.MoverFrame("infostrip")
  if strip then T.SetHairline(strip, token) end
end

-- Whether the theme draws the dress: everything but High contrast (a flat variant drops decoration first).
function MS.Allowed()
  return not (T.Variant() or T.NO_VARIANT).flat
end

-- Puts the dress on (the strip joined on under the map) or takes it off, making its parts the first time it goes on;
-- placed again for the scale now each time (MM.PlaceFoot runs after a scale change).
---@param on boolean
function MS.Apply(on)
  local info, strip = ns.GetModule("InfoStrip"), ns.MoverFrame("infostrip")
  if on and not MS.trim then addPlate() addTrim(strip) end
  if info then info.SetHem(on) end
  MS.Rim(on and "accentDim" or nil)
  if not MS.trim then return end
  MS.trim:SetShown(on) MS.plate:SetShown(on)
  if not on then return end
  placeBar(strip) hangTassels(strip) placeHem(strip, info)
  MS.FitPlate()
end
