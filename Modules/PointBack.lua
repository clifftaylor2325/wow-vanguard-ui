-- Point back: What's this? the other way round. Hover a row in Vanguard's options and the frames that row changes
-- light up on your screen, an accent outline round each, so you can see what a setting is about before you touch it.
-- A row's frames are those its module placed (the movers it made, Core/Movers.lua): a setting's row lights its module's
-- frames, a module's switch on the Modules page lights that module's. Only frames on screen light; a row whose module
-- places none lights nothing. Out of combat only: a fight puts the outlines away. It changes nothing.

local ADDON, ns = ...
local L = ns.L

local T, O = ns.Theme, ns.Options

local PB = ns.Module("PointBack", { defaults = {}, live = true })

O.MODULE_INFO.PointBack = { L["Point back"], L["Hover a row in the options and the frames it changes light up on your screen."] }

-- The outlines lit now (made as needed, kept for the next hover).
PB.outlines = {}

-- The module a row is about: a module switch's own (the Modules page), else the module whose setting the row reads.
function PB.ModuleOf(row)
  if row[1] == "module" then return row[7] end
  return (O.SettingOf(O.GetterOf(row)))
end

-- The frames a module placed that show now, in the movers' order.
function PB.FramesOf(name)
  local out = {}
  for _, m in ipairs(ns.MoverList()) do
    local f = ns.MoverOwner(m.key) == name and ns.MoverFrame(m.key)
    if f and ns.IsTrue(f:IsVisible()) then out[#out + 1] = f end
  end
  return out
end

-- Outline i, made the first time: an accent edge with no fill, over everything but tooltips, deaf to the mouse. It is
-- placed on UIParent where the frame is drawn, never anchored to it: most of Vanguard's frames are secure, and an
-- outline anchored to one would be protected in a fight too.
local function outline(i)
  if PB.outlines[i] then return PB.outlines[i] end
  local f = T.Panel(CreateFrame("Frame", nil, UIParent), { accent = true, noBg = true })
  f:SetFrameStrata("FULLSCREEN_DIALOG")
  f:EnableMouse(false)
  f:Hide()
  PB.outlines[i] = f
  return f
end

-- Puts every outline away.
function PB.Clear()
  for _, f in ipairs(PB.outlines) do f:Hide() end
end

-- Lights the frames a row is about, out of combat and while the module runs.
function PB.Light(row)
  PB.Clear()
  local name = PB.scope and PB.scope:Running() and not ns.InCombat() and PB.ModuleOf(row)
  if not name then return end
  local lit = 0
  for _, frame in ipairs(PB.FramesOf(name)) do
    local r = ns.Layout.FrameRect(frame)
    if r then lit = lit + 1 PB.Place(outline(lit), r) end
  end
  if lit > 0 then ns.Witness("33.1203") end
end

-- Puts an outline over a rect in UIParent's units and shows it.
function PB.Place(f, r)
  f:ClearAllPoints()
  f:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", r.left, r.bottom)
  f:SetSize(r.w, r.h)
  f:Show()
end

-- An options row's hover (O.ROW_HOVER): entering lights its frames, leaving puts them away.
function PB.Hover(row, over)
  if over then return PB.Light(row) end
  PB.Clear()
end
O.ROW_HOVER[#O.ROW_HOVER + 1] = PB.Hover

-- Module entry point (Core/Modules.lua): a fight puts the outlines away.
function PB.Enable(_, scope)
  scope:On("PLAYER_REGEN_DISABLED", PB.Clear)
end

-- The module going off mid-session: the outlines go.
function PB.Disable()
  PB.Clear()
end
