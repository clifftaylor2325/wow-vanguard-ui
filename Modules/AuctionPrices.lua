-- Auction prices: the cheapest unit price, the units up and the market value
-- (AP.Summary) of every item at the auction house when you last scanned it
-- (Auction helper's "Scan the auction house"), and the cheapest price each
-- search since has seen (AP.RecordSeen, AP.RecordBrowse), kept per realm and
-- faction (each has its own auction house) with each day's values for 7
-- days, so item tooltips can say "AH: 12s 50c · market 14s 0c (today)" (and
-- what a stack comes to) and the sell card can show the lowest price of the
-- last 7 days. The auction house
-- keeps no price history of its own (its item info has no prices), so this is
-- the only one there is. A price not seen for 30 days is dropped at login (and
-- a realm and faction left with none), and past AP.MAX_ITEMS items in one
-- house the ones priced longest ago go (the least listed of a scan's), never an item on a shopping list, on
-- Keep stocked or in your bags (AP.Evict). Shopping lists stay account-wide.
-- From these prices it also works out what disenchanting a piece of gear is
-- worth (AP.Disenchant, vanilla's disenchanting tables), for a tooltip line.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local AP = {}
ns.AuctionPrices = AP

-- Items priced at most per house, and the share of them a prune keeps (6000 -> 5400); days of
-- values kept per item (the 7 days every reader looks at); days a price is kept; seconds in a day.
AP.MAX_ITEMS, AP.KEEP, AP.DAYS, AP.MAX_AGE, AP.DAY = 6000, 0.9, 7, 30, 86400
-- Items priced at most in all houses together (two full ones): past it, login drops whole houses,
-- the one with the oldest prices first and never this one, so scanning on many realms and factions
-- can't grow the account file (written at every logout, read at every login) without end.
AP.MAX_ALL_ITEMS = 2 * AP.MAX_ITEMS
-- The share of an item's units (per cent) its market value is taken over: the cheapest 15 %.
AP.MARKET_PCT = 15

-- The wall clock in seconds (0 when the client can't say).
function AP.Now()
  local clock = _G.time
  return type(clock) == "function" and ns.PlainNumber(clock()) or 0
end

-- The day a time falls on: whole days since 1970 (UTC). The price buckets go by it.
function AP.Day(t)
  return math.floor(t / AP.DAY)
end

-- Whether a day falls in the AP.DAYS days up to and including today (a day still to come, from a
-- clock that was set ahead, is not).
function AP.WithinDays(day, today)
  return day > today - AP.DAYS and day <= today
end

-- The day a time falls on by the computer's own clock (see ns.LocalDay).
AP.LocalDay = ns.LocalDay

-- The account's auction data: VanguardDB.ah = { lists (Auction helper's shopping lists, for every
-- character), list (the one in use), houses = { [home key (ns.Home.Key)] = a house, see AP.House } }.
function AP.Store()
  VanguardDB.ah = ns.Fill(type(VanguardDB.ah) == "table" and VanguardDB.ah or {}, { lists = {}, houses = {} })
  return VanguardDB.ah
end

-- Your realm's normalized name (no spaces or hyphens), else its name as the client shows it.
function AP.Realm()
  return ns.Home.Realm()
end

-- This realm and faction's prices: { prices = { [itemID] = an item }, count (items priced),
-- lastScan }. An item is { min, t (the cheapest unit price when last seen, and when), listings
-- (how many listings the last scan counted),
-- days = { [day] = that day's low }, qtys = { [day] = units up }, markets = { [day] = market value } };
-- a day's units and market value are the last seen that day. Prices of older versions have days only.
function AP.House()
  local houses = AP.Store().houses
  local key = ns.Home.Adopt(houses)
  houses[key] = ns.Fill(type(houses[key]) == "table" and houses[key] or {}, { prices = {}, count = 0, lastScan = 0 })
  return houses[key]
end

-- Whether a saved price row is usable: a table with a plain time. A damaged file (a number, a row
-- without a time) must not stop the helper at every login.
local function sound(p)
  return type(p) == "table" and tonumber(p.t) ~= nil
end

-- Once: the prices kept for the whole account before they were kept per realm and faction
-- (VanguardDB.ah.prices and lastScan) move into this realm and faction's house; an item the
-- house already has keeps whichever was seen last. AP.Prune recounts.
function AP.Migrate()
  local store = AP.Store()
  if type(store.prices) ~= "table" then return end
  local house = AP.House()
  for id, p in pairs(store.prices) do
    local mine = house.prices[id]
    if type(p) == "table" and (not sound(mine) or (tonumber(mine.t) or 0) < (tonumber(p.t) or 0)) then house.prices[id] = p end
  end
  house.lastScan = math.max(house.lastScan, tonumber(store.lastScan) or 0)
  store.prices, store.count, store.lastScan = nil, nil, nil
end

-- Copper as "1g 23s 45c", "12s 50c" or "90c" (the client's coin letters); less than 0 (a loss) the same with a minus, "-5s 0c".
function AP.Money(copper)
  local sign, size = copper < 0 and "-" or "", math.abs(copper)
  local parts = { gold = math.floor(size / 10000), silver = math.floor(size / 100) % 100, copper = math.floor(size % 100) }
  if parts.gold > 0 then return sign .. ns.Format(L["{gold}g {silver}s {copper}c"], parts) end
  if parts.silver > 0 then return sign .. ns.Format(L["{silver}s {copper}c"], parts) end
  return sign .. ns.Format(L["{copper}c"], parts)
end

-- Recording ----------------------------------------------------------------------------------

-- The prices listed, cheapest first, and how many units there are in all.
local function byPrice(prices)
  local sorted, units = {}, 0
  for price, n in pairs(prices) do sorted[#sorted + 1] = price units = units + n end
  table.sort(sorted)
  return sorted, units
end

-- The quantity-weighted mean unit price of the cheapest `want` units, rounded down.
local function meanOfCheapest(sorted, prices, want)
  local sum, got = 0, 0
  for _, price in ipairs(sorted) do
    local take = math.min(prices[price], want - got)
    sum, got = sum + take * price, got + take
    if got >= want then break end
  end
  return math.floor(sum / got)
end

-- One item's listings summed up (prices = { [unit price] = units listed at it }, at least one
-- unit): its cheapest unit price, its units, and its market value. The market value is the
-- quantity-weighted mean unit price of the cheapest AP.MARKET_PCT % of the units (rounded up, so
-- at least one): the price the cheap end of the supply sits at, which one undercutter's single
-- unit doesn't set and a few dear listings don't lift.
function AP.Summary(prices)
  local sorted, units = byPrice(prices)
  return sorted[1], units, meanOfCheapest(sorted, prices, math.ceil(units * AP.MARKET_PCT / 100))
end

-- What hears of new prices (AP.OnChange): functions called with no arguments.
AP.listeners = {}

-- Adds fn() to the functions told that prices were recorded: once on the next frame however many
-- were (a whole scan is one call), so other addons (Vanguard.API.v1.RegisterForDBUpdate) can refresh.
function AP.OnChange(fn)
  AP.listeners[#AP.listeners + 1] = fn
end

-- Tells the listeners there were when it began, in the order added: one that adds a listener
-- while it runs doesn't make this pass longer, and the new one hears the next time.
local function tellListeners()
  local count = #AP.listeners
  for i = 1, count do ns.Try("auction prices changed listener", AP.listeners[i]) end
end

-- What hears of each price as it is recorded (AP.OnSeen): functions called with the item ID, its
-- cheapest unit price and the time.
AP.seenListeners = {}

-- Adds fn(itemID, unitPrice, t) to the functions told of each price recorded, at once (a scan
-- calls it for every item): Auction helper's deals and price alerts.
function AP.OnSeen(fn)
  AP.seenListeners[#AP.seenListeners + 1] = fn
end

-- The day's low, and a scan's units up and market value for that day (the day keeps the last
-- seen; a scan without one leaves it as it was).
local function noteDay(p, day, unitPrice, scan)
  p.days[day] = math.min(p.days[day] or unitPrice, unitPrice)
  local units, market = scan and scan.units, scan and scan.market
  p.qtys[day], p.markets[day] = units or p.qtys[day], market or p.markets[day]
end

-- Tells each AP.OnSeen listener of a price; one that fails is reported and doesn't stop the others
-- (or the scan recording the rest of its items).
local function tellSeen(itemID, unitPrice, t)
  for _, fn in ipairs(AP.seenListeners) do ns.Try("auction price seen", fn, itemID, unitPrice, t) end
end

-- A price row's day tables, made when it has none or a saved one is of the wrong type; a row that has them costs
-- no table (a scan records thousands).
local function ensureDayTables(p)
  if type(p.days) == "table" and type(p.qtys) == "table" and type(p.markets) == "table" then return end
  ns.Fill(p, { days = {}, qtys = {}, markets = {} })
end

-- Notes an item seen at time t: its cheapest unit price (now, and the low of t's day), and from a
-- scan (scan = { units, market, listings }, nil for a search) its units up, market value and how
-- many listings (the item keeps the last count). A new item past AP.MAX_ITEMS from a search evicts the
-- items priced longest ago; a scan's items all go in first, then AP.Cap ranks them by listings. The
-- listeners hear of it on the next frame, AP.OnSeen's at once.
function AP.Record(itemID, unitPrice, t, scan)
  local house, day = AP.House(), AP.Day(t)
  local p = house.prices[itemID]
  if not p then p = {} house.prices[itemID] = p house.count = house.count + 1 end
  ensureDayTables(p)
  local listings = scan and scan.listings
  p.min, p.t, p.listings = unitPrice, t, listings or p.listings
  noteDay(p, day, unitPrice, scan)
  if not scan and house.count > AP.MAX_ITEMS then AP.Evict() end
  ns.Soon("auction prices changed", tellListeners)
  tellSeen(itemID, unitPrice, t)
end

-- Evicts when the store holds more than AP.MAX_ITEMS (after a scan has recorded all its items together).
function AP.Cap()
  if AP.House().count > AP.MAX_ITEMS then AP.Evict() end
end

-- A price a search saw (not a whole scan): the item's last-seen price and that day's low, never
-- its units or market value (one search sees only part of the supply, so the scan's stay); nothing
-- without a plain item ID and price. t defaults to now.
function AP.RecordSeen(itemID, unitPrice, t)
  itemID, unitPrice = ns.PlainNumber(itemID), ns.PlainNumber(unitPrice)
  if itemID and unitPrice and unitPrice > 0 then AP.Record(itemID, unitPrice, t or AP.Now()) end
end

-- A browse result's item ID and price per unit, or nil: left out when it may hold a listing of
-- yours (containsOwnerItem, or hidden), when a number is hidden, and unless the house says its
-- price is per unit (a commodity) or per item that doesn't stack (equipment); the price of any
-- other item may be a stack's, and its sell search or a scan prices it per unit instead.
local function browsePrice(r)
  local key, mine = r.itemKey, r.containsOwnerItem
  if ns.IsSecret(mine) or mine then return nil end
  local info, id, price = C_AuctionHouse.GetItemKeyInfo(key), ns.PlainNumber(key.itemID), ns.PlainNumber(r.minPrice)
  if info and (info.isCommodity or info.isEquipment) and id and price then return id, price end
end

-- Browse results (the shop's searches and the game's own browse list): each item's cheapest price,
-- the lowest of its item keys, through AP.RecordSeen.
function AP.RecordBrowse(results, t)
  local low = {}
  for _, r in ipairs(results or {}) do
    local id, price = browsePrice(r)
    if id and (not low[id] or price < low[id]) then low[id] = price end
  end
  for id, price in pairs(low) do AP.RecordSeen(id, price, t) end
end

-- How many browse results can't be priced yet: the client hasn't loaded their item info, so
-- browsePrice can't tell whether the price is per unit.
function AP.Unloaded(results)
  local n = 0
  for _, r in ipairs(results or {}) do
    if not C_AuctionHouse.GetItemKeyInfo(r.itemKey) then n = n + 1 end
  end
  return n
end

-- Whether item row a is worth keeping over b: priced more recently, and among items priced at the same
-- moment (a scan prices thousands at once) the one with more listings. Strict, so a sort stays valid.
local function keptFirst(a, b)
  if a[2] ~= b[2] then return a[2] > b[2] end
  return a[3] > b[3]
end

-- What names the items a prune must keep: functions that take add(itemID) and call it for each item
-- they hold (AP.Protect). The other modules register them, so this file reads none of their data.
AP.protectors = {}

-- Adds fn(add) to what names the items AP.Evict never drops: the ones on a shopping list, on Keep
-- stocked and in your bags (each is registered by the file that knows its data).
function AP.Protect(fn)
  AP.protectors[#AP.protectors + 1] = fn
end

-- The item IDs AP.Evict never drops, as a set; nil when a protector failed (it is reported), so a prune
-- never drops an item it could not vouch for.
function AP.Protected()
  local set = {}
  -- What a protector calls for each item it holds.
  local function add(id)
    id = ns.PlainNumber(id)
    if id then set[id] = true end
  end
  for _, fn in ipairs(AP.protectors) do
    if not ns.Try("auction price protectors", fn, add) then return nil end
  end
  return set
end

-- The house's items that are not protected as { itemID, time, listings } in the order they are kept,
-- and how many are protected.
local function unprotectedRows(prices, protected)
  local ids, held = {}, 0
  for id, p in pairs(prices) do
    if protected[id] then held = held + 1 else ids[#ids + 1] = { id, tonumber(p.t) or 0, tonumber(p.listings) or 0 } end
  end
  table.sort(ids, keptFirst)
  return ids, held
end

-- Forgets the items priced longest ago (the least listed among those priced together), down to AP.KEEP
-- of AP.MAX_ITEMS, but never an item on a shopping list, on Keep stocked or in your bags (AP.Protect): those
-- count toward the target and stay even when they alone are over it, and only the rest is dropped.
function AP.Evict()
  local store, protected = AP.House(), AP.Protected()
  if not protected then return end
  local ids, held = unprotectedRows(store.prices, protected)
  local room = math.max(0, math.floor(AP.MAX_ITEMS * AP.KEEP) - held)
  for k = room + 1, #ids do store.prices[ids[k][1]] = nil end
  store.count = held + math.min(#ids, room)
end

-- Drops an item's day values (lows, units, market values) older than AP.DAYS days before today.
local function trimDays(p, today)
  for _, byDay in ipairs({ p.days, p.qtys or {}, p.markets or {} }) do
    for day in pairs(byDay) do
      if not AP.WithinDays(day, today) then byDay[day] = nil end
    end
  end
end

-- Makes a kept price row whole (its day tables are tables, its time not in the future) and drops its
-- day lows older than AP.DAYS or still to come.
local function keepRow(p, now, today)
  ns.Fill(p, { days = {}, qtys = {}, markets = {} })
  p.t = math.min(tonumber(p.t), now)
  trimDays(p, today)
end

-- Drops a house's damaged prices, those last seen more than AP.MAX_AGE days before now, and old day lows;
-- recounts, and returns how many are left.
local function pruneHouse(house, now)
  local today, n = AP.Day(now), 0
  for id, p in pairs(house.prices) do
    if not sound(p) or tonumber(p.t) < now - AP.MAX_AGE * AP.DAY then house.prices[id] = nil else n = n + 1 keepRow(p, now, today) end
  end
  house.count = n
  return n
end


-- The newest price time in a price home (0 for none, or for a damaged home).
local function newestPrice(house)
  local newest = 0
  local prices = type(house) == "table" and type(house.prices) == "table" and house.prices or {}
  for _, p in pairs(prices) do
    if type(p) == "table" and (tonumber(p.t) or 0) > newest then newest = tonumber(p.t) end
  end
  return newest
end

-- The keys of the price homes other than `keep`, the one with the oldest prices first.
local function oldestHomes(houses, keep)
  local keys = {}
  for key, house in pairs(houses) do
    if key ~= keep then keys[#keys + 1] = { key = key, newest = newestPrice(house) } end
  end
  table.sort(keys, function(a, b) return a.newest < b.newest end)
  return keys
end

-- Drops price homes, the one with the oldest prices first and never the one in use, while the homes hold
-- more than AP.MAX_ALL_ITEMS items together (`total`, as AP.Prune counted them). ns.Home.Adopt first moves
-- an older key's house to this key, so the home kept is the one holding this character's prices.
function AP.CapHomes(total)
  if total <= AP.MAX_ALL_ITEMS then return end
  local houses = AP.Store().houses
  for _, home in ipairs(oldestHomes(houses, ns.Home.Adopt(houses))) do
    if total <= AP.MAX_ALL_ITEMS then return end
    total = total - houses[home.key].count
    houses[home.key] = nil
  end
end

-- Prunes every realm and faction's house; one left without prices (or not a house) is forgotten. Then,
-- past AP.MAX_ALL_ITEMS items in all, the houses with the oldest prices go (AP.CapHomes).
function AP.Prune(now)
  local houses, total = AP.Store().houses, 0
  for key, house in pairs(houses) do
    local n = type(house) == "table" and type(house.prices) == "table" and pruneHouse(house, now) or 0
    if n == 0 then houses[key] = nil else total = total + n end
  end
  AP.CapHomes(total)
end

-- The price homes in VanguardDB.ah, or none when the file has no list (AP.Store would make an empty one).
local function savedHomes()
  local ah = VanguardDB.ah
  return type(ah) == "table" and type(ah.houses) == "table" and ah.houses or {}
end

-- Drops price homes, oldest first and never the one in use, until `free` bytes are gone (sizeOf(house, 1)
-- gives a home's bytes); returns how many it dropped. Reads VanguardDB.ah as it is, so a file without one stays so.
function AP.DropOldestHomes(free, sizeOf)
  local houses, dropped = savedHomes(), 0
  for _, home in ipairs(oldestHomes(houses, ns.Home.Adopt(houses))) do
    if free <= 0 then break end
    free = free - sizeOf(houses[home.key], 1)
    houses[home.key] = nil
    dropped = dropped + 1
  end
  return dropped
end

-- Reading ------------------------------------------------------------------------------------

-- The lowest price of the last 7 days (today and the six before), or nil.
function AP.Low7(itemID, now)
  local p, today, low = AP.House().prices[itemID], AP.Day(now or AP.Now()), nil
  for day, copper in pairs(p and p.days or {}) do
    if AP.WithinDays(day, today) and (not low or copper < low) then low = copper end
  end
  return low
end

-- An item's market value from the last scan of this house and when it was seen, or nil without one.
function AP.Market(itemID)
  local p = AP.House().prices[itemID]
  local value = p and p.markets and p.markets[AP.Day(p.t)]
  return value, value and p.t
end

-- An item's cheapest price when it was last seen (by a scan or a search) and when; nil when never priced here.
function AP.Seen(itemID)
  local p = AP.House().prices[itemID]
  if p then return p.min, p.t end
end

-- An item's low on each of the last AP.DAYS days (by AP.Day), oldest first and today last, false for a day without
-- one; and whether any day has one.
function AP.DayLows(itemID, now)
  local p, today, out, any = AP.House().prices[itemID], AP.Day(now or AP.Now()), {}, false
  local days = p and type(p.days) == "table" and p.days or {}
  for i = 1, AP.DAYS do
    local low = days[today - AP.DAYS + i]
    out[i], any = low or false, any or low ~= nil
  end
  return out, any
end

-- How long ago a time was, in the computer's days: "today", "yesterday", "3 days ago".
function AP.Ago(t)
  local days = AP.LocalDay(AP.Now()) - AP.LocalDay(t)
  if days < 1 then return L["today"] end
  return days == 1 and L["yesterday"] or ns.Format(L["{count} days ago"], { count = days })
end

-- n units at the cheapest price, and at the market value unless it's unknown or the same:
-- "12s 50c · market 14s 0c".
local function priceText(low, market, n)
  local text = AP.Money(low * n)
  if market and market ~= low then text = ns.Format(L["{price} · market {market}"], { price = text, market = AP.Money(market * n) }) end
  return text
end

-- An item tooltip's lines: "AH: 12s 50c · market 14s 0c (today)", the cheapest unit price and the
-- market value when a scan last saw it, and over a stack (Tooltips' count of the button under
-- the tooltip) the stack's worth at both, "AH x20: 2g 50s 0c · market 2g 80s 0c".
function AP.Line(tt, link)
  local p = AP.settings.tooltip and AP.House().prices[tonumber(link:match("item:(%d+)"))]
  if not p then return end
  local market, n = p.markets and p.markets[AP.Day(p.t)], ns.GetModule("Tooltips").StackOf(tt)
  tt:AddLine(ns.Format(L["AH: {price} ({when})"], { price = priceText(p.min, market, 1), when = AP.Ago(p.t) }), T.RGB("text2"))
  if n > 1 then tt:AddLine(ns.Format(L["AH x{count}: {price}"], { count = n, price = priceText(p.min, market, n) }), T.RGB("text2")) end
end

-- Disenchanting -----------------------------------------------------------------------------

-- Enum.ItemClass's Weapon and Armor (ItemConstantsDocumentation.lua).
AP.WEAPON, AP.ARMOR = 2, 4

-- What disenchanting gives, by item quality (2 green, 3 blue, 4 epic), as item level bands
-- { from, to, outcomes }; an outcome is { material's item ID, chance in per cent, least, most,
-- the chance for a weapon when it differs }. Greens give mostly dust (armour) or mostly essence
-- (weapons) and sometimes a shard; blues a shard; epics shards or Nexus Crystals.
-- UNVERIFIED: written from vanilla's well-known disenchanting tables as players publish them, not
-- from game data (the Forever UI source has none); check the bands, chances and quantities in game.
AP.DISENCHANT = {
  [2] = {
    { 5, 15, { { 10940, 80, 1, 2, 20 }, { 10938, 20, 1, 2, 80 } } },
    { 16, 20, { { 10940, 75, 2, 3, 20 }, { 10939, 20, 1, 2, 75 }, { 10978, 5, 1, 1 } } },
    { 21, 25, { { 10940, 75, 4, 6, 20 }, { 10998, 15, 1, 2, 70 }, { 10978, 10, 1, 1 } } },
    { 26, 30, { { 11083, 75, 1, 2, 20 }, { 11082, 20, 1, 2, 75 }, { 11084, 5, 1, 1 } } },
    { 31, 35, { { 11083, 75, 2, 5, 20 }, { 11134, 20, 1, 2, 75 }, { 11138, 5, 1, 1 } } },
    { 36, 40, { { 11137, 75, 1, 2, 20 }, { 11135, 20, 1, 2, 75 }, { 11139, 5, 1, 1 } } },
    { 41, 45, { { 11137, 75, 2, 5, 20 }, { 11174, 20, 1, 2, 75 }, { 11177, 5, 1, 1 } } },
    { 46, 50, { { 11176, 75, 1, 2, 20 }, { 11175, 20, 1, 2, 75 }, { 11178, 5, 1, 1 } } },
    { 51, 55, { { 11176, 75, 2, 5, 20 }, { 16202, 20, 1, 2, 75 }, { 14343, 5, 1, 1 } } },
    { 56, 60, { { 16204, 75, 1, 2, 20 }, { 16203, 20, 1, 2, 75 }, { 14344, 5, 1, 1 } } },
    { 61, 65, { { 16204, 75, 2, 5, 20 }, { 16203, 20, 2, 3, 75 }, { 14344, 5, 1, 1 } } },
  },
  [3] = {
    { 11, 25, { { 10978, 100, 1, 1 } } },
    { 26, 30, { { 11084, 100, 1, 1 } } },
    { 31, 35, { { 11138, 100, 1, 1 } } },
    { 36, 40, { { 11139, 100, 1, 1 } } },
    { 41, 45, { { 11177, 100, 1, 1 } } },
    { 46, 50, { { 11178, 100, 1, 1 } } },
    { 51, 55, { { 14343, 100, 1, 1 } } },
    { 56, 65, { { 14344, 99.5, 1, 1 }, { 20725, 0.5, 1, 1 } } },
  },
  [4] = {
    { 40, 45, { { 11177, 100, 2, 4 } } },
    { 46, 50, { { 11178, 100, 2, 4 } } },
    { 51, 55, { { 14343, 100, 2, 4 } } },
    { 56, 60, { { 20725, 100, 1, 1 } } },
    { 61, 94, { { 20725, 100, 1, 2 } } },
  },
}

-- A material's worth per unit: its market value on the day it was last seen, else its cheapest
-- price then; nil when it was never priced on this realm and faction.
function AP.Worth(itemID)
  local p = AP.House().prices[itemID]
  return p and (p.markets and p.markets[AP.Day(p.t)] or p.min)
end

-- The outcomes of the band an item level falls in, in a quality's table (nil: none).
local function band(bands, level)
  for _, b in ipairs(bands or {}) do
    if level >= b[1] and level <= b[2] then return b[3] end
  end
end

-- What disenchanting an item gives, and whether it's a weapon: weapons and armour (classID from
-- C_Item.GetItemInfoInstant) of green quality or better, by item level (C_Item.GetItemInfo); nil
-- for anything else, and for an item the client hasn't loaded or hides.
local function outcomes(item)
  local classID = ns.PlainNumber((select(6, C_Item.GetItemInfoInstant(item))))
  local _, _, quality, level = C_Item.GetItemInfo(item)
  quality, level = ns.PlainNumber(quality), ns.PlainNumber(level)
  if not (quality and level) or (classID ~= AP.WEAPON and classID ~= AP.ARMOR) then return nil end
  return band(AP.DISENCHANT[quality], level), classID == AP.WEAPON
end

-- What disenchanting an item (an ID or a link) is worth on average, in copper, rounded down: over
-- its outcomes, chance x average quantity x the material's worth (AP.Worth). A material never
-- priced adds nothing; nil when none is priced or the item doesn't disenchant.
function AP.Disenchant(item)
  local list, weapon = outcomes(item)
  local value, priced = 0, false
  for _, o in ipairs(list or {}) do
    local worth = AP.Worth(o[1])
    if worth then value, priced = value + (weapon and o[5] or o[2]) / 100 * (o[3] + o[4]) / 2 * worth, true end
  end
  return priced and math.floor(value) or nil
end

-- True when a profession (an index GetProfessions gives) is Enchanting: GetProfessionInfo's
-- seventh return is its skill line, and C_TradeSkillUI.GetProfessionInfoBySkillLineID says which
-- profession that is (as Blizzard_ProfessionsBook/Camelot/Blizzard_ProfessionsBook.lua reads them).
local function isEnchanting(index)
  local skillLine = index and select(7, GetProfessionInfo(index))
  local info = skillLine and C_TradeSkillUI.GetProfessionInfoBySkillLineID(skillLine)
  return type(info) == "table" and info.profession == (Enum.Profession or {}).Enchanting
end

-- Enchanting's skill line, for C_SkillInfo.
AP.ENCHANTING_SKILL = 333

-- True when your skills list Enchanting with a rank (C_SkillInfo.GetSkillLineInfoByID; Forever's
-- SkillInfoDocumentation.lua), for a client with no GetProfessions.
local function knowsEnchanting()
  if type(C_SkillInfo) ~= "table" or type(C_SkillInfo.GetSkillLineInfoByID) ~= "function" then return false end
  local info = C_SkillInfo.GetSkillLineInfoByID(AP.ENCHANTING_SKILL)
  return type(info) == "table" and (ns.PlainNumber(info.rank) or 0) > 0
end

-- True when one of your two professions is Enchanting, or your skills list it; false where the
-- client can't say.
function AP.HasEnchanting()
  if type(GetProfessions) == "function" and type(C_TradeSkillUI) == "table" then
    local first, second = GetProfessions()
    if isEnchanting(first) or isEnchanting(second) then return true end
  end
  return knowsEnchanting()
end

-- Whether tooltips show disenchant values: the Auction house switch, which until you set it
-- follows whether you know Enchanting.
function AP.DisenchantOn()
  local on = ns.Settings("AuctionHelper").disenchant
  if on == nil then return AP.HasEnchanting() end
  return on
end

-- Saves the disenchant switch. The value Enchanting gives is no choice (the reset dot and Reset this page
-- write it), so it is saved as unset and the switch follows Enchanting again.
local function setDisenchant(v)
  if v == AP.HasEnchanting() then v = nil end
  ns.Settings("AuctionHelper").disenchant = v
end

-- get/set for the options' disenchant switch, and its default (on for an enchanter).
function AP.DisenchantSetting()
  return AP.DisenchantOn, setDisenchant, AP.HasEnchanting()
end

-- Copper as a rough figure, for an estimate: "1g 20s" once there's gold (no copper), else as AP.Money.
function AP.Rough(copper)
  if copper < 10000 then return AP.Money(copper) end
  return ns.Format(L["{gold}g {silver}s"], { gold = math.floor(copper / 10000), silver = math.floor(copper / 100) % 100 })
end

-- "Disenchant: ~1g 20s" on an item tooltip, for gear that disenchants into materials priced here,
-- while the switch is on.
function AP.DisenchantLine(tt, link)
  local value = AP.DisenchantOn() and AP.Disenchant(link)
  if value then tt:AddLine(ns.Format(L["Disenchant: ~{money}"], { money = AP.Rough(value) }), T.RGB("text2")) end
end

-- Whether the computer's clock can be trusted to prune by: it reads a time, within a day of the realm's
-- clock where the client gives one (GetServerTime; 0 before the realm's time is known counts as none).
-- Under a clock far behind, every price would look noted in the future and be pulled back to it, then
-- be lost once the clock is right.
function AP.ClockTrusted(now)
  local server = type(GetServerTime) == "function" and ns.PlainNumber(GetServerTime()) or nil
  return now > 0 and (server == nil or server <= 0 or math.abs(now - server) <= AP.DAY)
end

-- Starts with Auction helper's settings: the account-wide prices of older versions moved to this
-- realm and faction (once), old prices pruned, and the tooltip lines (prices, disenchant value) added.
function AP.Enable(settings)
  AP.settings = settings
  AP.Migrate()
  local now = AP.Now()
  if AP.ClockTrusted(now) then AP.Prune(now) end
  ns.GetModule("Tooltips").AddItemLines(AP.Line)
  ns.GetModule("Tooltips").AddItemLines(AP.DisenchantLine)
end
