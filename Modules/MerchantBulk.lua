-- Bulk selling and buying at a merchant, part of the Merchant module (Modules/Merchant.lua):
--   * a sell list (/vg junk, each character's own): items you never want, sold with your grays when you open a merchant
--     (off until switched on), after a question that lists them and what they fetch;
--   * sell all of one item (/vg sell <item>): every stack of it in your bags, the same question;
--   * Stack and Max buttons on the game's quantity window for a merchant's item, with a line saying
--     what Max costs, and a question before buying more than a stack.
-- Items in an equipment set are never sold from here, and nothing is sold or bought in combat or
-- once the merchant has closed (using an item with no merchant open would use it). Buying and
-- selling only start from a click, a command or an answered question; the Buyback tab undoes a sale (it holds the last 12 stacks).

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme
local W = ns.Widgets
local MC = ns.GetModule("Merchant")

MC.BUY_EVERY, MC.LIST_SHOWN = 0.2, 5
-- A pack at this price (15000 silver: MERCHANT_HIGH_PRICE_COST in the game's merchant window) that the merchant marks
-- non-refundable is asked about first by the game's own quantity window.
MC.HIGH_PRICE = 1500000
-- The merchant's Buyback tab holds the last 12 stacks sold (BUYBACK_ITEMS_PER_PAGE in both clients); it is the
-- merchant window's second tab (MerchantFrame.selectedTab).
MC.BUYBACK_SLOTS, MC.BUYBACK_TAB = 12, 2
-- The drawer under the quantity window (Stack, Max and the cost line): at least this wide, two 60-wide buttons
-- and three gaps.
MC.DRAWER_W = 2 * 60 + 3 * T.SPACE.gap
local vgSplit = ns.FrameState("vgSplitBulk")

-- Helpers ------------------------------------------------------------------------------------

-- Money as text, the info strip's way.
local function money(copper)
  return ns.GetModule("InfoStrip").Money(copper)
end

-- Calls a client function by name; nil when this client doesn't have it.
local ask = ns.Client.Call

-- Runs fn after a short wait (at once on a client without timers), through the module's scope: never once it
-- stopped, and after the fight when it comes due in one (Merchant sleeps in fights).
local function later(seconds, fn)
  if ns.HasTimer() then return MC.scope:After("merchant bulk", seconds, fn) end
  fn()
end

-- The item ID in an item link or "item:123" or a bare number at the start, or nil.
function MC.ItemID(text)
  if type(text) ~= "string" then return nil end
  return tonumber(text:match("item:(%d+)") or text:match("^%s*(%d+)"))
end

-- An item's name, when the client has it cached ("item 123" until then).
local itemName = ns.ItemName

-- True while you can sell or buy: a merchant is open and you are not in a fight (also used by Merchant.lua's junk sale).
local function trading()
  return MC.open == true and not ns.InCombat()
end
MC.Trading = trading

-- What one of an item fetches at a vendor (0 when the client doesn't know).
local function sellPrice(id)
  local info = C_Item and C_Item.GetItemInfo
  return ns.PlainNumber(type(info) == "function" and select(11, info(id))) or 0
end

-- Selling ------------------------------------------------------------------------------------

-- The item IDs in your equipment sets, which are never sold from the list.
local function setItems()
  local api, out = _G.C_EquipmentSet, {}
  if type(api) ~= "table" or type(api.GetEquipmentSetIDs) ~= "function" or type(api.GetItemIDs) ~= "function" then return out end
  for _, set in ipairs(api.GetEquipmentSetIDs() or {}) do
    for _, id in pairs(api.GetItemIDs(set) or {}) do out[id] = true end
  end
  return out
end

MC.SetItems = setItems

-- Whether a purchase cost is there: a hidden one counts as there, a plain 0 or none as not.
local function costs(value)
  return ns.IsSecret(value) or (ns.PlainNumber(value) or 0) ~= 0
end

-- Whether the bag slot holds a purchase the merchant would still refund, by the game's own test before it asks
-- CONFIRM_REFUND_TOKEN_ITEM (ContainerFrame_GetExtendedPriceString, Blizzard_UIPanels_Game/Mainline/ContainerFrame.lua
-- in both clients): a refund time and a money, item or currency cost. A bare use skips that question, so it is never sold here.
local function refundablePurchase(bag, slot)
  local raw = ns.CallIf(C_Container, "GetContainerItemPurchaseInfo", bag, slot, false)
  if ns.IsSecret(raw) then return true end
  local info = ns.PlainTable(raw)
  local window = info ~= nil and (ns.IsSecret(info.refundSeconds) or info.refundSeconds ~= nil)
  return window and (costs(info.money) or costs(info.itemCount) or costs(info.currencyCount))
end

-- The bag slot's item ID and stack size when the client says them plainly (not locked, not a refundable purchase), else nil.
local function slotItem(bag, slot)
  local info = C_Container.GetContainerItemInfo(bag, slot)
  if type(info) ~= "table" or ns.IsSecret(info.isLocked) or info.isLocked or refundablePurchase(bag, slot) then return nil end
  local id, count = ns.PlainNumber(info.itemID), ns.PlainNumber(info.stackCount)
  if id then return id, count or 1 end
end
-- The same read for the bag's Sell card (Modules/BagTown.lua), which sells through MC.OfferSale.
MC.SlotItem = slotItem

-- Every bag slot whose item keep(id) accepts, as { bag, slot, id, count }.
local function scan(keep)
  local out = {}
  for bag = 0, MC.LAST_BAG do
    for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do
      local id, count = slotItem(bag, slot)
      if id and keep(id) then out[#out + 1] = { bag = bag, slot = slot, id = id, count = count } end
    end
  end
  return out
end

-- The slots holding items on your sell list, or of the one item given, without the equipment sets' items.
function MC.Listed(only)
  local worn, list = setItems(), MC.SellList()
  return scan(function(id) return not worn[id] and (only and id == only or (not only and list[id] == true)) end)
end

-- A link's random suffix ("of the Bear": the item string's seventh field, after the item, its enchant and
-- four gems), 0 for none or anything but a link.
function MC.LinkSuffix(link)
  local suffix = type(link) == "string" and link:match("item:%-?%d+:[^:]*:[^:]*:[^:]*:[^:]*:[^:]*:(%-?%d+)")
  return tonumber(suffix) or 0
end

-- The bag slot's item link when the client says it plainly, else nil (a secret or missing link).
local function slotLink(bag, slot)
  local info = C_Container.GetContainerItemInfo(bag, slot)
  local link = type(info) == "table" and not ns.IsSecret(info.hyperlink) and info.hyperlink
  return type(link) == "string" and link or nil
end

-- The slots holding item id; for a random-suffix link only that variant's, each row keeping the suffix
-- it was built from, so one "of the Bear" cloak sold never takes the "of the Owl" one with it.
local function variantRows(id, suffix)
  local rows, out = MC.Listed(id), {}
  if suffix == 0 then return rows end
  for _, r in ipairs(rows) do
    if MC.LinkSuffix(slotLink(r.bag, r.slot)) == suffix then r.suffix, out[#out + 1] = suffix, r end
  end
  return out
end

-- What the slots fetch in all, in copper.
function MC.Worth(rows)
  local total = 0
  for _, r in ipairs(rows) do total = total + sellPrice(r.id) * r.count end
  return total
end

-- Whether the merchant window shows its Buyback tab, where the game's own bag click sells nothing
-- (ContainerFrameItemButtonMixin's merchant branch in Blizzard_UIPanels_Game/Mainline/ContainerFrame.lua).
-- The window's tab stays on Buyback after it closes (only MerchantFrame_OnShow resets it), so a hidden window shows none.
local function buybackShown()
  local frame = _G.MerchantFrame
  return type(frame) == "table" and frame.selectedTab == MC.BUYBACK_TAB and frame:IsShown() == true
end

-- True while a bag item used now sells: trading (a merchant open, no fight) on the merchant tab, not Buyback, with
-- no spell waiting for its target, which the item would take (also used by Merchant.lua's junk sale, before every try).
function MC.Selling()
  return trading() and not buybackShown() and not ns.SpellWaitsForTarget()
end

-- Sells the slots find() gives, and again shortly after for what is left (the server limits how fast
-- items sell), while the merchant stays open on its merchant tab.
function MC.SellRows(find, tries)
  if not MC.Selling() then return end
  local rows = find()
  for _, r in ipairs(rows) do C_Container.UseContainerItem(r.bag, r.slot) end
  if #rows > 0 and tries > 1 then later(MC.RETRY_AFTER, function() MC.SellRows(find, tries - 1) end) end
end

-- One "N × Name" line per item in the slots, in bag order.
local function itemLines(rows)
  local count, order = {}, {}
  for _, r in ipairs(rows) do
    if not count[r.id] then count[r.id], order[#order + 1] = 0, r.id end
    count[r.id] = count[r.id] + r.count
  end
  for i, id in ipairs(order) do order[i] = string.format("%d × %s", count[id], itemName(id)) end
  return order
end

-- The first few lines, then "and N more".
local function shortList(lines)
  local shown = {}
  for i = 1, math.min(#lines, MC.LIST_SHOWN) do shown[i] = lines[i] end
  if #lines > #shown then shown[#shown + 1] = ns.Format(L["and {count} more"], { count = #lines - #shown }) end
  return shown
end

-- "Sell for 1g 2s?" and up to five of the items by name, one to a line.
function MC.SellQuestion(rows)
  local question = ns.Format(L["Sell for {money}?"], { money = money(MC.Worth(rows)) })
  local text = question .. "\n" .. table.concat(shortList(itemLines(rows)), "\n")
  if #rows <= MC.BUYBACK_SLOTS then return text end
  return text .. "\n" .. ns.Format(L["Only the last {count} stacks can be bought back."], { count = MC.BUYBACK_SLOTS })
end

-- Whether a slot holds what its row was built from: the same item and count, and for a row of one
-- random-suffix variant that suffix (a link that cannot be read counts as changed).
local function holdsRow(r)
  local id, count = slotItem(r.bag, r.slot)
  if not (id == r.id and count == r.count) then return false end
  return r.suffix == nil or (slotLink(r.bag, r.slot) ~= nil and MC.LinkSuffix(slotLink(r.bag, r.slot)) == r.suffix)
end

-- A finder of the shown rows that still hold what was shown: a stack picked up or unlocked since the
-- question opened is never sold, nor is a slot that now holds another item or another variant of it.
local function stillShown(rows)
  return function()
    local out = {}
    for _, r in ipairs(rows) do
      if holdsRow(r) then out[#out + 1] = r end
    end
    return out
  end
end

-- The chat line after a sale: the Buyback tab only holds the last 12 stacks, so a bigger sale says so.
local function soldLine(rows)
  local values = { count = #rows, money = money(MC.Worth(rows)), slots = MC.BUYBACK_SLOTS }
  if #rows <= MC.BUYBACK_SLOTS then
    return ns.Format(L["Selling {count} stack(s) for {money}. The merchant's Buyback tab gets them back."], values)
  end
  return ns.Format(L["Selling {count} stack(s) for {money}. The merchant's Buyback tab gets the last {slots} back."], values)
end

-- The chat line when the sale's Yes finds nothing can sell: the merchant is gone, a spell waits for its target, or
-- the Buyback tab is showing.
local function notSold()
  if not trading() then return ns.Chat(L["Nothing sold: the merchant is closed."]) end
  local spell = L["Finish or cancel the spell waiting for a target first: it would land on your bag items."]
  ns.Chat(ns.SpellWaitsForTarget() and spell or L["Nothing sold: the merchant shows its Buyback tab."])
end

-- Sells the shown rows that still hold what was shown and says so for those only; with none left it sells
-- nothing and says that, since the stacks were sold by hand, moved or used while the question was open.
local function sellShown(rows)
  local left = stillShown(rows)()
  if #left == 0 then return ns.Chat(L["Nothing sold: those items are no longer in your bags."]) end
  MC.SellRows(stillShown(rows), MC.RETRIES)
  ns.Chat(soldLine(left))
end

-- Asks (a "danger" question, so Enter alone never answers it), then sells the rows that were shown and
-- no others; says what the Buyback tab can undo (the last 12 stacks).
function MC.OfferSale(find)
  local rows = find()
  if #rows == 0 then return false end
  ns.Irreversible({ question = MC.SellQuestion(rows), yes = L["Sell"], still = MC.Selling, gone = notSold,
    act = function() sellShown(rows) end })
  return true
end

-- The merchant opened: offer your sell list's items (if switched on, out of combat).
function MC.OfferList()
  if not (MC.settings.listSell and next(MC.SellList())) or ns.InCombat() then return end
  MC.OfferSale(MC.Listed)
end

-- The sell list --------------------------------------------------------------------------------

-- The sell list, { [itemID] = true }: this character's own (VanguardCharDB), never the shared profile's,
-- so an alt on the same profile is never offered a sale of what another character listed.
function MC.SellList()
  VanguardCharDB.sellList = type(VanguardCharDB.sellList) == "table" and VanguardCharDB.sellList or {}
  return VanguardCharDB.sellList
end

-- 0.9.2 kept the list in the profile (junkList). The first character to log in on it since takes the
-- profile's items into its own list, beside any it has already (so no list is lost), and the profile
-- drops it, so the others start empty and a profile export carries none.
function MC.MoveSellList(settings)
  local old = settings.junkList
  settings.junkList = nil
  if type(old) ~= "table" then return end
  local list = MC.SellList()
  for id, on in pairs(old) do
    if on == true then list[id] = true end
  end
end

-- Prints the sell list.
local function listJunk()
  local ids = {}
  for id in pairs(MC.SellList()) do ids[#ids + 1] = id end
  if #ids == 0 then return ns.Chat(L["Your sell list is empty. /vg junk <shift-click an item> adds one."]) end
  table.sort(ids)
  for _, id in ipairs(ids) do ns.Chat(ns.Format(L["Sell list: {item}"], { item = itemName(id) })) end
end

-- Puts an item on the sell list, or takes it off.
local function setJunk(id, on)
  MC.SellList()[id] = on or nil
  local said = ns.Format(on and L["{item} is on your sell list."] or L["{item} is off your sell list."], { item = itemName(id) })
  if on and not MC.settings.listSell then said = said .. " " .. L["Switch it on under Town and gear, Merchants."] end
  ns.Chat(said)
end

-- /vg junk [<item> | remove <item> | clear]: show, add to, take from or empty the sell list (clear and remove in any case).
function MC.JunkCommand(rest)
  rest = (rest or ""):match("^%s*(.-)%s*$")
  if rest == "" then return listJunk() end
  if rest:lower() == "clear" then VanguardCharDB.sellList = {} return ns.Chat(L["Your sell list is empty."]) end
  local word, item = rest:match("^(%S+)%s+(.+)")
  local removing = word and word:lower() == "remove" and item or nil
  local id = MC.ItemID(removing or rest)
  if not id then return ns.Chat(L["Usage: /vg junk <shift-click an item>, /vg junk remove <item>, /vg junk clear"]) end
  setJunk(id, not removing)
end

-- /vg sell <item>: sell every stack of an item in your bags (at a merchant), after a question.
function MC.SellCommand(rest)
  local id, suffix = MC.ItemID(rest), MC.LinkSuffix(rest)
  if not id then return ns.Chat(L["Usage: /vg sell <shift-click an item>  (at a merchant)"]) end
  if not trading() then return ns.Chat(L["Open a merchant first."]) end
  if not MC.OfferSale(function() return variantRows(id, suffix) end) then ns.Chat(ns.Format(L["You have no {item} to sell."], { item = itemName(id) })) end
end

-- Buying ---------------------------------------------------------------------------------------

-- True when merchant item index costs more than gold (honor, badges, other items): such an item is never bought
-- here or by Errands' stock list, whatever its copper price reads. A client that doesn't say counts as gold only.
function MC.ExtendedCost(index)
  local count = ns.PlainNumber(ask("GetMerchantItemCostInfo", index))
  return count ~= nil and count > 0
end

-- False only when the client plainly says a merchant item can't be bought (isPurchasable false: the game tints
-- the row red). A secret or missing answer counts as buyable, so a client that doesn't say keeps buying.
function MC.Purchasable(isPurchasable)
  return ns.IsSecret(isPurchasable) or isPurchasable ~= false
end

-- A merchant item's price, pack size, stock and isPurchasable from the client's table (C_MerchantFrame.GetItemInfo,
-- the 12.x call; the old GetMerchantItemInfo is gone there), else the old call on a client that still has it.
local function itemFacts(index)
  local api = C_MerchantFrame and C_MerchantFrame.GetItemInfo
  local info = type(api) == "function" and api(index)
  if type(info) == "table" then return info.price, info.stackCount, info.numAvailable, info.isPurchasable end
  return select(3, ask("GetMerchantItemInfo", index))
end

-- A merchant item's price per pack, pack size and stock left (-1 for no limit), or nil for one that
-- can't be bought for gold alone, or that the client says can't be bought at all.
local function wares(index)
  local price, quantity, left, buyable = itemFacts(index)
  price, quantity, left = ns.PlainNumber(price), ns.PlainNumber(quantity) or 1, ns.PlainNumber(left) or -1
  if price and price > 0 and MC.Purchasable(buyable) and not MC.ExtendedCost(index) then return price, math.max(quantity, 1), left end
end

-- The item class of bags (Enum.ItemClass.Container): for a bag, GetItemFamily answers what the bag holds.
MC.CONTAINER_CLASS = 1

-- The bag families an item fits, as the client's bit set (C_Item.GetItemFamily); 0 for an item it has not
-- cached, one without a family or a bag (a quiver never goes in a quiver), which then counts the general bags only.
local function itemFamily(link)
  local get = C_Item and C_Item.GetItemFamily
  if type(get) ~= "function" or type(link) ~= "string" then return 0 end
  if select(6, C_Item.GetItemInfoInstant(link)) == MC.CONTAINER_CLASS then return 0 end
  return ns.PlainNumber(get(link)) or 0
end

-- Whether a bag of this family takes an item of that kind: a general bag (0) takes anything, a quiver, ammo
-- pouch or soul bag only an item with its bit (an item can carry several; Lua 5.1 has no bit library).
local function bagFits(family, kind)
  return family == 0 or math.floor(kind / family) % 2 == 1
end

-- Room for items in your bags: the free slots that can hold the item, times how many of it stack.
local function bagRoom(link)
  local free, kind = 0, itemFamily(link)
  for bag = 0, 4 do
    local slots, family = C_Container.GetContainerNumFreeSlots(bag)
    if bagFits(ns.PlainNumber(family) or 0, kind) then free = free + (ns.PlainNumber(slots) or 0) end
  end
  local stack = ns.PlainNumber(select(8, C_Item.GetItemInfo(link or ""))) or 1
  return free * stack
end

-- How many packs of merchant item index you can buy: gold, stock and bag room limit it. 0 when none.
function MC.MaxPacks(index)
  local price, quantity, left = wares(index)
  if not price then return 0 end
  local packs = math.floor((ns.PlainNumber(GetMoney()) or 0) / price)
  if left >= 0 then packs = math.min(packs, left) end
  return math.max(math.min(packs, math.floor(bagRoom(ask("GetMerchantItemLink", index)) / quantity)), 0)
end

-- True when the merchant's item at index is still item id: a buy goes by index, and the next merchant
-- (opened before a timer or a question ran) may have something else there. Errands' stock runs use it too.
function MC.Sells(index, id)
  return MC.ItemID(ask("GetMerchantItemLink", index)) == id
end

-- Buys the next chunk of a run (a merchant stack at most, in whole packs); false when it can't go on
-- (the run's merchant closed, or what it sells at that index changed).
local function buyChunk(run)
  local price, quantity = wares(run.index)
  if not price or run.packs <= 0 or run.stopped or not trading() or not MC.Sells(run.index, run.id) then return false end
  local per = math.max(math.floor((ns.PlainNumber(ask("GetMerchantItemMaxStack", run.index)) or quantity) / quantity), 1)
  local packs = math.min(run.packs, per)
  if packs * price > (ns.PlainNumber(GetMoney()) or 0) then return false end
  ask("BuyMerchantItem", run.index, packs * quantity)
  run.packs, run.bought, run.spent = run.packs - packs, run.bought + packs * quantity, run.spent + packs * price
  return true
end

-- Buys a chunk, then the next shortly after; says what it bought once done (or out of money, or the
-- merchant closed, or combat started).
function MC.BuyNext(run)
  if buyChunk(run) then return later(MC.BUY_EVERY, function() MC.BuyNext(run) end) end
  if MC.buying == run then MC.buying = nil end
  if run.bought > 0 then ns.Chat(ns.Format(L["Bought {count} × {item} for {money}."], { count = run.bought, item = itemName(run.id or 0), money = money(run.spent) })) end
  if run.bought > 0 then ns.Witness("9.2a") end
end

-- Starts buying packs of merchant item index; one run at a time, so an order during a run says to wait.
function MC.Buy(index, packs)
  if packs <= 0 or not trading() then return end
  if MC.buying then return ns.Chat(L["Nothing bought: still buying the last order; try again when it is done."]) end
  local _, quantity = wares(index)
  local id = MC.ItemID(ask("GetMerchantItemLink", index))
  MC.buying = { index = index, id = id, packs = packs, bought = 0, spent = 0, quantity = quantity }
  MC.BuyNext(MC.buying)
end

-- The packs one click of Stack buys: one merchant stack's worth, or all that is possible if less.
function MC.StackPacks(index)
  local _, quantity = wares(index)
  if not quantity then return 0 end
  local per = math.max(math.floor((ns.PlainNumber(ask("GetMerchantItemMaxStack", index)) or quantity) / quantity), 1)
  return math.min(per, MC.MaxPacks(index))
end

-- Asks before buying packs (an irreversible move); Yes buys them when the merchant is still open and still
-- sells, at index, the item asked about (id) at the same pack price; a question left open past its merchant buys nothing.
local function askToBuy(index, packs, id, price)
  local count = packs * select(2, wares(index))
  ns.Irreversible({
    question = ns.Format(L["Buy {count} × {item} for {money}?"], { count = count, item = itemName(id or 0), money = money(packs * price) }),
    yes = L["Buy"], act = function() MC.Buy(index, packs) end,
    still = function() return trading() and MC.Sells(index, id) and wares(index) == price end,
    gone = function() ns.Chat(L["Nothing bought: the merchant closed or changed what it sells."]) end,
  })
end

-- True when the game's own quantity window would ask before this buy: a pack of 150g or more that the
-- merchant marks non-refundable (MerchantFrame.lua's SplitStack). A client that doesn't say counts as refundable.
function MC.AsksFirst(index)
  local price = wares(index)
  local refundable = ns.CallIf(C_MerchantFrame, "IsMerchantItemRefundable", index)
  return price ~= nil and price >= MC.HIGH_PRICE and not ns.IsSecret(refundable) and refundable == false
end

-- Whether a key is still down in the game's quantity window (its own `down` list, filled by its OnKeyDown). Its OnHide
-- runs each such key's binding up half, which from Vanguard's click would be an addon running a protected binding.
local function keyHeldIn(frame)
  return type(frame) == "table" and type(frame.down) == "table" and next(frame.down) ~= nil
end

-- Buys packs after a question (an irreversible move: refused in a fight, read again on Yes) when it is more
-- than one merchant stack, or a pack the game itself would ask about (see MC.AsksFirst); hides the quantity window.
-- With a key held down in that window it buys nothing and says to let go first: hiding the window then would run the
-- key's binding from Vanguard's click, and a buy that left it open could be bought again with its own Okay.
function MC.Order(index, packs, frame)
  if packs <= 0 then return end
  if keyHeldIn(frame) then return ns.Chat(L["Let go of the key you're holding, then press it again."]) end
  local price = wares(index)
  local id = MC.ItemID(ask("GetMerchantItemLink", index))
  if frame and frame.Hide then frame:Hide() end
  if packs <= MC.StackPacks(index) and not MC.AsksFirst(index) then return MC.Buy(index, packs) end
  askToBuy(index, packs, id, price)
end

-- The quantity window ----------------------------------------------------------------------------

-- The merchant item the quantity window is for (its button's number), or nil for any other item.
function MC.SplitIndex(frame)
  local owner = type(frame) == "table" and frame.owner
  if type(owner) ~= "table" or not owner.GetName or not owner.GetID then return nil end
  local name = owner:GetName()
  if type(name) == "string" and name:match("^MerchantItem%d+ItemButton$") then return ns.PlainNumber(owner:GetID()) end
end

-- What a buy of nothing says, by the limit that stopped it (see zeroReason).
MC.ZERO_REASON = { gold = L["Can't afford one"], stock = L["Sold out"], room = L["No room in your bags"] }

-- The first limit at zero for merchant item index, in the order a player checks them: gold, stock, bag room.
local function zeroReason(index)
  local price, _, left = wares(index)
  if price and math.floor((ns.PlainNumber(GetMoney()) or 0) / price) == 0 then return "gold" end
  return left == 0 and "stock" or "room"
end

-- Writes what Max would buy under the quantity window's amount, or which limit stops a buy. The counts
-- Max and Stack would buy now are kept on the entry, for press to compare at the click.
local function costLine(entry, index)
  local packs = MC.MaxPacks(index)
  entry.counts = { [MC.MaxPacks] = packs, [MC.StackPacks] = MC.StackPacks(index) }
  local price, quantity = wares(index)
  entry.line:SetText(packs > 0 and ns.Format(L["Max {count} for {money}"], { count = packs * quantity, money = money(packs * price) }) or MC.ZERO_REASON[zeroReason(index)])
end

-- Puts the drawer under the quantity window as the window's own panel continued: its sides on the window panel's
-- sides (the panel reaches T.Padding out past the window) and its square top over that panel's bottom edge by the
-- window's corner (at least one pixel), so it covers the window's rounded bottom corners and the two read as one
-- panel with one edge. Done at every show, as the window's skin may come after the drawer (and the Corners setting
-- may have changed).
local function placeDrawer(drawer, frame)
  local pad = T.Padding(frame)
  local overlap = math.max(T.CornerAt(frame, "BOTTOMLEFT"), T.Pixel(frame))
  drawer:ClearAllPoints()
  drawer:SetPoint("TOPLEFT", frame, "BOTTOMLEFT", -pad, -pad + overlap)
  drawer:SetWidth(math.max(frame:GetWidth() + 2 * pad, MC.DRAWER_W))
end

-- The drawer that holds Stack, Max and the cost line, hung under the quantity window: a panel the window's own
-- (not an inset box), its top corners square where it joins the window (placeDrawer), so they read as part of the
-- window and the cost line is not drawn bare over the merchant's rows beneath. The game opens the window with its
-- bottom left on the clicked item, so this covers the rows below it; it takes their clicks too.
local function makeDrawer(frame)
  local drawer = T.Panel(CreateFrame("Frame", nil, frame), { alpha = 1, outer = true, square = { TOPLEFT = true, TOPRIGHT = true } })
  drawer:SetHeight(3 * T.SPACE.gap + T.BUTTON_H + math.ceil(T.RoleSize("small")) + T.SPACE.tight)
  drawer:EnableMouse(true)
  return drawer
end

-- The cost line under the buttons, on one line inside the drawer (shrunk a little when it runs long). T.FitText
-- centres the string on its box, so its own anchors under Stack and Max go on after it.
local function costText(drawer, stack)
  local line = T.FitText(ns.SingleLine(T.Text(drawer:CreateFontString(nil, "OVERLAY"), "small", "text2")), drawer)
  line:ClearAllPoints()
  line:SetPoint("TOPLEFT", stack, "BOTTOMLEFT", 0, -T.SPACE.gap)
  line:SetPoint("TOPRIGHT", drawer, "TOPRIGHT", -T.SPACE.gap, -(2 * T.SPACE.gap + T.BUTTON_H))
  return line
end

-- Whether the row at the entry's index still holds the item, at the pack price, that its cost line was worked out for.
local function sameItem(entry)
  return MC.Sells(entry.index, entry.id) and wares(entry.index) == entry.price
end

-- A Stack or Max press: buys only while the window is still for that item and the row still holds it, at the
-- pack price, and for the count its cost line showed (the list can shift under an open window, a button reads
-- its row by place, and gold, stock or bag room can change). A changed count buys nothing: the line is
-- written again and chat says why.
local function press(entry, frame, packsOf)
  if not (MC.SplitIndex(frame) == entry.index and sameItem(entry)) then return ns.Chat(L["Nothing bought: the merchant closed or changed what it sells."]) end
  local packs = packsOf(entry.index)
  if packs ~= entry.counts[packsOf] then
    costLine(entry, entry.index)
    return ns.Chat(L["Nothing bought: your gold, bag room or stock changed. Read the new line and click again."])
  end
  if packs <= 0 then return ns.Chat(MC.ZERO_REASON[zeroReason(entry.index)]) end
  MC.Order(entry.index, packs, frame)
end

-- Gold, bag room or stock changed (or the merchant's list did) while the quantity window is open: each cost
-- line is written again, but only for the item it was worked out for, so a list that shifted is left to press.
function MC.RepaintCost()
  for _, entry in pairs(vgSplit) do
    if entry.drawer:IsVisible() and entry.line:IsShown() and sameItem(entry) then costLine(entry, entry.index) end
  end
end

-- The window's drawer with its Stack and Max buttons and the cost line, made once.
local function makeBulk(frame)
  local entry = { drawer = makeDrawer(frame) }
  entry.stack = W.Button(entry.drawer, L["Stack"], function() press(entry, frame, MC.StackPacks) end, 60)
  entry.max = W.Button(entry.drawer, L["Max"], function() press(entry, frame, MC.MaxPacks) end, 60)
  entry.stack:SetPoint("TOPLEFT", entry.drawer, "TOPLEFT", T.SPACE.gap, -T.SPACE.gap)
  entry.max:SetPoint("LEFT", entry.stack, "RIGHT", T.SPACE.gap, 0)
  entry.line = costText(entry.drawer, entry.stack)
  return entry
end

-- Shows or hides the drawer, its buttons and its line, the drawer placed under the window first.
local function showBulk(entry, frame, on)
  placeDrawer(entry.drawer, frame)
  for _, part in ipairs({ entry.drawer, entry.stack, entry.max, entry.line }) do part:SetShown(on) end
end

-- The quantity window opened: for a merchant's item show the drawer with Stack, Max and the cost line; else hide them.
function MC.OnSplitShow(frame)
  local entry, index = vgSplit[frame], MC.SplitIndex(frame)
  local on = MC.settings and MC.settings.bulkBuy and index ~= nil and trading() and wares(index) ~= nil
  if on and not entry then entry = makeBulk(frame) vgSplit[frame] = entry end
  if not entry then return end
  entry.index = index
  showBulk(entry, frame, on)
  if on then
    entry.id, entry.price = MC.ItemID(ask("GetMerchantItemLink", index)), wares(index)
    costLine(entry, index)
  end
end

-- Hides every drawer, with its buttons and its line: the quantity window hid (so the next item opened in it, a bag
-- stack split in a fight while the module sleeps, never shows the last merchant item's drawer), or the module stopped.
local function hideDrawers()
  for _, entry in pairs(vgSplit) do
    for _, part in ipairs({ entry.drawer, entry.stack, entry.max, entry.line }) do part:Hide() end
  end
end

-- The quantity window opened, changed item or hid in a fight the module slept through (its gates held): read again
-- now if it is open, else hide the drawers (a window closed in the fight kept them, for the next fight's bag split).
---@param missed table  what the fight held, by name
function MC.SplitWoke(missed)
  local frame = _G.StackSplitFrame
  local held = missed["gate split shown"] or missed["gate split opened"] or missed["gate split hidden"]
  if not (held and vgSplit[frame]) then return end
  if frame:IsShown() then return MC.OnSplitShow(frame) end
  hideDrawers()
end

-- Hooks the quantity window, when the game has made it: through gates, so the hooks are installed once a session
-- and do nothing while the module is off. Opening it for a second item while it is open fires no OnShow, so the game's
-- open call is hooked too; hiding it hides the drawers. Asked again, it only points the gates at the current functions.
function MC.HookSplit()
  local frame = _G.StackSplitFrame
  if type(frame) ~= "table" or not frame.HookScript then return end
  MC.scope:Gate("split shown", MC.OnSplitShow, function(gate) frame:HookScript("OnShow", ns.Guard("stack split bulk", gate)) end)
  MC.scope:Gate("split hidden", hideDrawers, function(gate) frame:HookScript("OnHide", ns.Guard("stack split bulk hidden", gate)) end)
  if type(frame.OpenStackSplitFrame) ~= "function" then return end
  MC.scope:Gate("split opened", MC.OnSplitShow, function(gate) hooksecurefunc(frame, "OpenStackSplitFrame", ns.Guard("hook OpenStackSplitFrame", gate)) end)
end

-- The merchant opened or closed. Closing ends a running buy for good: its next chunk buys nothing,
-- even when another merchant opens before it comes round.
function MC.SetOpen(open)
  MC.open = open
  if open then return MC.HookSplit() end
  if MC.buying then MC.buying.stopped = true end
  MC.buying = nil
end

-- Switched off (Merchant's Enable is in Modules/Merchant.lua): the drawers drawn on the game's quantity window go, a
-- running buy ends, and the module reads as off (no settings: /vg junk and /vg sell say so), as after a login with
-- it off. The hooks and merchant events go inert with the scope.
function MC.Disable()
  hideDrawers()
  if MC.buying then MC.buying.stopped = true end
  MC.buying, MC.open, MC.settings = nil, false, nil
end
