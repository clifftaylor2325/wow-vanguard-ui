-- Places: where you stood when you used a merchant, a trainer, the bank, the auction house, a flight master or a
-- mailbox, remembered for the whole account (one spot per service, name and zone, the newest visit kept). Every
-- mention of one of them can then end in the same Show: a chat link (/vg trainers next, /vg stock, the options
-- search's "Sold by" lines, Where to get it) or a button (the Town run card, the Keep stocked window) that puts the
-- game's waypoint arrow on that spot (Modules/Waypoints.lua). A merchant's or trainer's own tooltip says what you use
-- them for and when you were last there. The game gives your map position outdoors and in cities, not inside a
-- dungeon, so a visit there keeps no spot; a service seen before this has none until your next visit. Nothing is read
-- in a fight, and a name, map or position the client hides is skipped.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

-- It sleeps in a fight (Core/ModuleScope.lua, "Asleep in a fight"): PL.Woke catches up when the fight ends.
local PL = ns.Module("Places", { defaults = { tooltip = true }, live = true, fight = "asleep" })
ns.Places = PL

-- Spots kept, and the share of them a prune keeps (400 -> 360).
PL.MAX, PL.KEEP = 400, 0.9

-- What each window's opening says about the service you're at: the kind, whether the npc's name is read (a
-- mailbox has none) and, for one with an npc, the event of its closing (heard only so a fight notes it).
PL.EVENTS = {
  MERCHANT_SHOW = { "vendor", true, "MERCHANT_CLOSED" }, TRAINER_SHOW = { "trainer", true, "TRAINER_CLOSED" },
  BANKFRAME_OPENED = { "bank", true, "BANKFRAME_CLOSED" }, AUCTION_HOUSE_SHOW = { "auction", true, "AUCTION_HOUSE_CLOSED" },
  TAXIMAP_OPENED = { "flight", true, "TAXIMAP_CLOSED" }, MAIL_SHOW = { "mailbox", false },
}

-- How a spot of each kind is named when it has no name of its own, and on a tooltip ("Your merchant").
PL.KINDS = {
  vendor = L["Your merchant"], trainer = L["Your trainer"], bank = L["Your banker"], auction = L["Your auctioneer"],
  flight = L["Your flight master"], mailbox = L["Mailbox"],
}

-- The store -------------------------------------------------------------------------------------

-- The account-wide store: VanguardDB.places = { spots = { [id] = spot }, next = the next id }, a spot
-- { k = kind, n = name (nil for a mailbox), z = zone, s = subzone, m = map ID, x, y = 0 to 1, t = when }.
function PL.Store()
  VanguardDB.places = ns.Fill(type(VanguardDB.places) == "table" and VanguardDB.places or {}, { spots = {}, next = 1 })
  return VanguardDB.places
end

-- Whether a saved spot can be used: a table with a known kind, a map, plain coordinates and a time (a damaged file
-- holds anything).
local function sound(spot)
  local placed = type(spot) == "table" and type(spot.m) == "number" and type(spot.x) == "number" and type(spot.y) == "number"
  return placed and PL.KINDS[spot.k] ~= nil and type(spot.t) == "number"
end

-- Whether a spot is the service named: the same kind, the name (any, for a mailbox) and, when given, the zone.
local function matches(spot, kind, name, zone)
  return sound(spot) and spot.k == kind and (name == nil or spot.n == name) and (zone == nil or spot.z == zone)
end

-- The id of the newest spot of a kind for a name (and zone, when given); nil when none is kept.
function PL.Find(kind, name, zone)
  local best, at
  for id, spot in pairs(PL.Store().spots) do
    if matches(spot, kind, name, zone) and (not best or spot.t > best.t) then best, at = spot, id end
  end
  return at
end

-- The newest spot of a kind in a zone (the mailbox you used in this city), or nil.
function PL.InZone(kind, zone)
  return zone and PL.Find(kind, nil, zone) or nil
end

-- The newest spot kept for a name, of any kind (a merchant who also trains), as its id and spot; nil when none is.
function PL.Named(name)
  local best, at
  for id, spot in pairs(PL.Store().spots) do
    if sound(spot) and spot.n == name and (not best or spot.t > best.t) then best, at = spot, id end
  end
  return at, best
end

-- The spots kept on a map (Map layers' places layer), in no set order.
function PL.On(mapID)
  local out = {}
  for _, spot in pairs(PL.Store().spots) do
    if sound(spot) and spot.m == mapID then out[#out + 1] = spot end
  end
  return out
end

-- How many spots are kept, and the newest one's time (0 with none).
function PL.Count()
  local n, newest = 0, 0
  for _, spot in pairs(PL.Store().spots) do
    if sound(spot) then n, newest = n + 1, math.max(newest, spot.t or 0) end
  end
  return n, newest
end

-- Forgets every spot.
function PL.Forget()
  VanguardDB.places = nil
end

-- Forgets the spots seen longest ago, down to PL.KEEP of PL.MAX.
function PL.Prune()
  local spots, ids = PL.Store().spots, {}
  for id, spot in pairs(spots) do ids[#ids + 1] = { id, type(spot) == "table" and tonumber(spot.t) or 0 } end
  table.sort(ids, function(a, b) return a[2] > b[2] end)
  for k = math.floor(PL.MAX * PL.KEEP) + 1, #ids do spots[ids[k][1]] = nil end
end

-- Remembering -----------------------------------------------------------------------------------

-- Where you stand: the map ID and x, y on it (0 to 1); nil inside a dungeon or when the client hides any of them.
function PL.Here()
  local map = ns.PlainNumber(ns.CallIf(C_Map, "GetBestMapForUnit", "player"))
  if not map then return nil end
  local x, y = ns.GetModule("QuestArrow").PlayerSpot(map)
  if x then return map, x, y end
end

-- The zone and subzone you're in (the subzone left out when hidden, empty or the zone's own name).
local function zoneNow()
  local zone, sub = ns.PlainText(ns.Client.Call("GetZoneText")), ns.PlainText(ns.Client.Call("GetSubZoneText"))
  return zone, sub ~= zone and sub or nil
end

-- Keeps a spot: it replaces the one kept for that service (kind, name and zone), else takes the next id; past PL.MAX
-- it prunes.
function PL.Remember(spot)
  local store = PL.Store()
  local id = PL.Find(spot.k, spot.n, spot.z)
  if not id then id, store.next = store.next, store.next + 1 end
  store.spots[id] = spot
  if (PL.Count()) > PL.MAX then PL.Prune() end
  return id
end

-- A window of a kind opened: notes where you stand, with the npc's name when the kind has one (not in a fight, and
-- not when the name, map, position or zone is hidden, since a spot without its zone would replace one elsewhere).
function PL.Record(kind, named)
  if not (PL.scope and PL.scope:Running()) or ns.InCombat() then return end
  local name = named and ns.PlainText(ns.Client.Call("UnitName", "npc")) or nil
  local map, x, y = PL.Here()
  if not map or (named and not name) then return end
  local zone, sub = zoneNow()
  if not zone then return end
  PL.Remember({ k = kind, n = name, z = zone, s = sub, m = map, x = x, y = y, t = ns.PlainNumber(ns.Client.Call("time")) or 0 })
end

-- Showing -----------------------------------------------------------------------------------------

-- A spot's title on the waypoint and in chat: "Thomas Miller (Elwynn Forest, Goldshire)", or the kind's name for a
-- mailbox.
function PL.Title(spot)
  local name, place = spot.n or PL.KINDS[spot.k] or spot.k, ns.PlaceText(spot.z, spot.s)
  return place and string.format("%s (%s)", name, place) or name
end

-- Show: the arrow on spot id (chat says where); chat says why when the spot is gone or the map can't hold a waypoint.
function PL.Show(id)
  local spot = PL.Store().spots[tonumber(id) or id]
  if not sound(spot) then return ns.Chat(L["Vanguard doesn't know where that is any more. It will after your next visit."]) end
  if not ns.GetModule("Waypoints").PointAt(spot.m, spot.x, spot.y, PL.Title(spot)) then
    ns.Chat(ns.Format(L["Can't put a waypoint on {place}."], { place = PL.Title(spot) }))
  end
end

-- " Show" as a chat link to the newest spot of a kind for a name (and zone), or "" when none is kept.
---@param kind string vendor, trainer, bank, auction, flight or mailbox
---@param name string|nil the npc's name (nil for a mailbox)
---@param zone string|nil the zone, when known
---@return string
function PL.Link(kind, name, zone)
  local id = PL.Find(kind, name, zone)
  return id and (" " .. ns.Links.Text("place:" .. id, L["Show"])) or ""
end

ns.Links.Register("place", function(arg) PL.Show(arg) end)

-- The Show button: a small button whose click shows spot b.place; hidden while it has none (PL.SetButton).
---@param parent table
---@return table button
function PL.Button(parent)
  local b = ns.WidenToLabel(ns.Widgets.Button(parent, L["Show"], function(self) PL.Show(self.place) end))
  b:SetHeight(T.CONTROL_H)
  b:Hide()
  return b
end

-- Points a Show button at a spot id, shown only with one.
function PL.SetButton(b, id)
  b.place = id
  b:SetShown(id ~= nil)
end

-- The npc tooltip ---------------------------------------------------------------------------------

-- "last here 3 days ago" for a time.
local function lastHere(t)
  return ns.Format(L["last here {when}"], { when = ns.AuctionPrices.Ago(t) })
end

-- Your Keep stocked items this merchant (by name) sells, with how many you're short: "Bread (2 short)".
function PL.StockHere(name)
  local ER, out = ns.GetModule("Errands"), {}
  for _, id in ipairs(ER.settings and ER.StockIDs() or {}) do
    local short = ER.StockList()[id] - (ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", id)) or 0)
    local sells = short > 0 and ns.GetModule("VendorMemory").Where(id)
    if sells and sells[1].n == name then out[#out + 1] = ns.Format(L["{item} ({count} short)"], { item = ER.ItemName(id), count = short }) end
  end
  return out
end

-- A unit tooltip's lines for an npc you have a spot for: what you use them for and when you were last there, and at
-- a merchant your Keep stocked items they sell. Not for players, not in a fight, nothing with the switch off.
function PL.UnitLines(tt, unit)
  if not (PL.settings and PL.settings.tooltip) or ns.InCombat() or ns.IsTrue(ns.Client.Call("UnitIsPlayer", unit)) then return end
  local name = ns.PlainText(ns.Client.Call("UnitName", unit)) or ""
  local _, spot = PL.Named(name)
  if not spot then return end
  tt:AddLine(string.format("%s · %s", PL.KINDS[spot.k], lastHere(spot.t)), T.RGB("text2"))
  local stock = spot.k == "vendor" and PL.StockHere(name) or {}
  if #stock > 0 then tt:AddLine(ns.Format(L["You buy here: {items}"], { items = table.concat(stock, ", ") }), T.RGB("text2")) end
end

-- The kinds of service window with an npc that a fight held, as a list; one whose window also closed in the fight is
-- left out (the npc read now may be anyone).
local function heldNamed(missed)
  local kinds = {}
  for event, kind in pairs(PL.EVENTS) do
    if missed[event] and kind[2] and not missed[kind[3]] then kinds[#kinds + 1] = kind[1] end
  end
  return kinds
end

-- After a fight the module slept through: the service window opened in it is noted now, where you stand, only while
-- its npc is still there to read (so you are still at it), only when its window did not close in the fight (else the
-- npc read now may be a quest giver), and only when one kind opened: after a merchant and then a trainer the npc read
-- now is the trainer, never the merchant. A mailbox has no npc to show you stayed, so one opened
-- in a fight is not kept: you may have run far from it by the fight's end.
---@param _ table  settings
---@param missed table  what the fight held, by name
function PL.Woke(_, missed)
  local kinds = heldNamed(missed)
  if #kinds == 1 then PL.Record(kinds[1], true) end
end

-- Does nothing: a window's closing is heard only so that a fight notes it for PL.Woke.
local function closed() end

-- Module entry point (Core/Modules.lua): each service window's opening (and closing) through the scope, and the
-- tooltip lines through a gate (they do nothing while the module is stopped).
function PL.Enable(settings, scope)
  PL.settings = settings
  for event, kind in pairs(PL.EVENTS) do
    scope:On(event, function() PL.Record(kind[1], kind[2]) end)
    if kind[3] then scope:On(kind[3], closed) end
  end
  scope:Gate("unit lines", PL.UnitLines, ns.GetModule("Tooltips").AddUnitLines)
end
