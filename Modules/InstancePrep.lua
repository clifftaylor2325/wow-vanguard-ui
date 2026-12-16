-- Instance prep: a checklist card of what you're short of, at the door of a
-- dungeon or raid (only when something is low), on a ready check, or with
-- /vg prep: ammo (hunters), soul shards (warlocks), your class's reagents,
-- food and drink, bandages, potions, worn gear, and the Keep-stocked items
-- (/vg stock) you carry fewer of than the list says. The card fades after
-- Hide after seconds (ns.AutoHide), or at once from its close button. Its
-- Buy list button turns what's short that you can buy (PR.BuyRows) into the
-- Auction helper's Restock shopping list (Modules/AuctionRestock.lua).
-- In a raid or a raid group, the raid list (Modules/InstancePrepRaid.lua) adds a flask or elixir and a food buff on a
-- ready check, the raid's item and your resistance to its school.
-- With Dungeon card on (off until switched on), the card also carries the
-- dungeon's level range, when you last came, your quests for it and the keys you carry
-- (Modules/DungeonCard.lua), and shows at the door even with nothing short.
-- Every count the client hides skips its row, never compared; nothing is
-- checked in combat, and /vg prep in combat waits for the fight to end.
-- The card is a notice: it shows in the notice lane's spot, one notice at a time (Core/Notices.lua).
-- Anywhere, a supply that runs low is said once in chat (Warn in chat; it
-- speaks again only after the supply has been back at its wanted count).

local ADDON, ns = ...

local L = ns.L

local T, W = ns.Theme, ns.Widgets

local PR = ns.Module("InstancePrep", {
  defaults = {
    onEnter = true, onReadyCheck = true, lowWarn = true, dungeonCard = false, hideAfter = 20, durability = 50,
    buffs = false, worldBuffs = false, raidList = true,
    want = { food = 20, bandages = ns.ClientData(ns.CLIENT_DEFAULTS.InstancePrep.want.bandages), potions = 3, ammo = 400, shards = 10 },
  },
  live = true,
})

-- Whether the module runs now: a stopped one answers /vg prep, the wizard, the buy list and the buff rows as if off.
function PR.Running()
  return PR.scope ~= nil and PR.scope:Running()
end

-- The card's width, a line's height (the card's rows are text lines, not list rows), its padding (a HUD
-- card's, T.SPACE.gap) and where its rows start (under the title and the Buy list button beside it).
PR.WIDTH, PR.ROW, PR.PAD, PR.TOP = 260, 18, T.SPACE.gap, 40
-- A row's red mark: its size, which is also the gap before the label.
local MARK = 6
-- The instance types the door check covers (ns.Where): dungeons and raids.
PR.DOORS = { party = true, raid = true }
-- Consumables are item class 0 (Enum.ItemClass.Consumable); by subclass
-- (Enum.ItemConsumableSubclass, ItemConstantsDocumentation.lua): Potion 1,
-- Fooddrink 5 (food and water share it), Bandage 7.
PR.CONSUMABLE, PR.SUBCLASS = 0, { [1] = "potions", [5] = "food", [7] = "bandages" }
-- The consumable rows in the card's order: their want key and label.
PR.CONSUMABLES = { { "food", L["Food & drink"] }, { "bandages", L["Bandages"] }, { "potions", L["Potions"] } }
-- The bags one scan reads: the backpack, four bags and the reagent bag.
PR.LAST_BAG = 5
-- What /vg prep want can set.
PR.WANTS = { food = true, bandages = true, potions = true, ammo = true, shards = true }

-- Class reagents: { itemID, want, English name, minLevel, maxLevel }; the row is counted by the id and named
-- by the client (the English name only until the client has the item's data). A row shows
-- from minLevel (the level that learns the spell using it) up to maxLevel,
-- when there is one (a higher rank's reagent takes over). Warlocks get the
-- soul shard row and hunters the ammo row instead.
-- UNVERIFIED: these item IDs are from the classic database; they are not in
-- the Forever UI source. Check each class with /vg prep in game.
-- Retail takes no reagent rows from this table until its item ids are confirmed in the game.
PR.REAGENTS = ns.ClientData({ forever = {
  MAGE = { { 17031, 10, "Rune of Teleportation", 20 }, { 17032, 5, "Rune of Portals", 40 }, { 17020, 20, "Arcane Powder", 56 } },
  PRIEST = { { 17028, 20, "Holy Candle", 48, 59 }, { 17029, 20, "Sacred Candle", 56 } },
  DRUID = {
    { 17034, 3, "Maple Seed", 20, 29 }, { 17035, 3, "Stranglethorn Seed", 30, 39 }, { 17036, 3, "Ashwood Seed", 40, 49 },
    { 17037, 3, "Hornbeam Seed", 50, 59 }, { 17038, 3, "Ironwood Seed", 60 },
    { 17021, 20, "Wild Berries", 50, 59 }, { 17026, 20, "Wild Thornroot", 60 },
  },
  PALADIN = { { 17033, 5, "Symbol of Divinity", 30 }, { 21177, 50, "Symbol of Kings", 52 } },
  SHAMAN = { { 17030, 5, "Ankh", 30 }, { 17057, 5, "Shiny Fish Scales", 22 }, { 17058, 5, "Fish Oil", 28 } },
  ROGUE = { { 5140, 10, "Flash Powder", 22 }, { 5530, 10, "Blinding Powder", 34 } },
}, retail = {} })

-- Counting ------------------------------------------------------------------------------------

-- Calls a client function by name; nil when this client doesn't have it.
local ask = ns.Client.Call

-- How many of an item you carry, or nil when the client can't (or won't) say.
local function count(id)
  local get = C_Item and C_Item.GetItemCount
  if type(get) ~= "function" then return nil end
  return ns.PlainNumber(get(id))
end

PR.Count = count

-- The consumable row an item counts toward ("food", "bandages", "potions"), or nil.
-- GetItemInfoInstant answers from the client's own data, so a bag item is
-- classed even before its full info is cached.
local function classify(itemID)
  local info = C_Item and C_Item.GetItemInfoInstant
  if ns.IsSecret(itemID) or type(info) ~= "function" then return nil end
  local _, _, _, _, _, class, sub = info(itemID)
  if ns.PlainNumber(class) ~= PR.CONSUMABLE then return nil end
  return PR.SUBCLASS[ns.PlainNumber(sub)]
end

-- Adds one bag slot's item to the counts; a hidden stack makes its row's count unknown (false).
local function tally(counts, item)
  local key = type(item) == "table" and classify(item.itemID)
  if not key then return end
  local n = ns.PlainNumber(item.stackCount)
  counts[key] = n and counts[key] and counts[key] + n or false
end

-- Food and drink, bandages and potions in your bags from one scan: key ->
-- count (false when a stack was hidden), or nil when the client can't say.
function PR.Consumables()
  local info, slots = C_Container and C_Container.GetContainerItemInfo, C_Container and C_Container.GetContainerNumSlots
  if type(info) ~= "function" or type(slots) ~= "function" then return nil end
  local counts = { food = 0, bandages = 0, potions = 0 }
  for bag = 0, PR.LAST_BAG do
    for slot = 1, ns.PlainNumber(slots(bag)) or 0 do tally(counts, info(bag, slot)) end
  end
  return counts
end

-- Rows ----------------------------------------------------------------------------------------

-- A row for something short ({ label, value = "have / want", and for an item
-- you can buy its id and how many more you need }), or nil when you have
-- enough or the count is hidden (a hidden count is never compared).
local function short(label, have, want, id)
  have = ns.PlainNumber(have)
  if have and want and have < want then return { label = label, value = have .. " / " .. want, id = id, need = want - have } end
end

-- Your class (MAGE, PRIEST...) and level, or nil and 0 for what the client hides.
local function you()
  local _, class = UnitClass("player")
  return not ns.IsSecret(class) and class or nil, ns.PlainNumber(UnitLevel("player")) or 0
end

PR.You = you

-- The supply each class keeps: ammo for hunters, soul shards for warlocks (the wizard's class page).
-- Ammo and Soul Shard items are vanilla's, so Retail has none.
PR.CLASS_KEYS = ns.ClientData({ forever = { HUNTER = { "ammo" }, WARLOCK = { "shards" } }, retail = {} })

-- Ammo carried, by the Info strip's ammo slot.
local function ammoCount(IS)
  return ask("GetInventoryItemCount", "player", IS.AMMO_SLOT)
end

-- A class supply key's row label and how it is counted (the Info strip's figures).
PR.CLASS_SUPPLY = {
  ammo = { L["Ammo"], ammoCount },
  shards = { L["Soul shards"], function(IS) return IS.SoulShards() end },
}

-- Items the card names with a stand-in (the English reagent name, "item 123") until the client has their data:
-- ns.OnItemLoaded gives their rows the real name (PR.NameLoaded).
PR.namePending = {}

-- An item's name from the client, or nil while it has none, when the item is noted for PR.NameLoaded.
local function clientName(id)
  local name = C_Item and type(C_Item.GetItemInfo) == "function" and ns.PlainText((C_Item.GetItemInfo(id)))
  if not name then PR.namePending[id] = true end
  return name or nil
end

PR.ClientName = clientName

-- A class reagent's name in the client's language (once the client has the item's data), else the English one.
local function reagentName(r)
  return clientName(r[1]) or r[3]
end

-- The class rows: the class's supply (ammo, soul shards) from CLASS_KEYS, then its reagents at your level.
function PR.ReagentRows()
  local rows, class, level = {}, you()
  local IS, want = ns.GetModule("InfoStrip"), PR.settings.want
  for _, key in ipairs(PR.CLASS_KEYS[class] or {}) do
    local supply = PR.CLASS_SUPPLY[key]
    rows[#rows + 1] = short(supply[1], supply[2](IS), want[key])
  end
  for _, r in ipairs(PR.REAGENTS[class] or {}) do
    if level >= r[4] and level <= (r[5] or level) then rows[#rows + 1] = short(reagentName(r), count(r[1]), r[2], r[1]) end
  end
  return rows
end

-- An item's name when the client has it cached, else "item 123".
local itemName = ns.ItemName

-- The Keep-stocked items (Errands, /vg stock) you carry fewer of than the list says, by item ID.
function PR.StockRows()
  local ER, rows, ids = ns.GetModule("Errands"), {}, {}
  local list = ER.settings and ER.StockList() or {}
  for id in pairs(list) do ids[#ids + 1] = id end
  table.sort(ids)
  for _, id in ipairs(ids) do rows[#rows + 1] = short(clientName(id) or itemName(id), count(id), list[id], id) end
  return rows
end

-- The durability row, when your most worn item is under the warning.
local function durabilityRow()
  local p = ns.GetModule("InfoStrip").Durability()
  if p and p < PR.settings.durability then return { label = L["Durability"], value = p .. "%" } end
end

-- Adds a Keep-stocked row to the rows, or, when an item is already there (a class reagent kept stocked), lets the one
-- row stand with the larger want, the rule PR.BuyRows states: the card and the warning name the item once.
local function addStockRow(rows, row)
  for _, r in ipairs(rows) do
    if r.id and r.id == row.id then
      if row.need > r.need then r.label, r.value, r.need = row.label, row.value, row.need end
      return
    end
  end
  rows[#rows + 1] = row
end

-- Everything short, in the card's order: class rows, food, bandages, potions, durability, stock.
function PR.Rows()
  local rows, counts, want = PR.ReagentRows(), PR.Consumables() or {}, PR.settings.want
  for _, c in ipairs(PR.CONSUMABLES) do rows[#rows + 1] = short(c[2], counts[c[1]], want[c[1]]) end
  rows[#rows + 1] = durabilityRow()
  for _, r in ipairs(PR.StockRows()) do addStockRow(rows, r) end
  return rows
end

-- What's short that you can buy, as { id, need } in the card's order: your class's reagents
-- (while Instance prep is on) and the Keep-stocked items under their count; an item on both
-- needs the larger amount. Ammo, soul shards, food, bandages and potions are kinds of item, not
-- one item, so they're left out. The Auction helper's Restock list is made from these.
function PR.BuyRows()
  local rows, out, seen = PR.Running() and PR.ReagentRows() or {}, {}, {}
  for _, r in ipairs(PR.StockRows()) do rows[#rows + 1] = r end
  for _, r in ipairs(rows) do
    local had = r.id and seen[r.id]
    if had then had.need = math.max(had.need, r.need) end
    if r.id and not had then seen[r.id] = { id = r.id, need = r.need } out[#out + 1] = seen[r.id] end
  end
  return out
end

-- The card --------------------------------------------------------------------------------------

-- A row's red mark: a small square at its left.
local function mark(r)
  local m = W.Flat(r, "ARTWORK", "bad")
  m:SetSize(MARK, MARK)
  m:SetPoint("LEFT", 0, 0)
  return m
end

-- The row's label, right of the mark and ending short of the count, on one line (a long item name ends in "...").
local function rowLabel(r)
  local label = T.Text(r:CreateFontString(nil, "OVERLAY"), "label")
  label:SetPoint("LEFT", r.mark, "RIGHT", MARK, 0)
  label:SetPoint("RIGHT", r.value, "LEFT", -T.SPACE.gap, 0)
  return ns.SingleLine(label)
end

-- A row's tooltip, for a row that is one item: where to get what is short (Modules/WhereToGet.lua).
local function rowTip(r)
  if not r.id then return end
  GameTooltip:SetOwner(r, "ANCHOR_RIGHT")
  ns.WhereToGet.AddLines(GameTooltip, r.id, r.need or 1)
  GameTooltip:Show()
end

-- A row's hover: its tooltip, gone when the mouse leaves.
local function hoverTip(r)
  r:EnableMouse(true)
  r:SetScript("OnEnter", ns.Guard("hover door card row", rowTip))
  r:SetScript("OnLeave", ns.Guard("leave door card row", function() GameTooltip:Hide() end))
end

-- Row i of the card: a red mark, the label, and "have / want" at the right in red; an item's row says on hover where
-- to get it.
local function rowFrame(i)
  local r = CreateFrame("Frame", nil, PR.card)
  r:SetSize(PR.WIDTH - 2 * PR.PAD, PR.ROW)
  r:SetPoint("TOPLEFT", PR.PAD, -PR.TOP - (i - 1) * PR.ROW)
  r.mark = mark(r)
  r.value = T.Text(r:CreateFontString(nil, "OVERLAY"), "number", "bad")
  r.value:SetPoint("RIGHT", 0, 0)
  r.label = rowLabel(r)
  hoverTip(r)
  return r
end

-- Shows one row on a row frame, or hides the frame when there is none.
local function paintRow(r, row)
  r:SetShown(row ~= nil)
  r.id, r.need = row and row.id, row and row.need
  if not row then return end
  r.label:SetText(row.label)
  r.value:SetText(row.value)
end

-- An item's data came in (ns.OnItemLoaded): its row on the shown card takes the client's name, if it gave one
-- (else the row keeps its stand-in, such as a reagent's English name). The rows with another item keep what they show.
function PR.NameLoaded(id)
  local card, name = PR.card, clientName(id)
  if not (card and card:IsShown() and card.rows and name) then return end
  for _, r in ipairs(card.rows) do
    if r.id == id then r.label:SetText(name) end
  end
end

-- Whether the card offers Buy list: a row is an item you can buy, and the Auction helper is on.
local function canBuy(rows)
  for _, r in ipairs(rows) do
    if r.id then return ns.GetModule("AuctionHelper").settings ~= nil end
  end
  return false
end

-- Line i of the dungeon card (Modules/DungeonCard.lua), under the rows. A long line (a dungeon's keys, a
-- translation) wraps inside the card.
local function infoLine(i)
  local fs = PR.card:CreateFontString(nil, "OVERLAY")
  fs:SetWidth(PR.WIDTH - 2 * PR.PAD)
  fs:SetJustifyH("LEFT")
  PR.card.info[i] = fs
  return fs
end

-- Shows one dungeon card line on its font string y units down the card, or hides the font string when there is
-- none; returns the height the line takes (a row's, or more when it wraps).
local function paintLine(fs, line, y)
  fs:SetShown(line ~= nil)
  if not line then return 0 end
  T.Text(fs, line[2] == "head" and "section" or "label", line[2] == "head" and "muted" or "text2")
  T.SetText(fs, line[1])
  fs:SetPoint("TOPLEFT", PR.PAD, -y)
  return math.max(PR.ROW, math.ceil(fs:GetStringHeight()) + T.SPACE.tight)
end

-- Shows the dungeon card's lines under the first `top` of the card; returns the height they take (with padding).
local function paintInfo(lines, top)
  local card, y = PR.card, top
  for i = #card.info + 1, #lines do infoLine(i) end
  for i, fs in ipairs(card.info) do y = y + paintLine(fs, lines[i], y) end
  return #lines > 0 and y - top + PR.PAD or 0
end

-- The card's title on one line, ending before Buy list while it shows (before the close button otherwise): a long
-- translation of the title ends in "..." instead of running under the button.
local function endTitle(card)
  local limit = card.buy:IsShown() and card.buy or card.close
  card.title:SetPoint("TOPRIGHT", limit, "TOPLEFT", -T.SPACE.gap, 0)
  ns.SingleLine(card.title)
end

-- Puts rows on the card ("Everything's packed." when there are none), with Buy list when one
-- can be bought, and the dungeon card's lines under them, and sizes it to fit.
function PR.Paint(rows, lines)
  local card = PR.card
  card.buy:SetShown(canBuy(rows))
  endTitle(card)
  for i = #card.rows + 1, #rows do card.rows[i] = rowFrame(i) end
  for i, r in ipairs(card.rows) do paintRow(r, rows[i]) end
  card.packed:SetShown(#rows == 0)
  local top = PR.TOP + math.max(#rows, 1) * PR.ROW + PR.PAD
  card:SetHeight(top + paintInfo(lines or {}, top))
end

-- The card's title and its close button (ns.WindowTitle: a card's; the button fades the card out; Escape
-- closes it too), and the packed line.
local function cardParts(f)
  ns.WindowTitle(f, L["Instance prep"], { kind = "card", onClose = function() T.FadeOut(f) end, escape = true })
  f.packed = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "good")
  f.packed:SetPoint("TOPLEFT", PR.PAD, -PR.TOP - 2)
  f.packed:SetText(L["Everything's packed."])
end

-- The card's Buy list button (T.CONTROL_H tall, like the close button), left of it and centred on it, as wide as its
-- label needs: what's short that you can buy becomes the Auction helper's Restock shopping list
-- (Modules/AuctionRestock.lua). Hidden until PR.Paint shows it.
local function buyButton(f)
  f.buy = ns.WidenToLabel(W.Button(f, L["Buy list"], function() ns.GetModule("AuctionHelper").Restock() end, 64))
  f.buy:SetHeight(T.CONTROL_H)
  f.buy:SetPoint("RIGHT", f.close, "LEFT", -T.SPACE.tight, 0)
  f.buy:Hide()
end

-- The card: a floating panel you can move (/vg unlock), hidden until called up, made once a session. It is clamped
-- to the screen, so a long list that grows it about its centre slides it down from the top edge instead of past it.
local function buildCard()
  local f = CreateFrame("Frame", "Vanguard_PrepCard", UIParent)
  T.Panel(f, { shadow = true })
  f:SetSize(PR.WIDTH, PR.TOP + PR.ROW + PR.PAD)
  f:SetClampedToScreen(true)
  f.rows, f.info = {}, {}
  cardParts(f)
  buyButton(f)
  f:Hide()
  return f
end

-- The card, found or built, and put in the scope's hands (the notice lane places it, Core/Notices.lua).
local function card(scope)
  PR.card = scope:Frame(PR.card or buildCard())
end

-- Showing ---------------------------------------------------------------------------------------

-- The lane's turn for the card: painted with these rows and dungeon lines and shown, fading out after Hide after
-- seconds. A stopped module shows nothing (a turn that waited can come after the stop).
local function showCard(rows, lines)
  if not PR.Running() then return false end
  PR.Paint(rows, lines)
  T.FadeIn(PR.card)
  ns.AutoHide(PR.card, PR.settings.hideAfter)
  return true
end

-- What the session's list of notices says of the card: how much is short, or that everything is packed.
local function summary(rows)
  if #rows == 0 then return L["Everything's packed."] end
  return ns.Format(L["Short: {count}"], { count = #rows })
end

-- Puts the card with these rows and dungeon lines in the notice lane (Core/Notices.lua): its turn, or at once when the
-- player asked for it.
local function present(rows, lines, asked)
  if not PR.Running() then return end
  ns.Notices.Post({ key = "prepcard", frame = PR.card, asked = asked, title = L["Instance prep"], text = summary(rows),
    link = "run:prep", show = showCard, args = { rows, lines } })
end

-- Whether the dungeon card is on: its switch (on Retail the card shows your keystone, the affixes and the dungeon's
-- Mythic+ timer in place of vanilla's level range and key ring, Modules/RetailMythicPlus.lua).
local function cardOn()
  return PR.settings.dungeonCard
end

-- The dungeon card's lines while it is on.
local function dungeonLines()
  local lines = cardOn() and ns.DungeonCard.Lines() or {}
  if #lines > 0 then ns.Witness("24.1") end
  return lines
end

-- The list with the items of more after its own (the same list, grown).
local function joined(list, more)
  for _, item in ipairs(more) do list[#list + 1] = item end
  return list
end

-- At the door: the supplies that are short, the raid list's item (Modules/InstancePrepRaid.lua) and the dungeon card;
-- with nothing to say it stays away, and the raid list's resistance line alone never brings it. Buff checks belong
-- only to the card you call up.
function PR.ShowAtDoor()
  local rows, lines = joined(PR.Rows(), PR.RaidRows(false)), dungeonLines()
  if #rows == 0 and #lines == 0 then return end
  present(rows, joined(lines, PR.RaidLines()))
end

-- An invite from a player you whispered from the group board for a dungeon (Modules/GroupBoardWay.lua): the card now,
-- in town, where you can still buy what is short: the dungeon, who invited you, its level range, what drops there for
-- you while the dungeon card is on (Modules/DungeonDrops.lua), and the checklist (each short item's row says where to
-- get it). Shown packed or not, as the invite is the moment to pack.
function PR.ShowOnInvite(dungeon, who)
  if not PR.Running() then return end
  local range = dungeon.min == dungeon.max and tostring(dungeon.min) or string.format("%d-%d", dungeon.min, dungeon.max)
  local lines = { { dungeon.name, "head" }, { ns.Format(L["Levels {range}"], { range = range }) } }
  if who then table.insert(lines, 2, { ns.Format(L["Invited by {name}"], { name = who }) }) end
  if cardOn() then joined(lines, ns.DungeonDrops.LinesByName(dungeon.name)) end
  present(PR.Rows(), lines, false)
  ns.Witness("33.1247")
end

-- Called up (a ready check, or /vg prep, which the player asked for: `asked`): supplies, buff checks, the raid list
-- and the dungeon card; with nothing short it says "Everything's packed."
function PR.ShowOnDemand(asked)
  local rows = joined(PR.Rows(), PR.BuffRows())
  present(joined(rows, PR.RaidRows(true)), joined(dungeonLines(), PR.RaidLines()), asked == true)
end

-- You are out of every door: forget the instance, and have the dungeon card count its hour from now.
local function leftDoor()
  PR.lastInstance = nil
  ns.DungeonCard.Left()
end

-- The game is saving (a reload or a log out): inside a dungeon that is leaving it, so the card's hour counts from now.
function PR.OnLogout()
  ns.DungeonCard.Left()
end

-- Notes the visit for the dungeon card (Modules/DungeonCard.lua), so its boss kills and wipes count, when you stand
-- inside a dungeon or raid with the card on and the module running; asked in a fight, once it ends.
local function recordInside()
  if PR.Running() and cardOn() and PR.DOORS[ns.Where()] then ns.DungeonCard.Record() end
end

-- The card's visit noted now, or after the fight (the dungeon card switched on, the module started, a door reached).
function PR.RecordVisit()
  ns.OutOfCombat(recordInside, "dungeon record")
end

-- You came into a world: at a dungeon or raid's door, once per visit (a reload
-- inside doesn't count again: the event says so, as the memory of the visit is gone),
-- the card shows if something is low. Not in combat.
function PR.OnEnter(_, _, isReloadingUi)
  local where = ns.Where()
  if not PR.DOORS[where] then return leftDoor() end
  local id = ns.PlainNumber((select(8, ask("GetInstanceInfo"))))
  PR.RecordVisit()
  if isReloadingUi == true then PR.lastInstance = id return end
  if not PR.settings.onEnter or ns.InCombat() or (id and id == PR.lastInstance) then return end
  PR.lastInstance = id
  PR.ShowAtDoor()
end

-- A ready check started: the card, packed or not (not in combat). The
-- initiator's name, secret in chat lockdown, is never read.
function PR.OnReadyCheck()
  if PR.settings.onReadyCheck and not ns.InCombat() then PR.ShowOnDemand() end
end

-- Low-supply warning ------------------------------------------------------------------------

-- The supplies that are short now: by item (or label), each { text = "Food & drink 3 / 20" }, and their order.
-- An item's name can change as the client caches it, so items are told apart by id.
function PR.LowSupplies()
  local low, order = {}, {}
  for _, r in ipairs(PR.Rows()) do
    local key = r.need and (r.id or r.label)
    if key then low[key] = r.label .. " " .. r.value order[#order + 1] = key end
  end
  return low, order
end

-- The supplies that just ran low, through the notice lane (chat unless How much Vanguard tells you is Quiet).
local function sayLow(fresh)
  local text = ns.Format(L["Running low: {items}."], { items = table.concat(fresh, ", ") })
  ns.Notices.Say({ title = L["Instance prep"], text = text, link = "run:prep" })
  ns.Witness("8.5")
end

-- Warns of the supplies that have just run low. A supply warns once: not again until it has
-- been back at its wanted count. The first look only notes what is already low (the door card
-- covers that). Not in combat: the check waits for the fight to end.
function PR.CheckSupplies()
  if not PR.Running() then return end
  if ns.InCombat() then return ns.OutOfCombat(PR.CheckSupplies, "supplies") end
  local low, order = PR.LowSupplies()
  local before, fresh = PR.lowNow, {}
  PR.lowNow = low
  for _, key in ipairs(order) do
    if before and not before[key] then fresh[#fresh + 1] = low[key] end
  end
  if #fresh > 0 then sayLow(fresh) end
end

-- Bags changed (or you came into a world): look at the supplies on the next frame, once.
function PR.OnBags()
  if PR.settings.lowWarn then ns.Soon("prep supplies", PR.CheckSupplies) end
end

-- /vg prep want <key> <n>: how many of food, bandages, potions, ammo or shards to carry.
local function setWant(rest)
  local key, n = rest:match("^want%s+(%a+)%s+(%d+)%s*$")
  if not (key and PR.WANTS[key]) then return ns.Chat(ns.Literal(L["Usage: /vg prep want <food|bandages|potions|ammo|shards> <n>"])) end
  PR.settings.want[key] = tonumber(n)
  ns.Chat(ns.Format(L["Instance prep wants {count} {kind}."], { count = tonumber(n), kind = key }))
end

-- /vg prep [want <key> <n>|setup]: the card now (after the fight, in one), a wanted amount, or the wanted-amounts window.
function PR.Command(rest)
  rest = (rest or ""):lower()
  if not PR.Running() then return ns.Chat(L["Instance prep is off (/vg > Modules)."]) end
  if rest:match("^want") then return setWant(rest) end
  if rest:match("^setup") then return PR.Wizard.Open() end
  if rest:match("^buffs") then return PR.BuffReport() end
  ns.OutOfCombat(function() PR.ShowOnDemand(true) end, "prep")
end

-- You came into a world: the low-supply look starts over (the first look only notes what is already low).
function PR.OnWorld()
  PR.lowNow = nil
  PR.OnBags()
end

-- Module entry point (Core/Modules.lua). Everything goes through the scope.
function PR.Enable(settings, scope)
  PR.settings, PR.lowNow = settings, nil
  card(scope)
  scope:On("PLAYER_ENTERING_WORLD", PR.OnEnter)
  scope:On("PLAYER_LOGOUT", PR.OnLogout)
  scope:On("ENCOUNTER_END", ns.DungeonCard.OnEncounterEnd)
  scope:On("READY_CHECK", PR.OnReadyCheck)
  scope:On("BAG_UPDATE_DELAYED", PR.OnBags)
  scope:On("PLAYER_ENTERING_WORLD", PR.OnWorld)
  ns.OnItemLoaded(function(event, fn) scope:On(event, fn) end, PR.namePending, PR.NameLoaded)
  PR.RecordVisit()
end

-- Switched off: the wanted-amounts window, a second frame made when it is first opened, closes with the card.
function PR.Disable()
  ns.DungeonCard.Left()
  if PR.Wizard.frame then PR.Wizard.frame:Hide() end
end
