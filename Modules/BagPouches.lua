-- Bag pouches (part of the Bags module): the bags the game keeps out of its combined bag open as windows of their own:
-- the fifth bag slot (where a herb pouch can go) and the keyring (ContainerFrame_IsGenericHeldBag in
-- Blizzard_UIPanels_Game Mainline/ContainerFrame.lua takes bags 0 to 4 only). While the combined bag shows its cards,
-- each such bag is a card of its own at the foot of the left column, titled with the bag's name, folding like any
-- other (Modules/BagCards.lua lays it out). Its slots stay the game's buttons in the game's window: the window sits
-- under the card with its own art and parts faded and taking no clicks, and its slots are placed on the card. The
-- window is raised one strata, and so is the game's frame that holds the bag windows (ContainerFrameContainer): the
-- game draws a bag window in its holder's strata whatever its own says. Seen in game on WoW Forever with Vanguard
-- 1.3.0: the pouch window at HIGH under its MEDIUM holder drew under the combined bag, so its card stood empty, and
-- lifting the holder to HIGH showed its slots. Vanguard lays them out after the game places its bag windows (a hook on
-- UpdateContainerFrameAnchors). Neither the windows nor their slots have a protected or secure template, so this holds
-- in combat too.
--
-- On WoW Forever the game opens the fifth bag slot's window only for its all-bags key: the backpack key and button
-- open the combined bag alone, the pouch's own bag bar button opens its small window alone, and closing the combined
-- bag leaves it (Mainline/ContainerFrame.lua: ToggleBackpack_Combined, ToggleBag_Individual, IsUsingCombinedBags).
-- So while the bag is set to show its cards, Vanguard opens that window with the bag and closes it a frame after the
-- bag (the game goes first), and makes the pouch's button toggle the whole bag, through the game's own OpenBag,
-- CloseBag, OpenBackpack and CloseBackpack. Out of a fight only: a bag window opened by addon code is built in
-- tainted code, and nothing here can see in game what that does to a click on a bag item in a fight (the game keeps
-- each slot's bag id clear of it: ContainerFrameItemButtonMixin:SetBagID). The keyring opens only when the game
-- opens it.

local ADDON, ns = ...
local L = ns.L

local BG = ns.GetModule("Bags")

-- Each docked pouch window's own look, given back when it leaves the bag: { strata, mouse, alpha, faded = { part ->
-- alpha }, deaf = { part -> true } } (pouch -> that).
local vgDocked = ns.FrameState("vgPouchDocked")
-- The strata of the game's bag window holder before a docked pouch raised it (holder -> strata), given back once no
-- pouch is docked.
local vgHolder = ns.FrameState("vgPouchHolder")

-- The strata a docked pouch window takes: one above the bag windows' MEDIUM (ContainerFrame.xml).
BG.POUCH_STRATA = "HIGH"
-- The bag whose window Vanguard opens and closes with the combined bag on WoW Forever: the fifth bag slot's (a herb
-- pouch), the one held bag the game's all-bags key opens beside the combined bag (OpenAllBagsInternal).
BG.POUCH_BAG = 5

-- The game's list of the bag windows it shows, or nil where the client has none.
local function shownBags()
  local manager = _G.ContainerFrameSettingsManager
  if type(manager) ~= "table" or type(manager.GetBagsShown) ~= "function" then return nil end
  return manager:GetBagsShown()
end

-- The pouch windows to show as cards: the bag windows the game shows besides the combined bag, while that shows. The
-- game keeps its list until a bag window next opens or closes, so a window on it is asked again whether it shows: a
-- card for a window that has shut would stand empty in the bag.
function BG.Pouches()
  local frame, list = BG.sectionFrame, {}
  if not (frame and frame:IsShown()) then return list end
  for _, bag in ipairs(shownBags() or {}) do
    if bag ~= frame and bag:IsShown() then list[#list + 1] = bag end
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

-- Whether a child of a pouch window is one of its item buttons: a slot now, or one the game keeps in the window's
-- button pool for later (ContainerFrameMixin's itemButtonPool). A pooled button becomes a slot again the next time
-- the game fills the window, so it is never faded.
local function isItemButton(pouch, slots, child)
  if slots[child] then return true end
  local pool = pouch.itemButtonPool
  return type(pool) == "table" and type(pool.DoesObjectBelongToPool) == "function" and pool:DoesObjectBelongToPool(child) == true
end

-- Hides a pouch window's own look under its card: its art and every part that is not one of its item buttons.
local function quietWindow(pouch, state)
  local slots = {}
  for _, button in pouch:EnumerateValidItems() do slots[button] = true end
  for _, region in ipairs({ pouch:GetRegions() }) do quiet(state, region) end
  for _, child in ipairs({ pouch:GetChildren() }) do
    if not isItemButton(pouch, slots, child) then quiet(state, child) end
  end
end

-- Whether each pouch window's closing is watched (pouch -> true).
local vgCloseWatched = ns.FrameState("vgPouchCloseWatched")

-- The cards laid out again, while the bag shows them (the plain grid and a shut bag have no pouch card to drop).
local function relayCards()
  local frame = BG.sectionFrame
  if frame and frame:IsShown() and BG.Sectioned(frame) then BG.SectionsChanged() end
end

-- A pouch window shut: a frame later, once the game is done closing it, the cards are laid out again without its
-- card, so nothing is left in the bag that shows no slots.
local function pouchClosed()
  ns.Soon("bag pouch closed", relayCards)
end

-- Watches a pouch window's closing once a session (a hook: the window's own scripts stay the game's).
local function watchClose(pouch)
  if vgCloseWatched[pouch] then return end
  vgCloseWatched[pouch] = true
  pouch:HookScript("OnHide", ns.Guard("bag pouch closed", pouchClosed))
end

-- A pouch window's docked state, made as it first docks (its own strata and clicks noted then), its closing watched.
local function dockedState(pouch)
  watchClose(pouch)
  if not vgDocked[pouch] then
    local own = { strata = pouch:GetFrameStrata(), mouse = pouch:IsMouseEnabled(), alpha = pouch:GetAlpha() }
    own.faded, own.deaf = {}, {}
    vgDocked[pouch] = own
  end
  return vgDocked[pouch]
end

-- Raises the game's bag window holder (ContainerFrameContainer) with a pouch it holds, noting its strata the first
-- time: the game draws the pouch in the holder's strata (the file's header). A pouch under any other parent (the game
-- moves its bag windows to a full-screen frame such as UIParent at times) leaves that parent alone.
local function liftHolder(pouch)
  local holder = pouch:GetParent()
  if holder == nil or holder ~= _G.ContainerFrameContainer then return end
  if vgHolder[holder] == nil then vgHolder[holder] = holder:GetFrameStrata() end
  holder:SetFrameStrata(BG.POUCH_STRATA)
end

-- Lets only a docked pouch window's slots show: the window itself drawn at alpha 0 and its slots drawing at their own
-- alpha. Whatever else the window holds stays unseen, the parts Vanguard's window skin paints on it after it docked
-- too (its panel's shadow showed round the card on 1.4.0, the window lifted over the bag).
local function onlySlotsShow(pouch)
  pouch:SetAlpha(0)
  for _, button in pouch:EnumerateValidItems() do button:SetIgnoreParentAlpha(true) end
end

-- Docks a pouch window under its card: its look hidden, the window over the card's area, and it and its holder raised
-- one strata over the bag.
function BG.DockPouch(pouch, card)
  quietWindow(pouch, dockedState(pouch))
  onlySlotsShow(pouch)
  pouch:EnableMouse(false)
  pouch:ClearAllPoints()
  pouch:SetAllPoints(card)
  liftHolder(pouch)
  pouch:SetFrameStrata(BG.POUCH_STRATA)
end

-- A given-back pouch window's slots: every one following the window's alpha again and shown (a folded card hid them;
-- the game shows them only as it opens the window).
local function slotsBack(pouch)
  for _, button in pouch:EnumerateValidItems() do
    button:SetIgnoreParentAlpha(false)
    button:Show()
  end
end

-- Gives one docked pouch window its own look back: its parts' alpha and clicks, its own clicks, alpha and strata, and
-- its slots (slotsBack), in its own grid (the game's layout call).
local function undock(pouch, state)
  for part, alpha in pairs(state.faded) do part:SetAlpha(alpha) end
  for part in pairs(state.deaf) do part:EnableMouse(true) end
  pouch:EnableMouse(state.mouse)
  pouch:SetAlpha(state.alpha)
  pouch:SetFrameStrata(state.strata)
  vgDocked[pouch] = nil
  slotsBack(pouch)
  if type(pouch.UpdateItemLayout) == "function" then pouch:UpdateItemLayout() end
end

-- Gives the bag window holder its own strata back once no pouch is docked (its windows take it again).
local function lowerHolder()
  if next(vgDocked) ~= nil then return end
  for holder, strata in pairs(vgHolder) do
    holder:SetFrameStrata(strata)
    vgHolder[holder] = nil
  end
end

-- Gives every docked pouch window its look back, or only those not in keep (pouch -> true): the bag closed, the cards
-- gave way to the plain grid, or a pouch closed. The holder comes down with the last of them.
function BG.UndockPouches(keep)
  for pouch, state in pairs(vgDocked) do
    if not (keep and keep[pouch]) then undock(pouch, state) end
  end
  lowerHolder()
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

-- Whether the game is set to its combined bag (the combinedBags setting; with a window per bag, every bag's window
-- and button stay the game's).
local function gameCombines()
  return ns.CallIf(C_CVar, "GetCVar", "combinedBags") == "1"
end

-- Whether the fifth bag slot's window follows the combined bag: on WoW Forever, while the game shows its combined bag
-- and the bag is set to show its cards (Retail's reagent bag and the plain grid's bag windows stay the game's).
local function pouchFollows()
  return ns.IsForever() and BG.sectionFrame ~= nil and BG.WantsCards() and gameCombines()
end

-- The pouch shut again and the cards laid out without its card: the bag as it was before Vanguard opened the pouch.
local function withoutPouch()
  ns.CallIf(_G, "CloseBag", BG.POUCH_BAG)
  BG.RefreshSections()
end

-- Brings the pouch's window in line with the bag, by the game's own calls (they open nothing for an empty bag slot
-- and leave an open window as it is): opened while the bag shows its cards, closed once the bag is shut. The game's
-- opening lays the cards out again with the pouch's among them; if they no longer fit the screen (the plain grid came
-- back), the pouch is shut again and the bag keeps its cards.
local function syncPouch()
  if not pouchFollows() then return end
  local frame = BG.sectionFrame
  if not frame:IsShown() then return ns.CallIf(_G, "CloseBag", BG.POUCH_BAG) end
  if not BG.Sectioned(frame) then return end
  ns.CallIf(_G, "OpenBag", BG.POUCH_BAG)
  if not BG.Sectioned(frame) then withoutPouch() end
end

-- The pouch's window opened or closed with the bag (the bag showed or hid), out of a fight only (the file's header).
-- In a fight it waits for the fight's end, and then follows what the bag shows by then.
function BG.SyncPouch()
  ns.OutOfCombat(syncPouch, "bag pouch")
end

-- Hides every docked pouch window's slots: all that still shows of one, its own look being faded.
local function hideDockedSlots()
  for pouch in pairs(vgDocked) do
    for _, button in pouch:EnumerateValidItems() do button:Hide() end
  end
end

-- A frame after the bag hid, unless it is open again: the docked pouch windows get their look back, and the pouch's
-- window closes with the bag if the game has not closed it. Not at once: the game's all-bags key closes the combined
-- bag first and then counts the other windows it closes, and opens every bag again when it finds one already shut
-- (ToggleAllBags).
function BG.SettlePouches()
  local frame = BG.sectionFrame
  if frame and frame:IsShown() then return end
  BG.UndockPouches()
  BG.SyncPouch()
end

-- The bag hid: nothing of its docked pouch windows shows from now, and a frame later they settle.
function BG.BagHidden()
  hideDockedSlots()
  ns.Soon("bag pouches settle", BG.SettlePouches)
end

-- Whether a bag sits in the fifth bag slot (an empty slot's button opens and closes nothing).
local function hasPouch()
  return (ns.PlainNumber(C_Container.GetContainerNumSlots(BG.POUCH_BAG)) or 0) > 0
end

-- Nothing: what waits for a fight's end once the player's own click on the pouch's button has decided (below).
local function leavePouch() end

-- After the game toggled a bag by its bag bar button or its key. The pouch's opens or closes its own small window
-- alone; out of a fight the whole bag then follows it, as it follows any other bag's button: opened with the pouch
-- card, or, while it shows its cards, closed with the pouch (beside the plain grid the pouch's window is the game's,
-- and closes alone). In a fight the click stays the game's and stands: whatever waited for the fight's end to open
-- or close the pouch gives way to it.
function BG.AfterToggleBag(bag)
  if bag ~= BG.POUCH_BAG or not (pouchFollows() and hasPouch()) then return end
  if ns.InCombat() then return ns.OutOfCombat(leavePouch, "bag pouch") end
  local frame, open = BG.sectionFrame, ns.CallIf(_G, "IsBagOpen", bag) == true
  if open and not frame:IsShown() then return ns.CallIf(_G, "OpenBackpack") end
  if frame:IsShown() and BG.Sectioned(frame) and not open then ns.CallIf(_G, "CloseBackpack") end
end

-- Lays the pouch cards out whenever the game places its bag windows, opens the pouch with the bag, closes it and
-- gives the windows back a frame after the bag closes, makes the pouch's bag bar button toggle the whole bag, and
-- keeps the cards' counts.
function BG.WatchPouches(frame)
  if type(hooksecurefunc) ~= "function" or type(_G.UpdateContainerFrameAnchors) ~= "function" then return end
  hooksecurefunc("UpdateContainerFrameAnchors", ns.Guard("hook UpdateContainerFrameAnchors", BG.AfterBagAnchors))
  frame:HookScript("OnShow", ns.Guard("bag shown: open pouch", BG.SyncPouch))
  frame:HookScript("OnHide", ns.Guard("bag hidden: settle pouches", BG.BagHidden))
  if type(_G.ToggleBag) == "function" then hooksecurefunc("ToggleBag", ns.Guard("hook ToggleBag", BG.AfterToggleBag)) end
  ns.On("BAG_UPDATE_DELAYED", BG.RecountPouches)
end
