-- Auction workbench, the bag view (Modules/AuctionBench.lua is the Posting page it sits on, Modules/AuctionRun.lua the
-- Posting run it shows): Vanguard's own grid of what in the bags can be sold, read from the bags and never from the game's
-- bag frames, in the middle of the page: an icon for each offer, its count in the corner, and while a run is on a mark
-- (a glyph in a colour, and its word in the tooltip) for next, listed, skipped or not for sale. A click on an item puts it
-- on the Sell card, as a bag click does.
--   * Sellable (design 5.1): a slot from the backpack to the reagent bag (AH.LAST_BAG) that the game's own test
--     (C_AuctionHouse.IsSellItemValid) takes, not locked, not grey, not on the Not for sale list. Keep stocked items count
--     only above the count kept.
--   * One offer for every stack of a commodity (the game's count, GetAvailablePostCount) and one for each group of identical
--     items (the same count). An item whose status is still Unknown goes to the back; the rest are ordered stored price
--     first, the largest total first, so a run stopped early has listed what mattered.
--   * The Not for sale list: item IDs the player never wants offered, kept for the account (VanguardDB.ah.notForSale), shown
--     in the bag view's place on its toggle at the card's foot; a click on an entry removes it.
--
-- Standing rules here: nothing protected is touched and nothing is sent (reading the bags and painting Vanguard's own frames
-- only); every count and price goes through ns.PlainNumber before arithmetic.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- The middle column's width (the Posting page: the card, then this, then the listings and your auctions), the grid's columns,
-- each cell's size and the air between cells, and the toggle's row at the card's foot.
AH.BAGS_W, AH.BAG_COLS, AH.BAG_CELL, AH.BAG_GAP = 146, 3, 36, 2
-- What the grid's mark says of an item the run has dealt with or is offering, as { the word (the tooltip's), the glyph (an
-- icon of Media/Icons) and its colour }; a queued item has none.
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

-- The price kept for an item (the last scan's market value, else its 7-day low), or nil.
local function storedPrice(id)
  return (AP.Market(id)) or AP.Low7(id)
end

-- A new offer of the slot's item: what the run needs of it, and its worth (stored price times its count).
local function newOffer(key, id, loc, status)
  local have = AH.HaveAt(loc)
  local offer, price = AH.OfferOf(id, have), storedPrice(id)
  return { key = key, id = id, loc = loc, status = status, commodity = status == AH.COMMODITY, have = have, offer = offer,
    price = price, total = price and price * offer, state = "queued" }
end

-- Adds the slot's item to the offers, unless its group has one (or nothing of it is left to offer).
local function addSlot(seen, list, id, loc)
  local status = C_AuctionHouse.GetItemCommodityStatus(loc)
  local key = groupKey(id, loc, status)
  if seen[key] then return end
  seen[key] = true
  local offer = newOffer(key, id, loc, status)
  if offer.offer >= 1 then list[#list + 1] = offer end
end

-- Whether offer a goes before b: a known status before Unknown, a stored price before none, the largest total first, then by key.
local function before(a, b)
  local au, bu = a.status == AH.UNKNOWN, b.status == AH.UNKNOWN
  if au ~= bu then return bu end
  if (a.total ~= nil) ~= (b.total ~= nil) then return a.total ~= nil end
  if a.total ~= b.total then return a.total > b.total end
  return a.key < b.key
end

-- What the bags offer now, in the order a run takes it.
function AH.BagQueue()
  local seen, list = {}, {}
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

-- The view ------------------------------------------------------------------------------------------

-- A click on an offer in the bag view: the run's pick while one is on, else the item goes on the card, as a bag click does.
function AH.PickOffer(entry)
  if AH.run then return AH.RunPick(entry) end
  AH.TakeItem(entry.loc)
end

-- The Not for sale list shows (the toggle): a click on an entry takes it off the list instead.
local function listing()
  return AH.showNotForSale == true
end

-- A cell's tooltip: the item's name, then what the run made of it, or (on the Not for sale list) that a click removes it.
local function cellTip(cell)
  local e = cell.item
  if not e then return end
  GameTooltip:SetOwner(cell, "ANCHOR_RIGHT")
  GameTooltip:SetText(AH.ItemName(e.id))
  local state = AH.BAG_STATES[e.state]
  if listing() then GameTooltip:AddLine(L["Click to remove it from the list"], T.RGB("text2")) end
  if state and not listing() then GameTooltip:AddLine(state[1], T.RGB(state[3])) end
  GameTooltip:Show()
end

-- A cell's glyph for what the run made of the offer (hidden for a queued one and on the Not for sale list).
local function paintMark(cell, e)
  local state = not listing() and AH.BAG_STATES[e.state]
  cell.mark:SetShown(state ~= nil and state ~= false)
  if not state then return end
  cell.mark:SetTexture(T.Icon(state[2]))
  cell.mark:SetVertexColor(T.RGB(state[3]))
end

-- A cell for the offer e (or empty): its icon, its count when more than one, and its mark.
local function paintCell(cell, e)
  cell.item = e
  cell:SetShown(e ~= nil)
  if not e then return end
  cell.icon:SetTexture(C_Item.GetItemIconByID(e.id))
  cell.count:SetText((not listing() and (e.offer or 0) > 1) and tostring(e.offer) or "")
  paintMark(cell, e)
end

-- The grid shows the items from its scroll offset (in whole rows), and the status line when there are none.
local function setItems(grid, items)
  grid.items = items
  grid.offset = math.max(0, math.min(grid.offset, math.ceil(#items / AH.BAG_COLS) - grid.rows))
  for i, cell in ipairs(grid.cells) do paintCell(cell, items[grid.offset * AH.BAG_COLS + i]) end
end

-- The wheel over the grid scrolls it a row.
local function scrollGrid(grid, delta)
  grid.offset = math.max(0, grid.offset - delta)
  setItems(grid, grid.items)
end

-- The Remove of an entry on the Not for sale list: it may be offered again.
function AH.RemoveNotForSale(id)
  AH.SetNotForSale(id, false)
  AH.PaintBags()
end

-- A click on a cell: the offer, or (on the Not for sale list) its removal.
local function clickCell(cell)
  local e = cell.item
  if not e then return end
  if listing() then return AH.RemoveNotForSale(e.id) end
  AH.PickOffer(e)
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

-- The view's line while it has no items.
local function viewStatus(items)
  if #items > 0 then return "" end
  return listing() and L["Nothing is on the Not for sale list."] or L["Nothing in your bags can be sold."]
end

-- The heading's count and the toggle's label: what the view lists, and what the other view would show.
local function paintToggle(c, items)
  c.count:SetText(tostring(#items))
  c.toggle.text:SetText(toggleText(listing() and #items or #AH.NotForSaleEntries()))
  ns.WidenToLabel(c.toggle)
end

-- The bag view again: the bags' offers (the run's queue while one is on) or the Not for sale list.
function AH.PaintBags()
  local c = AH.bagsCard
  if not (c and AH.open) then return end
  local items = viewItems()
  setItems(c.grid, items)
  c.status:SetText(viewStatus(items))
  paintToggle(c, items)
end

-- The toggle: the list of items Not for sale in the bag view's place, and back.
function AH.ToggleNotForSale()
  AH.showNotForSale = not AH.showNotForSale
  AH.PaintBags()
end

-- The middle column of the Posting page, AH.WIDTH from its left (after the Sell card's).
function AH.MiddleColumn(f)
  local c = AH.Column(f, "LEFT", AH.BAGS_W)
  c:ClearAllPoints()
  c:SetPoint("TOPLEFT", AH.WIDTH, 0)
  c:SetPoint("BOTTOMLEFT", AH.WIDTH, 0)
  return c
end

-- Cell i of the grid: a slot with its icon, its count in a corner and its mark in the other; a click takes the offer.
local function newCell(grid, i)
  local cell = T.Slot(CreateFrame("Button", nil, grid))
  local col, row = (i - 1) % AH.BAG_COLS, math.floor((i - 1) / AH.BAG_COLS)
  cell:SetSize(AH.BAG_CELL, AH.BAG_CELL)
  cell:SetPoint("TOPLEFT", col * (AH.BAG_CELL + AH.BAG_GAP), -row * (AH.BAG_CELL + AH.BAG_GAP))
  T.SlotStates(cell)
  cell.icon = T.Crop(cell:CreateTexture(nil, "ARTWORK"))
  cell.icon:SetPoint("TOPLEFT", 2, -2)
  cell.icon:SetPoint("BOTTOMRIGHT", -2, 2)
  return cell
end

-- A cell's count (bottom right) and mark (top left), its click and its tooltip.
local function cellParts(cell)
  cell.count = T.Text(cell:CreateFontString(nil, "OVERLAY"), "small", "text")
  cell.count:SetPoint("BOTTOMRIGHT", -3, 3)
  cell.mark = cell:CreateTexture(nil, "OVERLAY")
  cell.mark:SetSize(12, 12)
  cell.mark:SetPoint("TOPLEFT", 2, -2)
  cell:SetScript("OnClick", ns.Guard("click bag offer", clickCell))
  cell:HookScript("OnEnter", ns.Guard("bag offer tip", cellTip))
  cell:HookScript("OnLeave", ns.Guard("bag offer tip", function() GameTooltip:Hide() end))
end

-- The grid's cells, one per slot of its rows.
local function fillCells(grid)
  for i = 1, grid.rows * AH.BAG_COLS do
    grid.cells[i] = newCell(grid, i)
    cellParts(grid.cells[i])
  end
end

-- The grid under the card's heading: as many whole rows as the card has room for, its wheel scrolling them.
local function newGrid(c, rows)
  local grid = CreateFrame("Frame", nil, c)
  grid.rows, grid.offset, grid.cells = rows, 0, {}
  grid:SetPoint("TOPLEFT", 0, -AH.TOOLBAR_H)
  grid:SetSize(AH.BAG_COLS * (AH.BAG_CELL + AH.BAG_GAP) - AH.BAG_GAP, rows * (AH.BAG_CELL + AH.BAG_GAP))
  grid:EnableMouseWheel(true)
  grid:SetScript("OnMouseWheel", ns.Guard("scroll bag view", function(_, delta) scrollGrid(grid, delta) end))
  fillCells(grid)
  return grid
end

-- The bag view on a column (h tall): a grid of offers (a click puts one on the card; the run marks each as next, listed,
-- skipped or not for sale), a status line while it is empty, and at the foot the toggle to the Not for sale list.
function AH.BuildBags(column, h)
  local c = AH.Card(column, L["Bags"], -AH.PAD, h, "")
  AH.bagsCard = c
  c.grid = newGrid(c, AH.BAG_GRID_ROWS)
  c.status = T.Text(c:CreateFontString(nil, "OVERLAY"), "label", "muted")
  c.status:SetPoint("TOPLEFT", 0, -AH.TOOLBAR_H)
  c.status:SetPoint("TOPRIGHT", 0, -AH.TOOLBAR_H)
  c.status:SetJustifyH("LEFT")
  c.toggle = W.Button(c, L["Bags"], function() AH.ToggleNotForSale() end, 80)
  c.toggle:SetHeight(T.CONTROL_H)
  c.toggle:SetPoint("BOTTOMLEFT", 0, 0)
end

-- Leaving the house: the view goes back to the bags.
AH.OnClose(function() AH.showNotForSale = nil end)
