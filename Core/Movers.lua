-- Movers: every Vanguard frame that can be placed registers here. /vg
-- unlock shows a labeled handle over each, plus a grid. Drag a handle and
-- it snaps to nearby frame edges and the screen center; click one and the
-- arrow keys nudge it (Shift: 10 px). Positions are saved per profile
-- against the nearest screen edge, so they hold across resolutions, with
-- each frame's own scale and opacity (right-click a handle to set them).
-- A frame can also be anchored to another frame's side, or match its width
-- or height (Core/MoverLinks.lua); unlock mode's bar can exit without
-- saving (Core/UnlockBar.lua).

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgFading = ns.FrameState("vgFading")

local T = ns.Theme
local LY = ns.Layout
local L = ns.L

local DEFAULTS = { grid = true, gridSize = 32, snap = true, editMode = true }
local NUDGE = { UP = { 0, 1 }, DOWN = { 0, -1 }, LEFT = { -1, 0 }, RIGHT = { 1, 0 } }

local movers, order = {}, {}
-- Movers a stopped module let go (ns.ReleaseMover), by key: their handles, for the module's next start.
local released = {}
local unlocked = false
-- Shows a mover's handle (defined with the unlock code below; ns.Mover calls it for a frame registered while unlocked).
local showHandle
-- Pins paused (Edit Mode open), the note under Edit Mode's window, and whether Edit Mode unlocked the handles.
local pinsPaused, editModeNote, editUnlocked = false, nil, false
local selected
-- Text after every handle's label (Situations: " · recording Raid"), or "".
local suffix = ""

-- Unlock-mode options (grid, gridSize, snap, editMode) in the active profile.
function ns.MoverOptions()
  return ns.Settings("movers", DEFAULTS)
end

-- An unlock-mode option's default (grid, snap, editMode), for the options window's reset arrow.
function ns.MoverDefault(key)
  return DEFAULTS[key]
end

-- Saved positions in the active profile: key -> { point, relPoint, x, y, scale, alpha }
-- (offsets in UIParent's units; scale and opacity left out while they are 1), plus a
-- frame's links: rel, match, and its own w and h (Core/MoverLinks.lua).
local function saved()
  return ns.Settings("positions")
end

-- A mover's saved entry, made empty when there is none, so a move keeps the
-- scale and opacity and a size change keeps the point.
local function entry(key)
  local p = saved()[key]
  if type(p) ~= "table" then
    p = {}
    saved()[key] = p
  end
  return p
end

-- The scale and opacity a mover's frame may have (the popover and the options keep to them).
ns.MOVER_SCALE = { min = 0.5, max = 2 }
ns.MOVER_ALPHA = { min = 0.1, max = 1 }

-- A saved scale or opacity kept to its range; 1 when it isn't a number (a hand-edited profile string).
local function within(v, range)
  v = tonumber(v)
  return v and LY.Within(v, range.min, range.max) or 1
end

-- A mover's saved scale and opacity: 1 and 1 unless set.
function ns.MoverLook(key)
  local p = saved()[key]
  if type(p) ~= "table" then return 1, 1 end
  return within(p.scale, ns.MOVER_SCALE), within(p.alpha, ns.MOVER_ALPHA)
end

-- The opacity a frame rests at when it is a mover's (1 for any other frame): where a fade in ends.
---@param frame Frame
---@return number
function ns.MoverOpacity(frame)
  for key, m in pairs(movers) do
    if m.frame == frame then return select(2, ns.MoverLook(key)) end
  end
  return 1
end

-- The nine anchor points a saved position may name.
local POINTS = { TOPLEFT = true, TOP = true, TOPRIGHT = true, LEFT = true, CENTER = true, RIGHT = true, BOTTOMLEFT = true, BOTTOM = true, BOTTOMRIGHT = true }

-- The farthest a saved offset may put a frame from its anchor (UIParent units).
ns.MAX_OFFSET = 5000

-- An offset kept to a sane range: not a number (or NaN) reads as 0, anything else within +-ns.MAX_OFFSET.
---@param v any
---@return number
function ns.SaneOffset(v)
  v = tonumber(v)
  if not v or v ~= v then return 0 end
  return math.max(-ns.MAX_OFFSET, math.min(ns.MAX_OFFSET, v))
end

-- Default spots on small screens -----------------------------------------------------------

-- The canvas: UIParent's size in its own units (0 x 0 while the client can't say).
local function canvas()
  return { w = ns.PlainNumber(UIParent:GetWidth()) or 0, h = ns.PlainNumber(UIParent:GetHeight()) or 0 }
end

-- A default's spot on a canvas: its narrow spot (default.narrow = { w, h, spot }) on a canvas narrower than w or
-- shorter than h, else the default itself. Most narrow spots name a canvas no bigger than 1365 x 768, so the
-- screens the layout is made for keep every default as it is (the meter's, 1838 wide, needs more room beside the bars).
-- A narrow w may be a function, for a spot whose width depends on another module (target of target and the meter).
-- A narrow when(screen) decides by itself instead, for room that comes and goes with the block's rise (the Watch list).
local function spotOn(default, screen)
  local n = default.narrow
  if not n then return default end
  if n.when then return n.when(screen) and n.spot or default end
  local w = type(n.w) == "function" and n.w() or n.w or 0
  if screen.w < w or screen.h < (n.h or 0) then return n.spot end
  return default
end

-- A frame's size on screen in UIParent's units (its own times its scale), or nil while the client hides it.
local function sizeOnScreen(f)
  local w, h = ns.PlainNumber(f:GetWidth()), ns.PlainNumber(f:GetHeight())
  if not (w and h) then return nil end
  local s = ns.PlainNumber(f:GetScale()) or 1
  return { w = w * s, h = h * s }
end

-- HUD layouts ------------------------------------------------------------------------------

-- Each HUD layout's default spots by mover key (ns.LayoutSpots). The layout in force is the profile's hudLayout
-- (Core/Setup.lua sets it: the Keep, Standards; nil is the Centered layout, every module's own defaults). A
-- layout's spot wins over a module's default (ns.SetMoverDefault too); a saved position wins over both.
local layoutSpots = {}

-- Registers a HUD layout's default spots ({ moverKey = { point, relPoint, x, y, ... } }, or a function giving such a
-- spot or nil each time it is asked).
---@param layout string
---@param spots table
function ns.LayoutSpots(layout, spots)
  layoutSpots[layout] = spots
end

-- The HUD layout in force: the profile's, or "centered" when it names none (or one no release knows).
---@return string
function ns.HudLayout()
  local layout = ns.Profile().hudLayout
  if layoutSpots[layout] then return layout end
  return "centered"
end

-- A layout spot as it stands now: a copy with its x worked out when the x is a function (the keep's spots move out
-- with the bars' width, Core/HudLayout.lua), else the spot itself.
local function spotNow(spot)
  if type(spot[3]) ~= "function" then return spot end
  local now = {}
  for k, v in pairs(spot) do now[k] = v end
  now[3] = spot[3]()
  return now
end

-- A mover's default spot now: the HUD layout's for it while the layout holds on this canvas (ns.LayoutHolds), else
-- its module's. A layout spot that is a function is asked each time: nil from it keeps the module's (the keep's chat).
local function spotFor(m)
  local spots = layoutSpots[ns.HudLayout()]
  local spot = spots and spots[m.key]
  if type(spot) == "function" then spot = spot() end
  if not spot or not ns.LayoutHolds() then return m.default end
  return spotNow(spot)
end

-- A mover's default point on this canvas (spotOn), raised with the block around your character on a tall canvas
-- (LY.HudLift), then moved as little as it takes to keep its frame on the screen and out of the spot's room
-- (spot.room: insets kept for frames beside it, the minimap's column for one).
-- Worked out each time the frame is placed; a saved position never comes through here.
local function defaultPoint(m)
  local screen, size = canvas(), sizeOnScreen(m.frame)
  local d = spotOn(spotFor(m), screen)
  local y = d[4] + LY.HudLift(d, screen.h)
  if not size or screen.w == 0 then return d[1], d[2], d[3], y end
  local r = LY.Rect({ point = d[1], relPoint = d[2], x = d[3], y = y }, size, screen)
  local dx, dy = LY.FitShift(r, screen, d.room)
  return d[1], d[2], d[3] + dx, y + dy
end

-- The point to use for a mover: where its link puts it (anchored to a frame
-- that is there), saved (when it names a real point; offsets that aren't
-- numbers read as 0, and none is more than ns.MAX_OFFSET away), else its default for this canvas.
local function pointFor(m)
  local p = saved()[m.key]
  if type(p) == "table" and p.rel ~= nil then
    local point, relPoint, x, y = ns.MoverLinks.Point(m.key, p)
    if point then return point, relPoint, ns.SaneOffset(x), ns.SaneOffset(y) end
  end
  if type(p) == "table" and POINTS[p.point] then
    return p.point, POINTS[p.relPoint] and p.relPoint or p.point, ns.SaneOffset(p.x), ns.SaneOffset(p.y)
  end
  return defaultPoint(m)
end

-- Whether a mover has a spot of its own in the profile in use (a drag, a nudge, a layout's or a link), so no
-- default applies to it; a module that fits its frame to the default's room leaves such a frame as it is.
---@param key string
---@return boolean
function ns.MoverSaved(key)
  local p = saved()[key]
  return type(p) == "table" and (POINTS[p.point] ~= nil or p.rel ~= nil)
end

-- The game's frames Edit Mode manages (its systems: the main chat window, the quest tracker, the bag and micro menu
-- bars, the group finder eye...) carry Edit Mode's Lua overrides of SetPoint and SetScale
-- (EditModeSystemMixin:OnSystemLoad), which mark Edit Mode's anchors dirty; that flag written from addon code taints
-- every system's anchor-changed handler Edit Mode runs from it while it is open. The client's own methods, kept aside
-- as SetPointBase and SetScaleBase, move the frame without it; any other frame has only its own. ClearAllPoints stays
-- Edit Mode's, which drops a snap the frame had to another system, so Edit Mode never keeps a stale one.

-- Anchors a frame through the client's own SetPoint (SetPointBase on an Edit Mode system).
---@param frame table
function ns.SetPointRaw(frame, ...)
  local set = frame.SetPointBase or frame.SetPoint
  set(frame, ...)
end

-- Scales a frame through the client's own SetScale (SetScaleBase on an Edit Mode system): its anchor offsets are
-- left as they are, so the caller anchors it again.
---@param frame table
---@param scale number
function ns.SetScaleRaw(frame, scale)
  local set = frame.SetScaleBase or frame.SetScale
  set(frame, scale)
end

-- Anchors a frame (or a mover handle) at the mover's point on UIParent. The offsets
-- are saved in UIParent's units and a frame's own are its scale's, so they are
-- divided by it: a scaled frame keeps its anchor point where it is and grows around it.
local function anchor(frame, m)
  local point, relPoint, x, y = pointFor(m)
  local s = ns.PlainNumber(frame:GetScale()) or 1
  frame:ClearAllPoints()
  ns.SetPointRaw(frame, point, UIParent, relPoint, x / s, y / s)
end

-- Draws a mover's frame at its opacity times the alpha its module last gave it.
local function fade(m)
  local f = m.frame
  vgFading[f] = true
  f:SetAlpha(m.ownAlpha * select(2, ns.MoverLook(m.key)))
  vgFading[f] = false
end

-- From the first opacity other than 1 on, an alpha the frame's module sets (a
-- bar fading out on mouseover, say) is kept and multiplied by the opacity, so
-- the module's fades still work. A hidden (secret) alpha it sets is left as it is; one read at the start counts as full.
local function watchAlpha(m)
  m.ownAlpha = ns.PlainNumber(m.frame:GetAlpha()) or 1
  if type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(m.frame, "SetAlpha", ns.Guard("hook SetAlpha", function(f, a)
    if vgFading[f] or ns.PlainNumber(a) == nil then return end
    m.ownAlpha = a
    if movers[m.key] == m then fade(m) end
  end))
end

-- Sets a mover's frame to its saved scale and opacity; pixel-sized frames round again for the new scale.
local function applyLook(m)
  local scale, alpha = ns.MoverLook(m.key)
  ns.SetScaleRaw(m.frame, scale)
  T.Rescale()
  if alpha == 1 and not m.ownAlpha then return end
  if not m.ownAlpha then watchAlpha(m) end
  fade(m)
end

-- Puts a mover's frame at its point, scale, size (one Vanguard may size) and opacity, kept on the screen (a spot
-- saved on a wider screen would otherwise leave it off the edge, away from its handle); protected frames wait
-- for combat to end.
local function place(m)
  ns.OutOfCombat(function()
    applyLook(m)
    ns.MoverLinks.Size(m)
    ns.MoverLinks.Remember(m.key, saved()[m.key])
    m.frame:SetClampedToScreen(true)
    anchor(m.frame, m)
  end, "place " .. m.key)
end

-- After a UI scale or screen change: puts every anchored mover (and its handle) at its link's spot again, since
-- the frame it follows moved with its edge of the screen, and every mover with no spot of its own at its default
-- for the new canvas (the narrow-screen spots). Not through place(): that rescales, which runs this again.
-- One mover's part of that, under its own guard in the walk: a frame that fails is reported and the rest still move.
local function reanchorOne(key)
  local m, p = movers[key], saved()[key]
  local linked = type(p) == "table" and p.rel ~= nil
  if linked then ns.MoverLinks.Remember(key, p) end
  if linked or not ns.MoverSaved(key) then
    anchor(m.frame, m)
    if m.handle then anchor(m.handle, m) end
  end
end

-- Runs reanchorOne for every mover, in registration order.
local function reanchor()
  for _, key in ipairs(order) do ns.Try("reanchor " .. key, reanchorOne, key) end
end
T.OnScale(reanchor)

-- Gives a mover registered again (after its module stopped, or a second registration of a key) the handle it had: a
-- frame is never freed. The same mover table when it is the same frame, so its hook on the frame's SetAlpha
-- (watchAlpha) comes back with it and a restart adds no hook; a new table, with the old handle, for another frame.
local function reclaim(frame, key)
  local old = released[key] or movers[key]
  released[key] = nil
  if old and old.frame == frame then return old end
  local m = { frame = frame, key = key, handle = old and old.handle }
  if m.handle then m.handle.mover = m end
  return m
end

-- Functions told when the list of movable frames changed (a mover registered or let go).
local listListeners = {}

-- Registers fn() to run after a frame joined or left the movable frames.
---@param fn fun()
function ns.OnMoversChanged(fn)
  listListeners[#listListeners + 1] = ns.Guard("movers changed", fn)
end

-- Tells the listeners that the list of movable frames changed.
local function listChanged()
  for _, fn in ipairs(listListeners) do fn() end
end

-- Registers a placeable frame. default = { point, relPoint, x, y } on UIParent. One registered while the frames are
-- unlocked (a module switched on meanwhile) gets its handle at once. owner: the module that draws it (What's this?
-- names it), for a frame registered outside that module's start; else the module being started, if any.
function ns.Mover(frame, key, label, default, owner)
  local m = reclaim(frame, key)
  m.label, m.default, m.owner = label or key, default, owner or m.owner or ns.BuildingModule()
  local added = not movers[key]
  if added then order[#order + 1] = key end
  movers[key] = m
  place(m)
  ns.MoverLinks.Registered(key)
  if unlocked then showHandle(m, editUnlocked and "HIGH" or nil) end
  if added then listChanged() end
  return m
end

-- Functions told when the HUD layout changed (ns.SetHudLayout): a module sizes or shows its layout's parts.
local layoutListeners = {}

-- Registers fn(layout) to run after the HUD layout changed.
---@param fn fun(layout: string)
function ns.OnLayoutChanged(fn)
  layoutListeners[#layoutListeners + 1] = fn
end

-- Functions told when unlock mode begins or ends (ns.Unlocked() answers which): a module that gives a frame a spot
-- of its own while its handle is up.
local unlockListeners = {}

-- Registers fn() to run after the frames unlocked or locked, before the handles show.
---@param fn fun()
function ns.OnUnlockChanged(fn)
  unlockListeners[#unlockListeners + 1] = fn
end

-- Tells the ns.OnUnlockChanged listeners; one that fails is reported and the rest still run.
local function tellUnlockListeners()
  for _, fn in ipairs(unlockListeners) do ns.Try("unlock changed", fn) end
end

-- Forgets where a frame stands in the profile, its point and offsets and its anchor link (a link is a position too),
-- and keeps the rest of its entry: its scale, its opacity and a matched or own size. An entry left empty goes. For a
-- frame whose handle is gone and whose next spot is the game's to choose, as well as a layout's frames.
---@param key string
function ns.ForgetMoverPoint(key)
  local p = saved()[key]
  if type(p) == "table" then
    for _, field in ipairs({ "point", "relPoint", "x", "y", "rel" }) do p[field] = nil end
  end
  if type(p) ~= "table" or next(p) == nil then saved()[key] = nil end
end

-- Tells the ns.OnLayoutChanged listeners the HUD layout in force; one that fails is reported and the rest still run.
local function tellLayoutListeners()
  for _, fn in ipairs(layoutListeners) do ns.Try("HUD layout changed", fn, ns.HudLayout()) end
end

-- Sets the profile's HUD layout ("centered" or nil for the modules' own defaults), forgets the saved spots of the
-- frames the old and new layouts place (so their spots apply; each keeps its scale, opacity and size), puts every
-- frame at its spot again, and tells the ns.OnLayoutChanged listeners; one frame or listener that fails is reported
-- and the rest still run.
---@param layout string|nil
function ns.SetHudLayout(layout)
  local before = ns.HudLayout()
  ns.Profile().hudLayout = layoutSpots[layout] and layout or nil
  for _, spots in ipairs({ layoutSpots[before] or {}, layoutSpots[ns.HudLayout()] or {} }) do
    for key in pairs(spots) do ns.ForgetMoverPoint(key) end
  end
  for _, key in ipairs(order) do ns.Try("place " .. key, ns.PlaceMover, key) end
  tellLayoutListeners()
end

-- Sets the profile's HUD layout back to `layout` (what it was: nil for Centered) and tells the ns.OnLayoutChanged
-- listeners, without SetHudLayout's forgetting of spots or placing (Exit without saving puts the spots back itself).
---@param layout string|nil
function ns.RestoreHudLayout(layout)
  ns.Profile().hudLayout = layout
  tellLayoutListeners()
end

-- Puts the frames the HUD layout in force places at their spots again and tells the ns.OnLayoutChanged listeners,
-- after something the layout measures changed (the bar stack's width: the keep's spread; the bag and menu bar's:
-- the canvas it holds on). Each frame waits for combat to end (the unit frames are secure); nothing to do under
-- Centered.
function ns.RefitHudLayout()
  local spots = layoutSpots[ns.HudLayout()]
  if not spots then return end
  for key in pairs(spots) do ns.Try("place " .. key, ns.PlaceMover, key) end
  tellLayoutListeners()
end

-- A copy of a default spot ({ point, relPoint, x, y, ... }) raised dy units (a cast bar's spot over a frame that
-- grew a tab; nothing else about it changes).
---@param default table
---@param dy number
---@return table
function ns.RaisedDefault(default, dy)
  local spot = {}
  for k, v in pairs(default) do spot[k] = v end
  spot[4] = default[4] + dy
  return spot
end

-- Changes a mover's default point (a stacked bar whose neighbors changed
-- size) and moves its frame, and its handle in unlock mode, there, unless a
-- saved position wins; frames linked to it follow.
function ns.SetMoverDefault(key, default)
  local m = movers[key]
  if not m then return end
  m.default = default
  place(m)
  if m.handle then anchor(m.handle, m) end
  ns.MoverLinks.Changed(key)
end

-- Functions told with a mover's key when it was placed again (a drag, a nudge, a reset): a module
-- that pins something to its side of the screen follows with it.
local placedListeners = {}

-- Registers fn(key) to run after a mover was placed again.
---@param fn fun(key: string)
function ns.OnMoverPlaced(fn)
  placedListeners[#placedListeners + 1] = fn
end

-- Tells everything that follows a mover (the frames linked to it, the popover, the OnMoverPlaced listeners) that it changed.
function ns.MoverChanged(key)
  ns.MoverLinks.Changed(key)
  if ns.OnMoverMoved then ns.OnMoverMoved(key) end
  for _, fn in ipairs(placedListeners) do fn(key) end
end

-- Saving ------------------------------------------------------------------------------

-- Saves a position for a mover (keeping its scale and opacity; an anchored one keeps its
-- link, with new offsets), moves its frame, and keeps its handle on it.
local function savePosition(m, point, relPoint, x, y)
  local p = entry(m.key)
  p.point, p.relPoint, p.x, p.y = point, relPoint, x, y
  ns.MoverLinks.Saved(m.key, p)
  place(m)
  if m.handle then
    anchor(m.handle, m)
    ns.ShowCoords(m)
  end
  ns.MoverChanged(m.key)
end

-- A mover's point, relative point and offsets (saved, or its default);
-- nothing for an unknown key.
function ns.MoverPoint(key)
  if movers[key] then return pointFor(movers[key]) end
end

-- Anchors a mover's frame at its point again (saved, or its default), after its module moved it for a while (the
-- group board beside the quest log). Nothing for an unknown key.
---@param key string
function ns.ReturnToMover(key)
  local m = movers[key]
  if m then anchor(m.frame, m) end
end

-- Pinning the game's frames ------------------------------------------------------------------

-- Pin state lives here, never on the game's frames (a field stored on one of
-- them plants taint). Weak keys, so a frame that goes away doesn't stay.
-- pinned: frame -> its apply function; runs: frame -> its queued run (made once,
-- so the combat queue keeps one entry per frame); hooked: frames whose SetPoint
-- is hooked; pinning: frames whose pin is running now; live: frames pinned with ns.PinLive.
local pinned = setmetatable({}, { __mode = "k" })
local runs = setmetatable({}, { __mode = "k" })
local hooked = setmetatable({}, { __mode = "k" })
local pinning = setmetatable({}, { __mode = "k" })
local live = setmetatable({}, { __mode = "k" })

-- Runs a frame's pin, flagged so its own SetPoint calls aren't seen as the
-- game's. A pin that fails is reported (ns.Try) and the flag is cleared all the same;
-- one let go (ns.Unpin) while it waited for the fight to end does nothing.
local function applyPin(frame)
  local apply = pinned[frame]
  if not apply then return end
  pinning[frame] = true
  ns.Try("pin " .. (frame:GetName() or "frame"), apply, frame)
  pinning[frame] = nil
end

-- Queues a frame's pin for after combat, one entry per frame however often the
-- game moves it; nothing happens while pins are paused (Edit Mode open) or for a frame let go.
-- A live pin runs at once in a fight while the client does not protect its frame, and once more when the fight
-- ends: what the client hid from it in the fight (a row's width) is plain again then.
local function runPin(frame)
  if pinsPaused or not pinned[frame] then return end
  if live[frame] and ns.InCombat() and not ns.FrameWaits(frame) then applyPin(frame) end
  ns.OutOfCombat(runs[frame], frame)
end

-- Keeps one of the game's frames where Vanguard put it: apply(frame) runs now
-- (after combat if in it) and again whenever the game moves the frame back
-- (Edit Mode re-anchors some of its frames when it lays out).
function ns.Pin(frame, apply)
  pinned[frame] = apply
  runs[frame] = runs[frame] or function() applyPin(frame) end
  runPin(frame)
  if hooked[frame] or type(hooksecurefunc) ~= "function" then return end
  hooked[frame] = true
  hooksecurefunc(frame, "SetPoint", ns.Guard("hook SetPoint", function(self) if not pinning[self] then runPin(self) end end))
end

-- Pins one of the game's frames as ns.Pin does, but a fight puts it back at once while the client does not
-- protect it (asked at each run, ns.FrameWaits); a protected one, or one whose answer is hidden, waits as ns.Pin's.
-- Only for an apply that sets the frame's own anchors and scale: never Show, Hide or SetParent, which start the
-- game's managed layout (ManagedFrameSystem.lua) from addon code.
---@param frame Frame
---@param apply function
function ns.PinLive(frame, apply)
  live[frame] = true
  ns.Pin(frame, apply)
end

-- Lets a pinned frame go (the module that pinned it stopped): the game may move it again, and its SetPoint hook,
-- which can't be taken off, does nothing until a later ns.Pin.
---@param frame Frame
function ns.Unpin(frame)
  pinned[frame] = nil
  live[frame] = nil
end

-- Runs a pinned frame's pin again (the game resized it or laid it out again),
-- through the queue; nothing while its pin is running or for a frame never pinned.
function ns.Repin(frame)
  if pinning[frame] or not pinned[frame] then return end
  runPin(frame)
end

-- Whether pins are paused (Edit Mode open), so the game's frames sit in its own spots.
---@return boolean
function ns.PinsPaused()
  return pinsPaused
end

-- Pauses every pin (so the game's Edit Mode can move its frames freely), or
-- ends the pause and puts every pinned frame back in its Vanguard spot.
function ns.PausePins(paused)
  pinsPaused = paused == true
  if pinsPaused then return end
  for frame in pairs(pinned) do runPin(frame) end
end

-- Edit Mode ---------------------------------------------------------------------------

-- Vanguard's frames move with their own handles, so Edit Mode shows those too.
ns.EDIT_NOTE = L["The labeled handles are Vanguard's frames: drag them here too (right-click one for more)."]

-- The note under Edit Mode's window, made on first use (it shows and hides with that window). Edit Mode's window
-- resizes itself from every child frame, reading each one's ignoreInLayout, so the note is a frame on UIParent, never
-- the window's child: hung below the window, a child would count as part of the window, and a value of Vanguard's
-- read there taints the game's own Edit Mode code (and later the bars it lays out).
local function editNote(edit)
  if editModeNote then return editModeNote end
  local note = T.Panel(CreateFrame("Frame", "Vanguard_EditModeNote", UIParent), { accent = true })
  note:SetSize(320, 36)
  note:SetPoint("TOP", edit, "BOTTOM", 0, -6)
  note.text = T.Text(note:CreateFontString(nil, "OVERLAY"), "small")
  note.text:SetPoint("TOPLEFT", 8, -T.SPACE.tight) note.text:SetPoint("TOPRIGHT", -8, -T.SPACE.tight)
  note.text:SetText(ns.EDIT_NOTE)
  editModeNote = note
  return note
end

-- Makes the note as tall as its text needs at this text size.
local function fitEditNote(note)
  note:SetHeight(note.text:GetStringHeight() + 2 * T.SPACE.tight)
end

-- A change of Text size refits the note while it shows.
T.OnChanged(function()
  if editModeNote and editModeNote:IsShown() then fitEditNote(editModeNote) end
end)

-- Edit Mode's handles once the fight is over, while Edit Mode is still open then: a fight that started with it open
-- hid them, and one under way when it opened kept them from showing (H75-j-1).
local function editHandlesAfterFight()
  ns.AfterCombat(function()
    local edit = _G.EditModeManagerFrame
    if edit and edit:IsShown() then ns.EditModeOpened(edit) end
  end, "edit mode handles")
end

-- Edit Mode opened: Vanguard's handles show too (without the grid: the game
-- draws its own), with the note (as tall as its text needs at this text size, in the window's strata just above
-- it), unless that's switched off; opened in a fight, they show once it is over.
function ns.EditModeOpened(edit)
  if not unlocked and ns.MoverOptions().editMode then editUnlocked = ns.UnlockForEditMode() end
  if not unlocked and ns.MoverOptions().editMode and ns.InCombat() then editHandlesAfterFight() end
  local note = editNote(edit)
  note.editOpen = true
  note:SetFrameStrata(edit:GetFrameStrata())
  note:SetFrameLevel(edit:GetFrameLevel() + 1)
  fitEditNote(note)
  note:SetShown(unlocked)
end

-- Edit Mode closed: its handles hide with the note, unless /vg unlock had them up already.
function ns.EditModeClosed(edit)
  if editUnlocked then
    editUnlocked = false
    ns.Lock()
  end
  local note = editNote(edit)
  note.editOpen = false
  note:Hide()
end

-- The game's frames Vanguard hides or replaces: true while it does (Edit Mode gets no handle for them), false once a
-- module that stopped gave the frame back (ns.EditModeRestored; the hook stays, and does nothing).
local replaced = {}

-- Hides a replaced frame's Edit Mode handle (runs after the game highlights the frame), while it is replaced.
local function hideHandle(frame)
  if replaced[frame] and type(frame.Selection) == "table" then frame.Selection:Hide() end
end

-- Notes that Vanguard hides or replaces one of the game's frames, so Edit Mode shows no
-- handle or selection for it. Edit Mode highlights a system through its HighlightSystem
-- method (on entering, from its check boxes, and when another system is selected), so the
-- handle is hidden from a post-hook on that method: nothing Edit Mode reads is written, and
-- its own code runs untouched. A frame that isn't an Edit Mode system is left alone.
function ns.EditModeReplaced(frame)
  if type(frame) ~= "table" or replaced[frame] or type(frame.HighlightSystem) ~= "function" then return end
  if type(hooksecurefunc) ~= "function" then return end
  local hookedBefore = replaced[frame] ~= nil
  replaced[frame] = true
  if not hookedBefore then hooksecurefunc(frame, "HighlightSystem", ns.Guard("hook HighlightSystem", hideHandle)) end
  hideHandle(frame)
end

-- Gives one of the game's frames its Edit Mode handle back (the module that hid it stopped): the next highlight shows
-- it as the game draws it. A frame never replaced is left alone.
---@param frame table
function ns.EditModeRestored(frame)
  if replaced[frame] then replaced[frame] = false end
end

-- While the game's Edit Mode window is open, pins pause and Vanguard's handles
-- show; when it closes, everything goes back to its Vanguard spot.
local function watchEditMode()
  local edit = _G.EditModeManagerFrame
  if type(edit) ~= "table" or not edit.HookScript then return end
  edit:HookScript("OnShow", ns.Guard("edit mode opened", function() ns.PausePins(true) ns.EditModeOpened(edit) end))
  edit:HookScript("OnHide", ns.Guard("edit mode closed", function() ns.PausePins(false) ns.EditModeClosed(edit) end))
end
ns.On("PLAYER_LOGIN", watchEditMode)

-- The frame a mover places (for layout checks), or nil.
function ns.MoverFrame(key)
  return movers[key] and movers[key].frame
end

-- Places a mover at a point on UIParent with offsets, and saves it.
function ns.SetMoverPoint(key, point, relPoint, x, y)
  savePosition(movers[key], point, relPoint or point, x, y)
end

-- A frame's rect as { left, bottom, w, h } in UIParent's units (its own times
-- its scale), or nil if the client can't say (not laid out yet).
local function rectOf(f)
  local left, bottom = f:GetLeft(), f:GetBottom()
  if not left or not bottom then
    return nil
  end
  local s = f:GetScale() or 1
  return { left = left * s, bottom = bottom * s, w = (f:GetWidth() or 0) * s, h = (f:GetHeight() or 0) * s }
end

-- Rects of every other showing handle, for snapping.
local function otherRects(m)
  local out = {}
  for _, other in pairs(movers) do
    local r = other ~= m and other.handle and other.handle:IsShown() and rectOf(other.handle)
    if r then out[#out + 1] = r end
  end
  return out
end

-- Where a dropped handle goes: snapped (if on), anchored to the nearest edge,
-- all in UIParent's units.
local function dropPosition(h, r)
  local screen = { w = UIParent:GetWidth() or 0, h = UIParent:GetHeight() or 0 }
  local rect = r
  if ns.MoverOptions().snap then rect = LY.Snap(r, otherRects(h.mover), screen) end
  local point, x, y = LY.Anchor(rect, screen)
  return point, point, x, y
end

-- Drag stop: saves where the handle was dropped. Without geometry (frame not
-- laid out) it keeps the point the client reports (in the handle's scale).
local function onDragStop(h)
  h:StopMovingOrSizing()
  local r = rectOf(h)
  if r then
    return savePosition(h.mover, dropPosition(h, r))
  end
  local point, _, relPoint, x, y = h:GetPoint(1)
  local s = h:GetScale() or 1
  if point then savePosition(h.mover, point, relPoint, x * s, y * s) end
end

-- Nudges a mover by dx, dy pixels from where it is saved.
function ns.Nudge(key, dx, dy)
  local m = movers[key]
  local point, relPoint, x, y = pointFor(m)
  savePosition(m, point, relPoint, x + dx, y + dy)
end

-- Selection and keys ------------------------------------------------------------------

-- Handles narrower than this show no coordinates when selected (the vehicle exit's, 40 wide): they would wrap
-- into a tall column over the frames around, and the popover shows the numbers.
local COORDS_MIN_WIDTH = 120

-- A selected handle's text: its label, then the point and offsets after a line break; on the label's own line
-- when the handle is under two lines tall (a thin bar), so the text stays inside it; just the label when narrow.
local function selectedText(m, label)
  local h = m.handle
  if h:GetWidth() < COORDS_MIN_WIDTH then return label end
  local point, _, x, y = pointFor(m)
  local where, rx, ry = ns.MoverLinks.Where(m.key)
  local thin = h:GetHeight() < 2 * h.label:GetLineHeight() + T.SPACE.tight
  return string.format(thin and "%s  ·  %s %d, %d" or "%s\n%s %d, %d", label, where or point, rx or x, ry or y)
end

-- A handle's label: with the recording suffix when the two fit its width on one line, else just the label (the
-- screen banner names the situation either way).
local function handleLabel(m)
  local h, full = m.handle, m.label .. suffix
  h.label:SetText(full)
  local width = ns.PlainNumber(h.label:GetUnboundedStringWidth()) or math.huge
  return width <= h:GetWidth() - T.SPACE.tight and full or m.label
end

-- Shows the selected handle's point and offsets on it (for an anchored frame, the
-- side it's anchored to and its offsets from it); others show their label.
function ns.ShowCoords(m)
  if not m.handle then
    return
  end
  local label = handleLabel(m)
  m.handle.label:SetText(m == selected and selectedText(m, label) or label)
end

-- Selects a handle for arrow-key nudging (and deselects the previous one).
local function selectMover(m)
  local previous = selected
  selected = m
  if previous then ns.ShowCoords(previous) end
  if m then ns.ShowCoords(m) end
end

-- Arrow keys nudge the selected handle (Shift: 10 px); other keys pass through.
local function onKeyDown(h, key)
  local dir = NUDGE[key]
  if ns.Client.Has("keyPropagate") then h:SetPropagateKeyboardInput(not (dir and selected == h.mover)) end
  if dir and selected == h.mover then
    local step = IsShiftKeyDown and IsShiftKeyDown() and 10 or 1
    ns.Nudge(h.mover.key, dir[1] * step, dir[2] * step)
  end
end

-- Handles ------------------------------------------------------------------------

-- A click on a handle selects it; a right-click also opens its popover.
local function onMouseDown(h, button)
  selectMover(h.mover)
  if button == "RightButton" and ns.MoverPopover then ns.MoverPopover(h.mover) end
end

-- Wires a handle for dragging, selecting and nudging.
local function wire(h)
  h:SetMovable(true)
  h:SetClampedToScreen(true)
  h:EnableMouse(true)
  h:RegisterForDrag("LeftButton")
  h:SetScript("OnDragStart", ns.Guard("drag mover handle", h.StartMoving))
  h:SetScript("OnDragStop", ns.Guard("drop mover handle", onDragStop))
  h:HookScript("OnHide", ns.Guard("hide mover handle", h.StopMovingOrSizing))
  h:SetScript("OnMouseDown", ns.Guard("click mover handle", onMouseDown))
  h:EnableKeyboard(true)
  h:SetScript("OnKeyDown", ns.Guard("key on mover handle", onKeyDown))
end

-- The strata from lowest to highest, to rank a mover's frame's own against HIGH.
local STRATA_RANK = { BACKGROUND = 1, LOW = 2, MEDIUM = 3, HIGH = 4, DIALOG = 5, FULLSCREEN = 6, FULLSCREEN_DIALOG = 7, TOOLTIP = 8 }

-- The strata a mover's handle goes on: HIGH, so it sits over the frame it moves and the game's own Edit Mode
-- selections (MEDIUM) but under Edit Mode's window and dialogs (DIALOG), which stay on top while they are
-- open. A frame that itself sits above HIGH (the quest dialog, on DIALOG) and is shown would cover a HIGH
-- handle, so its handle rides on its own strata instead. A closed one's handle stays on HIGH: on DIALOG it would
-- draw over, and take the mouse from, every other handle inside its rect (the closed quest dialog's is 560 x 360).
local function handleStrata(frame)
  local own = frame.GetFrameStrata and frame:GetFrameStrata()
  local over = (STRATA_RANK[own] or 0) > STRATA_RANK.HIGH and frame:IsShown()
  return over and own or "HIGH"
end

-- Builds the handle for a mover: accent-bordered panel with its label, well over
-- its frame's level, so a window's scroll views and their thumbs and fade edges (a dozen levels up) stay under
-- it too. The label wraps inside the handle, so a small frame's (the vehicle exit's) stays over its own handle.
local function createHandle(m)
  local h = T.Panel(CreateFrame("Frame", nil, UIParent), { accent = true })
  h.mover = m
  h:SetFrameLevel((m.frame:GetFrameLevel() or 0) + 50)
  wire(h)
  h.label = T.Text(h:CreateFontString(nil, "OVERLAY"), "small")
  h.label:SetPoint("LEFT", T.SPACE.tight / 2, 0)
  h.label:SetPoint("RIGHT", -T.SPACE.tight / 2, 0)
  h.label:SetText(m.label)
  return h
end

-- Sets the text after every handle's label (nil for none), and relabels the handles there are now.
function ns.SetMoverSuffix(text)
  suffix = text or ""
  for _, m in pairs(movers) do ns.ShowCoords(m) end
end

-- The least a mover's handle measures (units), so the smallest frame can still be grabbed; `wide` is the width a
-- handle takes when its frame's width is secret or its label needs more room than a narrow frame gives.
ns.HANDLE_MIN = { width = 24, height = 14, wide = 40 }

-- The width a frame's handle takes: the frame's on screen, at least the minimum; a secret width (the chat window's)
-- takes a wider grab minimum.
local function handleWidth(f, s)
  local width = ns.PlainNumber(f:GetWidth())
  if not width then return ns.HANDLE_MIN.wide end
  return math.max(width * s, ns.HANDLE_MIN.width)
end

-- A narrow handle whose label, wrapped, stands taller than the handle (a long name on the menu strip stood on end,
-- at a large Text size or in a longer language) takes the wide minimum instead, so the name stays inside it.
local function roomForLabel(h)
  local tall = ns.PlainNumber(h.label:GetStringHeight()) or 0
  if tall > h:GetHeight() and h:GetWidth() < ns.HANDLE_MIN.wide then h:SetWidth(ns.HANDLE_MIN.wide) end
end

-- The handle for a mover, created on first use; sized and placed over its frame (at least 24 x 14, so a thin bar
-- can still be grabbed without its handle spilling onto the frame above it, and a narrow banner's handle keeps
-- its own width instead of spilling onto its neighbours, as the Standards layout's 30-apart banners need). The handle is drawn at UIParent's
-- scale with the frame's size on screen, so its label stays readable and its grab minimum holds at any Scale %.
-- A mover whose frame draws past its own rect sets m.insets (SetClampRectInsets' left, right, top, bottom, in
-- the frame's units), so the handle can't be dropped where that part would leave the screen. A frame of the
-- game's (the chat window) may have a secret size or scale: the handle then takes its grab minimum.
local function handleFor(m)
  m.handle = m.handle or createHandle(m)
  local f = m.frame
  local s = ns.PlainNumber(f:GetScale()) or 1
  m.handle:SetSize(handleWidth(f, s), math.max((ns.PlainNumber(f:GetHeight()) or 0) * s, ns.HANDLE_MIN.height))
  if m.insets then m.handle:SetClampRectInsets(m.insets[1] * s, m.insets[2] * s, m.insets[3] * s, m.insets[4] * s) end
  anchor(m.handle, m)
  ns.ShowCoords(m)
  roomForLabel(m.handle)
  return m.handle
end

-- Puts a mover's frame where it belongs now (and its handle, sized to it, in unlock mode).
function ns.PlaceMover(key)
  local m = movers[key]
  if not m then return end
  place(m)
  if m.handle then
    handleFor(m)
    ns.ShowCoords(m)
  end
end

-- Scale and opacity ---------------------------------------------------------------------

-- Saves a mover's scale or opacity (field "scale" or "alpha", to the hundredth,
-- clamped to range; 1 is saved as unset) and applies it, its handle following.
local function setLook(key, field, value, range)
  local m = movers[key]
  if not m or type(value) ~= "number" then return end
  value = LY.Within(math.floor(value * 100 + 0.5) / 100, range.min, range.max)
  entry(key)[field] = value ~= 1 and value or nil
  place(m)
  if m.handle then handleFor(m) end
  ns.MoverChanged(key)
end

-- Sets a mover's scale (0.5 to 2); its frame grows or shrinks around its anchor point.
function ns.SetMoverScale(key, scale)
  setLook(key, "scale", scale, ns.MOVER_SCALE)
end

-- Sets a mover's opacity (0.1 to 1).
function ns.SetMoverAlpha(key, alpha)
  setLook(key, "alpha", alpha, ns.MOVER_ALPHA)
end

-- Lock / unlock -----------------------------------------------------------------------

-- Shows a mover's handle on its strata: the one given, else its own (handleStrata).
function showHandle(m, strata)
  local h = handleFor(m)
  h:SetFrameStrata(strata or handleStrata(m.frame))
  h:Show()
end

-- Marks the frames unlocked and shows every handle on strata (nil: each handle's own).
local function showAllHandles(strata)
  unlocked = true
  tellUnlockListeners()
  for _, key in ipairs(order) do showHandle(movers[key], strata) end
end

-- Brings Edit Mode's note back when the handles come up while Edit Mode is still open (a lock inside it put it away).
local function showEditNote()
  if not (editModeNote and editModeNote.editOpen) then return end
  fitEditNote(editModeNote)
  editModeNote:Show()
end

-- Shows every handle and the grid, and remembers every spot for Exit without saving (Core/UnlockBar.lua): an unlock
-- begun inside the game's Edit Mode ends Edit Mode's hold first, so the spots remembered are the ones as of now.
-- Refused in combat.
function ns.Unlock()
  if ns.InCombat() then return false end
  local fromEditMode = editUnlocked
  editUnlocked = false
  if fromEditMode then ns.UnlockEnded() end
  ns.UnlockStarted()
  showAllHandles(nil)
  showEditNote()
  local options = ns.MoverOptions()
  if options.grid then ns.ShowGrid(options.gridSize) end
  return true
end

-- Unlock for the game's Edit Mode: every handle goes on HIGH, so Edit Mode's window (DIALOG) stays over
-- them all, and there is no grid (the game draws its own). Refused in combat.
function ns.UnlockForEditMode()
  if ns.InCombat() then return false end
  ns.UnlockStartedForEditMode()
  showAllHandles("HIGH")
  return true
end

-- Hides every handle, the grid and unlock mode's bar, keeping every change.
function ns.Lock()
  unlocked, editUnlocked = false, false
  tellUnlockListeners()
  ns.UnlockEnded()
  selectMover(nil)
  if ns.CloseMoverPopover then ns.CloseMoverPopover() end
  for _, m in pairs(movers) do
    if m.handle then m.handle:Hide() end
  end
  if editModeNote then editModeNote:Hide() end
  ns.HideGrid()
end

-- Gives a let-go mover's frame the alpha its module last gave it, without the mover's opacity on top.
local function unfade(m)
  if not m.ownAlpha then return end
  vgFading[m.frame] = true
  m.frame:SetAlpha(m.ownAlpha)
  vgFading[m.frame] = false
end

-- The movers' order without one key.
local function orderWithout(key)
  local kept = {}
  for _, k in ipairs(order) do if k ~= key then kept[#kept + 1] = k end end
  return kept
end

-- Takes a stopped module's mover out of unlock mode (Core/ModuleScope.lua): its handle hides and it leaves the
-- movers the handles, the resets and the Layout card walk. Its saved spot stays in the profile, so the frame comes
-- back where it was when the module starts again and registers it (ns.Mover gives it its handle back).
---@param key string
function ns.ReleaseMover(key)
  local m = movers[key]
  if not m then return end
  if m.handle then m.handle:Hide() end
  if ns.CloseMoverPopoverFor then ns.CloseMoverPopoverFor(key) end
  unfade(m)
  if selected == m then selectMover(nil) end
  released[key], movers[key] = m, nil
  order = orderWithout(key)
  listChanged()
end

-- True while the handles are showing.
function ns.Unlocked()
  return unlocked
end

-- Forgets one mover's saved position, scale, opacity and links and puts its frame (and handle) back.
local function resetOne(k)
  saved()[k] = nil
  ns.PlaceMover(k)
  ns.MoverChanged(k)
end

-- Drops the saved entries of frames not registered this session (their module is off), so "all" really is all.
local function forgetUnregistered()
  local spots = saved()
  for k in pairs(spots) do
    if not movers[k] then spots[k] = nil end
  end
end

-- Forgets a saved position, scale, opacity and links (or all with "all", switched-off modules' too) and puts frames back. Returns how many.
function ns.ResetMovers(key)
  local n = 0
  if key == "all" then forgetUnregistered() end
  for _, k in ipairs(order) do
    if key == "all" or key == k then
      resetOne(k)
      n = n + 1
    end
  end
  if key == "all" then ns.Witness("3.5", ns.MoversPlaced()) end
  return n
end

-- The module that made a frame movable (the one being built when it registered, or the scope's), or nil when
-- that is not known (a frame registered later, outside its module's start).
---@param key string
---@return string|nil
function ns.MoverOwner(key)
  return movers[key] and movers[key].owner
end

-- Whether a mover has a spot the player gave it (a drag or a nudge, saved as a point on the screen): not a default or a
-- link, which are worked out again from other frames' sizes and places that may have changed since it was placed.
local function ownSpot(m)
  local p = saved()[m.key]
  return type(p) == "table" and p.rel == nil and POINTS[p.point] ~= nil
end

-- Whether a mover's frame stands where anchor() put it: its first anchor on UIParent at the point its saved spot
-- gives, its offsets the spot's within a unit; a frame whose offsets the client hides passes.
local function standsAt(m)
  local point, relPoint, x, y = pointFor(m)
  local p, rel, rp, fx, fy = m.frame:GetPoint(1)
  local s = ns.PlainNumber(m.frame:GetScale()) or 1
  fx, fy = ns.PlainNumber(fx), ns.PlainNumber(fy)
  if not (fx and fy) then return true end
  return p == point and rel == UIParent and rp == relPoint and math.abs(fx * s - x) <= 1 and math.abs(fy * s - y) <= 1
end

-- The first mover that `counts` and doesn't stand at its spot, in words; nil when every one does.
local function strayAmong(counts)
  for _, key in ipairs(order) do
    local m = movers[key]
    if counts(m) and not standsAt(m) then return ns.Format("{frame} does not stand at its saved spot", { frame = m.label }) end
  end
end

-- Test mode's check of the movable frames (docs/SMOKE-TEST.md 3.2, 3.7): true when every one with a spot the player
-- gave it stands there, else false and the first that doesn't, in words; nil in a fight, where a frame placed waits.
---@return boolean|nil ok
---@return string|nil why
function ns.MoversAtSpots()
  if ns.InCombat() then return nil end
  local why = strayAmong(ownSpot)
  return why == nil, why
end

-- Test mode's check right after every frame was put back on its default (docs/SMOKE-TEST.md 3.5): each one stands
-- where anchor() just placed it; nil in a fight.
---@return boolean|nil ok
---@return string|nil why
function ns.MoversPlaced()
  if ns.InCombat() then return nil end
  local why = strayAmong(function() return true end)
  return why == nil, why
end

-- Mover keys and labels, in registration order.
function ns.MoverList()
  local out = {}
  for i, key in ipairs(order) do
    out[i] = { key = key, label = movers[key].label }
  end
  return out
end

-- Entering combat locks: dragging can't move protected frames mid-fight.
ns.On("PLAYER_REGEN_DISABLED", function()
  if not unlocked then return end
  local fromEditMode = editUnlocked
  ns.Lock()
  local locked = not ns.Unlocked()
  ns.AfterCombat(function() ns.Witness("3.3", locked, "the frames were still unlocked after the fight began") end, "test mode 3.3")
  if fromEditMode then return editHandlesAfterFight() end
  ns.Chat(L["Frames locked for the fight. Try /vg unlock again after it."])
end)
