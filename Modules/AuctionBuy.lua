-- Auction helper, buying (Modules/AuctionHelper.lua holds the pages and the search queue; Modules/AuctionShop.lua the
-- listings view; Modules/AuctionDeals.lua and Modules/AuctionRestock.lua the rows and the list that start a buy): B6 of the
-- workbench plan (docs/design/AUCTION-HOUSE.md, D4). Buyout only, never a bid, and two presses for a first buy:
--   * Press one picks. A listing's Buy (an item, in the listings view) or Buy on a deal, or Buy next on the Restock list,
--     puts an offer on the strip at the foot of the Shopping card: "Buy 8 x Item for 1g 20s?". A commodity cannot be
--     bought from a pick alone, as the game wants a quote first: its Buy (the quantity box in the commodity's listings,
--     or the offer a deal or Buy next found) asks the house for the price (StartCommoditiesPurchase, a restricted call
--     made inside the click), and the quote, shown as the total, is what the second press confirms.
--   * Press two buys: Confirm sends PlaceBid(auctionID, buyout) for an item (the buyout is the amount: never a bid) or
--     ConfirmCommoditiesPurchase(itemID, quantity) for a commodity, each inside the click.
--   * The quantity starts at what Keep stocked says is short, or 1, never at everything listed. A list's max price caps
--     a buy: an offer, or a quote, over it is refused. A listing that is gone or changed at the second press, a quote that
--     has run out, and a quote more than 5 % over what the listings came to (the game's own limit,
--     Blizzard_AuctionHouseBuyDialog.lua), are refused with a sentence and fresh results. A fight refuses every press.
--     Nothing buys from a timer, an event or a key binding: the events here only show an offer, a quote or an answer.
--   * Buy next walks the shopping list shown, one item per press: on Restock the next item still short, on any other list
--     the next entry (at its wanted count) that this walk has not offered; it searches it through the queue and offers
--     its cheapest listing within the entry's max price.
--   * Keep buying: once an item sold one by one is bought from its open listings, its listings are read again and the
--     cheapest you can buy is put on the strip, named ("Keep buying: 1 x Item for 4s?"), and one press (Confirm, after a
--     short dwell) buys it. It stops at a listing dearer per unit than the first by more than AH.KEEP_RISE, at Cancel,
--     Back or another item, a fight, a commodity, and when the house closes. The event only shows the offer; the press buys.
--
-- Standing rules here: every search goes through AH.Queue; every price and count goes through ns.PlainNumber before
-- arithmetic; the restricted calls (PlaceBid, StartCommoditiesPurchase) and ConfirmCommoditiesPurchase run only inside
-- a press, one call per press; nothing is written to the game's frames.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- The strip at the card's foot: its height (a control and the gap above it), the width of a Buy button (wider for a longer
-- translation) and of the quantity box.
AH.BUY_BUTTON_W, AH.BUY_QTY_W = 60, 56
AH.BUY_H = T.CONTROL_H + T.SPACE.tight
-- How far over what the listings came to a commodity's quote may be (Blizzard_AuctionHouseBuyDialog.lua's
-- MAXIMUM_PREVIEW_PRICE_DIFFERENTIAL), and the seconds a press waits for the house's word.
AH.BUY_RISE, AH.BUY_WAIT = 1.05, 10
-- The offer in hand: { key, itemID, commodity, quantity, unit, total, preview, cap, auctionID, buyout, from, phase, again,
-- readyAt }, its phase "ready" (a commodity found, to ask the price of), "quoting", "confirm" (its total shown) or
-- "sending" (`again` for Keep buying's one-press offer, which takes no press before readyAt). The last sentence the strip
-- says with no offer, the items this Buy next walk has already offered, and the item Keep buying is on ({ itemID, unit:
-- the first one's price per unit }).
AH.buy, AH.buyNote, AH.buyWalk, AH.keepBuying = nil, nil, {}, nil
-- Keep buying: how long its offer waits before a press takes it (a double press never buys a listing you have not seen),
-- how much dearer per unit than the first one bought a further one may be before it stops, and how long after the
-- dwell the strip is painted again (so the timer never lands a hair before the press is taken).
AH.KEEP_DWELL, AH.KEEP_RISE, AH.KEEP_SLACK = 0.5, 1.1, 0.05
-- What the strip says over Keep buying's offer.
local AGAIN_LINE = L["Keep buying: {count} x {item} for {total}? One press buys it."]
-- What the strip says in each phase, and which of its controls show.
local PHASE_LINES = { ready = L["{count} x {item} for about {total}. Buy asks the house for its price."],
  quoting = L["Asking the auction house for a price..."], confirm = L["Buy {count} x {item} for {total}?"], sending = L["Buying..."] }
local PHASE_CONTROLS = { ready = { "go", "cancel" }, quoting = { "cancel" }, confirm = { "confirm", "cancel" }, sending = {} }
-- The phases with a commodity's quote asked for.
local QUOTED = { quoting = true, confirm = true }

-- Sentences ----------------------------------------------------------------------------------------------

-- Why a buy can't go in a fight: nil out of one.
local function inFight()
  if ns.InCombat() then return L["Can't buy in a fight. Try again after it."] end
end

-- Why a buy can't go yet: a post is sent and not answered (the game's errors are then the post's alone), or the game's
-- message throttle is busy (the offer stays for another press).
local function busy()
  local ready = C_AuctionHouse.IsThrottledMessageSystemReady()
  if AH.sending or not ready then return L["The auction house is busy: press again in a moment."] end
end

-- Says a sentence in chat and on the strip, the offer kept.
local function say(text)
  AH.buyNote = text
  ns.Chat(text)
  AH.PaintShop()
end

-- Whether an offer is out with the house (a quote asked for, or a purchase sent): a press waits for its answer.
function AH.BuyBusy()
  local o = AH.buy
  return o ~= nil and (o.phase == "quoting" or o.phase == "sending")
end

-- Offers ---------------------------------------------------------------------------------------------------

-- The quantity a Buy starts at: what Keep stocked (and Instance prep) say is short of the item, else 1. Never what is up.
function AH.BuyStart(itemID)
  local PR = ns.GetModule("InstancePrep")
  for _, r in ipairs(PR and PR.BuyRows() or {}) do
    if r.id == itemID then return math.max(1, math.floor(ns.PlainNumber(r.need) or 1)) end
  end
  return 1
end

-- Gives an offer up: a quote asked for is cancelled with the game, the offer is no longer the one in hand, and the searches
-- held while it was out with the house (AH.BuyBusy) go on (AH.Next); an offer that held nothing sends nothing.
local function drop(o)
  local held = o ~= nil and AH.buy == o and AH.BuyBusy()
  if o and o.commodity and QUOTED[o.phase] then C_AuctionHouse.CancelCommoditiesPurchase() end
  if o and AH.buy == o then AH.buy = nil end
  if held then AH.Next() end
end

-- The results of the item an offer was for, read again (a buy changed them, or the listing is not as it was).
function AH.RefreshAfterBuy(o)
  AH.deals[o.itemID] = nil
  ns.Soon("auction deals", AH.PaintDeals)
  local v = AH.view
  if v and v.key.itemID == o.itemID then AH.OpenListings(v.key, { maxPrice = v.maxPrice }) end
end

-- Ends an offer with a sentence (chat and the strip); its results are read again when its listing may have changed.
local function refuse(o, text, fresh)
  if o and o.again then AH.keepBuying = nil end
  drop(o)
  if fresh and o then AH.RefreshAfterBuy(o) end
  say(text)
end

-- Why an offer is over its max price: the unit price, or the total per unit, above the cap (nil under it, or with none).
local function overCap(o)
  if o.cap and (o.unit > o.cap or o.total > o.cap * o.quantity) then
    return ns.Format(L["Over your max price of {money} each."], { money = AP.Money(o.cap) })
  end
end

-- Puts an offer on the strip, the one before it given up, unless it is over its max price.
function AH.SetOffer(o)
  drop(AH.buy)
  local why = overCap(o)
  if why then return refuse(o, why) end
  AH.buy, AH.buyNote = o, nil
  AH.PaintShop()
end

-- An item offer's fields from a listing row: its whole buyout is the total.
local function fillItem(o, row)
  o.quantity, o.unit, o.total, o.preview = row.qty, row.unit, row.whole, row.whole
  o.auctionID, o.buyout, o.phase = row.id, row.whole, "confirm"
end

-- A commodity offer's fields from its listings: the cheapest of the quantity wanted (fewer when fewer are up) and what they
-- come to, to be asked the price of.
local function fillCommodity(o, rows, quantity)
  local got, total = AH.CheapestCost(rows, quantity)
  o.quantity, o.total, o.preview, o.phase = got, total, total, "ready"
  o.unit = got > 0 and math.ceil(total / got) or 0
end

-- The rows with an auction ID: the only item listings a buy can name.
local function nameable(rows)
  local out = {}
  for _, r in ipairs(rows) do if r.id then out[#out + 1] = r end end
  return out
end

-- The offer from a search's listings (cheapest first, yours and those over the max price left out): a commodity's cheapest
-- of the quantity wanted, an item's cheapest listing; with none, the strip says nothing is up.
function AH.OfferCheapest(want, rows, commodity)
  rows = commodity and rows or nameable(rows)
  if not rows[1] then return say(ns.Format(L["Nothing is up for {item} that you can buy."], { item = (AH.KeyLook(want.key)) })) end
  local o = { key = want.key, itemID = want.key.itemID, cap = want.cap, from = want.from, commodity = commodity }
  if commodity then fillCommodity(o, rows, want.quantity) else fillItem(o, rows[1]) end
  AH.SetOffer(o)
end

-- Search results for item id (AH.OnSearchEvent): the buy search in flight for that item becomes an offer (nothing is
-- bought here: it waits for a press) and is done.
function AH.OnBuyResults(event, id, s)
  local want = s and s.buy
  if not (want and want.key.itemID == id) then return end
  local commodity = event:find("COMMODITY", 1, true) ~= nil
  AH.OfferCheapest(want, AH.CostListings(want.key, commodity, want.cap), commodity)
  AH.Done()
end

-- Asks the queue for an item's listings to make an offer of: first in line, one at a time.
local function searchOffer(want)
  AH.buyNote = L["searching..."]
  AH.DropQueued("buy")
  AH.QueueFirst({ buy = want })
  AH.PaintShop()
end

-- Whether a buy search is queued or in flight.
function AH.BuySearching()
  if AH.pending and AH.pending.buy then return true end
  for _, s in ipairs(AH.queue) do if s.buy then return true end end
  return false
end

-- The offer of an item listing l in the open listings v, to confirm.
local function listingOffer(v, l)
  return { key = v.key, itemID = v.key.itemID, quantity = l.qty, unit = l.price, total = l.buyout, preview = l.buyout, auctionID = l.id,
    buyout = l.buyout, cap = v.maxPrice, phase = "confirm", from = "view" }
end

-- The first press, on an item listing row of the open listings: its offer on the strip, to confirm.
function AH.BuyListing(l)
  local v = AH.view
  if not (v and l and l.id) or l.mine or AH.BuyBusy() then return end
  local why = inFight()
  if why then return say(why) end
  AH.SetOffer(listingOffer(v, l))
end

-- The first press, on a deal's row: the item's listings searched, and the cheapest within the price the deal was found at
-- offered (a commodity at the quantity Keep stocked says is short, else 1).
function AH.BuyDeal(d)
  if not d or AH.BuyBusy() then return end
  local why = inFight()
  if why then return say(why) end
  searchOffer({ key = d.key, cap = d.price, quantity = AH.BuyStart(d.id), from = "deal" })
end

-- A row's Buy: a listing's in the open view, else a deal's.
function AH.BuyRow(r)
  if AH.view then return AH.BuyListing(r.item) end
  AH.BuyDeal(r.item)
end

-- The commodity offer for the quantity typed in the open listings, or nil with a sentence (none typed, or fewer up).
function AH.ViewOffer()
  local v, box = AH.view, AH.shopCard.buy.qty
  local want = math.floor(tonumber(box:GetText()) or 0)
  if not (v and v.commodity) then return nil end
  if want < 1 then return say(L["Type how many to buy."]) end
  local o = { key = v.key, itemID = v.key.itemID, cap = v.maxPrice, from = "view", commodity = true }
  fillCommodity(o, AH.CostListings(v.key, true, v.maxPrice), want)
  if o.quantity < want then return say(ns.Format(L["Only {count} are up."], { count = o.quantity })) end
  return o
end

-- Asking the price ---------------------------------------------------------------------------------------

-- Gives up an offer that was sent and not answered: the house has not said, so what happened is for the game's list to show.
local function armWait(o)
  local phase = o.phase
  C_Timer.After(AH.BUY_WAIT, ns.Guard("timer buy wait", function()
    if AH.buy == o and o.phase == phase then refuse(o, L["The auction house has not answered. Look at the game's own list before buying again."], true) end
  end))
end

-- The first press of a commodity: its price asked of the house, the one restricted call, made inside the click.
function AH.AskQuote(o)
  local why = inFight() or overCap(o)
  if why then return refuse(o, why) end
  local wait = busy()
  if wait then return say(wait) end
  o.phase, AH.buy, AH.buyNote = "quoting", o, nil
  armWait(o)
  C_AuctionHouse.StartCommoditiesPurchase(o.itemID, o.quantity)
  AH.PaintShop()
end

-- The strip's Buy: the offer in hand's price asked, or the price of the quantity typed in a commodity's listings.
function AH.PressGo()
  local o = AH.buy or AH.ViewOffer()
  if o and not AH.BuyBusy() then AH.AskQuote(o) end
end

-- Why a quote is refused: over the max price, or more than the game's own 5 % over what the listings came to.
local function quoteRefusal(o)
  local why = overCap(o)
  if why or o.total <= o.preview * AH.BUY_RISE then return why end
  return ns.Format(L["The price moved: {shown} became {now}."], { shown = AP.Money(o.preview), now = AP.Money(o.total) })
end

-- The house's price for the offer (COMMODITY_PRICE_UPDATED): it is the total the confirm shows, a later one replacing it, unless
-- it is refused (over the max price or too far up). The searches held while it was asked go on.
function AH.OnQuote(unit, total)
  local o = AH.buy
  if not (o and o.commodity and QUOTED[o.phase]) then return end
  o.unit, o.total = ns.PlainNumber(unit), ns.PlainNumber(total)
  local why = not (o.unit and o.total) and L["The auction house has no price for that now."] or quoteRefusal(o)
  if why then return refuse(o, why, true) end
  o.phase = "confirm"
  AH.Next()
  AH.PaintShop()
end

-- The house has no price for the offer (COMMODITY_PRICE_UNAVAILABLE): refused, and the results read again.
function AH.OnQuoteGone()
  local o = AH.buy
  if o and o.commodity and QUOTED[o.phase] then refuse(o, L["The auction house has no price for that now."], true) end
end

-- Buying ---------------------------------------------------------------------------------------------------

-- Whether an item listing's result is yours (or the client hides whether).
local function ownedResult(r)
  local mine = r.containsOwnerItem
  return ns.IsSecret(mine) or mine == true
end

-- Whether an item offer's listing is still up as it was: the same auction at the same buyout, not yours.
local function stillUp(o)
  local api = C_AuctionHouse
  for i = 1, ns.PlainNumber(api.GetNumItemSearchResults(o.key)) or 0 do
    local r = api.GetItemSearchResultInfo(o.key, i)
    if r and ns.PlainNumber(r.auctionID) == o.auctionID then return AH.Buyout(r.buyoutAmount) == o.buyout and not ownedResult(r) end
  end
  return false
end

-- Whether the house's quote has run out: the game's own buy dialog gives its quote up when GetQuoteDurationRemaining reaches 0
-- (AuctionHouseBuyDialogMixin:OnUpdate, Blizzard_AuctionHouseBuyDialog.lua), so a confirm then could buy at a price not shown.
-- A count the client hides is taken as not run out.
local function quoteRunOut()
  local left = ns.PlainNumber(C_AuctionHouse.GetQuoteDurationRemaining())
  return left ~= nil and left <= 0
end

-- Why the second press can't buy: over the max price, a commodity's quote run out, or an item's listing gone or changed (nil
-- when it can).
local function confirmRefusal(o)
  local why = overCap(o)
  if why then return why end
  if o.commodity then return quoteRunOut() and L["The auction house has no price for that now."] or nil end
  if stillUp(o) then return nil end
  return L["That listing has changed or is gone. The results are read again."]
end

-- The purchase the second press sends, inside the click: an item at its buyout (PlaceBid's amount is the buyout, never a
-- bid), a commodity at the quantity quoted.
local function sendBuy(o)
  if o.commodity then return C_AuctionHouse.ConfirmCommoditiesPurchase(o.itemID, o.quantity) end
  C_AuctionHouse.PlaceBid(o.auctionID, o.buyout)
end

-- The strip's Confirm: the purchase, or a sentence. A fight, or a listing or quote that is no longer as shown, ends the offer;
-- a busy house keeps it for another press.
function AH.PressConfirm()
  local o = AH.buy
  if not (o and o.phase == "confirm") or (o.again and GetTime() < o.readyAt) then return end
  local why = inFight() or confirmRefusal(o)
  if why then return refuse(o, why, true) end
  local wait = busy()
  if wait then return say(wait) end
  o.phase = "sending"
  armWait(o)
  sendBuy(o)
  AH.PaintShop()
end

-- An item bought from its open listings puts Keep buying on that item (kept with the first one's price per unit while it
-- goes on); anything else (a commodity, a deal, Buy next) ends it.
local function keepOn(o)
  local keep = AH.keepBuying
  if o.commodity or o.from ~= "view" then AH.keepBuying = nil return end
  if not (keep and keep.itemID == o.itemID) then AH.keepBuying = { itemID = o.itemID, unit = o.unit } end
end

-- The offer in hand bought (the game's word): chat says it, Keep buying follows it, the results are read again (and its
-- next listing offered, AH.OfferAgain), and the searches held go on.
local function bought(o)
  local values = { count = o.quantity, item = (AH.KeyLook(o.key)), total = AP.Money(o.total) }
  ns.Chat(ns.Format(L["Bought {count} x {item} for {total}."], values))
  if o.again then ns.Witness("33.1182") end
  AH.buy, AH.buyNote = nil, nil
  keepOn(o)
  AH.RefreshAfterBuy(o)
  AH.Next()
  AH.PaintShop()
end

-- An item's purchase is complete (AUCTION_HOUSE_PURCHASE_COMPLETED, its auction): the offer in hand if it was that one.
function AH.OnItemBought(auctionID)
  local o = AH.buy
  if o and o.phase == "sending" and not o.commodity and o.auctionID == ns.PlainNumber(auctionID) then bought(o) end
end

-- A commodity's purchase succeeded (COMMODITY_PURCHASE_SUCCEEDED): the offer in hand.
function AH.OnCommodityBought()
  local o = AH.buy
  if o and o.phase == "sending" and o.commodity then bought(o) end
end

-- The game refused what was sent or asked (a failed purchase, an error, a dropped message), as the offer in hand's sentence.
-- Only while it is out with the house (AH.BuyBusy): a quote held on Confirm asks nothing, so an answer then is a search's.
function AH.OnBuyFailed(answer)
  if not AH.BuyBusy() then return end
  local o = AH.buy
  refuse(o, ns.Format(L["Nothing was bought: {answer}."], { answer = answer }), true)
end

-- The game sent an error code (AUCTION_HOUSE_SHOW_ERROR): it ends the offer in hand that was sent or asked, said with its name
-- ("?" for a code the client hides).
function AH.OnShowError(code)
  local name = ns.IsSecret(code) and "?" or AH.ErrorName(code)
  AH.OnBuyFailed(ns.Format(L["the auction house sent error {value}"], { value = name }))
end

-- The strip's Cancel, and a view that closes or opens another: the offer given up (a quote cancelled), unless it was sent;
-- Cancel on Keep buying's offer ends Keep buying.
function AH.CancelBuy()
  local o = AH.buy
  if not o or o.phase == "sending" then return end
  if o.again then AH.keepBuying = nil end
  drop(o)
  AH.buyNote = nil
  AH.PaintShop()
end

-- The host steps aside for one of the game's own pages: a commodity's quote is given up (cancelled with the game). The game's
-- buy dialog there asks quotes of its own, and COMMODITY_PRICE_UPDATED names no item, so its quote would read as this offer's.
function AH.LeaveBuy()
  local o = AH.buy
  if o and o.commodity and QUOTED[o.phase] then AH.CancelBuy() end
end

-- A view of listings changes (Back, another item, or the same item read again after a buy, itemID): its offer is given up,
-- and the sentence before it is forgotten. Keep buying goes on only for the same item.
function AH.DropBuy(from, itemID)
  local keep = AH.keepBuying
  if keep and keep.itemID ~= itemID then AH.keepBuying = nil end
  AH.buyNote = nil
  if AH.buy and AH.buy.from == from then AH.CancelBuy() end
end

-- A commodity's listings open: the quantity box starts at what Keep stocked says is short, or 1.
function AH.StartQuantity(itemID)
  AH.shopCard.buy.qty:SetText(tostring(AH.BuyStart(itemID)))
end

-- Keep buying -------------------------------------------------------------------------------------------------

-- The cheapest listing in the open listings that you can buy: one with an auction ID that is not yours.
local function cheapestBuyable(v)
  local best
  for _, l in ipairs(v.rows) do
    if l.id and not l.mine and (not best or l.price < best.price) then best = l end
  end
  return best
end

-- Why Keep buying stops at a listing: none left you can buy, or dearer per unit than AH.KEEP_RISE times the first one.
local function keepRefusal(keep, l)
  if not l then return L["Keep buying: nothing more of it is up that you can buy."] end
  local dearer = L["Keep buying stopped: the next one costs more each than the first, so its Buy takes two presses again."]
  if l.price > keep.unit * AH.KEEP_RISE then return dearer end
end

-- The listings of the item Keep buying is on came in (the house's answer, never a press): its cheapest that you can buy
-- goes on the strip for one press, named there, the press taken only after AH.KEEP_DWELL; a fight ends Keep buying, and
-- nothing is offered while an offer is in hand. Nothing left, or a dearer one, ends Keep buying with a sentence.
function AH.OfferAgain(v)
  local keep = AH.keepBuying
  if ns.InCombat() then AH.keepBuying = nil return end
  if not (keep and v and v.key.itemID == keep.itemID and v.commodity == false) or AH.buy then return end
  local l = cheapestBuyable(v)
  local why = keepRefusal(keep, l)
  if why then AH.keepBuying = nil return say(why) end
  local o = listingOffer(v, l)
  o.again, o.readyAt = true, GetTime() + AH.KEEP_DWELL
  AH.SetOffer(o)
  C_Timer.After(AH.KEEP_DWELL + AH.KEEP_SLACK, ns.Guard("keep buying dwell", AH.PaintShop))
end

-- Buy next ---------------------------------------------------------------------------------------------------

-- The max price the Restock list's entry for an item sets (nil for none).
local function restockCap(itemID)
  for _, entry in ipairs(AP.Store().lists[AH.RESTOCK] or {}) do
    local term, f = AH.Term(entry)
    if term == itemID and f then return f.maxPrice end
  end
end

-- The Restock list's walk: what Instance prep and Keep stocked say is short now, each with its entry's max price.
local function restockTrip()
  local PR, out = ns.GetModule("InstancePrep"), {}
  for i, r in ipairs(PR and PR.BuyRows() or {}) do out[i] = { key = C_AuctionHouse.MakeItemKey(r.id), need = r.need, cap = restockCap(r.id) } end
  return out
end

-- A list entry's place on the walk: its item (an item ID's own, else the one its name's search found) at its wanted
-- count and its max price; nil for an entry with no Wanted count, or a name not searched yet.
local function entryTrip(entry)
  local term, f = AH.Term(entry)
  local found = AH.found[entry]
  local key = type(term) == "number" and C_AuctionHouse.MakeItemKey(term) or (found and found.key)
  if key and f and f.want then return { key = key, need = f.want, cap = f.maxPrice } end
end

-- The items a Buy next walk takes on the list shown, in order, each { key, need, cap }: on Restock what is short now,
-- on any other list its entries with a Wanted count (AH.ShoppingTrip, so another feature can hand a walk its own items in this shape).
function AH.ShoppingTrip()
  if AH.ListKey() == AH.RESTOCK then return restockTrip() end
  local list, out = AH.ListByName(AH.ListInUse() or ""), {}
  for _, entry in ipairs(list or {}) do out[#out + 1] = entryTrip(entry) end
  return out
end

-- The next item on the walk that it has not offered (nil when there is none).
local function nextOnTrip()
  for _, r in ipairs(AH.ShoppingTrip()) do
    if not AH.buyWalk[r.key.itemID] then return r end
  end
end

-- What the strip says when the walk has offered everything: on Restock that nothing is short, else that the list is done.
local function tripDone()
  if AH.ListKey() == AH.RESTOCK then return L["Nothing left to buy: nothing on the list is short."] end
  if #AH.ShoppingTrip() == 0 then return L["Nothing to buy yet: set a Wanted count on a row (Filters...) and search the list."] end
  return L["Nothing left to buy: every item on the list has been offered."]
end

-- Buy next: the next item on the list searched and its cheapest listing within the entry's max price offered (a
-- commodity at its wanted count); each press takes one item, and an offer in hand is given up for the next. Once every
-- item has been offered the walk ends, and the next press starts it again.
function AH.BuyNext()
  local why = inFight()
  if why then return say(why) end
  if AH.BuyBusy() or AH.BuySearching() then return end
  AH.CancelBuy()
  local row = nextOnTrip()
  if not row then AH.buyWalk = {} return say(tripDone()) end
  AH.buyWalk[row.key.itemID] = true
  searchOffer({ key = row.key, cap = row.cap, quantity = row.need, from = "next" })
end

-- The Restock list made again (or Buy next run out of items): the walk starts over.
function AH.ForgetWalk()
  AH.buyWalk = {}
end

-- The strip -------------------------------------------------------------------------------------------------

-- What the strip says: the offer's sentence for its phase, else the sentence left by the last press, else (over a commodity's
-- listings) the caption of the quantity box.
local function lineOf(o)
  local line = o and (o.again and o.phase == "confirm" and AGAIN_LINE or PHASE_LINES[o.phase])
  if o then return ns.Format(line, { count = o.quantity, item = (AH.KeyLook(o.key)), total = AP.Money(o.total) }), "text" end
  if AH.buyNote then return AH.buyNote, "warn" end
  local v = AH.view
  return v and v.commodity and #v.rows > 0 and L["Quantity"] or "", "text2"
end

-- The strip's controls: those named shown, the rest hidden.
local function showControls(s, names)
  local on = {}
  for _, name in ipairs(names) do on[name] = true end
  for _, name in ipairs({ "go", "confirm", "cancel", "qty" }) do s[name]:SetShown(on[name] == true) end
end

-- The strip painted: its line, and the controls of the offer's phase (a commodity's open listings show the quantity box and Buy).
function AH.PaintBuy()
  local s, o, v = AH.shopCard and AH.shopCard.buy, AH.buy, AH.view
  if not s then return end
  local text, color = lineOf(o)
  T.Color(s.line, color):SetText(text)
  local open = v and v.commodity and #v.rows > 0 and { "go", "qty" }
  showControls(s, o and PHASE_CONTROLS[o.phase] or open or {})
  s.confirm:SetEnabled(not (o and o.again and GetTime() < o.readyAt))
end

-- A button on the strip, T.CONTROL_H high and as wide as its label needs.
local function stripButton(s, make, text, onClick)
  local b = make(s, text, onClick, AH.BUY_BUTTON_W)
  b:SetHeight(T.CONTROL_H)
  return ns.WidenToLabel(b)
end

-- The strip's buttons from its right edge: Cancel, then Confirm and Buy in the same place, as wide as the wider label.
local function stripButtons(s)
  s.cancel = stripButton(s, W.Button, L["Cancel"], function() AH.CancelBuy() end)
  s.confirm = stripButton(s, W.Primary, L["Confirm"], function() AH.PressConfirm() end)
  s.go = stripButton(s, W.Primary, L["Buy"], function() AH.PressGo() end)
  s.cancel:SetPoint("RIGHT", s, "RIGHT", 0, 0)
  local width = math.max(s.confirm:GetWidth(), s.go:GetWidth())
  for _, b in ipairs({ s.confirm, s.go }) do
    b:SetWidth(width)
    b:SetPoint("RIGHT", s.cancel, "LEFT", -T.SPACE.tight, 0)
  end
end

-- The strip's quantity box (left of Buy), and its line in the room before it, fitted on one line.
local function stripLine(s)
  s.qty = W.CentreNumber(W.Input(s, AH.BUY_QTY_W))
  s.qty:SetPoint("RIGHT", s.go, "LEFT", -T.SPACE.tight, 0)
  s.room = CreateFrame("Frame", nil, s)
  s.room:SetHeight(T.CONTROL_H)
  s.room:SetPoint("LEFT", s, "LEFT", 0, 0)
  s.room:SetPoint("RIGHT", s.qty, "LEFT", -T.SPACE.tight, 0)
  s.line = T.FitText(ns.SingleLine(T.Text(s:CreateFontString(nil, "OVERLAY"), "small")), s.room, 0)
end

-- The strip on the Shopping card c, at its foot (the card's tables leave AH.BUY_H for it).
function AH.BuildBuy(c)
  local s = CreateFrame("Frame", nil, c)
  s:SetHeight(T.CONTROL_H)
  s:SetPoint("BOTTOMLEFT", 0, 0)
  s:SetPoint("BOTTOMRIGHT", 0, 0)
  stripButtons(s)
  stripLine(s)
  showControls(s, {})
  c.buy = s
end

-- A row's Buy button at its right (as wide as its label needs), hidden until a row shows it.
function AH.BuyButton(r)
  r.buy = W.Button(r, L["Buy"], function(self) AH.BuyRow(self:GetParent()) end, AH.BUY_BUTTON_W)
  ns.WidenToLabel(r.buy):SetHeight(T.CONTROL_H)
  r.buy:SetPoint("RIGHT", -AH.TABLE_BAR, 0)
  r.buy:Hide()
end

-- The last column of a table as wide as its Buy button needs, so a longer translation moves the columns left instead of
-- running over them.
function AH.FitBuyColumn(t, columns)
  local need = t.rows[1].buy:GetWidth() - AH.BUY_BUTTON_W
  if need > 0 then columns[#columns].width = columns[#columns].width + need t:SetColumns(columns) end
end

-- The Buy buttons of a table's rows shown or not (the deals have them, the lists do not).
function AH.ShowBuyButtons(t, on)
  for _, r in ipairs(t.rows) do r.buy:SetShown(on) end
end

-- A listing row's Buy button, shown when the row can be bought (an item listing that is not yours).
function AH.PaintBuyButton(r, buyable)
  r.buy:SetShown(buyable)
end

-- The events ------------------------------------------------------------------------------------------------

-- The auction house events a purchase follows: the quote, the answers, and the errors that end one.
function AH.ListenBuy(on)
  on("COMMODITY_PRICE_UPDATED", function(_, unit, total) AH.OnQuote(unit, total) end)
  on("COMMODITY_PRICE_UNAVAILABLE", function() AH.OnQuoteGone() end)
  on("COMMODITY_PURCHASE_SUCCEEDED", function() AH.OnCommodityBought() end)
  on("AUCTION_HOUSE_PURCHASE_COMPLETED", function(_, id) AH.OnItemBought(id) end)
  on("COMMODITY_PURCHASE_FAILED", function() AH.OnBuyFailed(L["the auction house refused it"]) end)
  on("AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED", function() AH.OnBuyFailed(L["the game dropped it (too many messages at once)"]) end)
  on("AUCTION_HOUSE_SHOW_ERROR", function(_, code) AH.OnShowError(code) end)
end

-- The house closed: the offer, the sentence, the walk and Keep buying are the old visit's.
AH.OnClose(function() AH.buy, AH.buyNote, AH.buyWalk, AH.keepBuying = nil, nil, {}, nil end)
