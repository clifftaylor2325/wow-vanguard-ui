-- Auction workbench, Refresh my prices (the Bags card's Refresh prices button; Modules/AuctionBags.lua shows what it
-- brings): one press asks the house about the things you hold or watch and nothing else, in a few batched questions
-- (SearchForItemKeys with many item keys), so the bag list's prices are the cheapest now without a whole-house scan.
--   * What it asks about: what the bags offer, the items on your shopping lists (by item ID), Keep stocked and your
--     auctions. Each question holds at most AH.REFRESH_BATCH item keys (how many the house answers whole in one is not
--     in the docs: an in-game paste line says).
--   * Every question goes through the search queue (one in flight, at most one a second), and each answer is priced as
--     every browse answer is (AP.RecordBrowse: commodities and gear, your own listings left out).
--   * The whole-house scan stays: it is what feeds Deals, Upgrades and the market values.
--
-- Standing rules here: nothing protected is touched; nothing is sent but searches through AH.Queue; no number is read
-- from the client here (the answers are priced by Modules/AuctionPrices.lua).

local ADDON, ns = ...
local L = ns.L

local T, AP = ns.Theme, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- Item keys per question (UNVERIFIED: the in-game paste line for the batch size says how many the house answers whole),
-- and how long (seconds) a price seen counts as the cheapest now on the bag list.
AH.REFRESH_BATCH, AH.FRESH = 20, 3600

-- What Refresh asks about, item IDs lowest first: what the bags offer, your auctions, the items on your lists and Keep
-- stocked (each list names its items through add).
function AH.RefreshIDs()
  local set, out = {}, {}
  -- Notes an item to ask about.
  local function add(id) set[id] = true end
  for _, e in ipairs(AH.BagQueue()) do add(e.id) end
  for _, a in ipairs(AH.owned or {}) do add(a.key.itemID) end
  AH.ProtectListItems(add)
  AH.ProtectStock(add)
  for id in pairs(set) do out[#out + 1] = id end
  table.sort(out)
  return out
end

-- The IDs as questions of at most AH.REFRESH_BATCH item keys each.
local function batches(ids)
  local out = {}
  for i, id in ipairs(ids) do
    local n = math.floor((i - 1) / AH.REFRESH_BATCH) + 1
    out[n] = out[n] or {}
    table.insert(out[n], C_AuctionHouse.MakeItemKey(id))
  end
  return out
end

-- Refresh prices: one question per batch, queued; nothing while one runs or the house is closed, and a line in chat when
-- there is nothing to ask about.
function AH.Refresh()
  if not AH.open or AH.refresh then return end
  local ids = AH.RefreshIDs()
  if #ids == 0 then return ns.Chat(L["Nothing to refresh: no items in your bags, lists, Keep stocked or auctions."]) end
  local list = batches(ids)
  AH.refresh = { total = #list, done = 0, ids = ids, started = AP.Now() }
  for _, keys in ipairs(list) do AH.Queue({ refresh = keys }) end
  AH.PaintBags()
end

-- How many of a refresh's items got a price since it started: an item only you list, or whose cheapest row holds a
-- listing of yours, gets none (browse answers leave your own listings out), nor does one nobody lists.
local function pricedSince(r)
  local n = 0
  for _, id in ipairs(r.ids) do
    local _, at = AP.Seen(id)
    if at and at >= r.started then n = n + 1 end
  end
  return n
end

-- A search ended (AH.Done): a refresh question counts as answered or given up on; after the last, chat says how many
-- items got a price and the bag list is painted with the fresh prices.
function AH.RefreshEnded(s)
  local r = AH.refresh
  if not (s and s.refresh and r) then return end
  r.done = r.done + 1
  if r.done < r.total then return AH.PaintBags() end
  AH.refresh, AH.refreshedAt = nil, AP.Now()
  ns.Chat(ns.Format(L["Prices refreshed: {count} of {total} items have a price now."], { count = pricedSince(r), total = #r.ids }))
  AH.PaintBags()
  ns.Witness("33.1173")
end

-- The button's label: how far a refresh is, else what it does.
function AH.RefreshText()
  local r = AH.refresh
  if r then return ns.Format(L["Refreshing {done} of {total}..."], { done = r.done, total = r.total }) end
  return L["Refresh prices"]
end

-- The button's tooltip: what it asks about, and when it last did.
function AH.RefreshTip(b)
  GameTooltip:SetOwner(b, "ANCHOR_RIGHT")
  GameTooltip:SetText(L["Refresh prices"])
  local what = L["Asks the auction house about what is in your bags, on your lists, on Keep stocked and in your auctions, a few items a question."]
  GameTooltip:AddLine(what, T.RGB("text2"))
  if AH.refreshedAt then GameTooltip:AddLine(ns.Format(L["Refreshed {ago}"], { ago = AH.SinceText(AH.refreshedAt) }), T.RGB("text2")) end
  GameTooltip:Show()
end

-- Leaving the house: a refresh still running is over (its questions left with the queue).
AH.OnClose(function() AH.refresh = nil end)
