-- Auction helper, the Vendor finds entry (beside Deals in the Lists pane, under the same switch): limited-stock items
-- at merchants you have visited that fetch more at auction, at your own prices, than the merchant asks. Vendor memory
-- (Modules/VendorMemory.lua) remembers, for a limited-stock item, the price of one and when it was last seen in stock;
-- an item's auction worth is your own price for it (AP.Worth: the market value on the day a scan last saw it, else the
-- cheapest then). A find is an item whose worth after the house's cut beats a merchant's price; each row shows the
-- item, the margin (what one brings after the cut, less what it costs), the merchant's price, the merchant and where,
-- and when it was last seen in stock, the best margin first. Merchants seen before Vendor memory kept prices have none,
-- so the entry fills as you visit merchants. Nothing is bought: a click shows the item in the game's own list.

local ADDON, ns = ...
local L = ns.L

local T, AP = ns.Theme, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- The Vendor finds entry's pane key (no list name can have it) and its columns: the margin on one, the merchant's
-- price of one, the merchant and where, and when it was last seen in stock.
AH.FINDS = "\1finds"
AH.FIND_COLUMNS = { { key = "margin", title = L["Margin"], width = 70, side = "RIGHT", role = "number", color = "good" },
  { key = "cost", title = L["Price"], width = 76, side = "RIGHT", role = "number", color = "gold" },
  { key = "where", title = L["Sold by"], width = 140, side = "LEFT", role = "small", color = "text2", fit = true },
  { key = "seen", title = L["In stock"], width = 70, side = "LEFT", role = "small", color = "text2" }, name = L["Item"] }

-- Judging --------------------------------------------------------------------------------------

-- A merchant entry's margin on one of an item worth `net` after the cut, or nil: limited stock with a price kept, and a gain.
local function marginOf(entry, net)
  local margin = entry.l and type(entry.p) == "number" and net - entry.p
  if margin and margin > 0 then return margin end
end

-- The best find among an item's merchants, or nil: { id, entry, cost, worth, margin }.
local function bestFind(id, list, worth)
  local _, net = AH.Receipt(worth)
  local best
  for _, entry in ipairs(list) do
    local margin = marginOf(entry, net)
    if margin and not (best and best.margin >= margin) then best = { id = id, entry = entry, cost = entry.p, worth = worth, margin = margin } end
  end
  return best
end

-- The best margin first, then by item ID.
local function byMargin(a, b)
  if a.margin ~= b.margin then return a.margin > b.margin end
  return a.id < b.id
end

-- Every vendor find at this house's prices, the best first.
function AH.VendorFinds()
  local out = {}
  for id, list in pairs(ns.GetModule("VendorMemory").Store().items) do
    local worth = AP.Worth(id)
    local find = worth and bestFind(id, list, worth)
    if find then out[#out + 1] = find end
  end
  table.sort(out, byMargin)
  return out
end

-- The entry ------------------------------------------------------------------------------------

-- Copper as money text, whole copper (a merchant's price of one can be a fraction: 5 for 1s).
local function money(copper)
  return AP.Money(math.floor(copper))
end

-- When an entry was last seen in stock ("today", "3 days ago"), or "not seen" when it never was.
local function seenText(entry)
  if type(entry.si) ~= "number" then return L["not seen"] end
  return AP.Ago(entry.si)
end

-- A find's row: the item, the margin, the merchant's price, the merchant and where, and when last in stock.
local function paintFind(r, f)
  local name, icon = AH.EntryLook(f.id)
  r.icon:SetTexture(icon)
  r.name:SetText(name)
  r.cells.margin:SetText(money(f.margin))
  r.cells.cost:SetText(money(f.cost))
  r.cells.where:SetText(ns.GetModule("VendorMemory").Text(f.entry))
  r.cells.seen:SetText(seenText(f.entry))
  ns.Witness("33.1217", f.margin > 0, "a vendor find listed without a margin")
end

-- A find clicked: its item in the game's own list, to see what it sells for.
function AH.OpenFind(r)
  if r.item then AH.OpenInGame(C_AuctionHouse.MakeItemKey(r.item.id)) end
end

-- A find's tooltip: the item, what it costs and brings after the cut, the merchant, and what a click does.
local function findTip(r)
  local f = r.item
  GameTooltip:SetOwner(r, "ANCHOR_RIGHT")
  GameTooltip:SetText((AH.EntryLook(f.id)))
  GameTooltip:AddLine(ns.Format(L["Sold by {merchant}"], { merchant = ns.GetModule("VendorMemory").Text(f.entry) }), T.RGB("text2"))
  GameTooltip:AddLine(ns.Format(L["Merchant price: {money} each"], { money = money(f.cost) }), T.RGB("text2"))
  local _, net = AH.Receipt(f.worth)
  GameTooltip:AddLine(ns.Format(L["Your price: {money} each, {net} after the cut"], { money = money(f.worth), net = money(net) }), T.RGB("text2"))
  GameTooltip:AddLine(ns.Format(L["Last seen in stock: {when}"], { when = seenText(f.entry) }), T.RGB("text2"))
  GameTooltip:AddLine(L["Click to show it in the auction house's list."], T.RGB("text2"))
  GameTooltip:Show()
end

-- The pane's Vendor finds entry with its count, while the Deals switch is on.
local function paneEntry()
  if AH.settings.deals then return { key = AH.FINDS, name = L["Vendor finds"], count = #AH.VendorFinds() } end
end
AH.PANE_EXTRAS[#AH.PANE_EXTRAS + 1] = paneEntry

-- The heading's count: "3 found".
local function findCount(items)
  if #items == 0 then return "" end
  return ns.Format(L["{count} found"], { count = #items })
end

-- The line shown while there are none.
local function findStatus(items)
  if #items > 0 then return "" end
  return L["None yet: it fills as you visit merchants with items in limited stock that sell for more here."]
end

-- What the card shows for Vendor finds: the columns, the finds best first, the count beside the heading, and the
-- line shown while there are none.
AH.Sources[AH.FINDS] = { name = L["Vendor finds"], on = function() return AH.settings.deals end, columns = AH.FIND_COLUMNS,
  items = AH.VendorFinds, paint = paintFind, click = AH.OpenFind, enter = findTip, count = findCount, status = findStatus }
