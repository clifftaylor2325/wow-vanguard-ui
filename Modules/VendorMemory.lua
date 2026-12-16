-- Vendor memory: what each merchant you visit sells, remembered for the whole
-- account, so item tooltips can say "Sold by Thomas Miller (Elwynn Forest,
-- Goldshire)" (with " · limited stock" when the merchant carries only a few),
-- and the Keep stocked list (/vg stock) can say where to buy. Up to three
-- merchants per item, the one seen last first; /vg vendors says how many are
-- remembered (clear forgets them). Nothing is read in combat, and a name or
-- zone the client hides is skipped.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

-- It sleeps in a fight (Core/ModuleScope.lua, "Asleep in a fight"): VM.Woke catches up when the fight ends.
local VM = ns.Module("VendorMemory", { defaults = { tooltip = true, remember = true }, live = true, fight = "asleep" })

-- Merchants kept per item; items kept, and the share of them a prune keeps (2000 -> 1800).
VM.PER_ITEM, VM.MAX_ITEMS, VM.KEEP = 3, 2000, 0.9

-- The account-wide store: VanguardDB.vendors = { items = { [itemID] = { entry, ... } }, count = items }, an entry
-- { n = merchant, z = zone, s = subzone, t = when seen, l = limited stock, p = the price of one (limited stock only,
-- older entries have none), si = when last seen in stock (limited stock only) }.
function VM.Store()
  VanguardDB.vendors = ns.Fill(type(VanguardDB.vendors) == "table" and VanguardDB.vendors or {}, { items = {}, count = 0 })
  return VanguardDB.vendors
end

-- Reading the merchant -----------------------------------------------------------------------

-- The merchant you're talking to, or nil when the client hides the name.
local function merchantName()
  return ns.PlainText(ns.Client.Call("UnitName", "npc"))
end

-- Where you are: the zone and the subzone (nil when hidden, empty, or the zone's own name).
local function zoneNow()
  local zone, sub = ns.PlainText(ns.Client.Call("GetZoneText")), ns.PlainText(ns.Client.Call("GetSubZoneText"))
  return zone, sub ~= zone and sub or nil
end

-- The price of one of an item in copper, from a merchant's price for a purchase of `stack`; nil for a price in more than
-- gold (honor, badges, other items: an extended cost) or none the client gives.
local function unitPrice(price, stack, extended)
  price = ns.PlainNumber(price)
  if extended or not price or price <= 0 then return nil end
  return price / math.max(ns.PlainNumber(stack) or 1, 1)
end

-- Merchant item i's count left (-1 is unlimited; nil when hidden) and the price of one: the modern table, else the
-- old call (as Errands reads them).
local function stockAndPrice(i)
  local api = C_MerchantFrame and C_MerchantFrame.GetItemInfo
  local info = type(api) == "function" and api(i) or nil
  if type(info) == "table" then return ns.PlainNumber(info.numAvailable), unitPrice(info.price, info.stackCount, ns.IsTrue(info.hasExtendedCost)) end
  local _, _, price, stack, left, _, _, extended = ns.Client.Call("GetMerchantItemInfo", i)
  return ns.PlainNumber(left), unitPrice(price, stack, ns.IsTrue(extended))
end

-- What is remembered of merchant item i's stock: for a limited-stock item (a count left), l, the price of one (p) and,
-- while some is left, now as the time last seen in stock (si). An unlimited item gets none of them.
local function stockFields(entry, i, now)
  local left, price = stockAndPrice(i)
  if left == nil or left < 0 then return entry end
  entry.l, entry.p = true, price
  if left > 0 then entry.si = now end
  return entry
end

-- Merchant item i's item ID (the client's call, else the ID in its link), or nil.
local function itemAt(i)
  local id = ns.PlainNumber(ns.Client.Call("GetMerchantItemID", i))
  if id then return id end
  local link = ns.PlainText(ns.Client.Call("GetMerchantItemLink", i))
  return link and tonumber(link:match("item:(%d+)"))
end

-- Remembering --------------------------------------------------------------------------------

-- Takes that merchant's older entry (same name and zone) off the list; a limited item seen sold out now keeps the time
-- it was last seen in stock.
local function dropOld(list, entry)
  for i, e in ipairs(list) do
    if e.n == entry.n and e.z == entry.z then
      if entry.l then entry.si = entry.si or e.si end
      return table.remove(list, i)
    end
  end
end

-- Notes that entry's merchant sells itemID: it goes first (replacing that merchant's older
-- entry, same name and zone), and past VM.PER_ITEM the oldest goes. A new item past VM.MAX_ITEMS prunes.
function VM.Remember(itemID, entry)
  local store = VM.Store()
  local list = store.items[itemID]
  if not list then list = {} store.items[itemID] = list store.count = store.count + 1 end
  dropOld(list, entry)
  table.insert(list, 1, entry)
  list[VM.PER_ITEM + 1] = nil
  if store.count > VM.MAX_ITEMS then VM.Prune() end
end

-- Whether the module runs now (stopped, nothing new is remembered, though what was is kept).
function VM.Active()
  return VM.scope ~= nil and VM.scope:Running()
end

-- The open merchant's wares, remembered (not in combat, and only when the merchant's name can be read).
function VM.Record()
  if not VM.Active() or not VM.settings.remember or ns.InCombat() then return end
  local name, now = merchantName(), ns.PlainNumber(ns.Client.Call("time")) or 0
  if not name then return end
  local zone, sub = zoneNow()
  for i = 1, ns.PlainNumber(ns.Client.Call("GetMerchantNumItems")) or 0 do
    local id = itemAt(i)
    if id then VM.Remember(id, stockFields({ n = name, z = zone, s = sub, t = now }, i, now)) end
  end
end

-- Forgets the items seen longest ago, down to VM.KEEP of VM.MAX_ITEMS.
function VM.Prune()
  local store, ids = VM.Store(), {}
  for id, list in pairs(store.items) do ids[#ids + 1] = { id, list[1] and list[1].t or 0 } end
  table.sort(ids, function(a, b) return a[2] > b[2] end)
  local keep = math.floor(VM.MAX_ITEMS * VM.KEEP)
  for k = keep + 1, #ids do store.items[ids[k][1]] = nil end
  store.count = math.min(#ids, keep)
end

-- Showing ------------------------------------------------------------------------------------

-- The merchants seen selling itemID, the last seen first; nil for none.
function VM.Where(itemID)
  local list = itemID and VM.Store().items[itemID]
  if type(list) == "table" and list[1] then return list end
end

-- "Thomas Miller (Elwynn Forest, Goldshire)": a merchant and as much of where as is known.
function VM.Text(entry)
  local place = ns.PlaceText(entry.z, entry.s)
  if not place then return entry.n end
  return string.format("%s (%s)", entry.n, place)
end

-- An item tooltip's lines: "Sold by ..." per merchant, " · limited stock" in the warning colour.
function VM.Lines(tt, link)
  if not VM.settings.tooltip then return end
  for _, entry in ipairs(VM.Where(tonumber(link:match("item:(%d+)"))) or {}) do
    local stock = entry.l and T.Paint(" · " .. L["limited stock"], "warn") or ""
    tt:AddLine(ns.Format(L["Sold by {merchant}"], { merchant = VM.Text(entry) }) .. stock, T.RGB("text2"))
  end
end

-- How many merchants are remembered (by name and zone).
local function merchantCount(store)
  local seen, n = {}, 0
  for _, list in pairs(store.items) do
    for _, e in ipairs(list) do
      local key = e.n .. "\1" .. (e.z or "")
      if not seen[key] then seen[key], n = true, n + 1 end
    end
  end
  return n
end

-- How many merchants are remembered, how many items they sell, and when the newest was seen (0 with none): What
-- Vanguard remembers' line (Core/OptionsRemembers.lua).
function VM.Count()
  local store, newest = VM.Store(), 0
  for _, list in pairs(store.items) do newest = math.max(newest, list[1] and tonumber(list[1].t) or 0) end
  return merchantCount(store), store.count, newest
end

-- /vg vendors [clear]: how many merchants are remembered, or forget them all (clear in any case).
function VM.Command(rest)
  if (rest or ""):lower() == "clear" then VanguardDB.vendors = nil return ns.Chat(L["Forgot every merchant."]) end
  local store = VM.Store()
  ns.Chat(ns.Format(L["{merchants} merchant(s) remembered, selling {items} item(s). /vg vendors clear forgets them."], { merchants = merchantCount(store), items = store.count }))
end

-- A merchant opened or its list changed: remember it once the burst of events is over.
local function onMerchant()
  VM.scope:Soon("vendormemory", VM.Record)
end

-- After a fight the module slept through: a merchant opened, or whose list changed, in the fight is remembered now
-- (VM.Record reads nothing once the window has closed).
---@param _ table  settings
---@param missed table  what the fight held, by name
function VM.Woke(_, missed)
  if missed.MERCHANT_SHOW or missed.MERCHANT_UPDATE then onMerchant() end
end

-- Module entry point (Core/Modules.lua). The merchant events go through the scope; the tooltip lines through a
-- gate, since the item tooltip's list of other modules' lines can't give one back (it does nothing while stopped).
function VM.Enable(settings, scope)
  VM.settings = settings
  VM.Store()
  scope:On("MERCHANT_SHOW", onMerchant)
  scope:On("MERCHANT_UPDATE", onMerchant)
  scope:Gate("item lines", VM.Lines, ns.GetModule("Tooltips").AddItemLines)
end
