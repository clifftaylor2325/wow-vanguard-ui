-- Wanted list: the items you want, kept for this character, and every place Vanguard already looks watching for them.
-- An item goes on the list (and comes off it) by pointing at it and pressing the Want key (Key Bindings, Vanguard:
-- any item with a tooltip, so a chat link, a bag slot, an auction row, a quest reward or a loot roll), by the Want
-- switch in Item rules, or with /vg want <item>. Then:
--   * its tooltip says "On your wanted list";
--   * the loot roll line (Best use's, Modules/BestUse.lua) says it first when it drops;
--   * the dungeon card counts the wanted items that drop where you stand (Modules/DungeonDrops.lua);
--   * a chat line on a numbered channel that links it rings the chat alert, once per sender and item for ten
--     minutes (a click opens a whisper you send yourself);
--   * an item that can be auctioned gets an entry on the Wanted shopping list, with a price alert at the price last
--     seen when there is one (Modules/AuctionAlerts.lua rings it), taken off again with the item.
-- The Wanted card (/vg want, the Town and gear page's button) lists them with where each drops or where to get it,
-- and Remove. Nothing is bought, sent or rolled for you, and nothing hidden is read.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local WA = ns.Module("Wanted", { defaults = { chat = true, alert = true }, live = true })
ns.Wanted = WA

ns.Options.MODULE_INFO.Wanted = { L["Wanted list"],
  L["Items you want: point at one and press the Want key. Tooltips, loot rolls, the dungeon card, trade chat and price alerts watch for them."] }

-- The most items kept, the card's lines before "and N more", the seconds a chat sender's link of an item stays quiet
-- after it rang, and GetItemInfo's bind types that keep an item off the auction house (picked up, quest).
WA.MAX, WA.SHOWN, WA.QUIET, WA.BOUND = 100, 8, 600, { [1] = true, [4] = true }
-- The button the Want key clicks (Bindings.xml names it), and the shopping list the price alerts go on (a list's name
-- is its key in the saved lists, so it stays the same in every language, as Auction helper's "Shopping" does).
WA.KEY, WA.LIST = "Vanguard_WantKey", "Wanted"

_G["BINDING_NAME_CLICK " .. WA.KEY .. ":LeftButton"] = L["Want the item under the mouse"]

-- The list -----------------------------------------------------------------------------------------

-- This character's wanted items: { [itemID] = { t = when it was added } }.
function WA.List()
  if type(VanguardCharDB) ~= "table" then return {} end
  VanguardCharDB.wanted = type(VanguardCharDB.wanted) == "table" and VanguardCharDB.wanted or {}
  return VanguardCharDB.wanted
end

-- Whether an item (its ID) is on the list; false for no ID, or while the module is off.
function WA.Has(id)
  return id ~= nil and WA.Running() and WA.List()[id] ~= nil
end

-- Whether the module runs now.
function WA.Running()
  return WA.scope ~= nil and WA.scope:Running()
end

-- How many items are on the list.
function WA.Count()
  local n = 0
  for _ in pairs(WA.List()) do n = n + 1 end
  return n
end

-- The items, newest first, as IDs.
function WA.Ids()
  local list, out = WA.List(), {}
  for id in pairs(list) do out[#out + 1] = id end
  table.sort(out, function(a, b) return (list[a].t or 0) > (list[b].t or 0) end)
  return out
end

-- The item ID in a link or a bare number, or nil.
function WA.IdOf(text)
  if type(text) ~= "string" then return nil end
  return tonumber(text:match("item:(%d+)") or text:match("^%s*(%d+)%s*$"))
end

-- Puts an item on the list or takes it off, with its price alert, and says so in chat.
function WA.Set(id, on)
  if on and not WA.List()[id] and WA.Count() >= WA.MAX then
    return ns.Chat(ns.Format(L["The wanted list holds at most {count} items."], { count = WA.MAX }))
  end
  WA.List()[id] = on and { t = ns.PlainNumber(ns.Client.Call("time")) or 0 } or nil
  local alert = WA.Alert(id, on)
  local said = on and L["Wanted: {item}."] or L["No longer wanted: {item}."]
  ns.Chat(ns.Format(said, { item = ns.ItemName(id) }) .. (alert and (" " .. alert) or ""))
  WA.Changed()
end

-- Puts an item on the list, or takes it off when it is there.
function WA.Toggle(id)
  WA.Set(id, not WA.List()[id])
end

-- The price alert -----------------------------------------------------------------------------------

-- Whether the client knows an item can be auctioned: it doesn't bind when picked up and is no quest item. An item the
-- client hasn't loaded yet counts as not, so a dungeon drop added by its ID gets no alert it could never ring.
local function auctionable(id)
  local bind = ns.PlainNumber((select(14, ns.CallIf(C_Item, "GetItemInfo", id))))
  return bind ~= nil and not WA.BOUND[bind]
end

-- The price an alert rings at: the cheapest last seen at the house; nil when it was never priced here.
local function alertPrice(id)
  local seen = tonumber((ns.AuctionPrices.Seen(id)))
  return seen and math.floor(seen)
end

-- The Wanted shopping list, made when there is room for one more list; nil when there is none.
local function shoppingList()
  local AH, store = ns.GetModule("AuctionHelper"), ns.AuctionPrices.Store()
  if store.lists[WA.LIST] then return store.lists[WA.LIST] end
  local n = 0
  for _ in pairs(store.lists) do n = n + 1 end
  if n >= AH.MAX_LISTS then return nil end
  store.lists[WA.LIST] = {}
  return store.lists[WA.LIST]
end

-- This character's key on a shared alert (the shopping lists are the account's, the wanted list is the character's).
local function me()
  return ns.SettingsGuard.CharKey() or "?"
end

-- The entry the wanted list made for an item on the Wanted shopping list, or nil.
local function entryOf(list, id)
  for _, e in ipairs(list) do
    if type(e) == "table" and e.wanted and e.term == id then return e end
  end
end

-- What chat says of an item's alert: at its price, or waiting for one.
local function alertWords(price)
  if not price then return L["It is on the Wanted shopping list; set its alert price in Filters."] end
  return ns.Format(L["Price alert at {money} or less (Wanted shopping list)."], { money = ns.AuctionPrices.Money(price) })
end

-- Adds the item's entry to the Wanted shopping list: an alert at its price when one is known. An entry another of your
-- characters made is shared, this character added to those who want it, not copied. Says what was made.
local function addAlert(id)
  local list = shoppingList()
  local entry = list and entryOf(list, id)
  if entry and type(entry.wantedBy) == "table" then entry.wantedBy[me()] = true end
  if entry then return alertWords(entry.alert and tonumber(entry.maxPrice)) end
  if not list or #list >= ns.GetModule("AuctionHelper").MAX_ENTRIES then return nil end
  local price = alertPrice(id)
  list[#list + 1] = { term = id, alert = price ~= nil, maxPrice = price, wanted = true, wantedBy = { [me()] = true } }
  return alertWords(price)
end

-- Takes this character off an entry's wanters; true when no character wants it any more. An entry from before
-- wantedBy counts as anyone's and never goes by itself (another character may still want it): it stays until taken
-- off the list by hand.
local function released(entry)
  if type(entry.wantedBy) ~= "table" then return false end
  entry.wantedBy[me()] = nil
  return next(entry.wantedBy) == nil
end

-- Takes the entries the list made for an item off the Wanted shopping list once no character wants it, and the list
-- once it is empty.
local function dropAlert(id)
  local store = ns.AuctionPrices.Store()
  local list = store.lists[WA.LIST] or {}
  for i = #list, 1, -1 do
    local e = list[i]
    if type(e) == "table" and e.wanted and e.term == id and released(e) then table.remove(list, i) end
  end
  if #list == 0 then store.lists[WA.LIST] = nil end
end

-- The item's price alert follows it on and off the list (with the switch on, for an item the client knows can be
-- auctioned). Returns what was made, for chat.
function WA.Alert(id, on)
  if not on then return dropAlert(id) end
  if not ns.Settings("Wanted", WA.defaults).alert or not auctionable(id) then return nil end
  return addAlert(id)
end

-- Forgets the whole list, with the price alerts it made (What Vanguard remembers).
function WA.Forget()
  for _, id in ipairs(WA.Ids()) do dropAlert(id) end
  if type(VanguardCharDB) == "table" then VanguardCharDB.wanted = nil end
  WA.Changed()
end

-- The tooltip and the key ------------------------------------------------------------------------------

-- The item tooltip's line (Tooltips' AddItemLines): "On your wanted list" for an item on it.
function WA.AddLine(tt, link)
  if not WA.Has(WA.IdOf(link)) then return end
  tt:AddLine(L["On your wanted list"], T.RGB("good"))
  ns.Witness("33.1281")
end

-- The item in the game's tooltip while it shows, as its ID; nil for none, or a hidden one.
function WA.Pointed()
  local tip = _G.GameTooltip
  if not (tip and ns.IsTrue(tip:IsShown()) and tip.GetItem) then return nil end
  local _, link = tip:GetItem()
  return WA.IdOf(ns.PlainText(link))
end

-- The Want key: the item under the mouse goes on the list, or off it; how to use it when there is none.
function WA.KeyPress()
  if not WA.Running() then return ns.Chat(L["The wanted list is off (/vg > Modules)."]) end
  local id = WA.Pointed()
  if not id then return ns.Chat(L["Point at an item first, so its tooltip shows, then press the Want key."]) end
  WA.Toggle(id)
  ns.Witness("33.1280")
end

-- The button the key clicks; made once, at load, so the key works from the first frame.
do
  local key = CreateFrame("Button", WA.KEY, UIParent)
  key:SetScript("OnClick", ns.Guard("key want", function() WA.KeyPress() end))
end

-- /vg want [item]: an item (a link or its ID) on the list or off it; with none, the card.
function WA.Command(rest)
  if not WA.Running() then return ns.Chat(L["The wanted list is off (/vg > Modules)."]) end
  local id = WA.IdOf(rest)
  if id then return WA.Toggle(id) end
  WA.Show()
end

-- Chat ---------------------------------------------------------------------------------------------

-- When each sender's link of each item last rang ("sender\1id" -> GetTime()).
WA.rang = {}

-- Whether a sender's link of an item rang within WA.QUIET seconds; it counts as ringing now either way.
local function rangLately(sender, id)
  local key, now = sender .. "\1" .. id, GetTime()
  local last = WA.rang[key]
  WA.rang[key] = now
  return last ~= nil and now - last < WA.QUIET
end

-- The first wanted item a line links, as its ID, or nil.
local function wantedIn(text)
  for id in text:gmatch("|Hitem:(%d+)") do
    if WA.List()[tonumber(id)] then return tonumber(id) end
  end
end

-- Rings the chat alert for a wanted item a sender linked; a click opens a whisper to them.
local function ring(id, text, sender)
  local title = ns.Format(L["Wanted item in chat: {item}"], { item = ns.ItemName(id) })
  local line = ns.Format(L["{name}: {line}"], { name = sender:match("^[^%-]+"), line = text })
  ns.GetModule("ChatWatch").Notify(title, line, nil, function() ns.GetModule("ChatWatch").Whisper(sender) end, "wanted\1" .. id, "run:want")
  ns.Witness("33.1282")
end

-- A line on a numbered channel (trade chat): one that links a wanted item rings, unless it is yours, hidden by the
-- game, or rang lately from that sender.
function WA.OnChat(_, text, sender)
  if not WA.settings.chat or ns.Restricted("Chat") or ns.IsSecret(text) or ns.IsSecret(sender) then return end
  if type(text) ~= "string" or type(sender) ~= "string" or ns.Home.IsMe(sender) then return end
  local id = wantedIn(text)
  if id and not rangLately(sender, id) then ring(id, text, sender) end
end

-- The card ---------------------------------------------------------------------------------------------

-- Where an item comes from, for its line on the card: the dungeon it drops in, else the first place Where to get it
-- knows, else that nothing is known.
function WA.Where(id)
  local drop = ns.DungeonDrops.Source(id)
  if drop then return drop end
  local rung = ns.WhereToGet.Ladder(id, 1)[1]
  return rung and rung.text or L["Nowhere Vanguard knows of yet."]
end

-- The card's lines: an item each (newest first, at most WA.SHOWN) with where it comes from and Remove, then how many
-- more; with none, how to add one.
function WA.Lines()
  local ids, out = WA.Ids(), {}
  for i = 1, math.min(#ids, WA.SHOWN) do
    out[i] = { text = ns.ItemName(ids[i]), detail = WA.Where(ids[i]), link = "want:remove:" .. ids[i], label = L["Remove"] }
  end
  if #ids > WA.SHOWN then out[#out + 1] = { text = ns.Format(L["and {count} more"], { count = #ids - WA.SHOWN }) } end
  if #ids == 0 then out[1] = { text = L["Nothing yet. Point at an item and press the Want key (Key Bindings, Vanguard), or use Item rules."] } end
  return out
end

-- Paints the card.
function WA.Paint()
  ns.LineCard.Paint(WA.card, ns.Format(L["Wanted · {count}"], { count = WA.Count() }), WA.Lines())
end

-- Shows the card in the middle of the screen, painted.
function WA.Show()
  WA.Paint()
  WA.card:ClearAllPoints()
  WA.card:SetPoint("CENTER", UIParent, "CENTER", 0, 80)
  WA.card:Show()
  ns.Witness("33.1283", WA.card:IsShown())
end

-- The list changed: the card repaints while it shows, and Item rules' window with it.
function WA.Changed()
  if WA.card and WA.card:IsShown() then ns.Soon("wanted card", WA.Paint) end
  local IR = ns.ItemRules.frame
  if IR and IR:IsShown() then ns.ItemRules.Paint() end
end

-- The card's links: "want:remove:<id>" takes an item off the list; "want:" shows the card.
function WA.Link(arg)
  local id = tonumber((arg or ""):match("^remove:(%d+)$"))
  if id then return WA.Set(id, false) end
  WA.Show()
end
ns.Links.Register("want", WA.Link)

-- Options -----------------------------------------------------------------------------------------------

-- The list's rows on the Town and gear page: the module's switch, the chat watch, the price alerts and the card.
function WA.Rows()
  local O = ns.Options
  return {
    { "header", L["Wanted list"] }, O.ModuleRow("Wanted"),
    O.Check(L["Ring when trade chat links a wanted item"], O.Setting("Wanted", "chat")),
    O.Check(L["Price alert for a wanted item"], O.Setting("Wanted", "alert")),
    { "button", L["Show the wanted list"], function() WA.Command("") end, WA.Running, why = O.NeedsModule("Wanted") },
  }
end

-- Module entry point (Core/Modules.lua): the card (made once a session), the tooltip line (a gate), chat, and the
-- drops Vanguard sees in a dungeon (Modules/DungeonDrops.lua), through the scope.
function WA.Enable(settings, scope)
  WA.settings, WA.scope = settings, scope
  WA.card = scope:Frame(WA.card or ns.LineCard.Build("Vanguard_WantedCard"))
  scope:Gate("item lines", WA.AddLine, ns.GetModule("Tooltips").AddItemLines)
  scope:On("CHAT_MSG_CHANNEL", WA.OnChat)
  scope:On("LOOT_OPENED", ns.DungeonDrops.OnLoot)
  scope:On("START_LOOT_ROLL", ns.DungeonDrops.OnRoll)
end
