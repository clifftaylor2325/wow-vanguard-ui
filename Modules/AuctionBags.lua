-- Auction workbench, the bag list, "Price the bag" (Modules/AuctionBench.lua is the Posting page it sits on, as its Bags view;
-- Modules/AuctionRun.lua the Posting run it starts and shows): Vanguard's own list of what in the bags can be sold, read
-- from the bags and never from the game's bag frames, each row with a tick, the item and its count, a note from the
-- ledger, the price each and the total, and at its foot how many are ticked and what they bring after the house's cut.
--   * Sellable (design 5.1): a slot from the backpack to the reagent bag (AH.LAST_BAG) that the game's own test
--     (C_AuctionHouse.IsSellItemValid) takes, not locked, not grey, not on the Not for sale list. Keep stocked items count
--     only above the count kept.
--   * One offer for every stack of a commodity (the game's count, GetAvailablePostCount) and one for each group of identical
--     items (the same count). An item whose status is still Unknown goes to the back; an item whose last auction came
--     back unsold goes first; the rest are ordered by what they would bring, the largest total first, so a run stopped
--     early has listed what mattered.
--   * The price is the one the card would suggest from what is kept (AH.BagPrice): a price seen in the last AH.FRESH
--     seconds (Refresh prices, Modules/AuctionRefresh.lua, or any search) as the cheapest now, less the undercut rule;
--     else the market value, the 7-day low or your last sale. The card still checks the price when the item reaches it.
--   * The note: "sold 7 of 8" from the ledger, "came back unsold" when the last auction did, in the warning colour "under
--     your cost" when the price each is under what you last bought it for at auction.
--   * A tick per row (on, until taken off for this visit) says whether the Posting run offers it; the run walks the
--     ticked rows only, and while it runs each row shows what became of it (next, listed, skipped, not for sale).
--   * The Not for sale list: item IDs the player never wants offered, kept for the account (VanguardDB.ah.notForSale), shown
--     in the list's place on its toggle at the card's foot; a click on an entry removes it.
--
-- Standing rules here: nothing protected is touched and nothing is sent (reading the bags and painting Vanguard's own frames
-- only; Refresh prices queues searches through AH.Queue); every count and price goes through ns.PlainNumber before arithmetic.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- The list's columns: the ledger's note, the price each and what the offer comes to; the tick's room before the icon.
AH.BAG_COLUMNS = { { key = "note", title = L["Notes"], width = 96, side = "LEFT", role = "small", color = "text2" },
  { key = "each", title = L["Price each"], width = 70, side = "RIGHT", role = "number", color = "gold" },
  { key = "total", title = L["Total"], width = 76, side = "RIGHT", role = "number", color = "gold" }, name = L["Item"] }
AH.BAG_ROWS, AH.TICK = 6, 14
-- What a row's mark says of an item the run has dealt with or is offering, as { the word (the tooltip's), the glyph (an
-- icon of Media/Icons) and its colour }; a queued item shows its tick instead.
AH.BAG_STATES = {
  next = { L["Next"], "Right", "accentText" },
  listed = { L["Listed"], "Check", "good" },
  skipped = { L["Skipped"], "Down", "text2" },
  notforsale = { L["Not for sale"], "Close", "muted" },
}

-- The Not for sale list ---------------------------------------------------------------------------

-- The account's Not for sale list, { [itemID] = true }: new and empty by default, so it needs no migration.
function AH.NotForSale()
  local store = AP.Store()
  if type(store.notForSale) ~= "table" then store.notForSale = {} end
  return store.notForSale
end

-- Whether the item is on the Not for sale list.
function AH.IsNotForSale(id)
  return AH.NotForSale()[id] == true
end

-- Puts an item on the list (on true) or takes it off (anything else).
function AH.SetNotForSale(id, on)
  AH.NotForSale()[id] = on == true or nil
end

-- The list's item IDs, lowest first, each as an entry of the list's table.
function AH.NotForSaleEntries()
  local out = {}
  for id in pairs(AH.NotForSale()) do out[#out + 1] = { id = id } end
  table.sort(out, function(a, b) return a.id < b.id end)
  return out
end

-- Reading the bags ----------------------------------------------------------------------------------

-- The count of an item Keep stocked holds back (this character's list; 0 for none).
local function kept(id)
  local errands = ns.GetModule("Errands")
  return errands and errands.settings and errands.StockList()[id] or 0
end

-- How many of the units the game counts for an offer (have) go up: all, less what Keep stocked holds back.
function AH.OfferOf(id, have)
  local keep = kept(id)
  if keep < 1 then return have end
  return math.min(have, (ns.PlainNumber(C_Item.GetItemCount(id)) or have) - keep)
end

-- The units the game lets go up together from the item at loc (its own count: every stack of a commodity, identical items).
function AH.HaveAt(loc)
  return ns.PlainNumber(C_AuctionHouse.GetAvailablePostCount(loc)) or 0
end

-- The item in a bag slot when it may be offered: its ID and location. Not locked, not grey, not on the Not for sale
-- list, and one the house takes (IsSellItemValid).
local function sellable(bag, slot)
  local info = C_Container.GetContainerItemInfo(bag, slot)
  local id = info and ns.PlainNumber(info.itemID)
  if not id or ns.IsTrue(info.isLocked) or ns.PlainNumber(info.quality) == 0 or AH.IsNotForSale(id) then return nil end
  local loc = ItemLocation:CreateFromBagAndSlot(bag, slot)
  if C_AuctionHouse.IsSellItemValid(loc, false) then return id, loc end
end

-- The offer a slot's item belongs to, by key: every stack of a commodity is one ("c:" and its ID), identical items one
-- (their ID, level and suffix), and an item whose status is not known yet keeps to its own ("u:").
local function groupKey(id, loc, status)
  if status == AH.COMMODITY then return "c:" .. id end
  local key = C_AuctionHouse.GetItemKeyFromItem(loc)
  return table.concat({ status == AH.ITEM and "i" or "u", id, key and key.itemLevel or 0, key and key.itemSuffix or 0 }, ":")
end

-- What the bag list asks for an item each: the price the card would suggest from what is kept (a price seen in the last
-- AH.FRESH seconds counts as the cheapest now), where that price comes from, that price before the undercut rule and when
-- it was seen; nil with none.
function AH.BagPrice(id)
  local min, t = AP.Seen(id)
  local s = { id = id, searched = true, cheapest = t and AP.Now() - t <= AH.FRESH and min or nil }
  local kind, base, at = AH.PriceSource(s)
  return AH.SellPrice(s), kind, base, at or t
end

-- A new offer of the slot's item: what the run needs of it, its price each and total, and what the ledger says of it
-- (facts, AL.Facts: came back unsold last, sold before, paid).
local function newOffer(key, id, loc, status, facts)
  local have, fact = AH.HaveAt(loc), ns.AuctionLedger.FactsFor(facts, id)
  local offer, unit, kind, base, at = AH.OfferOf(id, have), AH.BagPrice(id)
  return { key = key, id = id, loc = loc, status = status, commodity = status == AH.COMMODITY, have = have, offer = offer,
    price = unit, unit = unit, kind = kind, base = base, at = at, total = unit and unit * offer, fact = fact,
    back = fact ~= nil and fact.last == "expired", state = "queued" }
end

-- Adds the slot's item to the offers, unless its group has one (or nothing of it is left to offer).
local function addSlot(seen, list, id, loc)
  local status = C_AuctionHouse.GetItemCommodityStatus(loc)
  local key = groupKey(id, loc, status)
  if seen[key] then return end
  seen[key] = true
  local offer = newOffer(key, id, loc, status, seen.facts)
  if offer.offer >= 1 then list[#list + 1] = offer end
end

-- Whether offer a goes before b: a known status before Unknown, one that came back unsold first, a price before none, the
-- largest total first, then by key.
local function before(a, b)
  local au, bu = a.status == AH.UNKNOWN, b.status == AH.UNKNOWN
  if au ~= bu then return bu end
  if a.back ~= b.back then return a.back end
  if (a.total ~= nil) ~= (b.total ~= nil) then return a.total ~= nil end
  if a.total ~= b.total then return a.total > b.total end
  return a.key < b.key
end

-- What the bags offer now, in the order a run takes it.
function AH.BagQueue()
  local seen, list = { facts = ns.AuctionLedger.Facts() }, {}
  for bag = 0, AH.LAST_BAG do
    for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do
      local id, loc = sellable(bag, slot)
      if id then addSlot(seen, list, id, loc) end
    end
  end
  table.sort(list, before)
  return list
end

-- An item's name as the client has it, else "item 123".
function AH.ItemName(id)
  return (C_Item.GetItemInfo(id)) or ns.Format(L["item {id}"], { id = id })
end


-- Ticks -----------------------------------------------------------------------------------------------

-- The items taken off the next run for this visit, by item ID (an offer's key changes once the game says the item's
-- kind, so it would lose the untick): a tick is on until it is taken off.
AH.unticked = {}
-- The mark of a ticked row, as AH.BAG_STATES gives a run's marks.
AH.BAG_TICK = { L["Ticked"], "Check", "accentText" }

-- Whether an offer is ticked, so a Posting run offers it.
function AH.Ticked(e)
  return AH.unticked[e.id] == nil
end

-- A click on a row's tick: off, or back on (for this visit).
function AH.ToggleTick(e)
  AH.unticked[e.id] = AH.Ticked(e) or nil
  AH.PaintBags()
end

-- What the bags offer that is ticked, in the run's order: what a Posting run walks.
function AH.TickedQueue()
  local out = {}
  for _, e in ipairs(AH.BagQueue()) do
    if AH.Ticked(e) then out[#out + 1] = e end
  end
  return out
end

-- The view ------------------------------------------------------------------------------------------

-- A click on an offer in the bag list: the run's pick while one is on, else the item goes on the card, as a bag click does.
function AH.PickOffer(entry)
  if AH.run then return AH.RunPick(entry) end
  AH.TakeItem(entry.loc)
end

-- The Not for sale list shows (the toggle): a click on an entry takes it off the list instead.
local function listing()
  return AH.showNotForSale == true
end

-- Where a row's price comes from, in words: a price seen lately ("Cheapest, 5 min ago"), else what the card says of the
-- source, else that no price is known.
function AH.BagSourceText(e)
  if e.kind == "cheapest" then return ns.Format(L["Cheapest, {ago}"], { ago = AH.SinceText(e.at) }) end
  if e.kind then return AH.SOURCE_TEXT[e.kind](e.base, e.at) end
  return L["No price known"]
end

-- A row's tooltip lines after the item's own: where the price comes from and what the run made of it; on the Not for
-- sale list, that a click removes it.
local function tipLines(e)
  if listing() then return { { L["Click to remove it from the list"], "text2" } } end
  local lines, state = { { AH.BagSourceText(e), "text2" } }, AH.run and AH.BAG_STATES[e.state]
  if state then lines[2] = { state[1], state[3] } end
  return lines
end

-- A row's tooltip: the item's own (with Vanguard's price lines on it), then tipLines.
local function bagTip(r)
  local e = r.item
  local link = select(2, C_Item.GetItemInfo(e.id))
  GameTooltip:SetOwner(r, "ANCHOR_RIGHT")
  if link then GameTooltip:SetHyperlink(link) else GameTooltip:SetText(AH.ItemName(e.id)) end
  for _, line in ipairs(tipLines(e)) do GameTooltip:AddLine(line[1], T.RGB(line[2])) end
  GameTooltip:Show()
end

-- The mouse off a row: its tooltip goes.
local function hideTip()
  GameTooltip:Hide()
end

-- A row's mark: what the run made of the offer while one is on, else the tick's check while ticked; none on the Not for
-- sale list.
local function markOf(e)
  if listing() then return nil end
  if AH.run then return AH.BAG_STATES[e.state] end
  return AH.Ticked(e) and AH.BAG_TICK or nil
end

-- A row's tick box (hidden on the Not for sale list, working while no run is on) and the mark in it.
local function paintTick(r, e)
  local mark = markOf(e)
  r.tick:SetShown(not listing())
  AH.SetEnabled(r.tick, AH.run == nil)
  r.tick.mark:SetShown(mark ~= nil)
  if not mark then return end
  r.tick.mark:SetTexture(T.Icon(mark[2]))
  r.tick.mark:SetVertexColor(T.RGB(mark[3]))
end

-- A row's note and its colour: under what you paid (the warning colour), came back unsold, or how it sold before; blank
-- with nothing in the ledger.
local function noteOf(e)
  local f = e.fact
  if not f then return "", "text2" end
  if f.paid and e.unit and e.unit < f.paid then return L["under your cost"], "warn" end
  if e.back then return L["came back unsold"], "text2" end
  if f.sold + f.expired == 0 then return "", "text2" end
  return ns.Format(L["sold {sold} of {total}"], { sold = f.sold, total = f.sold + f.expired }), "text2"
end

-- An offer's name with its count ("Linen Cloth x 45"), and the count's part, which a cut keeps whole.
local function nameText(e)
  local name = AH.ItemName(e.id)
  local text = ns.Format(L["{item} x {count}"], { item = name, count = e.offer })
  return text, text:sub(1, #name) == name and text:sub(#name + 1) or nil
end

-- A row's total, to the silver once it is a gold or more (the column is narrow and the foot's sum is "about" anyway).
local function totalText(copper)
  if copper < 10000 then return AP.Money(copper) end
  return ns.Format(L["{gold}g {silver}s"], { gold = math.floor(copper / 10000), silver = math.floor(copper / 100) % 100 })
end

-- An offer's row: the item in its quality's colour with the count, the note, the price each and the total.
local function paintOffer(r, e)
  local quality = select(3, C_Item.GetItemInfo(e.id))
  local note, color = noteOf(e)
  r.icon:SetTexture(C_Item.GetItemIconByID(e.id))
  AH.FitName(r.name, nameText(e))
  AH.PaintName(r.name, quality)
  T.Color(r.cells.note, color):SetText(note)
  r.cells.each:SetText(e.unit and AP.Money(e.unit) or L["no price"])
  r.cells.total:SetText(e.total and totalText(e.total) or "")
end

-- An entry's row on the Not for sale list: the item alone.
local function paintListed(r, e)
  r.icon:SetTexture(C_Item.GetItemIconByID(e.id))
  AH.FitName(r.name, AH.ItemName(e.id))
  AH.PaintName(r.name, select(3, C_Item.GetItemInfo(e.id)))
  for _, cell in pairs(r.cells) do cell:SetText("") end
end

-- A row of the list: its tick, then the offer or the Not for sale entry.
local function paintBagRow(r, e)
  paintTick(r, e)
  if listing() then return paintListed(r, e) end
  paintOffer(r, e)
end

-- The Remove of an entry on the Not for sale list: it may be offered again.
function AH.RemoveNotForSale(id)
  AH.SetNotForSale(id, false)
  AH.PaintBags()
end

-- A click on a row: the offer, or (on the Not for sale list) its removal.
local function clickRow(r)
  local e = r.item
  if not e then return end
  if listing() then return AH.RemoveNotForSale(e.id) end
  AH.PickOffer(e)
end

-- The row lit as the one on offer while a run is on.
local function litRow(e)
  return e.state == "next"
end

-- The line under the rows: how many are ticked and what they bring after the house's cut (nothing during a run, which has
-- its own line on the card, or on the Not for sale list).
local function footText(t)
  if listing() or AH.run then return "" end
  local n, sum = 0, 0
  for _, e in ipairs(t.items) do
    if AH.Ticked(e) then n, sum = n + 1, sum + (e.total or 0) end
  end
  return ns.Format(L["{count} ticked · about {money} after the cut"], { count = n, money = AP.Money(select(2, AH.Receipt(sum))) })
end

-- The toggle's label: the list's size while the bags show, "Bags" while the list does.
local function toggleText(count)
  return listing() and L["Bags"] or ns.Format(L["Not for sale ({count})"], { count = count })
end

-- The items the view lists now: the run's queue while one is on, else what the bags offer; or the Not for sale list.
local function viewItems()
  if listing() then return AH.NotForSaleEntries() end
  return AH.run and AH.run.queue or AH.BagQueue()
end

-- The view's line while it has no items, as an empty-state line.
local function viewStatus(items)
  if #items > 0 then return "" end
  return listing() and L["Nothing is on the Not for sale list."] or L["Nothing in your bags can be sold."], true
end

-- Whether any of the items is ticked.
local function anyTicked(items)
  for _, e in ipairs(items) do
    if AH.Ticked(e) then return true end
  end
  return false
end

-- The heading's count, the toggle's label, Posting run (on while a run can start with a row ticked; hidden on the Not
-- for sale list) and Refresh prices (its progress while it runs).
local function paintControls(c, items)
  c.count:SetText(tostring(#items))
  c.toggle.text:SetText(toggleText(listing() and #items or #AH.NotForSaleEntries()))
  ns.WidenToLabel(c.toggle)
  c.run:SetShown(not listing())
  c.ticked = not listing() and anyTicked(items)
  AH.SetEnabled(c.run, AH.CanStartRun() and c.ticked)
  c.refresh.text:SetText(AH.RefreshText())
  ns.WidenToLabel(c.refresh)
  AH.SetEnabled(c.refresh, AH.open == true and AH.refresh == nil)
end

-- The bag list again: the bags' offers (the run's queue while one is on) or the Not for sale list; the Front desk's line follows.
function AH.PaintBags()
  local c = AH.bagsCard
  if not (c and AH.open) then return end
  local items = viewItems()
  c.table:SetItems(items)
  c.table:SetStatus(viewStatus(items))
  paintControls(c, items)
  AH.DeskChanged()
end

-- The toggle: the list of items Not for sale in the bag list's place, and back.
function AH.ToggleNotForSale()
  AH.showNotForSale = not AH.showNotForSale
  AH.PaintBags()
end

-- A row's tick at its left, before the icon: a small box with a check while ticked; a click takes it off or puts it back.
local function addTick(r)
  r.tick = T.Slot(CreateFrame("Button", nil, r))
  r.tick:SetSize(AH.TICK, AH.TICK)
  r.tick:SetPoint("LEFT", 2, 0)
  r.tick.mark = W.IconTexture(r.tick, "Check", AH.TICK - 4, "accentText")
  r.tick.mark:SetPoint("CENTER")
  r.tick:SetScript("OnClick", ns.Guard("tick bag offer", function(self) AH.ToggleTick(self:GetParent().item) end))
  r.icon:ClearAllPoints()
  r.icon:SetPoint("LEFT", AH.TICK + 2 + T.SPACE.tight, 0)
end

-- A button of the card, T.CONTROL_H high and as wide as its label, at a corner (point) of the card.
local function cardButton(c, make, text, onClick, point, y)
  local b = make(c, text, onClick, 80)
  b:SetHeight(T.CONTROL_H)
  b:SetPoint(point, 0, y)
  return ns.WidenToLabel(b)
end

-- The card's buttons: Refresh prices on the heading line (what it asks about on hover), the toggle to the Not for sale list
-- at the foot's left and Posting run at its right.
local function bagButtons(c)
  c.refresh = cardButton(c, W.Button, L["Refresh prices"], function() AH.Refresh() end, "TOPRIGHT", 2)
  c.refresh:HookScript("OnEnter", ns.Guard("refresh tip", AH.RefreshTip))
  c.refresh:HookScript("OnLeave", ns.Guard("refresh tip", hideTip))
  c.toggle = cardButton(c, W.Button, L["Bags"], function() AH.ToggleNotForSale() end, "BOTTOMLEFT", 0)
  c.run = cardButton(c, W.Primary, L["Posting run"], function() AH.StartRun() end, "BOTTOMRIGHT", 0)
end

-- The bag list on a column (h tall): a table of offers (a tick each, the run's mark in its place while one runs; a click
-- puts the item on the card; the row on offer lit), the line of what is ticked under it, and the card's buttons.
function AH.BuildBags(column, h)
  local c = AH.Card(column, L["Bags"], -AH.PAD, h, "")
  AH.bagsCard = c
  c.table = AH.Table(c, AH.BAG_COLUMNS, AH.BAG_ROWS, { paintRow = paintBagRow, onClick = clickRow, onEnter = bagTip,
    onLeave = hideTip, footer = footText, lit = litRow })
  AH.TableUnder(c.table, c)
  for _, r in ipairs(c.table.rows) do addTick(r) end
  bagButtons(c)
end

-- Leaving the house: the view goes back to the bags, and every tick is on again.
AH.OnClose(function() AH.showNotForSale, AH.unticked = nil, {} end)
