-- Never full: when loot won't fit, a small card in the notice lane names the cheapest thing you carry and its worth,
-- with one button: Drop it, which deletes that stack and takes the loot still waiting. A grey item goes on the press;
-- anything better asks first (the one path for a move that can't be undone, ns.Irreversible). Cheapest is by what a
-- stack fetches: its vendor price, or what the auction house last asked when that is more. Never a quest item, an item
-- with no sell price (a hearthstone, a conjured one), or one on your lists (Keep stocked, Not for sale, a mail
-- preset's words). And while your bags are nearly full, Vanguard's faster auto-loot (Auto-accept's loot switch) takes
-- the most valuable slots first, so what stays on the corpse is the junk. Nothing is ever dropped without your press,
-- and nothing in a fight. The bags-full message is the game's ERR_INV_FULL; how faster auto-loot sits beside the
-- game's own auto-loot is UNVERIFIED in game.

local ADDON, ns = ...

local L = ns.L

local T, W, O = ns.Theme, ns.Widgets, ns.Options

local NF = ns.Module("NeverFull", { defaults = { card = true, bestFirst = true }, live = true })

O.MODULE_INFO.NeverFull = { L["Never full"], L["When loot won't fit, one press drops the cheapest thing you carry, and the best loot goes first."] }

-- Item class Quest (Enum.ItemClass), and the poor quality (grey) that drops without a question.
NF.QUEST, NF.GREY = 12, 0
-- The card's width, inset and height, and how long it stays (seconds).
NF.WIDTH, NF.PAD, NF.HEIGHT, NF.STAY = 300, T.SPACE.pad, 96, 30

-- Choosing what to drop ---------------------------------------------------------------------------

-- Whether an item is on one of your lists: Keep stocked, Not for sale, or a mail preset whose words take it.
function NF.Listed(id)
  if ns.GetModule("Errands").StockList()[id] then return true end
  if ns.GetModule("AuctionHelper").IsNotForSale(id) then return true end
  return #ns.ItemRules.MailPresets(id) > 0
end

-- What one of an item fetches: its vendor price, or the auction house's last worth when that is more (copper).
function NF.Worth(id, sellPrice)
  local ah = ns.PlainNumber(ns.AuctionPrices.Worth(id)) or 0
  return math.max(sellPrice, ah)
end

-- A bag slot as a candidate: { bag, slot, id, count, quality, link, value }, or nil for a slot that must stay.
local function candidate(bag, slot)
  local info = ns.PlainTable(ns.CallIf(C_Container, "GetContainerItemInfo", bag, slot))
  local id = info and ns.PlainNumber(info.itemID)
  if not id or ns.IsTrue(info.isLocked) or NF.Listed(id) then return nil end
  local _, _, _, _, _, _, _, _, _, _, price, class = ns.CallIf(C_Item, "GetItemInfo", id)
  price, class = ns.PlainNumber(price) or 0, ns.PlainNumber(class)
  if price <= 0 or class == NF.QUEST then return nil end
  local count = ns.PlainNumber(info.stackCount) or 1
  local quality, link = ns.PlainNumber(info.quality), ns.PlainText(info.hyperlink)
  return { bag = bag, slot = slot, id = id, count = count, quality = quality, link = link, value = NF.Worth(id, price) * count }
end

-- The cheapest stack you carry that may go, or nil.
function NF.Cheapest()
  local best
  for bag = 0, ns.GetModule("Merchant").LAST_BAG do
    for slot = 1, ns.PlainNumber(ns.CallIf(C_Container, "GetContainerNumSlots", bag)) or 0 do
      local c = candidate(bag, slot)
      if c and (not best or c.value < best.value) then best = c end
    end
  end
  return best
end

-- Free slots in the bags you carry (bags of a special kind, like a herb bag, left out).
function NF.FreeSlots()
  local free = 0
  for bag = 0, ns.GetModule("Merchant").LAST_BAG do
    local n, family = ns.CallIf(C_Container, "GetContainerNumFreeSlots", bag)
    if ns.PlainNumber(family) == 0 then free = free + (ns.PlainNumber(n) or 0) end
  end
  return free
end

-- Dropping it -------------------------------------------------------------------------------------

-- Whether the slot still holds the same item.
local function stillThere(pick)
  local info = ns.PlainTable(ns.CallIf(C_Container, "GetContainerItemInfo", pick.bag, pick.slot))
  return info ~= nil and ns.PlainNumber(info.itemID) == pick.id
end

-- Takes every loot slot still waiting, when the loot window is open (after a drop made room).
local function takeTheRest()
  if not NF.lootOpen or type(GetNumLootItems) ~= "function" then return end
  for i = 1, ns.PlainNumber(GetNumLootItems()) or 0 do LootSlot(i) end
end

-- Deletes the stack: it goes on the cursor and is deleted only when the cursor holds that item; the loot waiting is
-- taken once the bag says the slot is free.
function NF.Delete(pick)
  if not stillThere(pick) or GetCursorInfo() then return end
  C_Container.PickupContainerItem(pick.bag, pick.slot)
  local kind, id = GetCursorInfo()
  if kind ~= "item" or ns.PlainNumber(id) ~= pick.id then return ClearCursor() end
  DeleteCursorItem()
  NF.takeRest = true
  ns.Chat(ns.Format(L["Dropped {item}."], { item = pick.link or ns.Format(L["Item {id}"], { id = pick.id }) }))
end

-- Says the stack moved before Yes.
local function moved()
  ns.Chat(L["Nothing dropped: that stack moved."])
end

-- The question for a stack better than grey: Yes reads the slot again, then deletes it.
function NF.Question(pick)
  local words = { item = pick.link or "", money = ns.AuctionPrices.Money(pick.value) }
  -- Whether the slot still holds the stack when Yes comes.
  local function still() return stillThere(pick) end
  -- Yes: the stack goes.
  local function act() NF.Delete(pick) end
  return { question = ns.Format(L["Drop {item} for good? It is worth {money}."], words), yes = L["Drop it"], still = still, act = act, gone = moved }
end

-- The press: a grey stack goes at once; anything better asks first, and is read again before it goes.
function NF.Drop(pick)
  NF.card:Hide()
  if ns.InCombat() then return ns.Chat(L["Nothing dropped: a fight began. Try again after it."]) end
  if pick.quality == NF.GREY then return NF.Delete(pick) end
  ns.Irreversible(NF.Question(pick))
end

-- The card ---------------------------------------------------------------------------------------

-- The card, made once: its title, the line naming the item, and Drop it and Not now.
local function buildCard()
  local f = CreateFrame("Frame", "Vanguard_NeverFull", UIParent)
  T.Panel(f, { shadow = true })
  f:SetSize(NF.WIDTH, NF.HEIGHT)
  ns.WindowTitle(f, L["Bags full"], { kind = "card", onClose = T.FadeOut, escape = true })
  f.line = T.Text(f:CreateFontString(nil, "OVERLAY"), "label")
  f.line:SetPoint("TOPLEFT", NF.PAD, -ns.DIALOG.head)
  f.line:SetWidth(NF.WIDTH - 2 * NF.PAD)
  f.line:SetJustifyH("LEFT")
  return NF.CardButtons(f)
end

-- The card's Drop it and, left of it, Not now; the card stays hidden until a notice shows it.
function NF.CardButtons(f)
  f.drop = W.Primary(f, L["Drop it"], function() NF.Drop(NF.pick) end)
  f.drop:SetPoint("BOTTOMRIGHT", -NF.PAD, NF.PAD)
  f.later = W.Button(f, L["Not now"], function() f:Hide() end)
  f.later:SetPoint("RIGHT", f.drop, "LEFT", -T.SPACE.gap, 0)
  f:Hide()
  return f
end

-- The card's line: the item, its count and what it fetches.
function NF.Line(pick)
  local words = { count = pick.count, item = pick.link or "", money = ns.AuctionPrices.Money(pick.value) }
  return ns.Format(L["Cheapest you carry: {count} × {item}, worth {money}."], words)
end

-- The lane's turn: paints the card for the cheapest stack, read again now; nothing to show when none may go.
local function showCard()
  local pick = NF.Cheapest()
  if not (NF.settings and pick) then return false end
  NF.pick = pick
  NF.card.line:SetText(NF.Line(pick))
  T.FadeIn(NF.card)
  ns.AutoHide(NF.card, NF.STAY)
  return true
end

-- Loot won't fit: the card goes in the notice lane (a fight holds it till the end).
function NF.Offer()
  if not NF.settings.card then return end
  NF.card = NF.card or buildCard()
  local text = L["One press drops the cheapest thing you carry."]
  ns.Notices.Post({ key = "neverfull", frame = NF.card, show = showCard, args = {}, n = 0, title = L["Bags full"], text = text })
end

-- Taking the best first ------------------------------------------------------------------------------

-- A quest item's worth when taking the best first: after coin, before anything with a price (it sells for nothing).
NF.QUEST_WORTH = 2 ^ 52

-- A loot slot's worth: coin first of all, then a quest item, then what its stack fetches (by its link); 0 for what
-- can't be read.
local function slotWorth(i)
  local _, _, count, _, _, _, isQuest, _, _, isCoin = GetLootSlotInfo(i)
  if ns.IsTrue(isCoin) then return math.huge end
  if ns.IsTrue(isQuest) then return NF.QUEST_WORTH end
  local link = ns.PlainText(ns.CallIf(_G, "GetLootSlotLink", i))
  local id = link and ns.PlainNumber(ns.CallIf(C_Item, "GetItemInfoInstant", link))
  local price = id and ns.PlainNumber((select(11, ns.CallIf(C_Item, "GetItemInfo", id)))) or 0
  return id and NF.Worth(id, price) * (ns.PlainNumber(count) or 1) or 0
end

-- The loot slots in the order to take them: most valuable first while the bags can't take them all (and the setting
-- is on); else the last first, as faster auto-loot always has.
function NF.LootOrder(count)
  local order = {}
  for i = count, 1, -1 do order[#order + 1] = i end
  if not (NF.settings and NF.settings.bestFirst) or NF.FreeSlots() >= count then return order end
  local worth = {}
  for _, i in ipairs(order) do worth[i] = slotWorth(i) end
  table.sort(order, function(a, b) return worth[a] > worth[b] or (worth[a] == worth[b] and a > b) end)
  return order
end

-- Events ------------------------------------------------------------------------------------------

-- The game's red error line: the bags-full one offers the card.
local function onError(_, _, message)
  if type(message) == "string" and not ns.IsSecret(message) and message == ERR_INV_FULL then NF.Offer() end
end

-- After a drop the bag changed: the loot waiting is taken, once.
local function onBags()
  if not NF.takeRest then return end
  NF.takeRest = false
  takeTheRest()
end

-- Module entry point (Core/Modules.lua): listens for the bags-full line, the loot window and the bags.
function NF.Enable(settings, scope)
  NF.settings = settings
  scope:On("UI_ERROR_MESSAGE", onError)
  scope:On("LOOT_OPENED", function() NF.lootOpen = true end)
  scope:On("LOOT_CLOSED", function() NF.lootOpen, NF.takeRest = false, false end)
  scope:On("BAG_UPDATE_DELAYED", onBags)
end

-- Switched off: no card, and faster auto-loot takes slots in its own order again.
function NF.Disable()
  NF.settings = nil
  if NF.card then NF.card:Hide() end
end
