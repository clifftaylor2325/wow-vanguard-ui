-- Move in: the way from the UI you have now to Vanguard's without losing where everything was. Point at a piece of
-- your old UI (any frame on screen, from any addon or the game), click it, and say what it is (This is my... Player,
-- Target, Party, Chat, Minimap and so on): Vanguard's piece takes that spot, and for a frame that can grow, that size
-- (its mover's scale). Your old frame is untouched; Put back returns Vanguard's piece to where it was, and Next frame
-- points again. Done (or Escape) ends, and chat says how to switch the old addon off when you are happy (the game's
-- AddOns list). Out of combat only: a fight ends it at once. It reads only where a frame is and how big, which the game
-- allows for any frame an addon may see (EnumerateFrames lists every frame that is not forbidden); it never reads
-- another addon's settings and names no addon. The button is under General → Layout, and /vg movein does the same.

local ADDON, ns = ...
local L = ns.L

local T, O = ns.Theme, ns.Options

local MI = ns.Module("MoveIn", { defaults = {}, live = true })

O.MODULE_INFO.MoveIn = { L["Move in"], L["Point at each piece of your old UI and Vanguard's piece takes its spot and size."] }

-- How often the pointing looks under the mouse (seconds; a walk over every frame), the smallest frame it picks (units
-- each side), the largest share of the screen a frame may cover and still be picked, the panel's width, and the most
-- steps the mouse wheel takes out to the frames round the one under the mouse.
MI.EVERY, MI.MIN, MI.MOST, MI.WIDTH, MI.OUT = 0.2, 16, 0.6, 420, 8
-- How a scale is rounded (to the nearest twentieth) and the chips per line under This is my...
MI.STEP, MI.CHIPS = 20, 4

-- The pieces Vanguard can put in an old frame's place: the mover, its name on the chip, where it lines up with the old
-- frame (its centre, or a corner for a group that grows from one), and whether it takes the old frame's size.
MI.PIECES = {
  { key = "uf_player", label = L["Player"], grow = true },
  { key = "uf_target", label = L["Target"], grow = true },
  { key = "uf_focus", label = L["Focus"], grow = true },
  { key = "uf_party1", label = L["Party"], align = "TOPLEFT" },
  { key = "raid", label = L["Raid"], align = "TOPLEFT" },
  { key = "chat", label = L["Chat"], align = "BOTTOMLEFT" },
  { key = "minimap", label = L["Minimap"], grow = true },
  { key = "bar1", label = L["Action bar 1"], grow = true },
  { key = "cast_player", label = L["Cast bar"], grow = true },
}

-- The phase ("point", "choose", "placed"; nil while off), the frame picked or under the mouse, how many steps out the
-- wheel took, the last placing ({ key, before }) and how many pieces moved in this run.
MI.phase, MI.hit, MI.out, MI.last, MI.moved = nil, nil, 0, nil, 0
-- How far (units) a placed frame may stand from its spot on the old one before Test mode calls it a problem (rounding).
MI.NEAR = 2

-- Finding the frame under the mouse ----------------------------------------------------------------------

-- A number the client gives plainly, else nil (a secret or nothing).
local function plain(v)
  return ns.PlainNumber(v)
end

-- A frame's rect in UIParent's units, or nil (Core/Layout.lua).
MI.RectOf = ns.Layout.FrameRect

-- Whether a frame is Move in's own or one of Vanguard's placed frames, or sits inside one (walking up its parents).
local function ours(f)
  local depth = 0
  while f and depth < 30 do
    if f == MI.cover or MI.own[f] then return true end
    f, depth = f:GetParent(), depth + 1
  end
  return false
end

-- Whether the mouse is over a frame Move in may pick: shown, not forbidden, mouse-enabled and not Vanguard's (the
-- world itself is too big to pick, areaOf).
local function pickable(f)
  if type(f.IsForbidden) == "function" and ns.IsTrue(f:IsForbidden()) then return false end
  if f == UIParent or not ns.IsTrue(f:IsVisible()) then return false end
  return ns.IsTrue(f:IsMouseEnabled()) and ns.IsTrue(f:IsMouseOver()) and not ours(f)
end

-- A picked frame's area, or nil when it is too small, too big (a frame over most of the screen) or can't be measured.
-- screen is UIParent's rect, measured once by a caller that asks for many frames.
local function areaOf(f, screen)
  local r = MI.RectOf(f)
  screen = screen or MI.RectOf(UIParent)
  if not (r and screen) or r.w < MI.MIN or r.h < MI.MIN then return nil end
  local a = r.w * r.h
  if a > MI.MOST * screen.w * screen.h then return nil end
  return a
end

-- The smallest pickable frame under the mouse (a frame inside another wins over it), or nil. The game's own mouse focus
-- can't say: the cover has the mouse while pointing, so every frame is walked (each tick, cheap checks first).
function MI.Under()
  local best, bestArea
  local f, screen = EnumerateFrames(), MI.RectOf(UIParent)
  while f do
    local a = pickable(f) and areaOf(f, screen)
    if a and (not bestArea or a < bestArea) then best, bestArea = f, a end
    f = EnumerateFrames(f)
  end
  return best
end

-- The frame `steps` out from f (its parents), short of UIParent, and how many steps that took.
local function outFrom(f, steps)
  local taken = 0
  while taken < steps do
    local up = f:GetParent()
    if not up or up == UIParent or not areaOf(up) then break end
    f, taken = up, taken + 1
  end
  return f, taken
end

-- Placing a piece ----------------------------------------------------------------------------------------

-- The pieces whose frames Vanguard draws on this character now (their module on).
function MI.Pieces()
  local out = {}
  for _, p in ipairs(MI.PIECES) do
    if ns.MoverFrame(p.key) then out[#out + 1] = p end
  end
  return out
end

-- The scale that makes a piece's frame (own size w x h at scale 1, `base` its scale against UIParent) fill the old
-- rect: the smaller of the two fits, to a twentieth, within the movers' range.
local function fitScale(old, w, h, base)
  local s = math.min(old.w / (w * base), old.h / (h * base))
  s = math.floor(s * MI.STEP + 0.5) / MI.STEP
  return math.max(ns.MOVER_SCALE.min, math.min(ns.MOVER_SCALE.max, s))
end

-- Where a piece's frame of size w x h goes against the old rect: its centre on the old one's, or the corner it lines
-- up by on the same corner.
local function lineUp(old, w, h, align)
  local left = old.left + (old.w - w) / 2
  local bottom = old.bottom + (old.h - h) / 2
  if align == "TOPLEFT" then left, bottom = old.left, old.bottom + old.h - h end
  if align == "BOTTOMLEFT" then left, bottom = old.left, old.bottom end
  return { left = left, bottom = bottom, w = w, h = h }
end

-- The piece's frame's own size and its scale against UIParent apart from its mover's scale.
local function sizeOf(p)
  local f = ns.MoverFrame(p.key)
  local mine = ns.MoverLook(p.key)
  local s, ui = plain(f:GetEffectiveScale()) or 1, plain(UIParent:GetEffectiveScale()) or 1
  return plain(f:GetWidth()) or 0, plain(f:GetHeight()) or 0, s / ui / mine
end

-- Puts a piece's frame on the old rect (scaled to it when it grows), saved as its mover's spot; remembers what it had.
function MI.Place(p, old)
  local w, h, base = sizeOf(p)
  if w <= 0 or h <= 0 then return false end
  local entry = ns.Settings("positions")[p.key]
  MI.last = { key = p.key, before = type(entry) == "table" and ns.Copy(entry) or nil }
  local scale = p.grow and fitScale(old, w, h, base) or ns.MoverLook(p.key)
  if p.grow then ns.SetMoverScale(p.key, scale) end
  local screen = MI.RectOf(UIParent)
  local point, x, y = ns.Layout.Anchor(lineUp(old, w * base * scale, h * base * scale, p.align), screen)
  ns.SetMoverPoint(p.key, point, point, x, y)
  return true
end

-- Test mode's check of a placing (docs/SMOKE-TEST.md 33.1202): the piece's frame stands where Place put it on the old
-- rect, its centre on the old one's (or the corner it lines up by), within MI.NEAR units (true); else false and how
-- far off; nil when the client can't say where the frame is.
---@return boolean|nil ok
---@return string|nil why
function MI.Landed(p, old)
  local r = MI.RectOf(ns.MoverFrame(p.key))
  if not r then return nil end
  local want = lineUp(old, r.w, r.h, p.align)
  local dx, dy = math.abs(r.left - want.left), math.abs(r.bottom - want.bottom)
  if dx <= MI.NEAR and dy <= MI.NEAR then return true end
  local off = { piece = p.label, dx = math.floor(dx + 0.5), dy = math.floor(dy + 0.5) }
  return false, ns.Format("{piece} stands {dx} x {dy} units away from the frame picked", off)
end

-- Put back: the last piece placed goes back to the spot, scale and links it had.
function MI.PutBack()
  local last = MI.last
  if not last then return end
  ns.Settings("positions")[last.key] = last.before
  ns.PlaceMover(last.key)
  ns.MoverChanged(last.key)
  MI.last, MI.moved = nil, math.max(0, MI.moved - 1)
  MI.Point()
end

-- The panel ----------------------------------------------------------------------------------------------

-- A button on the panel at its foot, left of `right` (the panel's right edge when nil), running fn.
local function footButton(panel, label, fn, right)
  local b = ns.WidenToLabel(ns.DialogButton(panel, label, 0))
  b:SetHeight(T.CONTROL_H)
  if right then b:SetPoint("RIGHT", right, "LEFT", -T.SPACE.gap, 0) else b:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, T.SPACE.pad) end
  b:SetScript("OnClick", ns.Guard("click move in", fn))
  return b
end

-- The panel's buttons: Done always; Put back and Next frame once a piece is placed; Point again while choosing.
local function buildButtons(panel)
  panel.done = footButton(panel, L["Done"], function() MI.Stop() end)
  panel.next = footButton(panel, L["Next frame"], function() MI.Point() end, panel.done)
  panel.back = footButton(panel, L["Put back"], MI.PutBack, panel.next)
  panel.again = footButton(panel, L["Point again"], function() MI.Point() end, panel.done)
end

-- The panel across the top: what to do now, the chips under This is my..., and the buttons.
local function buildPanel(cover)
  local panel = T.Panel(CreateFrame("Frame", nil, cover), { raised = true, shadow = true })
  panel:SetWidth(MI.WIDTH)
  panel:SetPoint("TOP", 0, -T.SPACE.section * 2)
  panel:SetFrameLevel(cover:GetFrameLevel() + 10)
  panel.text = T.Text(panel:CreateFontString(nil, "OVERLAY"), "label", "text")
  panel.text:SetPoint("TOPLEFT", T.SPACE.pad, -T.SPACE.pad)
  panel.text:SetPoint("RIGHT", -T.SPACE.pad, 0)
  panel.text:SetJustifyH("LEFT")
  buildButtons(panel)
  return panel
end

-- Chip i, made the first time: a button that puts that piece in the picked frame's place.
local function chip(panel, i)
  panel.chips = panel.chips or {}
  if panel.chips[i] then return panel.chips[i] end
  local b = ns.DialogButton(panel, "", (MI.WIDTH - 2 * T.SPACE.pad - (MI.CHIPS - 1) * T.SPACE.gap) / MI.CHIPS)
  b:SetHeight(T.CONTROL_H)
  local row, col = math.floor((i - 1) / MI.CHIPS), (i - 1) % MI.CHIPS
  b:SetPoint("TOPLEFT", panel.text, "BOTTOMLEFT", col * (b:GetWidth() + T.SPACE.gap), -T.SPACE.gap - row * (T.CONTROL_H + T.SPACE.gap))
  b:SetScript("OnClick", ns.Guard("click move in piece", function() MI.Choose(b.piece) end))
  panel.chips[i] = b
  return b
end

-- Shows a chip for each piece while choosing, none otherwise; returns how many lines of chips show.
local function paintChips(panel)
  local pieces = MI.phase == "choose" and MI.Pieces() or {}
  for i, p in ipairs(pieces) do
    local b = chip(panel, i)
    b.piece = p
    b.text:SetText(p.label)
    b:Show()
  end
  for i = #pieces + 1, #(panel.chips or {}) do panel.chips[i]:Hide() end
  return math.ceil(#pieces / MI.CHIPS)
end

-- The panel's words for each phase.
local function phaseText()
  if MI.phase == "choose" then return L["This is my..."] end
  if MI.phase == "placed" then
    return ns.Format(L["Vanguard's {piece} now stands there. Your old one is untouched until you switch it off."], { piece = MI.lastLabel or "" })
  end
  return L["Move in: point at a piece of your old UI and click it. The mouse wheel takes the frame around it. Escape ends."]
end

-- Paints the panel for the phase now: words, chips, the buttons that apply, and its height.
local function paintPanel()
  local panel = MI.cover.panel
  panel.text:SetText(phaseText())
  local lines = paintChips(panel)
  panel.back:SetShown(MI.phase == "placed" and MI.last ~= nil)
  panel.next:SetShown(MI.phase == "placed")
  panel.again:SetShown(MI.phase == "choose")
  local chips = lines > 0 and (lines * (T.CONTROL_H + T.SPACE.gap) + T.SPACE.gap) or 0
  panel:SetHeight(2 * T.SPACE.pad + panel.text:GetStringHeight() + chips + T.SPACE.gap + T.CONTROL_H + T.SPACE.pad)
end

-- The cover --------------------------------------------------------------------------------------------

-- The outline round the frame under the mouse or picked, over it: placed where the frame is drawn, never anchored to
-- it (another addon's frame may be secure, and an outline anchored to it would be protected too).
local function showOutline()
  local outline, r = MI.cover.outline, MI.hit and MI.RectOf(MI.hit)
  outline:SetShown(r ~= nil)
  if not r then return end
  outline:ClearAllPoints()
  outline:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", r.left, r.bottom)
  outline:SetSize(r.w, r.h)
end

-- The cover's clicks (the left button picks) and wheel, and its end: a hide (Escape, Done, a fight) ends the run.
local function takeMouse(cover)
  cover:EnableMouse(true)
  cover:EnableMouseWheel(true)
  cover:SetScript("OnMouseUp", ns.Guard("click move in", function(_, button) if button == "LeftButton" then MI.Click() end end))
  cover:SetScript("OnMouseWheel", ns.Guard("wheel move in", function(_, delta) MI.Wheel(delta) end))
  cover:SetScript("OnHide", ns.Guard("hide move in", function() MI.Ended() end))
  ns.CloseOnEscape(cover)
end

-- The cover over the whole screen that takes the clicks while pointing, with its outline and panel (which keeps its
-- own clicks, so a click on its text picks nothing under it); made once.
local function buildCover()
  local cover = CreateFrame("Frame", "Vanguard_MoveIn", UIParent)
  cover:SetAllPoints(UIParent)
  cover:SetFrameStrata("FULLSCREEN_DIALOG")
  takeMouse(cover)
  cover.outline = T.Panel(CreateFrame("Frame", nil, cover), { accent = true, noBg = true })
  cover.panel = buildPanel(cover)
  cover.panel:EnableMouse(true)
  cover:Hide()
  return cover
end

-- The run ------------------------------------------------------------------------------------------------

-- Vanguard's placed frames, which pointing passes over.
local function ownFrames()
  local own = {}
  for _, m in ipairs(ns.MoverList()) do
    local f = ns.MoverFrame(m.key)
    if f then own[f] = true end
  end
  return own
end

-- Starts a run: refused in a fight and while the module is off; a run already open goes on.
function MI.Start()
  if MI.cover and MI.cover:IsShown() then return end
  if not ns.ModuleLive("MoveIn") then return ns.Chat(L["Move in is off (/vg > Modules)."]) end
  if ns.InCombat() then return ns.Chat(L["Move in waits until the fight is over."]) end
  O.Hide()
  MI.cover = MI.cover or buildCover()
  MI.own, MI.moved, MI.last = ownFrames(), 0, nil
  MI.cover:Show()
  MI.Point()
end

-- Pointing: the frame under the mouse is looked for and outlined.
function MI.Point()
  MI.phase, MI.hit, MI.out = "point", nil, 0
  paintPanel()
  MI.Tick()
end

-- The ticker's work while pointing: the frame under the mouse now, the wheel's steps out from it.
function MI.Tick()
  if MI.phase ~= "point" then return end
  local under = MI.Under()
  if under ~= MI.base then MI.base, MI.out = under, 0 end
  MI.hit = under and outFrom(under, MI.out)
  showOutline()
end

-- The wheel while pointing: up takes the frame round the one under the mouse, down comes back in.
function MI.Wheel(delta)
  if MI.phase ~= "point" or not MI.base then return end
  local _, taken = outFrom(MI.base, MI.out + (delta > 0 and 1 or 0))
  MI.out = delta > 0 and math.min(taken, MI.OUT) or math.max(0, MI.out - 1)
  MI.hit = outFrom(MI.base, MI.out)
  showOutline()
end

-- A click on the cover: while pointing, the frame outlined is picked and This is my... asks what it is.
function MI.Click()
  if MI.phase ~= "point" or not MI.hit then return end
  MI.picked = MI.RectOf(MI.hit)
  if not MI.picked then return end
  MI.phase = "choose"
  paintPanel()
end

-- A chip: that piece takes the picked frame's place (out of combat), and the panel says so.
function MI.Choose(p)
  if MI.phase ~= "choose" or ns.InCombat() or not MI.Place(p, MI.picked) then return end
  MI.moved, MI.lastLabel, MI.phase = MI.moved + 1, p.label, "placed"
  paintPanel()
  ns.Witness("33.1202", MI.Landed(p, MI.picked))
end

-- Ends the run (the cover's hide runs MI.Ended).
function MI.Stop()
  if MI.cover then MI.cover:Hide() end
end

-- The cover went (Done, Escape, a fight): the run is over, and chat says what moved and what is left to do.
function MI.Ended()
  local moved = MI.moved
  MI.phase, MI.hit, MI.base, MI.picked, MI.moved, MI.own = nil, nil, nil, nil, 0, nil
  if moved == 0 then return end
  local words = L["Moved in: {count} frame(s). Your old ones are untouched: switch their addon off in the AddOns list when you're happy."]
  ns.Chat(ns.Format(words, { count = moved }))
end

-- Module entry point (Core/Modules.lua): the pointing's ticker, and a fight ends the run.
function MI.Enable(_, scope)
  scope:Every("move in", MI.EVERY, MI.Tick)
  scope:On("PLAYER_REGEN_DISABLED", MI.Stop)
end

-- The module going off mid-session: the run ends.
function MI.Disable()
  MI.Stop()
end
