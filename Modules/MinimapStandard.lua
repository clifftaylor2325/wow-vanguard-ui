-- The minimap's Standard dress (a part of the Minimap module, MM.Standard; Minimap.lua's MM.PlaceFoot puts it on and
-- takes it off). While the info strip is joined on under the square map, the two hang like the Standards banners: the
-- zone name on a plate pointed at both ends that straddles the map's top edge, a diamond in each point (the name
-- shrinks to fit it, no smaller than the small text); a brass line
-- inside the map's border and the strip's; a brass rod across the seam with a knob and a diamond finial past each
-- side and a tassel hanging from each; and the strip as the cloth, a shade under the rod and a pointed hem under its
-- foot (a shallow V whose edge and brass line carry on the strip's own side by side, and a stud over the point).
-- High contrast drops the dress.

local ADDON, ns = ...
local T = ns.Theme
local MM = ns.GetModule("Minimap")

local MS = {}
MM.Standard = MS

-- The zone plate: its height, how far it reaches past the zone name's ends (its point, 8 deep, and a little more),
-- how far it rises over the map's top edge and its point diamonds' size and inset from each point, in units.
MS.PLATE = { height = 16, pad = 9, rise = 6, tip = 5, tipIn = 4 }
-- The rod across the seam: its height, how far it runs past each side, its knobs' and finials' sizes and their
-- centres' distance past the side (the finial, a spear point wider than tall, keeps its far point inside the map's
-- 12 units to the screen's edge), the gleam on each knob and the shade under the rod on the cloth.
MS.ROD = { height = 5, overhang = 3, knob = 7, knobAt = 4, finialWidth = 6, finialHeight = 4, finialAt = 8.5, gleam = 2, shade = 2 }
-- The tassels: the cord's distance past the side and its length under the rod, the knot on its end, and the weight's
-- width and height.
MS.TASSEL = { at = 4, cord = 16, knot = 3, width = 6, height = 10 }
-- The hem under the strip: about how deep its point hangs, and the stud's size and its centre's height over the point.
MS.HEM = { depth = 16, stud = 7, studUp = 8 }
-- The hem's outline art by how many bands tall it is (its band, along the slants, is the top one): laid that many
-- pixels tall, its band is one pixel, as the strip's own lines.
MS.HEM_LINES = {
  [16] = T.Texture("HemLine16"), [24] = T.Texture("HemLine24"), [32] = T.Texture("HemLine32"), [48] = T.Texture("HemLine48"),
}
-- How many frame levels the rod and the hem stand over the strip (over its texts' frame, under the buttons on it),
-- and the outline's width round a knob, finial, weight or stud, in pixels.
MS.LEVEL, MS.OUTLINE = 3, 1

-- A solid texture on a layer in a token's colour.
local function solid(parent, layer, token)
  local t = T.Snap(parent:CreateTexture(nil, layer))
  t:SetTexture(T.WHITE)
  return T.Tint(t, token)
end

-- A shape (a texture's path, T.Texture) in a token's colour over a larger one in the edge colour that outlines it.
local function outlined(parent, texture, token)
  local d, back = parent:CreateTexture(nil, "OVERLAY"), parent:CreateTexture(nil, "ARTWORK")
  d:SetTexture(texture)
  back:SetTexture(texture)
  T.Tint(d, token) T.Tint(back, "edge")
  back:SetPoint("CENTER", d)
  d.back = back
  return d
end

-- Sizes an outlined shape width x height units in whole pixels, its outline MS.OUTLINE pixels past it all round.
local function sizeShape(f, d, width, height)
  local past = 2 * MS.OUTLINE * T.Pixel(f)
  local w, h = T.PixelRound(f, width), T.PixelRound(f, height or width)
  d:SetSize(w, h)
  d.back:SetSize(w + past, h + past)
end

-- A piece of the hem's art (a texture's path: HemFill or HemLine) on its frame's background layer at a sublevel (the
-- higher over the lower), in a token's colour.
local function hemArt(parent, texture, sublevel, token)
  local t = parent:CreateTexture(nil, "BACKGROUND", nil, sublevel)
  t:SetTexture(texture)
  return T.Tint(t, token)
end

-- The plate's shape: all four corners cut half its height deep with the point art, so each end is a point.
---@param frame table the plate
---@return table
function MS.PlateShape(frame)
  local px = T.Pixel(frame)
  local depth = math.floor(T.PixelRound(frame, MS.PLATE.height) / px / 2) * px
  return T.UniformCorners(depth, "point")
end

-- The card's frame over the map, per side: the corner points its lines run between and which way "inside" is.
MS.CARD_SIDES = { LEFT = { "TOPLEFT", "BOTTOMLEFT", 1, 0 }, RIGHT = { "TOPRIGHT", "BOTTOMRIGHT", -1, 0 }, TOP = { "TOPLEFT", "TOPRIGHT", 0, -1 } }

-- The card's frame, made once on a frame over the map (on the overlay's level, under the plate: the map covers the
-- holder's own border): an edge-coloured line on the map's sides and top and the brass line a pixel inside it, as the
-- strip's run on below.
local function addCard()
  MS.card = CreateFrame("Frame", nil, MM.overlay)
  MS.card:SetAllPoints(MM.holder)
  MS.card:SetFrameLevel(MM.overlay:GetFrameLevel())
  MS.cardLines = {}
  for side in pairs(MS.CARD_SIDES) do
    MS.cardLines[side] = { solid(MS.card, "OVERLAY", "edge"), solid(MS.card, "OVERLAY", "accentDim") }
  end
end

-- Lays one side of the card's frame: its edge on the map's edge, its brass line a pixel inside, each a pixel wide
-- (the top's brass line between the sides' brass lines).
local function placeCardSide(side, px)
  local m = MS.CARD_SIDES[side]
  for i, t in ipairs(MS.cardLines[side]) do
    local k = (i - 1) * px
    local along = m[4] ~= 0 and k or 0
    t:ClearAllPoints()
    t:SetPoint(m[1], MS.card, m[1], m[3] * k + along, m[4] * k)
    t:SetPoint(m[2], MS.card, m[2], m[3] * k - along, m[4] * k)
    if m[4] ~= 0 then t:SetHeight(px) else t:SetWidth(px) end
  end
end

-- The zone plate, made once: a HUD plate with the brass line inside its border and a diamond in each point, on the
-- overlay under the zone name (MM.zoneLift) and over the top band.
local function addPlate()
  local plate = T.HudPanel(CreateFrame("Frame", nil, MM.overlay), { role = "plate", hair = "accentDim" })
  plate:SetFrameLevel(MM.overlay:GetFrameLevel() + 1)
  T.SetShape(plate, MS.PlateShape)
  MS.plate = plate
  MS.plateTips = { LEFT = outlined(plate, T.Texture("Diamond"), "accent"), RIGHT = outlined(plate, T.Texture("Diamond"), "accent") }
end

-- A knob for one end of the rod: a brass ball, outlined, with a gleam (a small light dot) over it.
local function addKnob(trim)
  local knob = outlined(trim, T.Texture("Dot"), "accent")
  knob.gleam = T.Tint(trim:CreateTexture(nil, "OVERLAY", nil, 2), "accentText")
  knob.gleam:SetTexture(T.Texture("Dot"))
  return knob
end

-- The rod's parts: its edge, the brass bar, its light top row and dark bottom row, the shade under it, and a knob and
-- a finial for each end.
local function addRod(trim)
  MS.barEdge, MS.bar = solid(trim, "BACKGROUND", "edge"), solid(trim, "BORDER", "accent")
  MS.barLight, MS.barDark = solid(trim, "ARTWORK", "accentText"), solid(trim, "ARTWORK", "accentDim")
  MS.shade = solid(trim, "BACKGROUND", "accentDim")
  MS.knobs = { LEFT = addKnob(trim), RIGHT = addKnob(trim) }
  MS.finials = { LEFT = outlined(trim, T.Texture("Diamond"), "accent"), RIGHT = outlined(trim, T.Texture("Diamond"), "accent") }
end

-- A tassel: its cord, the knot on its end and its weight.
local function addTassel(trim)
  local cord, knot = solid(trim, "BORDER", "accentDim"), outlined(trim, T.Texture("Dot"), "accent")
  return { cord = cord, knot = knot, weight = outlined(trim, T.Texture("Tassel"), "accent") }
end

-- The hem, on a frame of its own over the trim (the strip shows it while the hem has room, MS.ShowHem): its fill, its
-- edge and brass line over the fill, and the stud.
local function addHem(trim)
  MS.hem = CreateFrame("Frame", nil, trim)
  MS.hem:SetAllPoints(trim)
  MS.hemFill = hemArt(MS.hem, T.Texture("HemFill"), 1, "panel")
  MS.hemEdge, MS.hemLine = hemArt(MS.hem, MS.HEM_LINES[16], 2, "edge"), hemArt(MS.hem, MS.HEM_LINES[16], 3, "accentDim")
  MS.stud = outlined(MS.hem, T.Texture("Diamond"), "accent")
  ns.GetModule("InfoStrip").onHem = MS.ShowHem
end

-- The trim on the strip, made once: the rod, a tassel (a cord and its weight) per side, and the hem (its fill, its
-- outline, its brass line and the stud).
local function addTrim(strip)
  local trim = CreateFrame("Frame", nil, strip)
  trim:SetAllPoints(strip)
  trim:SetFrameLevel(strip:GetFrameLevel() + MS.LEVEL)
  MS.trim = trim
  addRod(trim)
  MS.tassels = { LEFT = addTassel(trim), RIGHT = addTassel(trim) }
  addHem(trim)
end

-- Sizes the plate's point diamonds and sets each MS.PLATE.tipIn inside its point.
local function placeTips(plate)
  local inset = MS.PLATE.tipIn
  for side, tip in pairs(MS.plateTips) do
    sizeShape(plate, tip, MS.PLATE.tip)
    tip:ClearAllPoints()
    tip:SetPoint("CENTER", plate, side, side == "LEFT" and inset or -inset, 0)
  end
end

-- The room the zone name has on the plate: the zone button's width (clear of the top corners' slots) less the pads.
---@return number
function MS.NameRoom()
  return MM.ZoneWidth(MM.size) - 2 * MS.PLATE.pad
end

-- Fits the zone name to its room on the plate: shrunk while it is wider, down to the small text's size (the zone's
-- bold 13 to 10, the smallest text Vanguard writes), past which the client cuts it short. Returns its shown width.
local function fitName(room)
  local natural, floor = T.FullWidth(MM.zone), T.ROLES.small.size / T.ROLES.zone.size
  local scale = natural > room and math.max(floor, room / natural) or 1
  MM.zone:SetTextScale(scale)
  MM.zone:SetWidth(room)
  return math.min(natural * scale, room)
end

-- Fits the zone name and spans the plate over its ends, MS.PLATE.pad past each (no wider than the zone button),
-- centred on the map and risen MS.PLATE.rise over its top edge. Again after every zone change (MM.UpdateZone), while
-- the dress is on.
function MS.FitPlate()
  if not (MS.plate and MS.plate:IsShown()) then return end
  local p = MS.PLATE
  MS.plate:ClearAllPoints()
  MS.plate:SetPoint("TOP", MM.holder, "TOP", 0, T.PixelRound(MS.plate, p.rise))
  MS.plate:SetSize(T.PixelRound(MS.plate, fitName(MS.NameRoom()) + 2 * p.pad), T.PixelRound(MS.plate, p.height))
  placeTips(MS.plate)
end

-- Sets the zone name on the plate, raising its frame's top and widening the zone button's clicks over the plate's
-- rise (on), or gives all three back to the top band, the name at its full size and the band's width (off).
local function liftZone(on)
  local rise = on and T.PixelRound(MM.zoneButton, MS.PLATE.rise) or 0
  MM.zoneLift:SetPoint("TOPLEFT", MM.overlay, "TOPLEFT", 0, rise)
  MM.zone:ClearAllPoints()
  MM.zone:SetPoint("CENTER", on and MS.plate or MM.zoneButton, "CENTER")
  MM.zoneButton:SetHitRectInsets(0, 0, -rise, 0)
  if on then return end
  MM.zone:SetTextScale(1)
  MM.zone:SetWidth(MM.ZoneWidth(MM.size))
end

-- Pins a texture between two points of other regions (the rod's parts span the strip, each end on its own anchor).
local function span(t, left, leftTo, leftPoint, right, rightTo, rightPoint, x, y)
  t:ClearAllPoints()
  t:SetPoint(left, leftTo, leftPoint, x, y)
  t:SetPoint(right, rightTo, rightPoint, -x, -y)
end

-- Lays the rod across the seam (the strip's top edge, centred on it), MS.ROD.overhang past each side: its edge, and
-- the bar a pixel inside it.
local function placeRod(strip)
  local px, rod = T.Pixel(strip), MS.ROD
  local over = T.PixelRound(strip, rod.overhang)
  span(MS.barEdge, "LEFT", strip, "TOPLEFT", "RIGHT", strip, "TOPRIGHT", -over, 0)
  MS.barEdge:SetHeight(T.PixelRound(strip, rod.height) + 2 * px)
  span(MS.bar, "TOPLEFT", MS.barEdge, "TOPLEFT", "BOTTOMRIGHT", MS.barEdge, "BOTTOMRIGHT", px, -px)
end

-- The rod's light and shade: the light on the bar's top row and the dark on its bottom row, so it reads round, and
-- the shade on the cloth just under the rod, two pixels inside the strip's sides.
local function lightRod(strip)
  local px, over = T.Pixel(strip), T.PixelRound(strip, MS.ROD.overhang)
  span(MS.barLight, "TOPLEFT", MS.bar, "TOPLEFT", "TOPRIGHT", MS.bar, "TOPRIGHT", 0, 0)
  span(MS.barDark, "BOTTOMLEFT", MS.bar, "BOTTOMLEFT", "BOTTOMRIGHT", MS.bar, "BOTTOMRIGHT", 0, 0)
  MS.barLight:SetHeight(px) MS.barDark:SetHeight(px)
  span(MS.shade, "TOPLEFT", MS.barEdge, "BOTTOMLEFT", "TOPRIGHT", MS.barEdge, "BOTTOMRIGHT", over + 2 * px, 0)
  MS.shade:SetHeight(T.PixelRound(strip, MS.ROD.shade))
  MS.shade:SetAlpha(0.6)
end

-- Sizes a knob's gleam and sets it up and to the left of the knob's middle, where the light falls.
local function placeGleam(strip, knob)
  local size, off = T.PixelRound(strip, MS.ROD.gleam), T.Pixel(strip)
  knob.gleam:SetSize(size, size)
  knob.gleam:ClearAllPoints()
  knob.gleam:SetPoint("CENTER", knob, "CENTER", -off, off)
end

-- Sizes the rod's knob and finial at one end and sets them past that side of the strip, on the rod's middle.
local function placeEnd(strip, side)
  local rod, sign = MS.ROD, side == "LEFT" and -1 or 1
  local knob, finial = MS.knobs[side], MS.finials[side]
  sizeShape(strip, knob, rod.knob)
  sizeShape(strip, finial, rod.finialWidth, rod.finialHeight)
  knob:ClearAllPoints()
  knob:SetPoint("CENTER", strip, "TOP" .. side, sign * T.PixelRound(strip, rod.knobAt), 0)
  placeGleam(strip, knob)
  finial:ClearAllPoints()
  finial:SetPoint("CENTER", strip, "TOP" .. side, sign * T.PixelRound(strip, rod.finialAt), 0)
end

-- Hangs one side's tassel MS.TASSEL.at past that side: its cord a pixel wide down from the rod's foot, a knot on its
-- end and the weight (a bell) hanging from the knot.
local function hangTassel(strip, side, t)
  local m, px = MS.TASSEL, T.Pixel(strip)
  local x = (side == "LEFT" and -1 or 1) * T.PixelRound(strip, m.at)
  t.cord:ClearAllPoints()
  t.cord:SetPoint("TOP", strip, "TOP" .. side, x, -(T.PixelRound(strip, MS.ROD.height) / 2 + px))
  t.cord:SetSize(px, T.PixelRound(strip, m.cord))
  sizeShape(strip, t.knot, m.knot)
  t.knot:ClearAllPoints() t.knot:SetPoint("CENTER", t.cord, "BOTTOM")
  sizeShape(strip, t.weight, m.width, m.height)
  t.weight:ClearAllPoints() t.weight:SetPoint("TOP", t.knot, "CENTER")
end

-- Hangs both tassels.
local function hangTassels(strip)
  for side, t in pairs(MS.tassels) do hangTassel(strip, side, t) end
end

-- Lays a piece of the hem's art across the strip's width less `inset` each side: its top `top` over the strip's foot,
-- `height` tall.
local function placeHemArt(strip, t, inset, top, height)
  t:ClearAllPoints()
  t:SetPoint("TOPLEFT", strip, "BOTTOMLEFT", inset, top) t:SetPoint("TOPRIGHT", strip, "BOTTOMRIGHT", -inset, top)
  t:SetHeight(height)
end

-- The hem's outline art for the screen's pixel (the one whose bands, less the one it is laid higher, come nearest
-- MS.HEM.depth), and how deep the hem then hangs: that many pixels less one.
---@return string texture
---@return number depth
function MS.HemLine(px)
  local best
  for bands in pairs(MS.HEM_LINES) do
    if not best or math.abs((bands - 1) * px - MS.HEM.depth) < math.abs((best - 1) * px - MS.HEM.depth) then best = bands end
  end
  return MS.HEM_LINES[best], (best - 1) * px
end

-- Hangs the hem under the strip's open foot: its fill (in the panel's colour) from the foot to the point; its edge, a
-- band along the slants from the strip's outer corners to the point; and its brass line, the same band just inside
-- the edge, from the strip's brass line a pixel in from its sides. Edge and line keep to their depth all along, side
-- by side, a pixel each as the strip's own run down its sides; and the stud over the point.
local function placeHem(strip)
  local band = T.Pixel(strip)
  local art, depth = MS.HemLine(band)
  MS.hemEdge:SetTexture(art) MS.hemLine:SetTexture(art)
  MS.hemFill:SetVertexColor(T.PanelColor())
  placeHemArt(strip, MS.hemFill, 0, 0, depth)
  placeHemArt(strip, MS.hemEdge, 0, band, depth + band)
  placeHemArt(strip, MS.hemLine, band, 2 * band, depth + band)
  sizeShape(strip, MS.stud, MS.HEM.stud)
  MS.stud:ClearAllPoints() MS.stud:SetPoint("CENTER", strip, "BOTTOM", 0, T.PixelRound(strip, MS.HEM.studUp) - depth)
end

-- The brass line inside the strip's border (a token, or nil to give it back to the HUD look's); the map's is the
-- card's frame (MS.card).
function MS.Rim(token)
  local strip = ns.MoverFrame("infostrip")
  if strip then T.SetHairline(strip, token) end
end

-- Whether the theme draws the dress: everything but High contrast (a flat variant drops decoration first).
function MS.Allowed()
  return not (T.Variant() or T.NO_VARIANT).flat
end

-- Shows the hem while it has room under the strip (InfoStrip.lua IS.FitHem), or hides it.
---@param fits boolean
function MS.ShowHem(fits)
  MS.hem:SetShown(fits)
end

-- Places every part for the scale now: the plate and the zone name on it, the rod and its ends, the tassels and the hem.
local function place(strip)
  liftZone(true) MS.FitPlate()
  for side in pairs(MS.CARD_SIDES) do placeCardSide(side, T.Pixel(strip)) end
  placeRod(strip) lightRod(strip) placeEnd(strip, "LEFT") placeEnd(strip, "RIGHT")
  hangTassels(strip) placeHem(strip)
end

-- Puts the dress on (the strip joined on under the map) or takes it off, making its parts the first time it goes on;
-- placed again for the scale now each time (MM.PlaceFoot runs after a scale change and a theme change).
---@param on boolean
function MS.Apply(on)
  local info, strip = ns.GetModule("InfoStrip"), ns.MoverFrame("infostrip")
  if on and not MS.trim then addCard() addPlate() addTrim(strip) end
  if info then info.SetHem(on) end
  MS.Rim(on and "accentDim" or nil)
  if not MS.trim then return end
  MS.trim:SetShown(on) MS.plate:SetShown(on) MS.card:SetShown(on)
  if on then return place(strip) end
  liftZone(false)
end
