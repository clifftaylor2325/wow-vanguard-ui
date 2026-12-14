-- Check-up: the Check my setup button at the top of General → Common problems (Core/OptionsFixes.lua) runs a few checks
-- of your setup and lists only the ones that found something, each with the fix (docs/design/PLAYER-NEEDS.md E1 made
-- the tab; this makes it check itself). A fix opens the page or window that fixes it, or does the one safe thing
-- (Resume, a reload offer); fixes that change settings go through their own rows, so Undo covers them. Keys and bar
-- contents are never changed for you: that fix only opens Key setup's page. The list lasts until the next check.

local ADDON, ns = ...
local L = ns.L

local O = ns.Options

local C = {}
ns.Checkup = C

-- How much of the smaller of two frames must lie under the other to count as an overlap, and how much counts as one
-- sitting inside the other (a bar on its strip, which is how it's meant to be); how far past the screen's edge (units)
-- a frame may reach.
C.OVERLAP, C.INSIDE, C.EDGE = 0.2, 0.95, 2

-- Frames ---------------------------------------------------------------------------------------------

-- A frame's box in screen pixels { l, r, b, t, area }, or nil when it doesn't show or the client hides its numbers.
local function box(f)
  if not (f and ns.IsTrue(f:IsVisible())) then return nil end
  local s, l, b = ns.PlainNumber(f:GetEffectiveScale()), ns.PlainNumber(f:GetLeft()), ns.PlainNumber(f:GetBottom())
  local w, h = ns.PlainNumber(f:GetWidth()), ns.PlainNumber(f:GetHeight())
  if not (s and l and b and w and h) or w * h <= 0 then return nil end
  return { l = l * s, r = (l + w) * s, b = b * s, t = (b + h) * s, area = w * h * s * s }
end

-- The movable frames that show, each { label, box }.
local function shownMovers()
  local out = {}
  for _, m in ipairs(ns.MoverList()) do
    local f = ns.MoverFrame(m.key)
    local b = box(f)
    if b then out[#out + 1] = { label = m.label, box = b, frame = f } end
  end
  return out
end

-- How much of the smaller box lies under the other (0 to 1).
local function shared(a, b)
  local w = math.min(a.r, b.r) - math.max(a.l, b.l)
  local h = math.min(a.t, b.t) - math.max(a.b, b.b)
  if w <= 0 or h <= 0 then return 0 end
  return w * h / math.min(a.area, b.area)
end

-- True when two movable frames overlap by mistake: enough to hide part of one, not so much that one sits inside the
-- other.
local function clash(a, b)
  local part = a.frame ~= b.frame and shared(a.box, b.box) or 0
  return part >= C.OVERLAP and part < C.INSIDE
end

-- The first two movable frames that overlap, or nil.
local function overlapping()
  local list = shownMovers()
  for i = 1, #list do
    for j = i + 1, #list do
      if clash(list[i], list[j]) then return list[i], list[j] end
    end
  end
end

-- True when a box reaches past the screen's box by more than C.EDGE units.
local function pastEdge(b, screen, s)
  local edge = C.EDGE * s
  return b.l < screen.l - edge or b.r > screen.r + edge or b.b < screen.b - edge or b.t > screen.t + edge
end

-- The first movable frame that reaches off the screen, or nil.
local function offScreen()
  local screen, s = box(UIParent), ns.PlainNumber(UIParent:GetEffectiveScale()) or 1
  if not screen then return nil end
  for _, m in ipairs(shownMovers()) do
    if pastEdge(m.box, screen, s) then return m end
  end
end

-- The bar buttons that hold something but have no key.
local function unboundButtons()
  local AB, n = ns.GetModule("ActionBars"), 0
  if not (AB and ns.ModuleLive("ActionBars")) then return 0 end
  for _, b in ipairs(AB.buttons or {}) do
    local used = ns.IsTrue(b:IsVisible()) and ns.IsTrue(C_ActionBar.HasAction(AB.ActionSlot(b)))
    if used and b.binding and GetBindingKey(b.binding) == nil then n = n + 1 end
  end
  return n
end

-- The checks ------------------------------------------------------------------------------------------

-- Opens a fix on its options row, as a Common problems row does (the page alone when this client has no such row).
local function openRow(page, caption)
  return function() O.Fixes.Open({ caption, page, caption }) end
end

-- Unlocks the frames to move them, with the bar that brings the window back.
local function moveFrames()
  ns.UnlockFromOptions(O.current)
end

-- Each check: nil when all is well, else { the problem, the fix's name, what the fix does, a tip }.
C.CHECKS = {
  -- Two frames overlap.
  function()
    local a, b = overlapping()
    if not a then return nil end
    return {
      ns.Format(L["{one} and {two} overlap"], { one = a.label, two = b.label }),
      L["Move frames"],
      moveFrames,
      L["Drag one of them clear, or right-click it for exact offsets."]
    }
  end,
  -- A frame reaches off the screen.
  function()
    local m = offScreen()
    if not m then return nil end
    return { ns.Format(L["{frame} is partly off screen"], { frame = m.label }), L["Move frames"], moveFrames, L["Drag it back onto the screen."] }
  end,
  -- The UI scale makes the layout wider than the screen.
  function()
    if not ns.Setup.OfferFit() then return nil end
    return {
      L["Your UI is larger than this screen needs"],
      L["Fit my screen"],
      openRow("general", "Fit my screen"),
      L["Fit my screen, under Graphics on General's Layout tab, sets a UI scale your layout fits."]
    }
  end,
  -- Another addon does a job a Vanguard part also does, and nobody has chosen yet (Modules/Coexist.lua).
  function()
    local CX = ns.GetModule("Coexist")
    local pending = CX and ns.ModuleLive("Coexist") and CX.Pending() or {}
    if #pending == 0 then return nil end
    return {
      ns.Format(L["Another addon also draws {what}"], { what = pending[1].what }),
      L["Choose"],
      function() O.Show("modules") end,
      L["The Modules page asks which of the two to keep."]
    }
  end,
  -- Bar buttons that hold something have no key.
  function()
    local n = unboundButtons()
    if n == 0 then return nil end
    return {
      ns.Format(L["{count} bar buttons have no key"], { count = n }),
      L["Key setup"],
      openRow("actionbars", "Set up keys"),
      L["Opens key setup's page. Nothing is bound for you."]
    }
  end,
  -- Errors caught this session before this check-up began (one that fails here is not its own finding).
  function()
    local n = C.errorsBefore
    if n == 0 then return nil end
    return {
      ns.Format(L["{count} errors caught this session"], { count = n }),
      L["Show errors"],
      function() SlashCmdList.VANGUARD("errors") end,
      L["Lists them to copy into a bug report."]
    }
  end,
  -- Parts paused after repeated errors.
  function()
    if #ns.paused == 0 then return nil end
    return {
      ns.Format(L["{count} parts paused after errors"], { count = #ns.paused }),
      L["Resume"],
      function() ns.ResumePaused() C.Run() end,
      L["Runs them again. A reload does the same."]
    }
  end,
  -- Changes that wait for a reload.
  function()
    local waiting = O.WaitingText(O.ReloadWaiting())
    if not waiting then return nil end
    return { L["Some changes wait for a reload"], L["Reload"], function() ns.OfferReload(waiting) end, waiting }
  end,
}

-- Runs every check (one that fails is skipped and kept in /vg errors) and keeps what they found, then shows it when the
-- Common problems tab is on screen.
function C.Run()
  C.found, C.errorsBefore = {}, ns.LoudErrorCount()
  for _, check in ipairs(C.CHECKS) do
    local ok, item = ns.Try("check my setup", check)
    if ok and item then C.found[#C.found + 1] = item end
  end
  local window = O.Frame()
  if window and window:IsShown() and O.current == "general" then O.RebuildPage("general") end
  ns.Witness("33.1169", ns.LoudErrorCount() == C.errorsBefore, "a check of Check my setup failed")
end
