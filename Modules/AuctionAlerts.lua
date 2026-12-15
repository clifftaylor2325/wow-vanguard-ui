-- Auction helper, price alerts (Modules/AuctionHelper.lua holds the tabs,
-- the search queue, the scan and the slash commands): a shopping list entry
-- with a max price (its Filters...) can ring an alert at it. When a scan or
-- a search sees the entry's item at or under its max price, the alert sound
-- plays and Chat watch's toast says so: "Price alert", the item and its max
-- price, and the price seen; a click on the toast shows the item in the
-- game's own list. One item alerts at most once a session for each drop in
-- its price (again only when it is seen cheaper than when it last alerted),
-- and the alerts of one frame (a whole scan's) ring once, on one toast.
--
-- Standing rules here: alerts are judged from the prices the store records
-- (AP.OnSeen: each item's cheapest price per unit from a scan or a search,
-- your own listings left out) and from the shop's own result for an entry
-- (AH.EntryFound), every number already through ns.PlainNumber; the only
-- search is the toast click's, through AH.Queue; nothing buys.

local ADDON, ns = ...
local L = ns.L

local W, AP = ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- This session's alerts: itemID -> the price it last alerted at; the alerts waiting for the
-- next frame, as { id, price, max }; and the items seen this visit before the client had their
-- names (itemID -> the cheapest price seen), checked again when the name comes.
AH.alerted, AH.ringing, AH.alertUnnamed = {}, {}, {}

-- The filter dialog's alert switch, under its max price (Modules/AuctionShop.lua builds the dialog;
-- Save keeps the switch only with a max price).
function AH.AlertRow(d)
  d.alert = W.Check(d, L["Alert at or under the max price"], function() return d.draft.alert end, function(v) d.draft.alert = v end, AH.FILTER_W - 24)
  d.alert:SetPoint("TOPLEFT", 12, -156)
end

-- Which entries alert ------------------------------------------------------------------------

-- Puts an entry that alerts (its switch on, with a max price) in the index: by its item ID, or
-- among the names, with its term in small letters (lowered here once, not for every item a scan sees).
local function indexEntry(index, e)
  if type(e) ~= "table" or not (e.alert and e.maxPrice) then return end
  if type(e.term) == "string" then
    index.names[#index.names + 1] = { entry = e, term = ns.Lower(e.term) }
    return
  end
  if type(e.term) ~= "number" then return end
  index.ids[e.term] = index.ids[e.term] or {}
  table.insert(index.ids[e.term], e)
end

-- The entries that alert, from every named list (not Recent's copies): { ids = { [itemID] = entries },
-- names = { { entry, term in small letters } } }, worked out once a frame (a scan records thousands of prices in one).
local function alertIndex()
  if AH.alertIndex then return AH.alertIndex end
  local index = { ids = {}, names = {} }
  for _, list in pairs(AP.Store().lists) do
    for _, e in ipairs(list) do indexEntry(index, e) end
  end
  AH.alertIndex = index
  ns.Soon("auction alert index", function() AH.alertIndex = nil end)
  return index
end

-- What an item's name entries are judged by, worked out once for the item: its name in small letters,
-- quality and required level. Nil while the client hasn't the item's name.
local function itemFacts(id)
  local name, _, quality, _, level = C_Item.GetItemInfo(id)
  if ns.IsSecret(name) or type(name) ~= "string" then return nil end
  return { name = ns.Lower(name), quality = ns.PlainNumber(quality), level = ns.PlainNumber(level) or 0 }
end

-- Whether the item is what a name entry finds: the same name (any case), or one containing it
-- unless exact; of the entry's quality and within its level range (the item's required level)
-- when it has them.
local function nameFits(named, item)
  local e = named.entry
  if (e.quality and item.quality ~= e.quality) or (e.minLevel and item.level < e.minLevel) or (e.maxLevel and item.level > e.maxLevel) then return false end
  return item.name == named.term or (not e.exact and item.name:find(named.term, 1, true) ~= nil)
end

-- The highest max price among the name entries that find item id; nil when none does, with true
-- second when there are name entries and the client hasn't the item's name yet.
local function maxNamePrice(index, id)
  if #index.names == 0 then return nil end
  local item, best = itemFacts(id), nil
  if not item then return nil, true end
  for _, named in ipairs(index.names) do
    if nameFits(named, item) then best = math.max(best or 0, named.entry.maxPrice) end
  end
  return best
end

-- The highest max price among the alerting entries that find item id; nil when none does, with true
-- second when a name entry can't judge it yet (the client hasn't its name).
local function maxPrice(id)
  local index, best = alertIndex(), nil
  for _, e in ipairs(index.ids[id] or {}) do best = math.max(best or 0, e.maxPrice) end
  local named, unnamed = maxNamePrice(index, id)
  if named then best = math.max(best or 0, named) end
  return best, unnamed
end

-- The highest max price an alert rings at for an item, as maxPrice gives it (Item rules reads it).
AH.AlertMax = maxPrice

-- Alerting -----------------------------------------------------------------------------------

-- Item id seen at a price per unit, against an alert's max price: at or under it, it rings (on the
-- next frame, with any others) unless it already alerted this session at that price or less.
function AH.Alert(id, price, max)
  if price > max or (AH.alerted[id] and price >= AH.alerted[id]) then return end
  AH.alerted[id] = price
  AH.ringing[#AH.ringing + 1] = { id = id, price = price, max = max }
  ns.Soon("auction price alerts", AH.RingAlerts)
end

-- A price recorded (AP.OnSeen) while the house is open, checked against the entries that alert; an
-- item the client hasn't named yet keeps its cheapest price to be checked again when its name comes.
function AH.CheckAlert(id, price)
  if not AH.open then return end
  local max, unnamed = maxPrice(id)
  if unnamed then AH.alertUnnamed[id] = math.min(AH.alertUnnamed[id] or price, price) end
  if max then AH.Alert(id, price, max) end
end

-- An item's name came (GET_ITEM_INFO_RECEIVED): a price it was seen at before is checked again (an ID
-- entry that already rang at it stays quiet: AH.Alert); an item the client couldn't load is dropped.
local function itemNamed(_, id, success)
  local price = AH.alertUnnamed[id]
  if not price then return end
  AH.alertUnnamed[id] = nil
  if success then AH.CheckAlert(id, price) end
end

-- The alerts' events: an item's name arriving, and the house closing (the unnamed prices are forgotten).
function AH.ListenAlerts(on)
  on("GET_ITEM_INFO_RECEIVED", itemNamed)
  on("AUCTION_HOUSE_CLOSED", function() AH.alertUnnamed = {} end)
end

-- Once (H44-21-1): Recent's copies an older version saved with a named list's alert switch lose it, so only a
-- named list's entry ever alerts. Recent keeps no alert from then on (AH.Remember drops it, and its Filters
-- dialog has no switch); a Recent already upgraded is left as it is.
function AH.MigrateRecent()
  for _, e in ipairs(AH.Recent()) do
    if type(e) == "table" then e.alert = nil end
  end
end

-- An entry's own search found its row (AH.TakeBrowse, which leaves out what is over the entry's
-- max price, so a price per stack counts as the shop's row shows it): an alerting entry rings (only a
-- named list's: Recent holds no alert, AH.MigrateRecent).
function AH.EntryFound(entry, row)
  local _, f = AH.Term(entry)
  if row and f and f.alert and f.maxPrice then AH.Alert(row.key.itemID, row.price, f.maxPrice) end
end

-- The toast's title, line and price: one alert's item, its max price and the price seen; several
-- alerts' count and items.
local function toastText(list)
  local a, names = list[1], {}
  if #list == 1 then return L["Price alert"], ns.Format(L["{item} (max {price})"], { item = AH.EntryLook(a.id), price = AP.Money(a.max) }), AP.Money(a.price) end
  for i, x in ipairs(list) do names[i] = (AH.EntryLook(x.id)) end
  return ns.Format(L["{count} price alerts"], { count = #list }), table.concat(names, ", ")
end

-- A click on the alert toast: the item in the game's own list, on its Buy page, while the house is open.
local function showAlerted(key)
  AH.OpenInGame(key)
end

-- The alerts waiting ring once, by item ID: the alert sound and Chat watch's toast; a click on it
-- shows the first one's item in the game's own list while the house is open. A newer ring replaces one still
-- waiting for its turn in the notice lane.
function AH.RingAlerts()
  local list = AH.ringing
  AH.ringing = {}
  table.sort(list, function(a, b) return a.id < b.id end)
  local key = C_AuctionHouse.MakeItemKey(list[1].id)
  local title, line, price = toastText(list)
  ns.GetModule("ChatWatch").Notify(title, line, price, function() showAlerted(key) end, "price alerts")
  AH.DeskChanged()
end

-- Every price the store records is checked against the alerts (only while the house is open).
AP.OnSeen(AH.CheckAlert)
