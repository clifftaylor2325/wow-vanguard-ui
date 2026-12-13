-- Auction helper, the Sell card (Modules/AuctionHelper.lua holds the search queue, the scan and the slash commands;
-- Modules/AuctionBench.lua the Posting page, the form and the multisell): the sell slot and the item it takes
-- (TakeItem, TakeCursor, or the game's own sell frame; one whose commodity status is still Unknown is waited for),
-- the price check's results (Cheapest), the undercut rules and the price to ask (Suggest), the house's cut and
-- the vendor floor after it, and the post. The card follows the game's own status for the item (design D6):
-- a commodity is a quantity at a unit price and one press posts all of it (PostCommodity); an item is how many
-- identical auctions, and one press posts them all (PostItem's quantity is the number of auctions, a multisell).
-- A post counts only when the game says it was listed (AH.OnCreated, or the multisell's update reaching its
-- total); a refusal or silence counts nothing, and a multisell that fails part-way counts what was made.
--
-- Standing rules here: PostItem and PostCommodity (and ConfirmPost*) run only inside Post's click, one call per
-- click; the only hook is a post-hook on the game's SetPostItem that reads the item it was given (and keeps
-- Posting open), and no field of the game's auction frames is written here (the three the tab row takes are
-- written in AuctionHelper.lua); price checks go through AH.Queue (one in flight, at most 60 a minute, none while
-- a multisell runs); every price and quantity goes through ns.PlainNumber before arithmetic; and both paths work.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- The sell card's lines, and the sell slot's size (an item's icon and its border).
AH.SELL_LINES = { L["Cheapest now"], L["7-day low"], L["Deposit"], L["Your price"] }
local SLOT = 36
-- The form: where its rows start (down from the card's top), how far apart they are (an inline control,
-- T.CONTROL_H, and 6 of air), and the width of the label column before its boxes.
AH.FORM_Y, AH.FORM_ROW, AH.LABEL_W = -110, T.CONTROL_H + 6, 60
-- How far apart the posting guide's rows are (its steps wrap to a second row when they don't fit the card).
AH.GUIDE_ROW = 18
-- The Up now card (the listings up for the item on the sell card): its rows (how many, until
-- AH.Build counts them) and its columns: the price each, how many, and the time left.
AH.LIST_ROWS = 4
AH.UP_COLUMNS = { { key = "price", title = L["Price each"], width = 80, side = "RIGHT", role = "number", color = "gold" },
  { key = "qty", title = L["Qty"], width = 44, side = "RIGHT", role = "small", color = "text2" },
  { key = "time", title = L["Time left"], width = 70, side = "LEFT", role = "small", color = "text2" } }
-- The sell card's settings: the auction length a new item starts with ("last": the last one
-- used; or "1" to "3"), and lastDuration, the last one picked on the card (none at first).
AH.defaults.duration = "last"
-- And whether Post refuses a price under the item's vendor sell price (on: a sale that loses to
-- the vendor is never what you meant).
AH.defaults.vendorFloor = true
-- Enum.ItemCommodityStatus's Item and Commodity (AuctionHouseDocumentation.lua); the game's
-- names for the three auction lengths (AUCTION_DURATION_ONE...).
AH.UNKNOWN, AH.ITEM, AH.COMMODITY, AH.DURATIONS = 0, 1, 2, { "ONE", "TWO", "THREE" }
-- How a card waits for the game to say what kind of item it holds (the status Unknown, until the client has the item's
-- data): the seconds between reads and how many reads before it gives up. A read is plain Lua, never a post.
AH.STATUS_WAIT, AH.STATUS_TRIES = 0.5, 20
-- The house's cut of a sale, in percent, at a faction house (the neutral houses take more [second-hand], and no key says
-- which house is open yet: design D9), and the sale's price rounded up to a whole copper, so what you receive is never overstated.
AH.HOUSE_CUT = 5
-- Skip the bait (AH.PastBait): the share of the units read, and the fewest units, a price level of a commodity needs to
-- set the price to beat.
AH.BAIT_SHARE, AH.BAIT_MIN = 0.05, 5
-- The undercut rules as the sell card's segments; the coin letters are the client's, as the prices beside them (AP.Money).
AH.UNDERCUT_CHOICES = {
  { "copper", ns.Format(L["{copper}c"], { copper = 1 }) }, { "silver", ns.Format(L["{silver}s"], { silver = 1 }) },
  { "percent", "1%" }, { "match", L["Match"] },
}

-- Selling ------------------------------------------------------------------------------------

-- The undercut rules, on the price to beat: 1 copper, 1 silver (never below 1 silver unless the
-- price already is), 1 % (rounded down), or the same price.
AH.UNDERCUT = {
  -- 1 copper less.
  copper = function(p) return p - 1 end,
  -- 1 silver less, floored at 1 silver.
  silver = function(p) return math.max(p - 100, math.min(p, 100)) end,
  -- 1 % less.
  percent = function(p) return math.floor(p * 0.99) end,
  -- The same price.
  match = function(p) return p end,
}

-- A price as the game takes it: at least 1 copper, and in whole silver (rounded up) on a client
-- without copper prices, as the game's sell frame does.
local function forGame(price)
  price = math.max(1, price)
  if not C_AuctionHouse.SupportsCopperValues() then price = math.ceil(price / 100) * 100 end
  return price
end

-- The price to ask: the cheapest now (else the 7-day low) less the undercut; nil with neither.
function AH.Suggest(cheapest, low7)
  local base = cheapest or low7
  if not base then return nil end
  return forGame((AH.UNDERCUT[AH.settings.undercut] or AH.UNDERCUT.silver)(base))
end

-- The unit price the card's item goes up at: the one typed, else the suggestion once the price check
-- has answered (AH.PriceSource, in Modules/AuctionBench.lua, says where it comes from; nil: none yet or none known, so
-- Post waits for it: a check the house never answers leaves no price, whatever is stored).
function AH.SellPrice(s)
  if s.unit then return forGame(s.unit) end
  if not s.searched then return nil end
  local kind, base = AH.PriceSource(s)
  if not kind then return nil end
  return AH.AS_STORED[kind] and forGame(base) or AH.Suggest(base)
end

-- Auction lengths ----------------------------------------------------------------------------

-- The game's name for auction length d (AUCTION_DURATION_ONE...), or "duration d" without one.
function AH.DurationName(d)
  return _G["AUCTION_DURATION_" .. AH.DURATIONS[d]] or ns.Format(L["duration {n}"], { n = d })
end

-- The three auction lengths as the card's choices (1 to 3), by the game's names.
function AH.DurationChoices()
  local out = {}
  for d = 1, 3 do out[#out + 1] = { d, AH.DurationName(d) } end
  return out
end

-- The Auction length setting's choices: "Last used", then the three lengths saved as text ("1" to "3"),
-- the type of the setting's default, so a fixed length is not put back to Last used at the next login.
function AH.DurationSettingChoices()
  local out = { { "last", L["Last used"] } }
  for d = 1, 3 do out[#out + 1] = { tostring(d), AH.DurationName(d) } end
  return out
end

-- The length a new item starts with: the one set under Auction length, or the last used (picked
-- on the card, else the one the game's own sell frame last used, its CVar).
local function defaultDuration()
  local set = AH.settings
  if set.duration ~= "last" then return set.duration end
  return set.lastDuration or GetCVar("auctionHouseDurationDropdown")
end

-- The auction length for the card's sale s (1 to 3: picked on the card, else the default; 1 for
-- anything else), and the game's name for it.
function AH.Duration(s)
  local d = tonumber(s and s.duration or defaultDuration() or "")
  d = d and d >= 1 and d <= 3 and math.floor(d) or 1
  return d, AH.DurationName(d)
end

-- A length picked on the card: the item on it goes up for that long, and it is the last used.
function AH.PickDuration(d)
  if AH.sell then AH.sell.duration = d end
  AH.settings.lastDuration = d
  AH.PaintSell()
end

-- How many of the sale are still to post (units of a commodity, auctions of an item), never below 0.
local function remaining(s)
  return math.max(0, s.qty - s.done)
end

-- The house's cut of a sale for total copper and what the seller receives after it.
function AH.Receipt(total)
  local cut = math.ceil(total * AH.HOUSE_CUT / 100)
  return cut, total - cut
end

-- The bag slot's item when it is the sale's (the same item ID, level and suffix) and not locked
-- (an item locks while the house takes it): its location, else nil.
local function holds(s, bag, slot)
  local info = bag and C_Container.GetContainerItemInfo(bag, slot)
  if not (info and ns.PlainNumber(info.itemID) == s.id and not info.isLocked) then return nil end
  local loc = ItemLocation:CreateFromBagAndSlot(bag, slot)
  local key = C_AuctionHouse.GetItemKeyFromItem(loc)
  if key and key.itemLevel == s.key.itemLevel and key.itemSuffix == s.key.itemSuffix then return loc end
end
AH.Holds = holds

-- The bags searched for a sale's or an expired auction's item: the backpack (0) through the reagent bag (5).
AH.LAST_BAG = 5

-- The items in your bags (the backpack through the reagent bag), for AP.Evict: a price prune keeps what you carry.
function AH.ProtectBagItems(add)
  for bag = 0, AH.LAST_BAG do
    for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do
      local info = C_Container.GetContainerItemInfo(bag, slot)
      if info then add(info.itemID) end
    end
  end
end
AP.Protect(AH.ProtectBagItems)

-- Where the sale's item is now: its own slot while it's still there, else the first bag slot
-- that holds it (the next stack, once the one before went up); nil when none does.
function AH.SellLocation(s)
  local found = holds(s, s.loc:GetBagAndSlot())
  for bag = 0, AH.LAST_BAG do
    for slot = 1, found and 0 or ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do found = found or holds(s, bag, slot) end
  end
  s.loc = found or s.loc
  return found
end

-- The deposit for the next stack for length d (rounded up to silver without copper prices), or nil.
local function deposit(s, d, loc)
  local api, n = C_AuctionHouse, remaining(s)
  if not loc or n < 1 then return nil end
  local copper
  if s.commodity then copper = api.CalculateCommodityDeposit(s.id, d, n) else copper = api.CalculateItemDeposit(loc, d, n) end
  copper = ns.PlainNumber(copper)
  if copper and not api.SupportsCopperValues() then copper = math.ceil(copper / 100) * 100 end
  return copper
end

-- Price checks -------------------------------------------------------------------------------

-- An item's search results as the house sent them (cheapest first): the commodity results for
-- its itemID, or the item results for its key.
local function results(commodity, key)
  local api, out = C_AuctionHouse, {}
  local n = commodity and api.GetNumCommoditySearchResults(key.itemID) or api.GetNumItemSearchResults(key)
  for i = 1, ns.PlainNumber(n) or 0 do
    out[#out + 1] = AH.SearchResultInfo(key, commodity, i)
  end
  return out
end

-- One result's unit price: a commodity's unit price, an item's buyout over its quantity; nil
-- for one with only a bid, or a number the client hides.
local function resultUnit(r, commodity)
  if commodity then return AH.Buyout(r.unitPrice) end
  local buyout, qty = AH.Buyout(r.buyoutAmount), ns.PlainNumber(r.quantity)
  return buyout and qty and qty > 0 and math.floor(buyout / qty) or nil
end

-- Whether a result is of the random-suffix variant asked for (any result when none is asked): the
-- house answers a search for an item with every variant of it.
local function ofSuffix(r, suffix)
  local want = ns.PlainNumber(suffix) or 0
  return want == 0 or (type(r.itemKey) == "table" and ns.PlainNumber(r.itemKey.itemSuffix) == want)
end

-- Whether a commodity price row holds nothing but your units (the count of others' units is not above
-- 0, or the client hides a count); a row is shared by every seller at that price (Blizzard's
-- AggregateSearchResultsByQuantity counts quantity - numOwnerItems).
local function allOwn(r)
  local qty, mine = ns.PlainNumber(r.quantity), ns.PlainNumber(r.numOwnerItems)
  return not (qty and mine) or qty - mine < 1
end

-- Whether a result may hold only listings of yours: it says it holds yours and, for a commodity, no
-- one else's units share its price, or the client hides whether (left out of a price to beat, as the
-- price store leaves it out).
local function mayBeOwn(r, commodity)
  if ns.IsSecret(r.containsOwnerItem) then return true end
  if r.containsOwnerItem ~= true then return false end
  return not commodity or allOwn(r)
end

-- The cheapest unit price someone else asks for an item now (your listings left out), or nil:
-- from the commodity results or the item results, whichever the search brought; of one random-suffix
-- variant when a suffix is given.
function AH.Cheapest(commodity, key, suffix)
  local best
  for _, r in ipairs(results(commodity, key)) do
    local unit = not mayBeOwn(r, commodity) and ofSuffix(r, suffix) and resultUnit(r, commodity)
    if unit and (not best or unit < best) then best = unit end
  end
  return best
end

-- Others' units in a result: for a commodity its quantity less yours at that price (an item result is one seller's).
local function othersUnits(r, commodity)
  local qty = ns.PlainNumber(r.quantity) or 0
  return commodity and qty - (ns.PlainNumber(r.numOwnerItems) or 0) or qty
end

-- What is cheaper than one of your auctions at unit (others' listings of its random-suffix variant): how many lots and
-- units, and how far under it the cheapest asks; nil when nothing is (Ahead of you on Your auctions: numbers, no advice).
function AH.Ahead(commodity, key, suffix, unit)
  local lots, units, low = 0, 0, unit
  for _, r in ipairs(results(commodity, key)) do
    local each = not mayBeOwn(r, commodity) and ofSuffix(r, suffix) and resultUnit(r, commodity)
    if each and each < unit then lots, units, low = lots + 1, units + othersUnits(r, commodity), math.min(low, each) end
  end
  if lots > 0 then return { lots = lots, units = units, by = unit - low } end
end

-- The units of others' listings, cheapest first (the listings read for the card; one of yours alone left out).
local function othersOf(rows)
  local out, units = {}, 0
  for _, l in ipairs(rows) do
    if not l.own then out[#out + 1], units = l, units + l.qty end
  end
  return out, units
end

-- Skip the bait: the price to beat for a commodity is the first price level of others' listings that holds real quantity
-- (at least AH.BAIT_SHARE of the units read, and AH.BAIT_MIN), so one tiny cheap lot does not set your price; the levels
-- under it are skipped only while they hold fewer units than that together (a cheap end with real quantity in it is the
-- price). Returns that price and the units skipped (0 for none); an item's listings, or no listing, keep the cheapest.
function AH.PastBait(rows, cheapest, commodity)
  if not (commodity and cheapest) then return cheapest, 0 end
  local others, units = othersOf(rows)
  local need, skipped = math.max(AH.BAIT_MIN, math.ceil(units * AH.BAIT_SHARE)), 0
  for _, l in ipairs(others) do
    if l.qty >= need then return l.unit, skipped end
    skipped = skipped + l.qty
    if skipped >= need then return cheapest, 0 end
  end
  return cheapest, 0
end

-- A listing's seconds left as the card reads them: one of your own rounds its minutes up (119 s is 2 min, as
-- before), another's down as the shop's view does.
local function secondsLeft(r, secs)
  if ns.IsTrue(r.containsOwnerItem) and secs < 3600 then return math.ceil(secs / 60) * 60 end
  return secs
end

-- A listing's time left: hours or minutes from its seconds, else its band as the shop's view
-- names it (AH.BandText: the game's words, TIME_LEFT_SHORT...), else nothing.
function AH.TimeLeft(r)
  local secs = ns.PlainNumber(r.timeLeftSeconds)
  if secs then return AH.SecondsText(secondsLeft(r, secs)) end
  return AH.BandText(ns.PlainNumber(r.timeLeft))
end

-- The listings up for an item, cheapest first: each one's unit price, quantity, time left and
-- whether it holds yours (mine) and whether it is yours alone (own: a price row shared with another seller is not);
-- one without a buyout, or with a number the client hides, is left out.
function AH.Listings(commodity, key)
  local out = {}
  for _, r in ipairs(results(commodity, key)) do
    local unit, qty = resultUnit(r, commodity), ns.PlainNumber(r.quantity)
    local mine = ns.IsTrue(r.containsOwnerItem)
    if unit and qty then out[#out + 1] = { unit = unit, qty = qty, time = AH.TimeLeft(r), mine = mine, own = mine and mayBeOwn(r, commodity) } end
  end
  return out
end

-- Whether the house has sent every listing of the sale's item (no further page to ask for).
local function hasFull(s)
  local api = C_AuctionHouse
  if s.commodity then return api.HasFullCommoditySearchResults(s.id) ~= false end
  return api.HasFullItemSearchResults(s.search) ~= false
end

-- The sale's listings, its cheapest price and the price to beat past any bait (AH.PastBait; s.bait the units skipped, nil
-- for none), from its item's search results.
function AH.ReadSale(s, commodity, cheapest)
  s.cheapest, s.searched = cheapest, true
  s.rows, s.full = AH.Listings(commodity, s.search), hasFull(s)
  local beat, skipped = AH.PastBait(s.rows, cheapest, commodity)
  s.beat, s.bait = beat, skipped > 0 and skipped or nil
end

-- Near the end of the listings, with more on the house: the next page is queued (a "more" search,
-- one at a time; AH.Send asks for it with AH.RequestMore).
local function askMore(s)
  if s.full ~= false or (AH.pending and AH.pending.more) then return end
  AH.DropQueued("more")
  AH.Queue({ more = s.search, commodity = s.commodity })
end

-- The sale -----------------------------------------------------------------------------------

-- A new sale for an item taken onto the card: how many can go up (GetAvailablePostCount: the game's own count of
-- units of a commodity, or of identical items), all of them to start with, nothing listed yet.
local function newSale(loc, key, commodity)
  local max = math.max(1, ns.PlainNumber(C_AuctionHouse.GetAvailablePostCount(loc)) or 1)
  return { loc = loc, key = key, id = key.itemID, commodity = commodity, max = max, qty = max, done = 0,
    search = C_AuctionHouse.MakeItemKey(key.itemID) }
end

-- Waits for the game to say whether the item at loc is a commodity (its status is Unknown until the client has the
-- item's data): the card empties and says so, and the status is read again every AH.STATUS_WAIT seconds, up to
-- AH.STATUS_TRIES times; a read sends nothing. A bag click that left the game's own Sell page up gets Posting back now,
-- so the item is not taken onto a page the player is not on.
function AH.AwaitStatus(loc)
  local wait = { loc = loc, tries = 0 }
  AH.sell, AH.sellStatus, AH.sellAnswer, AH.statusWait = nil, nil, nil, wait
  AH.RereadLater(wait)
  AH.KeepSelling()
  AH.PaintSell()
end

-- Reads the waiting item's status again after AH.STATUS_WAIT seconds, unless the card has moved on.
function AH.RereadLater(wait)
  C_Timer.After(AH.STATUS_WAIT, ns.Guard("auction item status", function() AH.RereadStatus(wait) end))
end

-- A wait that ran out of tries or lost its item ends with a line on the card; else another read is set.
function AH.WaitMore(wait)
  wait.tries = wait.tries + 1
  if wait.tries < AH.STATUS_TRIES and wait.loc:IsValid() then return AH.RereadLater(wait) end
  AH.statusWait, AH.sellAnswer = nil, L["the game did not say what kind of item this is"]
  AH.PaintSell()
end

-- One more read of a waiting item's status: known now, it goes on the card; else the wait goes on.
function AH.RereadStatus(wait)
  if AH.statusWait ~= wait then return end
  local loc = wait.loc
  if loc:IsValid() and C_AuctionHouse.GetItemCommodityStatus(loc) ~= AH.UNKNOWN then return AH.TakeItem(loc) end
  AH.WaitMore(wait)
end

-- The item at loc is on the card as a new sale (the run takes it, AH.RunTook), its price check queued first in line.
function AH.StartSale(loc, commodity)
  AH.sell, AH.sellStatus, AH.sellAnswer, AH.statusWait = newSale(loc, C_AuctionHouse.GetItemKeyFromItem(loc), commodity), nil, nil, nil
  AH.RunTook(AH.sell)
  AH.upCard.table.offset = 0
  AH.QueueFirst({ sell = AH.sell.search, card = true })
  AH.PaintSell()
end

-- Puts an item on the sell card (when the house takes it, no multisell runs and the client knows whether it's a
-- commodity: an Unknown one is waited for) and checks its price now.
function AH.TakeItem(loc)
  local api = C_AuctionHouse
  if not (AH.sellCard and loc and loc:IsValid() and api.IsSellItemValid(loc, false)) or AH.Multisell() then return end
  local status = api.GetItemCommodityStatus(loc)
  if status == AH.UNKNOWN then return AH.AwaitStatus(loc) end
  if status ~= AH.ITEM and status ~= AH.COMMODITY then return end
  AH.StartSale(loc, status == AH.COMMODITY)
  return true
end

-- An item dropped on (or clicked onto) the sell slot: it goes back to its bag and onto the card.
function AH.TakeCursor()
  local loc = C_Cursor.GetCursorItem()
  if not loc then return end
  ClearCursor()
  AH.TakeItem(loc)
end

-- Search results for item id (a search answered, or a further page of it; AH.OnSearchEvent): the
-- search s in flight takes them when it is a price check or a page of the sell card's: the sell card
-- its listings (every variant, as the game's Sell tab lists them) and the cheapest of the sale's own random
-- suffix, your auctions' check the cheapest; the cheapest of all also feeds the price store (kept per item ID).
function AH.OnSearchResults(event, id, s)
  local commodity = event:find("^COMMODITY") ~= nil
  local key = s and (s.sell or s.more)
  if not (key and key.itemID == id) then return end
  local cheapest = AH.Cheapest(commodity, key)
  AP.RecordSeen(id, cheapest)
  if (s.card or s.more) and AH.sell and AH.sell.id == id then AH.ReadSale(AH.sell, commodity, AH.Cheapest(commodity, key, AH.sell.key.itemSuffix)) end
  if s.check then AH.MarkUndercuts(id, commodity, key) end
  AH.Done()
  AH.PaintSell()
end

-- A listing clicked (on the Up now card): its price becomes the card's, less the undercut rule unless the row is yours alone.
function AH.ClickListing(r)
  local s, l = AH.sell, r.item
  if not (s and l) then return end
  s.unit = l.own and l.unit or (AH.UNDERCUT[AH.settings.undercut] or AH.UNDERCUT.silver)(l.unit)
  AH.EndTyping()
  AH.PaintSell()
end

-- Vendor floor --------------------------------------------------------------------------------

-- An item's vendor sell price per unit (C_Item.GetItemInfo's sellPrice), or nil when the client
-- doesn't know it yet, hides it, or the vendor won't buy it.
function AH.VendorPrice(id)
  local price = ns.PlainNumber((select(11, C_Item.GetItemInfo(id))))
  return price and price > 0 and price or nil
end

-- Whether a unit price leaves the seller under the sale's item's vendor sell price: what is received after the house's
-- cut (AH.Receipt) for what is still to post, against what the vendor pays for as many (design 5.1).
function AH.UnderVendor(s, price)
  local vendor = AH.VendorPrice(s.id)
  if not (price and vendor) then return false end
  local count = math.max(1, remaining(s))
  return select(2, AH.Receipt(price * count)) < vendor * count
end

-- Posting ------------------------------------------------------------------------------------

-- Why Post can't put the next stack up, by the key AH.PostCheck gives: shown on the card's count
-- line while Post is off, and in chat when a click comes too soon (the game busy since the paint).
AH.POST_REASONS = {
  price = L["no price yet: wait for the price check, or type one"],
  bid = L["the bid must be under the buyout"],
  bags = L["the item isn't in your bags"],
  vendor = L["under the vendor price after the house's cut"],
  money = L["not enough money for the deposit"],
  busy = L["waiting for the auction house"],
  sending = L["waiting for the auction house"],
  changed = L["the price or length on the card changed"],
  dwell = L["a moment, so you can see it first"],
  combat = L["a fight is on"],
}

-- A bid as the game takes it (rounded up to silver without copper prices, as the price is), or nil.
local function bidFor(s)
  return s.bid and forGame(s.bid)
end

-- The sale's unit price when it has one it may post at (and a bid under it), else why not.
local function priceCheck(s)
  local price = AH.SellPrice(s)
  if not price then return "price" end
  if s.bid and bidFor(s) >= price then return "bid" end
  return nil, price
end

-- Whether the money you have covers the next stack's deposit at location loc (when both are known).
local function canPay(s, loc)
  local dep, money = deposit(s, (AH.Duration(s)), loc), ns.PlainNumber(GetMoney())
  return not (dep and money) or money >= dep
end

-- Why nothing can go up whatever the price: nothing left to post ("sold"), a purchase asked or sent and not answered
-- ("busy": the game's answers must be one's alone), a post sent and not answered ("sending"), or the
-- Posting run holding it (AH.RunHold: "combat" or "dwell"); nil otherwise.
local function blocked(s)
  if not (s and s.qty > s.done) then return "sold" end
  if AH.BuyBusy() then return "busy" end
  return AH.sending and "sending" or AH.RunHold()
end

-- Whether Post can put the sale's next stack up now: nil, the unit price and the item's location;
-- else why not ("sold" when nothing is left to post; a key of AH.POST_REASONS otherwise): a price
-- (and a bid under it), the item in the bags, not under the vendor's price with "Never post under
-- vendor price", the deposit covered, nothing sent and still unanswered (AH.sending), and the game's
-- message throttle ready.
function AH.PostCheck(s)
  local stop = blocked(s)
  if stop then return stop end
  local why, price = priceCheck(s)
  local loc = not why and AH.SellLocation(s)
  if why or not loc then return why or "bags" end
  if AH.settings.vendorFloor and AH.UnderVendor(s, price) then return "vendor" end
  if not canPay(s, loc) then return "money" end
  if not C_AuctionHouse.IsThrottledMessageSystemReady() then return "busy" end
  return nil, price, loc
end

-- The sale's count as the card's line says it: "posted 3 of 10" (units of a commodity, auctions of an item).
function AH.PostedText(s)
  return ns.Format(L["posted {posted} of {total}"], { posted = s.done, total = s.qty })
end

-- The card's sale is posted (whole or in part): its count moves on, and its line keeps it; a sale with
-- nothing left empties the card.
function AH.NextPost(s)
  AH.sellStatus = AH.PostedText(s)
  if s.done >= s.qty then AH.sell = nil end
  AH.PaintSell()
end

-- A click on Post that can't post (the game went busy after the card was painted): chat says why,
-- and the card is painted again, so Post shows off until it can.
local function refused(why)
  if AH.POST_REASONS[why] then ns.Chat(ns.Format(L["Can't post yet: {why}."], { why = AH.POST_REASONS[why] })) end
  AH.PaintSell()
end

-- What the game answers to a post, as chat says it (AH.OnPostAnswer): by event, the text, which of
-- the event's values goes in its {value}, and whether the first value must name this addon.
AH.POST_ANSWERS = {
  AUCTION_HOUSE_POST_ERROR = { L["the auction house refused it"] },
  AUCTION_HOUSE_POST_WARNING = { L["the game wants it confirmed"] },
  AUCTION_HOUSE_SHOW_ERROR = { L["the auction house sent error {value}"], 1, nil, "ErrorName" },
  AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED = { L["the game dropped it (too many messages at once)"] },
  AUCTION_MULTISELL_FAILURE = { L["the auction house refused it"] },
  UI_ERROR_MESSAGE = { L["the game said \"{value}\""], 2 },
  ADDON_ACTION_BLOCKED = { L["the game blocked {value}"], 2, true },
  ADDON_ACTION_FORBIDDEN = { L["the game blocked {value}"], 2, true },
}
-- Seconds after a click on Post that the game's answers above count as answers to it.
AH.POST_ANSWER_TIME = 3
-- The answers that end a post that was sent and not answered yet (AH.sending) with nothing listed: the
-- others are information (UI_ERROR_MESSAGE) or the ask to confirm (AUCTION_HOUSE_POST_WARNING).
AH.POST_REFUSALS = { AUCTION_HOUSE_POST_ERROR = true, AUCTION_HOUSE_SHOW_ERROR = true, AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED = true,
  AUCTION_MULTISELL_FAILURE = true, ADDON_ACTION_BLOCKED = true, ADDON_ACTION_FORBIDDEN = true }
-- Seconds a post that was sent waits for the game's word (AUCTION_HOUSE_AUCTION_CREATED or a refusal) before
-- the bags are read to see whether it went up.
AH.POST_WAIT = 10

-- An auction house error code as chat says it: the code and the client's own name for it
-- (Enum.AuctionHouseError, e.g. 10 is DatabaseError), or the bare code when the client has none.
function AH.ErrorName(code)
  for name, value in pairs(Enum.AuctionHouseError or {}) do
    if value == code then return string.format("%s (%s)", tostring(code), name) end
  end
  return tostring(code)
end

-- Closes the game's own "confirm this post" box on the next frame, after the game's handler has shown
-- it: Vanguard's Confirm is the one confirmation, and the box's Accept would confirm whatever post
-- the game's own Sell tab still holds. Nothing is written into the game's sell frames.
function AH.HideGamePostWarning()
  C_Timer.After(0, ns.Guard("hide game post warning", function()
    ns.CallIf(_G, "StaticPopup_Hide", "AUCTION_HOUSE_POST_WARNING")
  end))
end

-- The card keeps a post's answer only while the house is open and the sale is still the one posted (AH.postSale),
-- or the card is empty (the last stack was sent): another item's guide, or a closed house's next visit, never
-- shows it. Chat has already said it.
local function keepAnswer(text)
  if not AH.open then return end
  if not AH.sell then AH.sellAnswer = text elseif AH.sell == AH.postSale then AH.sell.answer = text end
end

-- The text of the game's answer for the POST_ANSWERS entry a, from the event's values.
local function answerText(a, ...)
  local v = a[2] and select(a[2], ...)
  if ns.IsSecret(v) then v = "?" end
  return ns.Format(a[1], { value = a[4] and not ns.IsSecret(v) and AH[a[4]](v) or tostring(v) })
end

-- Whether an answer from the game (event e) is the answer to a post: a refusal while one was sent and not
-- answered yet (whenever it comes within the wait), else any answer within AH.POST_ANSWER_TIME of a click.
local function answersPost(e)
  if AH.sending and AH.POST_REFUSALS[e] then return true end
  return AH.postAt ~= nil and GetTime() - AH.postAt <= AH.POST_ANSWER_TIME
end

-- A post that was sent ends with nothing listed or counted (the text says why, as the card's sentence): the
-- same sale stays on the card, with Post on again once the game's throttle is ready.
function AH.EndSending(text)
  AH.EndSend()
  keepAnswer(text)
  AH.PaintSell()
end

-- The game refused a post that was sent (its answer, as chat says it): a multisell that made some auctions first counts
-- them and says how many went up, and what is left stays on the card; else nothing was listed.
function AH.EndRefused(answer)
  local sent = AH.sending
  local made = AH.Made(sent)
  if made == 0 then return AH.EndSending(ns.Format(L["nothing was listed: {answer}"], { answer = answer })) end
  AH.Listed(sent, made)
  keepAnswer(ns.Format(L["only {made} of {total} were listed: {answer}"], { made = made, total = sent.qty, answer = answer }))
  AH.PaintSell()
end

-- An answer from the game (event e, its values ...): chat says it ("Post: the game said ..."); a secret
-- value shows as "?". The sale's guide shows it, or the finished card's (AH.sellAnswer) when the last stack
-- was the one sent. A refusal while a post was sent ends it with nothing counted (AH.EndSending).
function AH.OnPostAnswer(e, ...)
  local a = AH.POST_ANSWERS[e]
  if not (a and answersPost(e)) or (a[3] and (...) ~= ADDON) then return end
  local text = answerText(a, ...)
  ns.Chat(ns.Format(L["Post: {answer}."], { answer = text }))
  if AH.sending and AH.POST_REFUSALS[e] then return AH.EndRefused(text) end
  keepAnswer(text)
  AH.PaintSell()
  if e == "AUCTION_HOUSE_POST_WARNING" then AH.HideGamePostWarning() end
end

-- Follows what the game answers to a post (each of AH.POST_ANSWERS) and AUCTION_HOUSE_AUCTION_CREATED, which counts it.
function AH.ListenPost(on)
  for e in pairs(AH.POST_ANSWERS) do on(e, AH.OnPostAnswer) end
  on("AUCTION_HOUSE_AUCTION_CREATED", AH.OnCreated)
  on("AUCTION_MULTISELL_START", AH.OnMultisellStart)
  on("AUCTION_MULTISELL_UPDATE", AH.OnMultisellUpdate)
end

-- Chat says what a click on Post sends, before the game sees it: how many, the unit price and the length. The game's
-- last answer is forgotten.
local function sending(s, n, price, d)
  local values = { count = n, money = AP.Money(price), length = AH.DurationName(d) }
  ns.Chat(ns.Format(L["Post: sending {count} at {money} each ({length})."], values))
  AH.postAt, AH.postSale, s.answer = GetTime(), s, nil
end

-- The restricted call for the sale, without its "Post" or "ConfirmPost": Commodity (location, length, quantity, unit
-- price) or Item (location, length, quantity, bid, buyout); an item's quantity is how many auctions go up.
local function postCall(s, loc, price)
  local d, n = AH.Duration(s), remaining(s)
  if s.commodity then return "Commodity", { loc, d, n, price, n = 4 } end
  return "Item", { loc, d, n, bidFor(s), price, n = 5 }
end

-- The units of the sale's item in the bags (the game's own count), or nil when the client hides it.
local function bagCount(id)
  return ns.PlainNumber(C_Item.GetItemCount(id))
end

-- What a post waits for once it is sent: the sale it belongs to (it keeps it when the card moves on), the units it
-- takes and how many the bags held, to read them by if the game never answers; the parts the game lists it in (one
-- for a commodity, one auction each for an item: more than one is a multisell) and how many it has made.
local function watchPost(s, n)
  return { sale = s, qty = n, at = GetTime(), before = bagCount(s.id), made = 0, commodity = s.commodity, parts = s.commodity and 1 or n }
end

-- The game listed what was sent (AH.sending, once), count units of it (all of it, or what a multisell made before it
-- failed or was cancelled): counted for the sale it was posted from, which the card may have left (Stop, another
-- item): then only that sale's count and, when the card's finished line is still this sale's, that line move, and
-- the card's current sale is never touched. The ledger keeps the deposit the game quoted at the post, for what went up.
function AH.Listed(sent, count)
  local s, shown = sent.sale, AH.sellStatus == AH.PostedText(sent.sale)
  AH.EndSend()
  ns.AuctionLedger.Posted(s, sent.deposit, count or sent.qty, sent.qty)
  s.done, s.pending = s.done + (count or sent.qty), nil
  if s == AH.sell then AH.NextPost(s) else AH.SettleElsewhere(s, shown) end
  AH.RunAfterPost(s)
end

-- A sale the card has left was listed: its finished line stays when it is still the card's, and the card is painted.
function AH.SettleElsewhere(s, shown)
  if shown and not AH.sell then AH.sellStatus = AH.PostedText(s) end
  AH.PaintSell()
end

-- Whether a multisell runs: an item post of more than one auction was sent and is not over.
function AH.Multisell()
  return AH.sending ~= nil and AH.sending.parts > 1
end

-- A post that was sent is over (listed, refused, cancelled or given up on): nothing is in flight now, and the searches
-- that waited for it go on.
function AH.EndSend()
  AH.sending = nil
  AH.Next()
end

-- What the post that was sent has made: all of it for a commodity once listed, else the auctions made so far.
function AH.Made(sent)
  return sent.commodity and 0 or sent.made
end

-- The game made `made` of the sent post's parts (an update, or one more listing): all of them list it; fewer move the
-- progress on and push the wait for the game's word back.
function AH.Progress(sent, made)
  sent.made, sent.at = made, GetTime()
  if made >= sent.parts then return AH.Listed(sent) end
  AH.PaintSell()
end

-- AUCTION_HOUSE_AUCTION_CREATED: one more part of the post that was sent (a commodity lot is one), unless the game's own
-- updates are counting (AUCTION_MULTISELL_UPDATE says how many).
function AH.OnCreated()
  local sent = AH.sending
  if sent and not sent.updated then AH.Progress(sent, sent.made + 1) end
end

-- AUCTION_MULTISELL_START: the post sent is a multisell of that many auctions.
function AH.OnMultisellStart(_, total)
  local sent, n = AH.sending, ns.PlainNumber(total)
  if not sent then return end
  sent.parts = n and n > 0 and math.floor(n) or sent.parts
  sent.at = GetTime()
  AH.PaintSell()
end

-- AUCTION_MULTISELL_UPDATE: the game has made `created` of `total` auctions.
function AH.OnMultisellUpdate(_, created, total)
  local sent, made, parts = AH.sending, ns.PlainNumber(created), ns.PlainNumber(total)
  if not (sent and made) then return end
  sent.updated, sent.parts = true, parts and parts > 0 and math.floor(parts) or sent.parts
  AH.Progress(sent, math.floor(made))
end

-- Stop, another page or the house closing while a multisell runs: the game is told to stop selling (as its own form does
-- when hidden: plain Lua, not a restricted call), and what the last update reported is counted.
function AH.CancelMultisell()
  local sent = AH.sending
  if not AH.Multisell() then return end
  C_AuctionHouse.CancelSell()
  if AH.Made(sent) > 0 then return AH.Listed(sent, sent.made) end
  AH.EndSend()
  AH.PaintSell()
end

-- Whether the units of a post that was sent have left the bags: the bag count of its item fell by at least the quantity.
local function unitsGone(sent)
  local now = bagCount(sent.sale.id)
  return sent.before ~= nil and now ~= nil and sent.before - now >= sent.qty
end

-- Waits again for the rest of AH.POST_WAIT after the multisell's last word (an update pushes it back).
local function waitMore(sent)
  local left = AH.POST_WAIT - (GetTime() - sent.at)
  C_Timer.After(left, ns.Guard("post wait", function() AH.PostWaitEnded(sent) end))
end

-- No answer came within AH.POST_WAIT (a timer: it only reads the bags, and sends nothing): the units gone
-- count it as listed; else it ends with nothing counted, and the card says to check Your auctions first. A multisell
-- that spoke in the last AH.POST_WAIT seconds is still running, and waits on.
function AH.PostWaitEnded(sent)
  if AH.sending ~= sent then return end
  if sent.parts > 1 and GetTime() - sent.at < AH.POST_WAIT then return waitMore(sent) end
  if unitsGone(sent) then return AH.Listed(sent) end
  local text = L["the game did not answer; check Your auctions before posting again"]
  ns.Chat(ns.Format(L["Post: {answer}."], { answer = text }))
  if AH.Made(sent) > 0 then return AH.EndRefused(text) end
  AH.EndSending(text)
end

-- The game wants the post confirmed: the card keeps it and asks, and Post becomes Confirm.
local function askConfirm(s, kind, args)
  s.pending = { kind = kind, args = args }
  ns.Chat(L["Post: the game asks you to confirm this price; click Confirm to list it."])
  AH.PaintSell()
end

-- The restricted call for the sale (prefix "Post" or "ConfirmPost", then kind): the game asks to confirm it (a true
-- answer: the card asks), or it is sent, and the sale waits for the game's word (AH.sending) until it lists it,
-- refuses it, or AH.POST_WAIT runs out.
local function launch(s, prefix, kind, args)
  local sent = watchPost(s, args[3])
  sent.deposit = deposit(s, args[2], args[1])
  if C_AuctionHouse[prefix .. kind](unpack(args, 1, args.n)) then return askConfirm(s, kind, args) end
  AH.sending, s.pending = sent, nil
  C_Timer.After(AH.POST_WAIT, ns.Guard("post wait", function() AH.PostWaitEnded(sent) end))
  AH.PaintSell()
end

-- The post the game asked to confirm, while it is still what the card would send (the same length,
-- quantity, bid and price) and its slot still holds the sale's item (a confirm names a bag slot, so
-- whatever moved into it would be posted at this price); nil otherwise, so Post checks and posts anew.
function AH.Pending(s)
  local p = s and s.pending
  if not (p and holds(s, p.args[1]:GetBagAndSlot())) then return nil end
  local _, now = postCall(s, p.args[1], AH.SellPrice(s))
  for i = 2, p.args.n do
    if now[i] ~= p.args[i] then return nil end
  end
  return p
end

-- Confirm (Post's click while the game asks): the post it held, confirmed and sent; the sale then waits for
-- the game's word like any post. The game's earlier answer goes, and a refusal of the confirm is reported.
-- AH.postSale is already s: sending() set it for the post the game asked about, and a sale never comes back.
local function confirmPost(s, p)
  AH.postAt, s.answer = GetTime(), nil
  launch(s, "ConfirmPost", p.kind, p.args)
end

-- Whether what a post would send (the unit price and the length) is not what the card last painted:
-- the price list or the game's own length list moved after the paint, and a post cannot be taken back.
local function cardChanged(s)
  local shown = s.painted
  return not (shown and shown.price == AH.SellPrice(s) and shown.duration == (AH.Duration(s)))
end

-- Post (the button's click, never a timer or an event): sends the whole sale (what is left of it), one restricted call per
-- click, and counts it only when the game says it was listed (AH.OnCreated, or the multisell's updates). A true answer means the game
-- wants the post confirmed: the card asks, and the next click (Confirm) confirms it.
function AH.Post()
  local s = AH.sell
  if s and cardChanged(s) then return refused("changed") end
  local p = AH.Pending(s)
  if p then return confirmPost(s, p) end
  local why, price, loc = AH.PostCheck(s)
  if why then return refused(why) end
  local kind, args = postCall(s, loc, price)
  sending(s, args[3], price, args[2])
  return launch(s, "Post", kind, args)
end

-- Stop: a multisell is cancelled (what it made counts), the sale ends here, the card empties and its line keeps the count.
function AH.StopSelling()
  AH.CancelMultisell()
  local s = AH.sell
  if s then AH.sellStatus = AH.PostedText(s) end
  AH.sell, AH.statusWait = nil, nil
  AH.EndRun(false)
end

-- The sell card --------------------------------------------------------------------------------

-- Copper as money text, or `none` without a value.
local function money(copper, none)
  return copper and AP.Money(copper) or none
end

-- What the cheapest-now line says without a price: "none up" after a search found none, "no answer"
-- when the house never answered it (unknown is not "nothing is up"), "..." while it still runs.
local function noPriceWord(s)
  return s.searched and L["none up"] or s.unanswered and L["no answer"] or "..."
end

-- The sell card's lines for its sale: the cheapest now (noPriceWord without one),
-- the 7-day low, the next stack's deposit with the length, and the unit price it will ask.
local function sellValues(s)
  local d, label = AH.Duration(s)
  local price, dep = AH.SellPrice(s), deposit(s, d, AH.SellLocation(s))
  local now = money(s.cheapest, noPriceWord(s))
  return { now, money(AP.Low7(s.id), L["none"]), dep and (AP.Money(dep) .. " · " .. label) or "", money(price, "") }
end

-- A button on or off.
function AH.SetEnabled(b, on)
  if on then b:Enable() else b:Disable() end
end
local enable = AH.SetEnabled

-- The posting guide under the Post line: its steps, and for each state of the sale (AH.GuideState)
-- the step it is on, the line saying what to do or what is happening, and whether something is in
-- the way (that line in the warn colour).
AH.GUIDE_STEPS = { L["Item"], L["Price"], L["Post"], L["Listed"] }
AH.GUIDE = {
  empty = { 1, L["Drop an item on the slot, or click one in your bags."] },
  done = { 4, L["Finished: {status}. Drop the next item to sell more."] },
  checking = { 2, L["Checking what it sells for..."] },
  price = { 2, L["No price found: type one in Price."], true },
  bid = { 2, L["Lower the bid: it must be under the buyout."], true },
  vendor = { 2, L["Raise the price: after the house's cut it's under what a vendor pays."], true },
  bags = { 1, L["It isn't in your bags now: put it on the card again."], true },
  money = { 3, L["You don't have the money for the deposit."], true },
  sold = { 4, L["Nothing left to post: raise the quantity, or click Stop."], true },
  busy = { 3, L["Waiting for the auction house to be ready..."] },
  sent = { 3, L["Sent: waiting for the auction house..."] },
  dwell = { 3, L["Look it over: Post comes on in a moment."] },
  combat = { 3, L["Paused: a fight is on. Post comes back when it ends."], true },
  progress = { 3, L["Posting {made} of {total}..."] },
  ready = { 3, L["Click Post to list all {count}."] },
  readyItems = { 3, L["Click Post to list {count} auctions, one item each."] },
  readyOne = { 3, L["Click Post to list it."] },
  status = { 1, L["Waiting for the game to say what kind of item this is..."] },
  confirm = { 3, L["The game asks you to confirm this price: click Confirm."], true },
  answer = { 3, "{answer}.", true },
}

-- The card's price check ended (AH.Done: answered, or given up on): when it brought no answer the
-- sale says so, and the guide stops saying it is checking.
function AH.SellCheckEnded(search)
  local s = AH.sell
  if not (search.card and s and s.search == search.sell) or s.searched then return end
  s.unanswered = true
  AH.PaintSell()
end

-- The guide state for the game's answer text, its first letter capitalised.
local function answerState(text)
  return "answer", { answer = (text:gsub("^%l", string.upper)) }
end

-- The guide's state while a post is sent: its progress for a multisell, else the wait for the game's word.
local function sentState()
  local sent = AH.sending
  if sent.parts > 1 then return "progress", { made = sent.made, total = sent.parts } end
  return "sent"
end

-- The guide's "ready" state for the sale s, in the words of its kind (a commodity lot, items one auction each).
local function readyState(s)
  local n = s.qty - s.done
  if s.commodity then return "ready", { count = n } end
  return n > 1 and "readyItems" or "readyOne", { count = n }
end

-- Where the sale s stands for the guide (why: AH.PostCheck's answer): an AH.GUIDE key and the
-- values its line's {slots} take (nil for a line without any).
function AH.GuideState(s, why)
  if not s and AH.sellAnswer then return answerState(AH.sellAnswer) end
  if not s and AH.statusWait then return "status" end
  if not s then return AH.sellStatus and "done" or "empty", { status = AH.sellStatus } end
  if AH.Pending(s) then return "confirm" end
  if why == "sending" then return sentState() end
  if s.answer then return answerState(s.answer) end
  if why == "price" and not (s.searched or s.unanswered) then return "checking" end
  if AH.GUIDE[why] then return why end
  return readyState(s)
end

-- The guide: the steps done, the one the sale is on (lit) and those to come, and its line.
local function paintGuide(c, s, why)
  local key, values = AH.GuideState(s, why)
  local g = AH.GUIDE[key]
  for i, step in ipairs(c.steps) do T.Color(step, i == g[1] and "accentText" or i < g[1] and "text" or "muted") end
  c.guide:SetText(ns.Format(g[2], values or {}))
  T.Color(c.guide, g[3] and "warn" or "text")
end

-- The price line: in red, and saying so, while the price is under the item's vendor sell price.
local function paintPriceLine(c, s)
  local line, under = c.lines[#c.lines], s ~= nil and AH.UnderVendor(s, AH.SellPrice(s))
  line:SetText(under and L["Under vendor price"] or AH.SELL_LINES[#AH.SELL_LINES])
  T.Color(line, under and "bad" or "text2")
  T.Color(line.value, under and "bad" or "accentText")
end

-- A listing's row on the Up now card: its price per unit, how many, the time left, and the flag
-- when it's yours (the item is the sell card's, so the row names none).
local function paintListing(r, l)
  r.icon:SetTexture(nil)
  r.name:SetText("")
  r.cells.price:SetText(AP.Money(l.unit))
  r.cells.qty:SetText(ns.Format(L["x {count}"], { count = l.qty }))
  r.cells.time:SetText(l.time)
  r.flag:SetShown(l.mine)
end

-- The Up now card's status line: what to do without a sale (an empty-state line: the table's second
-- return), "searching..." until its price check answers, "none up" when it found nothing, "no answer"
-- when the house gave none.
local function upStatus(s)
  if not s then return L["Put an item on the Sell card to see what's up now."], true end
  if #(s.rows or {}) > 0 then return "" end
  if s.unanswered and not s.searched then return L["no answer"] end
  return s.searched and L["none up"] or L["searching..."]
end

-- The listings up now for the sale (none without one), from the table's scroll offset.
function AH.PaintUp(s)
  local t = AH.upCard.table
  t:SetItems(s and s.rows or {})
  t:SetStatus(upStatus(s))
end

-- The sell card's top: the item's icon and lines (the price line red under the vendor's). The icon is
-- read by the sale's item ID, not its bag slot: the slot empties as a stack goes up, and the game refuses
-- an empty slot's location.
local function paintItem(c, s)
  local values = s and sellValues(s) or {}
  c.icon:SetTexture(s and C_Item.GetItemIconByID(s.id) or nil)
  for i, line in ipairs(c.lines) do line.value:SetText(values[i] or "") end
  paintPriceLine(c, s)
end

-- Post: on when the next stack can go up (why nil), or as Confirm while the game asks to confirm one.
local function paintPost(c, s, why)
  local asking = AH.Pending(s) ~= nil
  c.post.text:SetText(asking and L["Confirm"] or L["Post"])
  ns.WidenToLabel(c.post)
  enable(c.post, why == nil or asking)
end

-- AH.PostCheck's answer for the card about to be painted, and what it shows (the price and the
-- length) kept on the sale, for AH.Post to compare before it sends.
local function checkAndRemember(s)
  if s then s.painted = { price = AH.SellPrice(s), duration = (AH.Duration(s)) } end
  return AH.PostCheck(s)
end

-- The sell card: the item, the form, the posting guide (what to do next, or why Post is off), its
-- history line, and Post, which works only when the next stack can go up (AH.PostCheck) or the game
-- asks to confirm one (then it reads Confirm); the Up now card beside it (the listings, or Your history).
-- Only while the house is open: bag updates out in the world never repaint the hidden card, and AH.OnShow
-- paints it on the next visit.
function AH.PaintSell()
  local c, s = AH.sellCard, AH.sell
  if not (c and AH.open) then return end
  local why = checkAndRemember(s)
  paintItem(c, s)
  AH.PaintForm(c, s)
  paintGuide(c, s, why)
  paintPost(c, s, why)
  AH.PaintHistoryLine(c, s)
  AH.PaintUp(s)
  AH.PaintHistory(AH.upCard, s)
end

-- A new price shows on the card before a post can send it.
AP.OnChange(function() AH.PaintSell() end)

-- The sell card's lines: a label on the left of the space beside the slot (T.SPACE.gap right of it),
-- its value on the right.
local function sellLines(c)
  c.lines = {}
  for i, label in ipairs(AH.SELL_LINES) do
    local l = T.Text(c:CreateFontString(nil, "OVERLAY"), "small", "text2")
    l:SetPoint("TOPLEFT", SLOT + T.SPACE.gap, -20 - (i - 1) * 14)
    l:SetText(label)
    l.value = T.Text(c:CreateFontString(nil, "OVERLAY"), i == #AH.SELL_LINES and "number" or "small", i == #AH.SELL_LINES and "accentText" or "gold")
    l.value:SetPoint("TOPRIGHT", 0, -20 - (i - 1) * 14)
    c.lines[i] = l
  end
end

-- The sell slot: drop an item on it (or click with one on the cursor).
local function sellSlot(c)
  c.slot = T.Slot(CreateFrame("Button", nil, c))
  c.slot:SetSize(SLOT, SLOT)
  c.slot:SetPoint("TOPLEFT", 0, -20)
  c.slot:SetScript("OnReceiveDrag", ns.Guard("drop on sell slot", AH.TakeCursor))
  c.slot:SetScript("OnClick", ns.Guard("click sell slot", AH.TakeCursor))
  T.SlotStates(c.slot)
  c.icon = T.Crop(c.slot:CreateTexture(nil, "ARTWORK"))
  c.icon:SetPoint("TOPLEFT", 2, -2)
  c.icon:SetPoint("BOTTOMRIGHT", -2, 2)
end

-- The undercut rule (live), and the card repainted with it.
local function undercutRow(c)
  c.undercut = AH.CardChoice(c, L["Undercut by"], AH.UNDERCUT_CHOICES, function() return AH.settings.undercut end,
    function(v) AH.settings.undercut = v AH.PaintSell() end, -78)
end

-- A small line of the card at y, on the left.
local function smallLine(c, y)
  local fs = T.Text(c:CreateFontString(nil, "OVERLAY"), "small", "text2")
  fs:SetPoint("TOPLEFT", 0, y)
  return fs
end

-- Each of these buttons widened to its label when a translation runs longer than the English.
local function widenAll(...)
  for _, b in ipairs({ ... }) do ns.WidenToLabel(b) end
end

-- A small line at y across the whole card, on one line: a long translation stops at the card's right edge (TOPRIGHT,
-- not a middle-of-the-card RIGHT, so its top stays where smallLine put it).
local function wideLine(c, y)
  local fs = smallLine(c, y)
  fs:SetPoint("TOPRIGHT", c, "TOPRIGHT", 0, y)
  return ns.SingleLine(fs)
end

-- A small line at y across the whole card, on one line, its text shrinking (T.FitText) before it ends in "...": the
-- history line's longest sentence (German) fits whole at 100%. Its box is one line of small text tall.
local function fittedLine(c, y)
  local box = CreateFrame("Frame", nil, c)
  box:SetPoint("TOPLEFT", 0, y)
  box:SetPoint("TOPRIGHT", 0, y)
  box:SetHeight(T.RoleSize("small"))
  return T.FitText(smallLine(c, y), box, 0)
end
AH.FittedLine = fittedLine

-- The posting line: Post at the right, Skip before it (while a Posting run is on), Stop alone at the left (design
-- principle 1.10), and the count and the item's history line under them.
local function postRow(c)
  local y = AH.POST_Y
  c.post = W.Primary(c, L["Post"], function() AH.Post() end, 60)
  c.post:SetPoint("TOPRIGHT", 0, y)
  c.skip = W.Button(c, L["Skip"], function() AH.RunSkip() end, 44)
  c.skip:SetPoint("RIGHT", c.post, "LEFT", -T.SPACE.tight, 0)
  c.stop = W.Button(c, L["Stop"], function() AH.StopSelling() end, 44)
  c.stop:SetPoint("TOPLEFT", 0, y)
  widenAll(c.post, c.skip, c.stop)
  c.status, c.historyLine = wideLine(c, y - 32), fittedLine(c, y - 56)
end

-- The guide's steps along the card, each after the one before it (a column gap on): one that would end past the
-- card's right edge starts the next row (AH.GUIDE_ROW lower), so a longer translation or larger text wraps
-- instead of running out of the card. Returns how many rows it took.
local function placeSteps(c, y)
  local x, row, width = 0, 0, AH.CardWidth()
  for _, step in ipairs(c.steps) do
    local need = math.ceil(T.FullWidth(step))
    if x > 0 and x + need > width then x, row = 0, row + 1 end
    step:ClearAllPoints()
    step:SetPoint("TOPLEFT", x, y - row * AH.GUIDE_ROW)
    x = x + need + T.SPACE.col
  end
  return row + 1
end

-- The guide's steps and the line under the last row of them, placed again after a text size change.
local function layGuide(c)
  local y = AH.POST_Y - 78
  c.guide:SetPoint("TOPLEFT", 0, y - placeSteps(c, y) * AH.GUIDE_ROW)
end

-- The posting guide under the history line: its numbered steps in rows, and the line under them.
local function guideRow(c)
  c.steps = {}
  for i, name in ipairs(AH.GUIDE_STEPS) do
    c.steps[i] = smallLine(c, 0)
    c.steps[i]:SetText(i .. "  " .. name)
  end
  c.guide = smallLine(c, 0)
  c.guide:SetPoint("RIGHT")
  layGuide(c)
  T.OnChanged(ns.Guard("lay out posting guide", function() layGuide(c) end))
end

-- Near the end of the listings on the Up now card, with more on the house: the next page is asked for.
local function moreListings()
  if AH.sell then askMore(AH.sell) end
end

-- The Up now card on a column (h tall): the listings up for the item on the sell card, as a table
-- (yours flagged in the accent; a click takes a price; the wheel scrolls, and near the end the
-- next page is asked for), with Your history in its place on a toggle (Modules/AuctionLedger.lua).
function AH.BuildUp(column, h)
  local c = AH.Card(column, L["Up now"], -AH.PAD, h)
  AH.upCard = c
  c.table = AH.Table(c, AH.UP_COLUMNS, AH.LIST_ROWS, { flag = "accent", paintRow = paintListing, onClick = AH.ClickListing, onNear = moreListings })
  AH.TableUnder(c.table, c)
  AH.BuildHistory(c)
end

-- The sell card (h tall): the slot, its lines, the undercut rule, the form, the length, the
-- posting line and the history line.
function AH.BuildSell(f, h)
  local c = AH.Card(f, L["Sell"], -AH.PAD, h)
  AH.sellCard = c
  sellSlot(c)
  sellLines(c)
  undercutRow(c)
  AH.BuildForm(c)
  postRow(c)
  guideRow(c)
  AH.BuildRunControls(c)
  hooksecurefunc(AuctionHouseFrame, "SetPostItem", ns.Guard("hook SetPostItem", function(_, loc) if AH.TakeItem(loc) then AH.KeepSelling() end end))
end

-- The auction house closed: the sale on the card and the game's last answer to it are forgotten, and so is a post still
-- waiting for its answer (its wait timer finds nothing sent), so the next visit is not blocked by it.
function AH.ForgetSale()
  AH.sell, AH.sellAnswer, AH.statusWait = nil, nil, nil
  AH.sending, AH.postSale, AH.postAt = nil, nil, nil
end

AH.OnClose(AH.ForgetSale)
