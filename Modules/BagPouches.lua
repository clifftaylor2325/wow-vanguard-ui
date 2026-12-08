-- Bag pouches (part of the Bags module): the bags the game keeps out of its combined bag open as windows of their own:
-- the fifth bag slot (where a herb pouch can go) and the keyring (ContainerFrame_IsGenericHeldBag in
-- Blizzard_UIPanels_Game Mainline/ContainerFrame.lua takes bags 0 to 4 only). While the combined bag shows its cards,
-- those windows dock in its left column under its cards (Modules/BagCards.lua leaves them the room). They stay the
-- game's windows: Vanguard only moves them, after the game places its bag windows (a hook on
-- UpdateContainerFrameAnchors), and raises them one strata, since the combined bag rises over its neighbours when
-- clicked. Neither window has a protected or secure template, so this holds in combat too.

local ADDON, ns = ...

local BG = ns.GetModule("Bags")

-- Each docked pouch window's own strata, given back when it leaves the bag (pouch -> strata).
local vgDocked = ns.FrameState("vgPouchDocked")

-- The strata a docked pouch window takes: one above the bag windows' MEDIUM (ContainerFrame.xml).
BG.POUCH_STRATA = "HIGH"

-- The game's list of the bag windows it shows, or nil where the client has none.
local function shownBags()
  local manager = _G.ContainerFrameSettingsManager
  if type(manager) ~= "table" or type(manager.GetBagsShown) ~= "function" then return nil end
  return manager:GetBagsShown()
end

-- The pouch windows to dock: the bag windows the game shows besides the combined bag, while that shows its cards.
function BG.Pouches()
  local frame, list = BG.sectionFrame, {}
  if not (frame and frame:IsShown()) then return list end
  for _, bag in ipairs(shownBags() or {}) do
    if bag ~= frame then list[#list + 1] = bag end
  end
  return list
end

-- Docks a pouch window at x, y inside the bag window's top-left corner; returns its height (the room it takes).
function BG.DockPouch(pouch, frame, x, y)
  if not vgDocked[pouch] then vgDocked[pouch] = pouch:GetFrameStrata() end
  pouch:ClearAllPoints()
  pouch:SetPoint("TOPLEFT", frame, "TOPLEFT", x, -y)
  pouch:SetFrameStrata(BG.POUCH_STRATA)
  return pouch:GetHeight()
end

-- Gives every docked pouch window its own strata back (the bag closed, or its cards gave way to the plain grid).
function BG.UndockPouches()
  for pouch, strata in pairs(vgDocked) do
    pouch:SetFrameStrata(strata)
    vgDocked[pouch] = nil
  end
end

-- After the game placed its bag windows: with the cards showing, the cards laid out again round the pouch windows
-- (BG.Place docks them); with the plain grid, the pouches stay where the game put them.
function BG.AfterBagAnchors()
  local frame = BG.sectionFrame
  if not (frame and BG.Sectioned(frame)) then return BG.UndockPouches() end
  BG.SectionsChanged()
end

-- The pouch windows given back to the game (the plain grid): undocked, and placed again by the game's own call.
function BG.GivePouchesBack()
  BG.UndockPouches()
  if type(_G.UpdateContainerFrameAnchors) == "function" then _G.UpdateContainerFrameAnchors() end
end

-- Docks the pouch windows whenever the game places its bag windows, and undocks them when the bag closes.
function BG.WatchPouches(frame)
  if type(hooksecurefunc) ~= "function" or type(_G.UpdateContainerFrameAnchors) ~= "function" then return end
  hooksecurefunc("UpdateContainerFrameAnchors", ns.Guard("hook UpdateContainerFrameAnchors", BG.AfterBagAnchors))
  frame:HookScript("OnHide", ns.Guard("bag hidden: undock pouches", BG.UndockPouches))
end
