-- Bag pouches (part of the Bags module): the bags the game keeps out of its combined bag open as windows of their own:
-- the fifth bag slot (where a herb pouch can go) and the keyring (ContainerFrame_IsGenericHeldBag in
-- Blizzard_UIPanels_Game Mainline/ContainerFrame.lua takes bags 0 to 4 only). While the combined bag shows its cards,
-- each such bag is a card of its own at the foot of the left column, titled with the bag's name, folding like any
-- other (Modules/BagCards.lua lays it out). Its slots stay the game's buttons in the game's window: the window sits
-- under the card with its own art and parts faded and taking no clicks, and its slots are placed on the card. The
-- window is raised one strata, so its slots stay over the bag when the bag is clicked. Vanguard lays them out after
-- the game places its bag windows (a hook on UpdateContainerFrameAnchors). Neither the windows nor their slots have a
-- protected or secure template, so this holds in combat too.

local ADDON, ns = ...
local L = ns.L

local BG = ns.GetModule("Bags")

-- Each docked pouch window's own look, given back when it leaves the bag: { strata, mouse, faded = { part -> alpha },
-- deaf = { part -> true } } (pouch -> that).
local vgDocked = ns.FrameState("vgPouchDocked")

-- The strata a docked pouch window takes: one above the bag windows' MEDIUM (ContainerFrame.xml).
BG.POUCH_STRATA = "HIGH"

-- The game's list of the bag windows it shows, or nil where the client has none.
local function shownBags()
  local manager = _G.ContainerFrameSettingsManager
  if type(manager) ~= "table" or type(manager.GetBagsShown) ~= "function" then return nil end
  return manager:GetBagsShown()
end

-- The pouch windows to show as cards: the bag windows the game shows besides the combined bag, while that shows.
function BG.Pouches()
  local frame, list = BG.sectionFrame, {}
  if not (frame and frame:IsShown()) then return list end
  for _, bag in ipairs(shownBags() or {}) do
    if bag ~= frame then list[#list + 1] = bag end
  end
  return list
end

-- A pouch window's slots in slot order.
local function slotsOf(pouch)
  local list = {}
  for _, button in pouch:EnumerateValidItems() do list[#list + 1] = button end
  table.sort(list, function(a, b) return a:GetID() < b:GetID() end)
  return list
end

-- How many of a pouch's slots hold an item.
local function heldIn(slots)
  local n = 0
  for _, button in ipairs(slots) do
    if C_Container.GetContainerItemInfo(button:GetBagID(), button:GetID()) then n = n + 1 end
  end
  return n
end

-- A bag's name as the game titles its window (a herb pouch's item name, "Keyring"), or "Bags" where it has none.
local function bagName(bag)
  local name = type(C_Container.GetBagName) == "function" and C_Container.GetBagName(bag)
  if type(name) == "string" and name ~= "" and not ns.IsSecret(name) then return name end
  return L["Bags"]
end

-- The pouch cards' sections: one per shown pouch window, its slots, its name and how many items it holds.
function BG.PouchSections()
  local list = {}
  for _, pouch in ipairs(BG.Pouches()) do
    local bag, slots = pouch:GetBagID(), slotsOf(pouch)
    list[#list + 1] = { key = "pouch:" .. bag, label = bagName(bag), buttons = slots, count = tostring(heldIn(slots)), pouch = pouch }
  end
  return list
end

-- Fades one part of a docked pouch window and stops it taking clicks, noting what it had.
local function quiet(state, part)
  if state.faded[part] == nil then state.faded[part] = part:GetAlpha() end
  part:SetAlpha(0)
  if part.IsMouseEnabled and part:IsMouseEnabled() then
    state.deaf[part] = true
    part:EnableMouse(false)
  end
end

-- Hides a pouch window's own look under its card: its art and every part that is not one of its slots.
local function quietWindow(pouch, state)
  local slots = {}
  for _, button in pouch:EnumerateValidItems() do slots[button] = true end
  for _, region in ipairs({ pouch:GetRegions() }) do quiet(state, region) end
  for _, child in ipairs({ pouch:GetChildren() }) do
    if not slots[child] then quiet(state, child) end
  end
end

-- Docks a pouch window under its card: its look hidden, the window over the card's area, raised one strata.
function BG.DockPouch(pouch, card)
  local state = vgDocked[pouch]
  if not state then
    state = { strata = pouch:GetFrameStrata(), mouse = pouch:IsMouseEnabled(), faded = {}, deaf = {} }
    vgDocked[pouch] = state
  end
  quietWindow(pouch, state)
  pouch:EnableMouse(false)
  pouch:ClearAllPoints()
  pouch:SetAllPoints(card)
  pouch:SetFrameStrata(BG.POUCH_STRATA)
end

-- Gives one docked pouch window its own look back: its parts' alpha and clicks, its own clicks and strata, and its
-- slots in its own grid (the game's layout call).
local function undock(pouch, state)
  for part, alpha in pairs(state.faded) do part:SetAlpha(alpha) end
  for part in pairs(state.deaf) do part:EnableMouse(true) end
  pouch:EnableMouse(state.mouse)
  pouch:SetFrameStrata(state.strata)
  vgDocked[pouch] = nil
  if type(pouch.UpdateItemLayout) == "function" then pouch:UpdateItemLayout() end
end

-- Gives every docked pouch window its look back, or only those not in keep (pouch -> true): the bag closed, the cards
-- gave way to the plain grid, or a pouch closed.
function BG.UndockPouches(keep)
  for pouch, state in pairs(vgDocked) do
    if not (keep and keep[pouch]) then undock(pouch, state) end
  end
end

-- After the game placed its bag windows: with the cards showing, the cards laid out again with the pouch cards
-- (BG.Place docks them); with the plain grid, the pouches stay the game's windows.
function BG.AfterBagAnchors()
  local frame = BG.sectionFrame
  if not (frame and BG.Sectioned(frame)) then return BG.UndockPouches() end
  BG.SectionsChanged()
end

-- The pouch windows given back to the game (the plain grid): their look back, and placed again by the game's own call.
function BG.GivePouchesBack()
  BG.UndockPouches()
  if type(_G.UpdateContainerFrameAnchors) == "function" then _G.UpdateContainerFrameAnchors() end
end

-- Keeps each pouch card's count to what its bag holds as loot comes in (the game fills the slots itself).
function BG.RecountPouches()
  for _, s in ipairs(BG.PouchSections()) do
    local header = BG.headers[s.key]
    if header then header.count:SetText(s.count) end
  end
end

-- Lays the pouch cards out whenever the game places its bag windows, gives the windows back when the bag closes, and
-- keeps the cards' counts.
function BG.WatchPouches(frame)
  if type(hooksecurefunc) ~= "function" or type(_G.UpdateContainerFrameAnchors) ~= "function" then return end
  hooksecurefunc("UpdateContainerFrameAnchors", ns.Guard("hook UpdateContainerFrameAnchors", BG.AfterBagAnchors))
  frame:HookScript("OnHide", ns.Guard("bag hidden: undock pouches", function() BG.UndockPouches() end))
  ns.On("BAG_UPDATE_DELAYED", BG.RecountPouches)
end
