-- Sorted for town (part of the Bags module): in a city or an inn, or while a town window is open (a merchant, the bank,
-- the mailbox, the auction house), and out of a fight, the combined bag's cards by kind give way to cards by where
-- each item is going: Keep, Sell, Bank, Mail to <character> (one card per mail preset) and Post. One sorting, made from
-- your own rules first, then Best use (Modules/BestUse.lua):
--   * Keep: on your Keep stocked list, or still wanted by your craft queue;
--   * Sell: on your sell list, or Best use says a merchant pays most;
--   * Bank: on this character's bank list (Item rules, "Goes to the bank");
--   * Mail to Thane: a mail preset's words take it (a preset with no words, which takes everything, makes no card);
--   * Post: Best use says the auction house pays most, and it isn't on Not for sale.
-- Grays stay in Junk and quest items in Quest items; gear Best use says to wear, or to disenchant, stays where it was.
-- While its window is open a card gets its own button, which acts on that card's slots only: Sell at a merchant (the
-- sell list's question first), Post at the auction house (a Posting run of that card's items), Attach with the mailbox
-- open (the preset's own send) and Bank at the bank (each stack into the bank, one at a time). Keep has none. Nothing
-- moves without the click; nothing here runs in a fight (the cards go back to kinds, as they are laid out in one).

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme
local BG = ns.GetModule("Bags")

-- The town cards' keys and titles, in the order they show; the mail cards come after Bank, one per preset.
BG.TOWN = { { key = "town:keep", label = L["Keep"] }, { key = "town:sell", label = L["Sell"] }, { key = "town:bank", label = L["Bank"] } }
BG.TOWN_POST = { key = "town:post", label = L["Post"] }
-- The town windows, by the game's frame name: while one shows, the bag sorts for town.
BG.TOWN_WINDOWS = { "MerchantFrame", "BankFrame", "MailFrame", "AuctionHouseFrame" }
-- The windows that change what using a bag item does (sell it, attach it, trade it): Bank's button waits while one shows.
BG.ITEM_WINDOWS = { "MerchantFrame", "MailFrame", "AuctionHouseFrame", "TradeFrame" }
-- Seconds between two stacks going into the bank.
BG.BANK_STEP = 0.2
-- The item class of quest items (Enum.ItemClass.Questitem): they stay in their own card.
BG.QUEST_CLASS = 12

-- The lists ------------------------------------------------------------------------------------

-- This character's bank list (VanguardCharDB.bankList, item ID -> true): what goes to the bank in town.
function BG.BankList()
  VanguardCharDB.bankList = type(VanguardCharDB.bankList) == "table" and VanguardCharDB.bankList or {}
  return VanguardCharDB.bankList
end

-- A module's table while it runs, else nil.
local function running(name)
  local m = ns.GetModule(name)
  if m and ns.ModuleLive(name) and m.settings then return m end
end

-- The mail presets that make a card: while Mail tools runs, those with words (one with none takes every item).
function BG.TownPresets()
  local MT, out = running("MailTools"), {}
  for _, p in ipairs(MT and MT.Active() and MT.settings.presets or {}) do
    if type(p.words) == "string" and p.words:find("%S") then out[#out + 1] = p end
  end
  return out
end

-- The town cards that can show now: Keep, Sell and Bank, a card per preset, and Post.
function BG.TownSections()
  local out = {}
  for _, s in ipairs(BG.TOWN) do out[#out + 1] = s end
  for i, p in ipairs(BG.TownPresets()) do
    out[#out + 1] = { key = "town:mail:" .. i, label = ns.Format(L["Mail to {name}"], { name = p.to }), preset = p }
  end
  out[#out + 1] = BG.TOWN_POST
  return out
end

-- Where an item goes ------------------------------------------------------------------------------

-- Whether Keep stocked keeps an item (while it buys for you).
local function stocked(id)
  local ER = running("Errands")
  return ER ~= nil and ER.settings.stock == true and ER.StockList()[id] ~= nil
end

-- The card of the first preset whose words take an item's name, or nil (a bound item can't be mailed).
local function mailCard(id, bound)
  local name = not bound and ns.PlainText((C_Item.GetItemInfo(id)))
  for i, p in ipairs(name and BG.town.presets or {}) do
    if ns.GetModule("MailTools").Wanted(name, p.words) then return "town:mail:" .. i end
  end
end

-- Best use's card for an item: Keep, Sell or Post (one on Not for sale stays where it was), or none.
local function bestUseCard(id, link, count, bound)
  local kind = running("BestUse") and ns.GetModule("BestUse").Kind(link, count, bound)
  if kind == "auction" and ns.GetModule("AuctionHelper").IsNotForSale(id) then return nil end
  return ({ keep = "town:keep", merchant = "town:sell", auction = "town:post" })[kind]
end

-- An item's town card from your rules, then Best use's; nil for a gray, a quest item and anything with no card.
local function destination(id, link, count, bound)
  if stocked(id) then return "town:keep" end
  if ns.GetModule("Merchant").SellList()[id] then return "town:sell" end
  if BG.BankList()[id] then return "town:bank" end
  return mailCard(id, bound) or bestUseCard(id, link, count, bound)
end

-- Whether the bag sorts for town now: the switch on, the cards shown, out of a fight, and resting (a city or an inn)
-- or a town window open.
function BG.InTown()
  if not (ns.Settings("Bags", BG.defaults).town and BG.WantsCards()) or ns.InCombat() then return false end
  if ns.PlainCall("IsResting") == true then return true end
  for _, name in ipairs(BG.TOWN_WINDOWS) do
    if type(_G[name]) == "table" and _G[name]:IsShown() then return true end
  end
  return false
end

-- A grouping of the bag starts: whether it sorts for town, with the presets read once and an empty answer cache.
function BG.TownBegin()
  BG.town = BG.InTown() and { presets = BG.TownPresets(), seen = {} } or nil
  if BG.town then ns.Witness("33.1243") end
end

-- The town card of what a slot holds (its container info), or nil: not in town, a gray, a quest item, or no card.
-- Answers are kept for the grouping by link and bound state, as the same item in two slots goes the same way.
function BG.TownOf(info)
  local id, link = BG.town and ns.PlainNumber(info.itemID), ns.PlainText(info.hyperlink)
  if not (id and link) or ns.PlainNumber(info.quality) == 0 or BG.ClassOf(id) == BG.QUEST_CLASS then return nil end
  local bound = ns.IsTrue(info.isBound)
  local key = link .. (bound and "|b" or "")
  if BG.town.seen[key] == nil then BG.town.seen[key] = destination(id, link, ns.PlainNumber(info.stackCount), bound) or false end
  return BG.town.seen[key] or nil
end

-- The cards' buttons ----------------------------------------------------------------------------

-- The slots of one card now, as { bag, slot, id, count } (a locked slot or a refundable purchase left out).
function BG.TownRows(key)
  local rows, frame = {}, BG.sectionFrame
  BG.TownBegin()
  for _, button in frame:EnumerateValidItems() do
    local bag, slot = button:GetBagID(), button:GetID()
    local id, count = ns.GetModule("Merchant").SlotItem(bag, slot)
    if id and BG.Classify(button) == key then rows[#rows + 1] = { bag = bag, slot = slot, id = id, count = count } end
  end
  return rows
end

-- A window by name shows.
local function shown(name)
  return type(_G[name]) == "table" and _G[name]:IsShown() == true
end

-- Sell: the sell list's question for the card's items, then the sale.
local function sellCard()
  ns.GetModule("Merchant").OfferSale(function() return BG.TownRows("town:sell") end)
end

-- Post: a Posting run of the card's items alone. The run takes its queue as it starts, so the player's own ticks are
-- put back straight after; a busy house (a run going, an item on the sell card) says so instead.
local function postCard()
  local AH, want, ticks = ns.GetModule("AuctionHelper"), {}, {}
  if not AH.CanStartRun() then return ns.Chat(L["The auction house is busy: finish the run or the item on the sell card first."]) end
  for _, r in ipairs(BG.TownRows("town:post")) do want[r.id] = true end
  for id, v in pairs(AH.unticked) do ticks[id] = v end
  for _, e in ipairs(AH.BagQueue()) do AH.unticked[e.id] = not want[e.id] or nil end
  AH.StartRun()
  AH.unticked = ticks
end

-- Attach: the preset's own send, from the card's slots alone.
local function mailCardSend(key, preset)
  local only = {}
  for _, r in ipairs(BG.TownRows(key)) do only[r.bag .. ":" .. r.slot] = true end
  ns.GetModule("MailTools").Send(preset.name, only)
end

-- Whether nothing but the bank is open, so using a bag item puts it in the bank (a merchant would buy it).
local function onlyBank()
  for _, name in ipairs(BG.ITEM_WINDOWS) do
    if shown(name) then return false end
  end
  return shown("BankFrame") and not ns.InCombat() and not ns.SpellWaitsForTarget()
end

-- One stack into the bank tab that is open (as Send group to bank puts it, Modules/BagCategories.lua), then the next
-- a moment later; at the end (or when the bank closes) chat says how many went (a refundable stack kept back is not one).
function BG.BankStep(run)
  local r = onlyBank() and table.remove(run.rows, 1)
  if not r then return ns.Chat(ns.GetModule("TownRun").Counted(run.done, L["Banked 1 stack."], L["Banked {count} stacks."])) end
  local same = ns.GetModule("Merchant").SlotItem(r.bag, r.slot) == r.id
  if same and BG.DepositOne(r.bag, r.slot, BG.OpenBankType()) then run.done = run.done + 1 end
  C_Timer.After(BG.BANK_STEP, ns.Guard("timer bank card", function() BG.BankStep(run) end))
end

-- Bank: the card's stacks into the bank, one at a time.
local function bankCard()
  BG.BankStep({ rows = BG.TownRows("town:bank"), done = 0 })
end

-- What a card's button says, when its window shows and its module runs: { label, click }; nil for none.
function BG.TownAct(s)
  if s.key == "town:sell" and shown("MerchantFrame") and running("Merchant") then return { L["Sell"], sellCard } end
  if s.key == "town:post" and shown("AuctionHouseFrame") and running("AuctionHelper") then return { L["Post"], postCard } end
  if s.key == "town:bank" and onlyBank() then return { L["Bank"], bankCard } end
  if s.preset and shown("MailFrame") then return { L["Attach"], function() mailCardSend(s.key, s.preset) end } end
end

-- A town card's button at the right of its title band, saying and doing what its window wants.
local function paintTownButton(card, s, act)
  local b = card.townButton
  b.text:SetText(act[1])
  ns.WidenToLabel(b):SetHeight(T.CONTROL_H)
  b:SetPoint("RIGHT", card, "TOPRIGHT", -BG.CARD.pad, -(BG.CARD.pad + BG.headers[s.key]:GetHeight() / 2))
  b:SetScript("OnClick", ns.Guard("click town card", function() act[2]() end))
  card.extraWidth = b:GetWidth() + T.SPACE.gap
  ns.Witness("33.1244")
end

-- A town card's button, made once per card; shown with its window, and the band leaves it the room only then.
function BG.DressTownCard(card, s)
  local act = BG.TownAct(s)
  card.townButton = card.townButton or ns.DialogButton(card, "", 0)
  card.townButton:SetShown(act ~= nil)
  card.extraWidth = 0
  if act then paintTownButton(card, s, act) end
end

-- Watching -------------------------------------------------------------------------------------------

-- The events that start or end the town sorting, or a card's button: resting, the town windows, a fight.
BG.TOWN_EVENTS = { "PLAYER_UPDATE_RESTING", "MERCHANT_SHOW", "MERCHANT_CLOSED", "BANKFRAME_OPENED", "BANKFRAME_CLOSED",
  "MAIL_SHOW", "MAIL_CLOSED", "AUCTION_HOUSE_SHOW", "AUCTION_HOUSE_CLOSED", "TRADE_SHOW", "TRADE_CLOSED",
  "PLAYER_REGEN_DISABLED", "PLAYER_REGEN_ENABLED" }

-- Lays the cards out again a frame later, once the game's own window has shown or hidden for the same event.
local function townChanged()
  C_Timer.After(0, ns.Guard("timer town cards", BG.SectionsChanged))
end

-- Lays the cards out again when the town sorting or a card's button may change.
function BG.WatchTown()
  for _, event in ipairs(BG.TOWN_EVENTS) do ns.On(event, townChanged) end
end
