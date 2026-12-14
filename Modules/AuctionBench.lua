-- Auction workbench, the Posting page, the bench (Modules/AuctionWorkbench.lua is the host it sits on, Modules/AuctionSell.lua
-- the sale and the post): the page that lays the Sell card at the left and, at the right under a switch, the bag list
-- (Modules/AuctionBags.lua), the listings up now and your auctions as views; and the card's form, which follows the game's
-- status for the item (design D6):
--   * A commodity is a Quantity and a unit Price; one press of Post lists all of it.
--   * An item is How many identical auctions (the game's own count, GetAvailablePostCount), a buyout price each and an
--     optional bid; one press of Post lists them all as a multisell, and the card shows its progress.
--   * The receipt under the length: what the whole post asks, the house's cut and what you receive after it, worked out
--     again from the price on the card each time it is painted. The deposit is the card's Deposit line, the game's own
--     (CalculateItemDeposit, CalculateCommodityDeposit), never worked out here.
--
-- It also says where the card's price comes from (AH.PriceSource, design 5.1): the cheapest listing now, else the last
-- scan's market value, else the 7-day low, else the last sale from the ledger, else none ("No price known").
--
-- Standing rules here: nothing protected is touched (typing in a box changes the sale on the card and sends nothing), and
-- a multisell is cancelled (AH.CancelMultisell, AuctionSell.lua) when this page is left or the house closes.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- The form's rows: the quantity, the price and the bid; the auction length and the receipt follow them, and the posting
-- line under them (AH.POST_Y). The receipt's lines are AH.RECEIPT_ROW apart.
AH.FORM_ROWS, AH.RECEIPT_ROW = 3, 13
AH.POST_Y = AH.FORM_Y - (AH.FORM_ROWS + 1) * AH.FORM_ROW - 42

-- The page ----------------------------------------------------------------------------------------

-- The views beside the Sell card, one at a time under a switch: the bag list (Price the bag, the view the page opens on), the
-- listings up now for the item on the card (with Your history), and your auctions.
AH.VIEWS = { { "bags", L["Bags"] }, { "up", L["Up now"] }, { "owned", L["Your auctions"] } }
AH.benchView = "bags"

-- A view's column on the page's right side: under the switch's row, to the side's foot.
local function viewColumn(side)
  local c = CreateFrame("Frame", nil, side)
  c:SetPoint("TOPLEFT", 0, -AH.VIEW_ROW)
  c:SetPoint("BOTTOMRIGHT", 0, 0)
  return c
end

-- Shows the view picked (a key of AH.VIEWS) and hides the others.
function AH.ShowView(key)
  AH.benchView = key
  for k, c in pairs(AH.views) do c:SetShown(k == key) end
  AH.viewSwitch:Refresh()
end

-- The right side of the Posting page: the switch on its own row, on the cards' left edge, and the three views under it,
-- each card h tall.
function AH.BuildViews(side, h)
  AH.views = { bags = viewColumn(side), up = viewColumn(side), owned = viewColumn(side) }
  AH.BuildBags(AH.views.bags, h)
  AH.BuildUp(AH.views.up, h)
  AH.BuildOwned(AH.views.owned, -AH.PAD, h)
  AH.viewSwitch = W.LeadChoice(side, AH.VIEWS, function() return AH.benchView end, AH.ShowView, 320)
  AH.viewSwitch:SetPoint("TOPLEFT", AH.PAD, -AH.PAD)
  AH.ShowView(AH.benchView)
end

-- The Posting page (h tall, w wide), laid out around the run: the Sell card (the offer) in a column on the left, and on the
-- right the bag list, the listings up now and your auctions as views.
function AH.BuildBench(h, w)
  local f = AH.NewPage("Vanguard_AuctionSelling")
  local cardH = h - 2 * AH.PAD
  AH.BuildSell(AH.Column(f, "LEFT", AH.WIDTH), cardH)
  AH.BuildViews(AH.Column(f, "RIGHT", w - AH.WIDTH), AH.ViewHeight(cardH))
  return f
end

-- Leaving the page (another page, the game's own, or the house closing) cancels a multisell, as the game's own form does
-- when hidden.
AH.OnClose(AH.CancelMultisell)

-- Where the price comes from ----------------------------------------------------------------------

-- The units of the sale's item last sold, by the ledger: their price each and when, or nil with no sale.
local function lastSale(s)
  for _, r in ipairs(ns.AuctionLedger.History(s.id)) do
    if r.kind == "sold" and r.qty > 0 then return math.floor(r.amount / r.qty), r.t end
  end
end

-- The price to beat now for the sale s, from the price check: the cheapest listing, or past the bait (AH.PastBait).
local function cheapestNow(s)
  return s.beat or s.cheapest
end

-- The market value of the sale's item at the last scan of this house, and when it was seen.
local function marketValue(s)
  return AP.Market(s.id)
end

-- The lowest price of the sale's item over the last 7 days.
local function sevenDayLow(s)
  return AP.Low7(s.id)
end

-- The sources of a price in the order design 5.1 gives, each as { kind, read(s) } where read answers a price and
-- when it was seen (nil without one).
AH.SOURCES = { { "cheapest", cheapestNow }, { "market", marketValue }, { "low7", sevenDayLow }, { "sale", lastSale } }
-- The sources whose price is asked as it stands: the undercut rule is for what someone asks now (and the 7-day low,
-- as before), never for a market value or what the player last sold it for.
AH.AS_STORED = { market = true, sale = true }

-- The first source with a price for the sale s: its kind, the price (before the undercut rule) and when it was seen.
function AH.PriceSource(s)
  for _, source in ipairs(AH.SOURCES) do
    local price, at = source[2](s)
    if price then return source[1], price, at end
  end
end

-- What the card says of each source's price, from the price and its age.
AH.SOURCE_TEXT = {
  -- The cheapest listing now.
  cheapest = function() return L["Cheapest now"] end,
  -- The cheapest lot with real quantity in it, past bait under it.
  bait = function(units) return ns.Format(L["Cheapest real lot, {count} bait units skipped"], { count = units }) end,
  -- The last scan's market value, and how long ago it was seen.
  market = function(_, at) return ns.Format(L["market, {ago}"], { ago = AP.Ago(at) }) end,
  -- The lowest price of the last 7 days.
  low7 = function() return L["7-day low"] end,
  -- The player's last sale of the item: its price each, and when.
  sale = function(price, at) return ns.Format(L["You last sold it for {money}, {ago}"], { money = AP.Money(price), ago = AP.Ago(at) }) end,
}

-- The price source line for the sale s: where its suggestion comes from, "No price known" once the check has ended
-- with nothing stored; blank for a price typed, no sale or a check still running.
function AH.SourceText(s)
  if not s or s.unit or not (s.searched or s.unanswered) then return "" end
  local kind, price, at = AH.PriceSource(s)
  if s.searched and kind == "cheapest" and s.bait then return AH.SOURCE_TEXT.bait(s.bait) end
  return s.searched and kind and AH.SOURCE_TEXT[kind](price, at) or L["No price known"]
end

-- Typing --------------------------------------------------------------------------------------------

-- A whole number typed into one of the form's boxes, kept between lo and hi; nil for anything else.
local function typedCount(text, lo, hi)
  local n = tonumber(text)
  return n and math.max(lo, math.min(hi, math.floor(n))) or nil
end

-- What typing in each of the form's boxes does to the sale s, from the text typed.
AH.FORM = {
  -- The quantity (units of a commodity, auctions of an item), at most what can go up.
  qty = function(s, text) s.qty = typedCount(text, 1, s.max) or s.qty end,
  -- The unit price (nothing readable goes back to the suggestion).
  price = function(s, text) s.unit = AH.ParseMoney(text) end,
  -- A bid per item (items only); nothing for none.
  bid = function(s, text) s.bid = AH.ParseMoney(text) end,
}

-- What each Max button sets on the sale s.
AH.MAX = {
  -- The quantity: all that can go up.
  qty = function(s) s.qty = s.max end,
}

-- Ends the typing in whichever of the form's boxes has it (when the card is built), so the repaint that follows can
-- replace its text: a box that has the typing keeps it, whatever the sale now holds.
function AH.EndTyping()
  local card = AH.sellCard
  for name in pairs(AH.FORM) do
    local box = card and card[name]
    if box then box:ClearFocus() end
  end
end

-- Something typed into the form's box `name` (or its Max clicked, with `max`): the sale takes it.
function AH.TypeForm(name, text, max)
  if not AH.sell then return end
  if max then AH.EndTyping() AH.MAX[name](AH.sell) else AH.FORM[name](AH.sell, text) end
  AH.PaintSell()
end

-- Painting ----------------------------------------------------------------------------------------

-- A form box shows a value (blank for none), unless it has the typing.
local function show(box, value)
  if not box:HasFocus() then box:SetText(value and tostring(value) or "") end
end

-- The quantity's caption: How many for an item (one auction each), Quantity for a commodity and with no sale.
local function qtyCaption(s)
  return s and not s.commodity and L["How many"] or L["Quantity"]
end

-- The form's boxes for the sale s (or nil): the quantity, the unit price and the bid (an item's only).
local function paintBoxes(c, s)
  local price = s and AH.SellPrice(s)
  c.qty.label:SetText(qtyCaption(s))
  show(c.qty, s and s.qty)
  show(c.price, price and AP.Money(price))
  show(c.bid, s and s.bid and AP.Money(s.bid))
  c.bid:SetShown(s ~= nil and not s.commodity)
end

-- The count line: "posted 3 of 10" (kept after the last post or Stop; the guide says the rest).
local function statusText(s)
  if not s then return AH.sellStatus or "" end
  return AH.PostedText(s)
end

-- The receipt's three lines for the sale s (blank without a price): what all that is left to post asks, the house's cut
-- of it, and what the seller receives after it.
local function receiptTexts(s)
  local price = s and AH.SellPrice(s)
  if not price then return "", "", "" end
  local total = price * math.max(1, s.qty - s.done)
  local cut, receive = AH.Receipt(total)
  return ns.Format(L["Price for all: {money}"], { money = AP.Money(total) }),
    ns.Format(L["Cut at a faction house ({percent}%): {money}"], { percent = AH.HOUSE_CUT, money = AP.Money(cut) }),
    ns.Format(L["You receive: {money}"], { money = AP.Money(receive) })
end

-- The receipt on the card for the sale s.
local function paintReceipt(c, s)
  local texts = { receiptTexts(s) }
  for i, line in ipairs(c.receipt) do line:SetText(texts[i]) end
end

-- The seven-day strip ------------------------------------------------------------------------------

-- The strip's bars: how wide, the air between them and the tallest (the strip is as tall as the card's bottom buttons).
AH.STRIP_BAR, AH.STRIP_GAP = 6, 2

-- A day of the strip in words, by how many days before today it is: "today", "yesterday", "3 days ago".
local function dayWords(back)
  if back == 0 then return L["today"] end
  return back == 1 and L["yesterday"] or ns.Format(L["{count} days ago"], { count = back })
end

-- The strip's tooltip: the item's low on each of the last seven days, newest first.
local function stripTip(strip)
  local lows = AP.DayLows(strip.id)
  GameTooltip:SetOwner(strip, "ANCHOR_RIGHT")
  GameTooltip:SetText(L["Lowest price each day (UTC days)"])
  for i = #lows, 1, -1 do
    GameTooltip:AddDoubleLine(dayWords(#lows - i), lows[i] and AP.Money(lows[i]) or L["not seen"], T.RGB("text2"))
  end
  GameTooltip:Show()
end

-- A bar of the strip: as tall as its day's low is of the week's highest low (a sliver at least), hidden for a day without one.
local function paintBar(bar, low, top)
  bar:SetShown(low ~= false)
  if low then bar:SetHeight(math.max(2, math.floor(low / top * T.CONTROL_H))) end
end

-- The highest low of the days that have one (1 at least, to divide by).
local function topOf(lows)
  local top = 1
  for _, low in ipairs(lows) do top = math.max(top, low or 0) end
  return top
end

-- The strip for the sale s: the item's lows of the last seven days as bars, today's in the accent; hidden without a sale
-- or with no low kept.
function AH.PaintStrip(c, s)
  local lows, any = AP.DayLows(s and s.id or 0)
  c.strip:SetShown(s ~= nil and any)
  c.strip.id = s and s.id
  local top = topOf(lows)
  for i, bar in ipairs(c.strip.bars) do paintBar(bar, lows[i], top) end
end

-- The strip at the card's bottom right, beside the run's buttons: seven bars on one baseline, oldest at the left; the
-- mouse over it shows each day's low.
local function buildStrip(c)
  local strip = CreateFrame("Frame", nil, c)
  strip:SetSize(AP.DAYS * (AH.STRIP_BAR + AH.STRIP_GAP) - AH.STRIP_GAP, T.CONTROL_H)
  strip:SetPoint("BOTTOMRIGHT", 0, 0)
  strip.bars = {}
  for i = 1, AP.DAYS do
    strip.bars[i] = W.Flat(strip, "ARTWORK", i == AP.DAYS and "accent" or "text2")
    strip.bars[i]:SetWidth(AH.STRIP_BAR)
    strip.bars[i]:SetPoint("BOTTOMLEFT", (i - 1) * (AH.STRIP_BAR + AH.STRIP_GAP), 0)
  end
  return strip
end

-- The strip built, its tooltip hooked.
local function stripParts(c)
  c.strip = buildStrip(c)
  c.strip:EnableMouse(true)
  c.strip:SetScript("OnEnter", ns.Guard("price strip tip", stripTip))
  c.strip:SetScript("OnLeave", ns.Guard("price strip tip", function() GameTooltip:Hide() end))
end

-- The form for the sale s (or nil): its boxes, the receipt, the undercut rule and the length (both may change in the
-- options window), the count line, and Stop while there is a sale.
function AH.PaintForm(c, s)
  paintBoxes(c, s)
  paintReceipt(c, s)
  AH.PaintStrip(c, s)
  c.undercut:Refresh()
  c.length:Refresh()
  c.status:SetText(statusText(s))
  AH.SetEnabled(c.stop, s ~= nil or AH.run ~= nil)
  AH.PaintRun(c, s)
end

-- Building ----------------------------------------------------------------------------------------

-- The form's box `name`: `label` on its left (lw wide), the box `width` wide at x on form row `row`; typing in it goes to AH.TypeForm.
local function field(c, name, label, x, row, lw, width)
  local e = W.Input(c, width)
  e:SetPoint("TOPLEFT", x + lw, AH.FORM_Y - (row - 1) * AH.FORM_ROW)
  e.label = T.Text(e:CreateFontString(nil, "OVERLAY"), "small", "text2")
  e.label:SetPoint("RIGHT", e, "LEFT", -T.SPACE.tight, 0)
  e.label:SetText(label)
  e:SetScript("OnTextChanged", function(self, user) if user then AH.TypeForm(name, self:GetText()) end end)
  c[name] = e
end

-- A Max button after the form's box `name`, as tall as the box (T.CONTROL_H) and as wide as the labels' column
-- (wider when its label needs it), so the form's rows read label, box, Max in even margins.
local function maxButton(c, name)
  local b = W.Button(c, L["Max"], function() AH.TypeForm(name, nil, true) end, AH.LABEL_W)
  b:SetHeight(T.CONTROL_H)
  b:SetPoint("LEFT", c[name], "RIGHT", T.SPACE.tight, 0)
  c[name .. "Max"] = ns.WidenToLabel(b)
end

-- The form under the undercut rule, a field a row: the quantity with Max, the price (each), and the bid (an item's only).
-- Every row ends on the card's right edge, as the undercut and length segments do: the price and bid boxes reach it,
-- and the quantity's box leaves room for Max to (Cliff's Posting page, 0.9.16: Max stopped 5 short of the price box).
local function sellForm(c)
  local money = AH.CardWidth() - AH.LABEL_W
  field(c, "qty", L["Quantity"], 0, 1, AH.LABEL_W, money)
  maxButton(c, "qty")
  c.qty:SetWidth(money - T.SPACE.tight - c.qtyMax:GetWidth())
  field(c, "price", L["Price each"], 0, 2, AH.LABEL_W, money)
  field(c, "bid", L["Bid"], 0, 3, AH.LABEL_W, money)
end

-- The auction length: the game's three, as segments, under the form.
local function lengthRow(c)
  c.length = AH.CardChoice(c, "", AH.DurationChoices(), function() return (AH.Duration(AH.sell)) end,
    function(d) AH.PickDuration(d) end, AH.FORM_Y - AH.FORM_ROWS * AH.FORM_ROW)
end

-- The receipt's three lines under the length, each on one line that shrinks before it ends in "...".
local function receiptRows(c)
  c.receipt = {}
  local y = AH.FORM_Y - (AH.FORM_ROWS + 1) * AH.FORM_ROW - 2
  for i = 1, 3 do c.receipt[i] = AH.FittedLine(c, y - (i - 1) * AH.RECEIPT_ROW) end
end

-- The card's form: the boxes, the length, the receipt and the seven-day strip.
function AH.BuildForm(c)
  sellForm(c)
  lengthRow(c)
  receiptRows(c)
  stripParts(c)
end
