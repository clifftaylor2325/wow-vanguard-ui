-- The HUD look (Settings > HUD > HUD look): the shape of the unit frames and of the HUD's tools. "Plain" keeps the
-- flat frames as they were before 0.9.5 (the shield-corner switch cuts the unit frames' corners). "Shield", the
-- default, turns every unit frame into a shield pointing away from your character, its two outer corners cut to a
-- point at mid-height, and gives the shield-corner cuts to the tools (the cast bars, the bar plinth) instead.
-- "Hairline" takes the unit frames' plates away (no fill, no border) and closes each with a brass line under it;
-- "Rimmed" rounds every frame and tool four pixels and draws a two-line rim, the border outside and brass inside.
-- "Tabs" squares every frame and tool and lifts each unit frame's name onto a tab over its outer corner, the body
-- holding the bars alone. The raid tiles (role "raid") take the look's corners only: Shield cuts their two left
-- corners, Rimmed rounds them, the others keep them square; no plate is bared, no hairline or tab is added. A look
-- is a table: corners (a shape by a painted frame's role, T.HudPanel opts.role: the frame and its painted entry give
-- a corner geometry, Core/Theme.lua, false for square corners, or nil for the plain corners), bare (the roles drawn
-- without a plate), hair (a hairline token by role), hairSides (the hairline's sides, when not all four), open (by
-- role, the edges a frame leaves undrawn: a tab's bottom, where it joins its frame), tab (the roles that wear a name
-- tab), outlined (the frames' texts take the outlined roles) and backing (the bar backing's Auto comes on).

local ADDON, ns = ...

local T = ns.Theme
local L = ns.L

-- The looks a player can pick, in the order the control cycles them, and their names.
T.HUD_LOOKS = { "plain", "shield", "hairline", "rimmed", "tabs" }
T.HUD_LOOK_LABELS = { plain = L["Plain"], shield = L["Shield"], hairline = L["Hairline"], rimmed = L["Rimmed"], tabs = L["Tabs"] }

-- The looks as a cycle row's choices, in order: { key, name } each.
---@return table
function T.HudLookChoices()
  local choices = {}
  for i, look in ipairs(T.HUD_LOOKS) do choices[i] = { look, T.HUD_LOOK_LABELS[look] } end
  return choices
end

-- The depths, in screen pixels, a shield point's line is baked at (Media/Textures/PointLine<depth>, from
-- scripts/lib/media-sources.mjs POINT_DEPTHS, the same list): a frame's point takes the nearest.
T.POINT_DEPTHS = { 12, 14, 16, 18, 20, 22, 24, 30, 36 }
-- A baked line's canvas is the smallest power of two no smaller than its depth, from 16.
local SMALLEST_CANVAS = 16

-- The baked depth nearest `depth` pixels.
local function nearestDepth(depth)
  local best = T.POINT_DEPTHS[1]
  for _, d in ipairs(T.POINT_DEPTHS) do
    if math.abs(d - depth) < math.abs(best - depth) then best = d end
  end
  return best
end

-- The canvas size a depth was baked on.
local function canvasOf(depth)
  local size = SMALLEST_CANVAS
  while size < depth do size = size * 2 end
  return size
end

-- A shield point's line for a corner `depth` pixels deep: the texture baked nearest that depth, and the tex coords
-- cropping its canvas to the depth and flipping it to `point` (T.CORNER_FLIPS).
---@param depth number the corner's depth in screen pixels
---@param point string "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT" or "BOTTOMRIGHT"
---@return string name the texture's name under Media/Textures
---@return table texcoords left, right, top, bottom
function T.PointLine(depth, point)
  local baked = nearestDepth(depth)
  local crop, tc = baked / canvasOf(baked), {}
  for i, v in ipairs(T.CORNER_FLIPS[point]) do tc[i] = v * crop end
  return "PointLine" .. baked, tc
end

-- The two corners on each outer side of a shield: the ones its point is cut from.
local OUTER = { LEFT = { "TOPLEFT", "BOTTOMLEFT" }, RIGHT = { "TOPRIGHT", "BOTTOMRIGHT" } }
T.SHIELD_OUTER = OUTER

-- Half a frame's height in whole pixels: a shield point's depth. While the client hides the frame's size (a fight
-- with secret geometry), the depth it was last painted at.
local function pointDepth(frame, entry)
  local px, h = T.Pixel(frame), ns.PlainNumber(frame:GetHeight())
  if h then return math.floor(h / px / 2) * px end
  return entry.geo and entry.geo.max or 0
end

-- A unit frame's shield point: its two outer corners (opts.outer, "LEFT" unless the frame says "RIGHT") each cut
-- half the frame's height in whole pixels, meeting at mid-height; the inner corners square. Both bars' masks reach
-- the outer corners (a bar's masks past its own rows mask nothing). Nil (square) while the frame has no height.
local function pointGeometry(frame, entry)
  local depth = pointDepth(frame, entry)
  if depth <= 0 then return nil end
  local outer = OUTER[entry.opts.outer] or OUTER.LEFT
  local geo = { r = { TOPLEFT = 0, TOPRIGHT = 0, BOTTOMLEFT = 0, BOTTOMRIGHT = 0 }, art = {}, sides = { TOP = outer, BOTTOM = outer } }
  for _, point in ipairs(outer) do geo.r[point], geo.art[point] = depth, "point" end
  return geo
end

-- A cut no deeper than half the frame's height in whole pixels, so a short frame's top and bottom cuts meet at a point
-- and never cross. The full cut stays while the frame has no height yet; while the client hides the height (a fight) the
-- cut it was last painted with stays.
local function fitCut(frame, entry, cut)
  local px, h = T.Pixel(frame), ns.PlainNumber(frame:GetHeight())
  if not h then return entry.geo and entry.geo.max or cut end
  if h <= 0 then return cut end
  return math.min(cut, math.floor(h / px / 2) * px)
end

-- A tool's cuts under the Shield look: the shield-corner cuts (T.CORNER_CUT) on all four corners (never crossing on a
-- short frame) while the switch is on, else nil (plain corners). A gauge (opts.gauge: a cast bar, whose fill moves and
-- runs square past an angled end) keeps its plain corners.
local function cutGeometry(frame, entry)
  if not T.Settings().shield or entry.opts.gauge then return nil end
  return T.UniformCorners(fitCut(frame, entry, T.CORNER_CUT * T.Pixel(frame)), "cut")
end

-- Square corners whatever the corner settings say (false: a shape, not the plain corners' nil).
local function squareGeometry()
  return false
end

-- The Rimmed look's corner radius, in screen pixels.
local RIM_RADIUS = 4

-- The Rimmed look's corners: four pixels round on every frame and tool.
local function roundGeometry(frame)
  return T.UniformCorners(RIM_RADIUS * T.Pixel(frame), "rounded")
end

-- The most a raid tile's cut takes at its bottom-left corner, in the tile's units: the room its zones leave under the
-- first debuff icon, whose corner is 2 in (RF.Zones z.debuffs x) and 1 + RF.POWER + 1 up, so the cut line (x + y = cut)
-- never crosses the icon, and the role mark, whose corner is 9 away, is clear too. The cut is 8 screen pixels
-- (T.CORNER_CUT) wherever that is less, which is a larger share of a tile drawn at a smaller scale.
T.RAID_CUT_ROOM = 7

-- A raid tile's cut under the Shield look (Modules/RaidFrames.lua: T.HudPanel role "raid"): its two left corners cut
-- T.CORNER_CUT deep (never crossing on a short tile), the right ones square, so the whole grid points one way and the
-- name keeps its room; the tile's bars are masked at those two corners (RF.ShapeBars).
local function raidCutGeometry(frame, entry)
  local px = T.Pixel(frame)
  local cut = fitCut(frame, entry, math.min(T.CORNER_CUT * px, math.floor(T.RAID_CUT_ROOM / px) * px))
  local geo = { r = { TOPLEFT = cut, BOTTOMLEFT = cut, TOPRIGHT = 0, BOTTOMRIGHT = 0 }, art = { TOPLEFT = "cut", BOTTOMLEFT = "cut" } }
  geo.sides = { TOP = OUTER.LEFT, BOTTOM = OUTER.LEFT }
  return T.FinishCorners(geo)
end

-- The looks. Plain shapes nothing: every frame keeps its corner look. Shield points the unit frames and cuts the
-- tools. Hairline bares the unit frames and runs its brass line along their bottom edge only. Rimmed rounds units and
-- tools alike and gives each the brass line inside its border. Tabs squares units, tools and the tabs, each unit
-- frame wearing a name tab whose bottom edge is left open where it joins the frame.
local LOOKS = {
  plain = { corners = {} },
  shield = { corners = { unit = pointGeometry, tool = cutGeometry, raid = raidCutGeometry }, backing = true },
  hairline = {
    corners = { unit = squareGeometry, raid = squareGeometry }, bare = { unit = true }, hair = { unit = "accentDim" },
    hairSides = { bottom = true }, outlined = true,
  },
  rimmed = {
    corners = { unit = roundGeometry, tool = roundGeometry, raid = roundGeometry }, hair = { unit = "accentDim", tool = "accentDim" },
    outlined = true, backing = true,
  },
  tabs = {
    corners = { unit = squareGeometry, tool = squareGeometry, tab = squareGeometry, raid = squareGeometry }, tab = { unit = true },
    open = { tab = { bottom = true } },
  },
}

-- The HUD look in force ("plain" for a saved name no release knows).
---@return string
function T.HudLook()
  local look = T.Settings().hudLook
  if LOOKS[look] then return look end
  return "plain"
end

-- Gives the HUD layout its say on a painted frame's shape (Modules/UnitFrameLayouts.lua: a banner's hem): fn(frame,
-- entry) answers a geometry or false for the frames it shapes, nil for the rest. T.HudCorners asks it first.
---@param fn function|nil
function T.SetLayoutShape(fn)
  T.layoutShape = fn
end

-- The corner geometry the HUD look gives a painted frame with a role: the HUD layout's shape for it where it has one
-- (T.SetLayoutShape), else a geometry, false for square corners whatever the corner settings say, or nil for its
-- plain corners (Core/Theme.lua corner.geometry asks before it reads the corner settings).
---@param frame table a painted frame
---@param entry table its painted entry (opts.role, opts.outer)
---@return table|boolean|nil
function T.HudCorners(frame, entry)
  local layout = T.layoutShape and T.layoutShape(frame, entry)
  if layout ~= nil then return layout end
  local shape = LOOKS[T.HudLook()].corners[entry.opts.role]
  if not shape then return nil end
  return shape(frame, entry)
end

-- Whether the HUD look draws a painted frame with a role without its plate (no fill, no border): Hairline's unit
-- frames, unless the High contrast variant (flat) is on, which keeps every plate.
---@param entry table a painted entry (opts.role)
---@return boolean
function T.HudBare(entry)
  if (T.Variant() or T.NO_VARIANT).flat then return false end
  local bare = LOOKS[T.HudLook()].bare
  return bare ~= nil and bare[entry.opts.role] == true
end

-- The hairline token the HUD look gives a painted frame with a role (a frame's own T.SetHairline token wins), or nil.
---@param entry table a painted entry (opts.role)
---@return string|nil
function T.HudHair(entry)
  local hair = LOOKS[T.HudLook()].hair
  return hair and hair[entry.opts.role] or nil
end

-- The sides a hairline keeps under the HUD look ({ bottom = true } for Hairline's line under the frame), or nil for
-- all four.
---@return table|nil
function T.HudHairSides()
  return LOOKS[T.HudLook()].hairSides
end

-- The edges the HUD look leaves undrawn on a painted frame with a role ({ bottom = true } for a tab, which joins its
-- frame there), or nil for all four drawn.
---@param entry table a painted entry (opts.role)
---@return table|nil
function T.HudOpenSides(entry)
  local open = LOOKS[T.HudLook()].open
  return open and open[entry.opts.role] or nil
end

-- Whether the HUD look gives the unit frames a name tab over their outer corner (Tabs).
---@return boolean
function T.HudTab()
  local tab = LOOKS[T.HudLook()].tab
  return tab ~= nil and tab.unit == true
end

-- Whether the HUD look's frames draw their texts in the outlined roles (text over the world or on a fill).
---@return boolean
function T.HudOutlined()
  return LOOKS[T.HudLook()].outlined == true
end

-- Whether the HUD look brings the action bars' backing on under Auto.
---@return boolean
function T.HudBacking()
  return LOOKS[T.HudLook()].backing == true
end
