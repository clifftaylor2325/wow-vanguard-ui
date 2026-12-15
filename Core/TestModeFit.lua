-- Test mode's look checks, shared by the self-test (Core/TestModeSelfTest.lua) and the witnesses that check a frame
-- they just showed (ns.WitnessFit): read from Vanguard's own frames at the player's screen size, UI scale, text size and
-- language, never from the game's. A text cut short, running out of its window or drawn over another text or over a
-- button; a button running out of its window or drawn over another; a plain part inside a button that takes the
-- clicks meant for it (the client turns a part's mouse on when a mouse script is hooked on it); a frame off the screen.

local _, ns = ...

local TM = ns.TestMode

-- Pixels two rectangles may share, or a region may pass an edge, before it counts (rounding), and the most characters
-- of a text a problem quotes.
TM.SLACK, TM.QUOTE = 1, 40

-- The kinds of frame that take a click or the keyboard: the controls whose room text and other controls keep out of.
TM.CONTROLS = { Button = true, CheckButton = true, EditBox = true, Slider = true }

-- Geometry -------------------------------------------------------------------------------------------------

-- A region's rectangle as plain numbers { left, bottom, right, top }, or nil when it has none or the client hides it.
---@param r table
---@return table|nil
function TM.Rect(r)
  local left, bottom, width, height = r:GetRect()
  left, bottom, width, height = ns.PlainNumber(left), ns.PlainNumber(bottom), ns.PlainNumber(width), ns.PlainNumber(height)
  if not (left and bottom and width and height) or width <= 0 or height <= 0 then return nil end
  return { left, bottom, left + width, bottom + height }
end

-- How much of the room a text leaves in its box lies before it along one side, by its justification: none for LEFT and
-- BOTTOM, half for the middle, all of it for RIGHT and TOP.
TM.JUSTIFY = { LEFT = 0, BOTTOM = 0, CENTER = 0.5, MIDDLE = 0.5, RIGHT = 1, TOP = 1 }

-- The rectangle a text's letters cover: its box (TM.Rect) shrunk to the text as justified in it, so a short name in a
-- wide box is drawn over nothing beside it (the harness's ink rule); the whole box when the client won't say or hasn't
-- measured it yet.
---@param fs table
---@param box table
---@return table
function TM.Ink(fs, box)
  local w, h = ns.PlainNumber(fs:GetStringWidth()), ns.PlainNumber(fs:GetStringHeight())
  if not (w and h and w > 0 and h > 0) then return box end
  w, h = math.min(w, box[3] - box[1]), math.min(h, box[4] - box[2])
  local left = box[1] + (box[3] - box[1] - w) * (TM.JUSTIFY[fs:GetJustifyH()] or TM.JUSTIFY.CENTER)
  local bottom = box[2] + (box[4] - box[2] - h) * (TM.JUSTIFY[fs:GetJustifyV()] or TM.JUSTIFY.MIDDLE)
  return { left, bottom, left + w, bottom + h }
end

-- Whether two rectangles share more than TM.SLACK pixels each way.
function TM.Overlap(a, b)
  return math.min(a[3], b[3]) - math.max(a[1], b[1]) > TM.SLACK and math.min(a[4], b[4]) - math.max(a[2], b[2]) > TM.SLACK
end

-- Whether rectangle a lies inside b, give or take TM.SLACK.
function TM.Inside(a, b)
  return a[1] >= b[1] - TM.SLACK and a[2] >= b[2] - TM.SLACK and a[3] <= b[3] + TM.SLACK and a[4] <= b[4] + TM.SLACK
end

-- Whether frame is region itself or one of the frames it sits in.
local function holds(frame, region)
  local r = region
  while r do
    if r == frame then return true end
    r = r:GetParent()
  end
  return false
end

-- Collecting -----------------------------------------------------------------------------------------------

-- A shown text with words, as { fs, rect (where its letters are, TM.Ink), words }, or nil.
local function textOf(region)
  if region:GetObjectType() ~= "FontString" or not region:IsVisible() then return nil end
  local words, box = ns.PlainText(region:GetText()), TM.Rect(region)
  if not (words and words ~= "" and box) then return nil end
  return { fs = region, rect = TM.Ink(region, box), words = words }
end

-- A thing kept for the checks: anything outside a scroll frame, and inside one only a thing in its view (one scrolled
-- out of view, or part way, is drawn clipped and is no problem).
local function kept(t, view)
  return t ~= nil and (view == nil or TM.Inside(t.rect, view))
end

-- Whether a frame draws anything of its own (a shown text or texture): a bare click area laid over a text on purpose
-- (a slider's value, which a click turns into a box) draws nothing, so nothing is drawn over it.
local function draws(frame)
  for _, region in ipairs({ frame:GetRegions() }) do
    if region:IsVisible() then return true end
  end
  return false
end

-- A shown control as { frame, rect, label (its first text's words, else its kind), draws }, or nil for another kind
-- of frame.
local function controlOf(frame, view, group)
  if not TM.CONTROLS[frame:GetObjectType()] then return nil end
  local c = { frame = frame, rect = TM.Rect(frame), label = group[1] and group[1].words or frame:GetObjectType(), draws = draws(frame) }
  return kept(c.rect and c or nil, view) and c or nil
end

-- The shown texts of one frame (its own regions), kept for the checks.
local function textsOf(frame, view)
  local group = {}
  for _, region in ipairs({ frame:GetRegions() }) do
    local t = textOf(region)
    if kept(t, view) then group[#group + 1] = t end
  end
  return group
end

-- Files a frame as a control, or as a plain part of the control it sits in (inside); returns the control the frames
-- inside it sit in.
local function file(found, frame, control, inside)
  if control then
    found.controls[#found.controls + 1] = control
    return control
  end
  if inside then found.parts[#found.parts + 1] = { frame = frame, control = inside } end
  return inside
end

-- Adds what a frame and every shown frame inside it draw to found: { groups = texts, one group per frame; controls;
-- parts = { { frame, control } } for each plain frame inside a control }; view is the rectangle of the scroll frame
-- they are in, or nil, and inside the control they sit in, or nil.
---@param frame table
---@param found table
function TM.Collect(frame, found, view, inside)
  local group = textsOf(frame, view)
  if #group > 0 then found.groups[#found.groups + 1] = group end
  inside = file(found, frame, controlOf(frame, view, group), inside)
  if frame:GetObjectType() == "ScrollFrame" then view = TM.Rect(frame) or view end
  for _, child in ipairs({ frame:GetChildren() }) do
    if child:IsVisible() then TM.Collect(child, found, view, inside) end
  end
end

-- Checks ---------------------------------------------------------------------------------------------------

-- A text's first words on one line, quoted (a result line holds no line break).
function TM.Quote(t)
  local words = t.words:gsub("%s+", " ")
  return '"' .. ns.TextPrefix(words, TM.QUOTE) .. '"'
end

-- The texts of one frame: each cut short or past the box's edge (when a box is given), and each pair drawn over each
-- other; report(what) hears each.
local function checkGroup(group, box, report)
  for i, t in ipairs(group) do
    if ns.IsTrue(t.fs:IsTruncated()) then report(TM.Quote(t) .. " is cut short") end
    if box and not TM.Inside(t.rect, box) then report(TM.Quote(t) .. " runs out of the window") end
    for j = i + 1, #group do
      if TM.Overlap(t.rect, group[j].rect) then report(TM.Quote(t) .. " is drawn over " .. TM.Quote(group[j])) end
    end
  end
end

-- Each text drawn over a control it is not part of.
local function textsOverControls(found, report)
  for _, group in ipairs(found.groups) do
    for _, t in ipairs(group) do
      for _, c in ipairs(found.controls) do
        if c.draws and TM.Overlap(t.rect, c.rect) and not holds(c.frame, t.fs) then report(TM.Quote(t) .. ' is drawn over the button "' .. c.label .. '"') end
      end
    end
  end
end

-- Each control past the box's edge (when a box is given), and each pair of controls drawn over each other where
-- neither holds the other.
local function checkControls(found, box, report)
  for i, c in ipairs(found.controls) do
    if box and not TM.Inside(c.rect, box) then report('the button "' .. c.label .. '" runs out of the window') end
    for j = i + 1, #found.controls do
      local d = found.controls[j]
      local apart = c.draws and d.draws and not (holds(c.frame, d.frame) or holds(d.frame, c.frame))
      if apart and TM.Overlap(c.rect, d.rect) then report('the button "' .. c.label .. '" is drawn over "' .. d.label .. '"') end
    end
  end
end

-- Each plain part of a control that takes clicks: they never reach the control under it (the client reports the mouse
-- plainly for Vanguard's own frames; a part whose mouse it hides is passed over).
local function checkParts(found, report)
  for _, p in ipairs(found.parts) do
    if ns.PlainMouse(p.frame) == true then report('a part of "' .. p.control.label .. '" takes its clicks', "clicks") end
  end
end

-- Checks what a frame draws now: report(what, kind) hears each problem, kind "clicks" for a part taking a control's
-- clicks (nil for the others). With a box, its texts and controls must lie inside it.
---@param frame table
---@param box table|nil
---@param report fun(what: string)
function TM.LayoutProblems(frame, box, report)
  local found = { groups = {}, controls = {}, parts = {} }
  TM.Collect(frame, found)
  for _, group in ipairs(found.groups) do checkGroup(group, box, report) end
  textsOverControls(found, report)
  checkControls(found, box, report)
  checkParts(found, report)
end

-- The first problem with a frame Vanguard just showed, in words, or nil: not showing, partly off the screen, or a
-- text or control of it drawn wrong (above). Texts may stand outside the frame's own edges (a line over a window).
---@param frame table
---@return string|nil
function TM.FitProblem(frame)
  if not frame:IsVisible() then return "it did not show" end
  local box, screen = TM.Rect(frame), TM.Rect(UIParent)
  if box and screen and not TM.Inside(box, screen) then return "it is partly off the screen" end
  local first
  TM.LayoutProblems(frame, nil, function(what) first = first or what end)
  return first
end

-- A module showed a frame for a checklist step whose Expect says how it looks (text whole, nothing drawn over
-- anything, on the screen): on the next frame, once the client has laid it out, a witness of the step with that
-- check. Nothing while Test mode is off. Cheap enough for a fight (reads only Vanguard's own frame).
---@param id string  the docs/SMOKE-TEST.md step
---@param frame table  Vanguard's own frame
function ns.WitnessFit(id, frame)
  if not TM.Active() then return end
  ns.Soon("test mode fit " .. id .. " " .. tostring(frame), function()
    local why = TM.FitProblem(frame)
    ns.Witness(id, why == nil, why)
  end)
end
