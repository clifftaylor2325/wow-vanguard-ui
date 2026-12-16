-- Small helpers at a merchant:
--   * repair everything with your own gold when you open a merchant who repairs;
--   * sell your gray items (the server limits how fast items sell, so what's
--     left is tried again a few times, only while the merchant stays open);
--   * sell the items on your own sell list, ask first, and buy a stack or the most you can in one click
--     (off until switched on; Modules/MerchantBulk.lua).
-- The game's HUD text in the theme font was here until it got its own module (Modules/HudText.lua).

local ADDON, ns = ...
local L = ns.L

-- It sleeps in a fight (Core/ModuleScope.lua, "Asleep in a fight"): MC.Woke catches up when the fight ends.
local MC = ns.Module("Merchant", {
  defaults = { repair = true, junk = true, listSell = false, bulkBuy = true }, live = true, fight = "asleep",
})

MC.RETRIES, MC.RETRY_AFTER = 3, 0.3
-- The last bag scanned for sales: the reagent bag (Enum.BagIndex.ReagentBag), after the four ordinary bags.
MC.LAST_BAG = 5

-- Money as text, the info strip's way.
local function money(copper)
  return ns.GetModule("InfoStrip").Money(copper)
end

-- Repair ------------------------------------------------------------------------------------

-- Repairs everything with your own gold, if this merchant repairs and you can pay; says what it cost.
function MC.Repair()
  if type(CanMerchantRepair) ~= "function" or not CanMerchantRepair() then return end
  local cost, can = GetRepairAllCost()
  cost = ns.PlainNumber(cost)
  if not cost or cost <= 0 or not can then return end
  if cost > (ns.PlainNumber(GetMoney()) or 0) then return ns.Chat(ns.Format(L["Not enough gold to repair ({money})."], { money = money(cost) })) end
  RepairAllItems(false)
  ns.Chat(ns.Format(L["Repaired for {money}."], { money = money(cost) }))
  ns.Witness("9.2")
end

-- Junk --------------------------------------------------------------------------------------

-- True for a gray item worth something at the vendor that is free to sell: not locked (on the cursor, in a
-- trade) and not part of an equipment set (worn: the set's item IDs, MC.SetItems).
local function isJunk(bag, slot, worn)
  local info = C_Container.GetContainerItemInfo(bag, slot)
  if type(info) ~= "table" or ns.IsSecret(info.quality) or ns.IsSecret(info.hasNoValue) or ns.IsSecret(info.isLocked) then return false end
  if info.quality ~= 0 or info.hasNoValue or info.isLocked then return false end
  return not worn[ns.PlainNumber(info.itemID) or 0]
end

-- Your junk as { bag, slot } pairs.
function MC.Junk()
  local out, worn = {}, MC.SetItems()
  for bag = 0, MC.LAST_BAG do
    for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do
      if isJunk(bag, slot, worn) then out[#out + 1] = { bag, slot } end
    end
  end
  return out
end

-- Says why junk stays in the bags at an open merchant: a spell waits for its target, which a sold item would take.
local function junkHeld()
  if ns.SpellWaitsForTarget() and MC.Trading() and #MC.Junk() > 0 then
    ns.Chat(L["Finish or cancel the spell waiting for a target first: it would land on your bag items."])
  end
end

-- Test mode's 9.2: the bags held no junk on a try after the first, so the gray items went.
local function witnessSold(tries)
  if tries < MC.RETRIES then ns.Witness("9.2", true) end
end

-- Sells what junk is left, then tries again shortly while some remains and tries are left; only while a
-- merchant is open on its merchant tab (using a bag item with none open would use or equip it), before every try.
function MC.SellJunk(tries)
  if not MC.Selling() then return junkHeld() end
  local junk = MC.Junk()
  if #junk == 0 then return witnessSold(tries) end
  for _, spot in ipairs(junk) do C_Container.UseContainerItem(spot[1], spot[2]) end
  if tries == MC.RETRIES then ns.Chat(ns.Format(L["Selling {count} junk item(s)."], { count = #junk })) end
  if tries > 1 and ns.HasTimer() then MC.scope:After("sell junk", MC.RETRY_AFTER, function() MC.SellJunk(tries - 1) end) end
end

-- Sells your junk: the client's own one-step sale where it has one and has it turned on, else item by item;
-- either way only out of combat with the merchant open (a merchant opened in a fight sells it when the fight ends,
-- if it is still open: MC.Woke).
function MC.Sell()
  if not MC.Trading() then return end
  local all = C_MerchantFrame and C_MerchantFrame.SellAllJunkItems
  local enabled = C_MerchantFrame and C_MerchantFrame.IsSellAllJunkEnabled
  if type(all) == "function" and type(enabled) == "function" and enabled() == true then return all() end
  if C_Container and C_Container.GetContainerItemInfo then MC.SellJunk(MC.RETRIES) end
end

-- A merchant opened: repair and sell, as switched on.
local function onMerchant()
  MC.SetOpen(true)
  if MC.settings.repair then MC.Repair() end
  if MC.settings.junk then MC.Sell() end
  MC.OfferList()
end

-- The merchant closed.
local function onMerchantClosed()
  MC.SetOpen(false)
end

-- Whether the merchant window is up: the game fires MERCHANT_SHOW once, so a module switched on at an open merchant
-- reads the window instead of waiting for an event that does not come again. The event opens the merchant interaction
-- (Blizzard_APIDocumentationGenerated/MerchantFrameDocumentation.lua:112); that it does not come again is game-only.
local function merchantShown()
  local frame = _G.MerchantFrame
  return type(frame) == "table" and frame:IsShown() == true
end

-- After a fight the module slept through (Core/Modules.lua), before any timer it held runs: a buy that was running
-- ends, as a fight always ends one (its held chunk then finds it stopped and says what it bought; another merchant
-- opened in the fight must not finish it); a merchant opened or closed in the fight is read again from its window,
-- the quantity window opened in the fight is read again, one merchant opened and still open gets its repair and junk
-- sale now, and a cost line that missed a change is painted again.
---@param _ table  settings
---@param missed table  what the fight held, by name
function MC.Woke(_, missed)
  local run = MC.buying
  if run then run.stopped, MC.buying = true, nil end
  if missed.MERCHANT_SHOW or missed.MERCHANT_CLOSED then MC.SetOpen(merchantShown()) end
  MC.SplitWoke(missed)
  if MC.open and missed.MERCHANT_SHOW then return onMerchant() end
  MC.RepaintCost()
end

-- Module entry point (Core/Modules.lua): the merchant events through the scope, and the quantity window's hooks
-- (gates, installed once a session). MC.Disable, in Modules/MerchantBulk.lua, hides the drawers it drew.
function MC.Enable(settings, scope)
  MC.settings, MC.scope = settings, scope
  MC.MoveSellList(settings)
  scope:On("MERCHANT_SHOW", onMerchant)
  scope:On("MERCHANT_CLOSED", onMerchantClosed)
  for _, event in ipairs({ "PLAYER_MONEY", "BAG_UPDATE_DELAYED", "MERCHANT_UPDATE" }) do scope:On(event, MC.RepaintCost) end
  MC.open = merchantShown()
  MC.HookSplit()
end
