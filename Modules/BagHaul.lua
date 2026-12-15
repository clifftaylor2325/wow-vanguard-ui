-- Bag haul (part of the Bags module): the bag as a haul you watch fill. Fresh loot: the items the game marks new
-- (C_NewItems, both clients) gather in a card of their own at the top of the bag, kept by Vanguard until you press
-- Put away or close the bag, since the game clears its own mark when the mouse passes over a slot and an item must
-- not jump from under it. The capacity meter on the money line says how many general slots are free, and its tooltip
-- what came into your bags this session. The Gained ribbon beside the bag lists what came in, one ribbon for a burst
-- of loot, never in a fight. What came in is read from your bags' counts (loot chat may be a secret value in 12.x),
-- and not counted while a window that moves items is open (merchant, bank, mail, trade, auction house, professions,
-- the character pane), so buying, crafting or taking off gear is no haul.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme
local BG = ns.GetModule("Bags")

-- The haul's numbers: the general bags (the backpack, 0, and the four bag slots), the meter's size, how many free
-- slots turn it to the warning colour, the seconds a burst of loot gathers before its ribbon shows and the ribbon
-- stays, the icons a ribbon shows at the most, and the seconds after login whose bag changes are the bags loading.
BG.HAUL = { lastBag = 4, meterW = 120, meterH = 6, warnFree = 5, burst = 1, ribbonFor = 3, ribbonIcons = 4, settle = 10 }

-- The fresh slots, "bag:slot" -> the item ID that arrived there.
BG.fresh = {}

-- A slot's key in BG.fresh.
local function slotKey(bag, slot)
  return bag .. ":" .. slot
end

-- Whether the game marks a slot new.
local function markedNew(bag, slot)
  return type(C_NewItems) == "table" and C_NewItems.IsNewItem(bag, slot) == true
end

-- Notes the slots the game marks new as fresh, and forgets a fresh slot that is empty or holds another item now.
function BG.NoteFresh(buttons)
  for _, button in ipairs(buttons) do
    local bag, slot = button:GetBagID(), button:GetID()
    local info, key = C_Container.GetContainerItemInfo(bag, slot), slotKey(bag, slot)
    local id = info and ns.PlainNumber(info.itemID)
    if BG.fresh[key] ~= id then BG.fresh[key] = nil end
    if id and markedNew(bag, slot) then BG.fresh[key] = id end
  end
end

-- Whether a slot holds fresh loot (BG.NoteFresh has run for it).
function BG.IsFresh(bag, slot)
  return BG.fresh[slotKey(bag, slot)] ~= nil
end

-- Puts the fresh loot away: the game's new marks on those slots cleared, and the items back in their cards.
function BG.PutAway()
  for key in pairs(BG.fresh) do
    local bag, slot = key:match("^(-?%d+):(%d+)$")
    if type(C_NewItems) == "table" then C_NewItems.RemoveNewItem(tonumber(bag), tonumber(slot)) end
  end
  BG.fresh = {}
  BG.SectionsChanged()
end

-- The Fresh loot card's Put away button, made once, at the right of its title band; the band leaves it the room. A
-- town card's button is Modules/BagTown.lua's.
function BG.DressCard(card, s)
  if s.key:find("^town:") then return BG.DressTownCard(card, s) end
  if s.key ~= "fresh" or card.putAway then return end
  local b = ns.WidenToLabel(ns.DialogButton(card, L["Put away"], 0))
  b:SetHeight(T.CONTROL_H)
  b:SetPoint("RIGHT", card, "TOPRIGHT", -BG.CARD.pad, -(BG.CARD.pad + BG.headers[s.key]:GetHeight() / 2))
  b:SetScript("OnClick", ns.Guard("click put away", BG.PutAway))
  card.putAway, card.extraWidth = b, b:GetWidth() + T.SPACE.gap
end

-- Capacity meter -------------------------------------------------------------------------------

-- The general bags' free slots and slots in all (a bag that takes one kind of thing, a herb bag or a quiver, is
-- left out: what you loot can't go there).
function BG.GeneralSlots()
  local free, total = 0, 0
  for bag = 0, BG.HAUL.lastBag do
    local n, family = C_Container.GetContainerNumFreeSlots(bag)
    if (ns.PlainNumber(family) or 0) == 0 then
      free, total = free + (ns.PlainNumber(n) or 0), total + (ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0)
    end
  end
  return free, total
end

-- The meter's state colour and its words: the accent, the warning colour from a few free slots, the danger colour
-- when full; the words say it too, so the colour never stands alone.
local function meterState(free)
  if free == 0 then return "bad", L["Bags full"] end
  local words = ns.Format(L["{n} free"], { n = free })
  return free <= BG.HAUL.warnFree and "warn" or "accent", words
end

-- The meter's tooltip: how full the bags are and this session's haul.
local function meterTooltip(bar)
  local free, total = BG.GeneralSlots()
  GameTooltip:SetOwner(bar, "ANCHOR_TOP")
  GameTooltip:AddLine(ns.Format(L["{used} of {total} slots used"], { used = total - free, total = total }))
  local money = ns.GetModule("InfoStrip").ShortMoney(BG.haul.value)
  GameTooltip:AddLine(ns.Format(L["This session: {n} gained, worth {money} at a vendor"], { n = BG.haul.gained, money = money }), T.RGB("text2"))
  GameTooltip:Show()
end

-- The meter, made once on the bag window: a window meter with its words after it, a tooltip under the mouse.
local function meterOf(frame)
  if BG.meter then return BG.meter end
  local bar = T.Meter(CreateFrame("StatusBar", nil, frame))
  bar:SetSize(BG.HAUL.meterW, BG.HAUL.meterH)
  bar:SetMinMaxValues(0, 1)
  bar.words = T.Text(bar:CreateFontString(nil, "OVERLAY"), "small", "text2")
  bar.words:SetPoint("LEFT", bar, "RIGHT", T.SPACE.gap, 0)
  bar:SetScript("OnEnter", ns.Guard("bag meter tooltip", meterTooltip))
  bar:SetScript("OnLeave", ns.Guard("bag meter leave", function() GameTooltip:Hide() end))
  BG.meter = bar
  return bar
end

-- The capacity meter on the money line's left, filled to how full the general bags are.
function BG.ShowMeter(frame)
  local bar = meterOf(frame)
  local free, total = BG.GeneralSlots()
  local state, words = meterState(free)
  bar:ClearAllPoints()
  bar:SetPoint("LEFT", frame.MoneyFrame, "LEFT", 0, 0)
  bar:SetValue(total > 0 and (total - free) / total or 0)
  T.BarColor(bar, state)
  bar.words:SetText(words)
  bar:Show()
end

-- Hides the meter (the plain grid).
function BG.HideMeter()
  if BG.meter then BG.meter:Hide() end
end

-- Gained --------------------------------------------------------------------------------------

-- This session's haul: the counts held at the last look (item ID -> count; nil until the bags have loaded), what came
-- in since login and what it sells for, the burst waiting for its ribbon (item ID -> count), and when you logged in.
BG.haul = { counts = nil, gained = 0, value = 0, burst = {}, since = 0 }

-- The windows that move items into your bags without loot; while one shows, nothing counts as gained.
BG.BUSY_WINDOWS = { "MerchantFrame", "BankFrame", "MailFrame", "TradeFrame", "AuctionHouseFrame", "GuildBankFrame",
  "ProfessionsFrame", "TradeSkillFrame", "CharacterFrame" }

-- Whether a window that moves items shows.
local function busy()
  for _, name in ipairs(BG.BUSY_WINDOWS) do
    local f = _G[name]
    if type(f) == "table" and f:IsShown() then return true end
  end
  return false
end

-- How many of each item your bags hold (the general bags, the fifth bag slot and the keyring).
local function countAll()
  local out = {}
  for _, bag in ipairs(BG.HaulBags()) do
    for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do
      local info = C_Container.GetContainerItemInfo(bag, slot)
      local id = info and ns.PlainNumber(info.itemID)
      if id then out[id] = (out[id] or 0) + (ns.PlainNumber(info.stackCount) or 1) end
    end
  end
  return out
end

-- The bags the haul counts: 0 to 4, the fifth bag slot and the keyring (Enum.BagIndex), where the client has them.
function BG.HaulBags()
  local list = {}
  for bag = 0, BG.HAUL.lastBag + 1 do list[#list + 1] = bag end
  local keyring = type(Enum) == "table" and type(Enum.BagIndex) == "table" and Enum.BagIndex.Keyring
  if keyring then list[#list + 1] = keyring end
  return list
end

-- Adds what came in to the session and to the burst waiting for its ribbon.
local function noteGain(id, more)
  local price = ns.PlainNumber((select(11, C_Item.GetItemInfo(id)))) or 0
  BG.haul.gained, BG.haul.value = BG.haul.gained + more, BG.haul.value + price * more
  BG.haul.burst[id] = (BG.haul.burst[id] or 0) + more
  if BG.RibbonOn() then ns.AfterStill("bag gained burst", BG.HAUL.burst, BG.ShowRibbon) end
end

-- Your bags changed: what one item count grew by since the last look is gained (not while the bags are still
-- loading after login, nor while a window that moves items shows).
function BG.BagsChanged()
  local now, before = countAll(), BG.haul.counts
  BG.haul.counts = now
  if not before or busy() or GetTime() - BG.haul.since < BG.HAUL.settle then return end
  for id, n in pairs(now) do
    local more = n - (before[id] or 0)
    if more > 0 then noteGain(id, more) end
  end
end

-- Whether the Gained ribbon is on (Bars and bags).
function BG.RibbonOn()
  return ns.Settings("Bags", BG.defaults).ribbon == true
end

-- Counts what comes into your bags from now (the bags still loading for a few seconds), and forgets the fresh loot
-- when the bag closes: you have seen it (the game clears its own new marks then too).
function BG.WatchHaul(frame)
  BG.haul.since = GetTime()
  ns.On("BAG_UPDATE_DELAYED", BG.BagsChanged)
  frame:HookScript("OnHide", ns.Guard("bag hidden: fresh loot seen", function() BG.fresh = {} end))
end
