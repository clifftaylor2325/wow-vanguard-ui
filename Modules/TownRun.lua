-- Town run: is it worth going to town yet? Vanguard works out the reasons from what it already knows about your
-- play, at most seven of them:
--   * spells waiting at your trainer (trainer memory, Modules/SpellRanks.lua: what you can learn at your level and
--     don't know yet, what it costs, and the trainer you saw last);
--   * full bags and what your grays and sell list fetch at a merchant (Modules/Merchant.lua);
--   * worn gear (your most worn item at half durability or less);
--   * ammo running low (WoW Forever): how fast the ammo slot empties at your pace this session, counted from each
--     fight's start to its end (so the forecast is in minutes of fighting), once there are enough shots and minutes;
--   * Keep stocked items you are short of (Modules/Errands.lua);
--   * food or water far under your level, when a merchant vendor memory knows (Modules/VendorMemory.lua) sells a
--     better one you can use (items the client has not cached are skipped);
--   * auctions that ended and wait at the mailbox (the sales ledger, Modules/AuctionLedger.lua);
--   * mail waiting (the game says only that some waits, so that line has no count);
--   * quests in your log that are ready to turn in;
--   * a profession at its cap whose next step a trainer you visited teaches (trainer memory's SR.NextStep).
-- Past seven, the later ones in that order drop.
-- The count shows on the info strip under the minimap ("Town 5"), and a card lists the reasons with their figures
-- when you log in, enter a city or an inn, and take a flight, and when you click the count. The card is a notice: it
-- shows in the notice lane's spot, one notice at a time (Core/Notices.lua). Each reason on the card has a quiet cross,
-- "Not for this reason": it leaves the card and the count until its figure grows (more gold of grays, lower
-- durability, fewer minutes of ammo, more items short, a better food or water known) or the session ends (a login or
-- a /reload). One switch; no new saved data (the ammo tally lives for the session). Nothing is read in combat that
-- could be hidden (the ammo count, a plain number, is read as a fight starts and after it ends), and a value the
-- client hides is left out.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local TR = ns.Module("TownRun", { defaults = {}, live = true })

-- The most reasons listed; the durability (percent, your most worn item) at or under which worn gear is one; the
-- free bag slots at or under which full bags are one; how many days an ended auction's mail waits (the game's 30).
TR.MOST, TR.WORN, TR.FULL, TR.MAIL_DAYS = 7, 50, 4, 30
-- Full bags' figure counts each slot fewer free as more than any worth to sell (copper), so a reason set aside for full
-- bags comes back as they fill, not only when the worth grows.
TR.SLOT_WEIGHT = 1e10
-- Items the Keep stocked line names before "and N more".
TR.NAMES = 2
-- The card: its width, a line's height, its inset and where the lines start (under the title); seconds it stays
-- on screen; seconds after control is lost that a flight is looked for.
TR.WIDTH, TR.ROW, TR.PAD, TR.TOP, TR.STAY, TR.TAXI_WAIT = 280, T.CONTROL.tile, T.SPACE.gap, 40, 30, 1
-- The auction outcomes that send the item back by mail.
TR.CAME_BACK = { expired = true, cancelled = true }
-- The reasons set aside this session ("Not for this reason"): a reason's place in TR.REASONS -> its figure then.
TR.aside = {}

-- Helpers ------------------------------------------------------------------------------------

-- A count's words: the first form for one, the second for any other number; values fills the rest of both (the
-- Level-up card words its counts the same way).
function TR.Counted(n, one, many, values)
  local filled = { count = n }
  for k, v in pairs(values or {}) do filled[k] = v end
  return ns.Format(n == 1 and one or many, filled)
end

-- Copper as money text, the info strip's way.
local function money(copper)
  return ns.GetModule("InfoStrip").Money(copper)
end

-- A module's table while it runs, else nil.
local function running(name)
  local m = ns.GetModule(name)
  if m and ns.ModuleLive(name) and m.settings then return m end
end

-- The first TR.NAMES names, then "and N more" (the Level-up card caps its lists the same way).
function TR.Names(list)
  local shown = table.concat({ unpack(list, 1, math.min(#list, TR.NAMES)) }, ", ")
  if #list <= TR.NAMES then return shown end
  return ns.Format(L["{names} and {count} more"], { names = shown, count = #list - TR.NAMES })
end

-- The reasons ---------------------------------------------------------------------------------

-- Spells you can learn now and don't know, from trainer memory (on WoW Forever, while it remembers).
local function trainerReason()
  local SR, level = running("SpellRanks"), ns.PlainNumber(ns.Client.Call("UnitLevel", "player"))
  if not (SR and SR.settings.trainerMemory and level) then return nil end
  local list = SR.Waiting(level)
  if #list == 0 then return nil end
  local latest = SR.Latest(list)
  local where, place = SR.Where(latest), latest.trainer and ns.Places.Find("trainer", latest.trainer, latest.zone) or nil
  local one, many = L["1 spell waiting at your trainer · {money}"], L["{count} spells waiting at your trainer · {money}"]
  return { text = TR.Counted(#list, one, many, { money = money(SR.Cost(list)) }), place = place,
    where = where and ns.Format(L["Your trainer: {where}"], { where = where }), figure = #list }
end

-- Your grays as rows the merchant prices ({ id, count }), less those on your sell list when a merchant offers it (counted
-- with it then).
local function junkRows(MC, offered)
  local rows, listed = {}, offered and MC.SellList() or {}
  for _, at in ipairs(MC.Junk()) do
    local info = ns.PlainTable(C_Container.GetContainerItemInfo(at[1], at[2]))
    local id = info and ns.PlainNumber(info.itemID)
    if id and not listed[id] then rows[#rows + 1] = { id = id, count = ns.PlainNumber(info.stackCount) or 1 } end
  end
  return rows
end

-- Whether the client lets the bags be read slot by slot (a client without the calls has nothing to sell here).
local function bagsReadable()
  return type(C_Container) == "table" and type(C_Container.GetContainerNumSlots) == "function" and type(C_Container.GetContainerItemInfo) == "function"
end

-- What your grays and sell list fetch at a merchant, in copper: the sell list only while merchants offer it (Merchant
-- helpers on, with Offer to sell your sell list), as nothing sells it otherwise.
local function sellWorth()
  local MC = ns.GetModule("Merchant")
  if not bagsReadable() then return 0 end
  local offered = running("Merchant") ~= nil and MC.settings.listSell == true
  return (offered and MC.Worth(MC.Listed()) or 0) + MC.Worth(junkRows(MC, offered))
end

-- Full bags, or anything to sell: free slots and what your grays and sell list fetch.
local function sellReason()
  local worth, free = sellWorth(), ns.GetModule("InfoStrip").FreeSlots()
  local full = free ~= nil and free <= TR.FULL
  if worth == 0 and not full then return nil end
  if not full then return { text = ns.Format(L["{money} to sell: your grays and sell list"], { money = money(worth) }), figure = worth } end
  local one, many = L["Bags: 1 slot free · {money} to sell"], L["Bags: {count} slots free · {money} to sell"]
  local text = TR.Counted(free, one, many, { money = money(worth) })
  return { text = text, figure = TR.SLOT_WEIGHT * (TR.FULL + 1 - free) + worth }
end

-- Worn gear: your most worn item at TR.WORN percent or less.
local function durabilityReason()
  local percent = ns.GetModule("InfoStrip").Durability()
  if percent and percent <= TR.WORN then return { text = ns.Format(L["Durability {percent}%"], { percent = percent }), figure = 100 - percent } end
end

-- The Keep stocked items you carry fewer of than the list asks, by name.
local function shortItems(ER)
  local out = {}
  for _, id in ipairs(ER.StockIDs()) do
    local have = ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", id)) or 0
    if have < ER.StockList()[id] then out[#out + 1] = ER.ItemName(id) end
  end
  return out
end

-- Keep stocked items you are short of (while Errands keeps them).
local function stockReason()
  local ER = running("Errands")
  local short = ER and ER.settings.stock and shortItems(ER) or {}
  if #short == 0 then return nil end
  return { text = ns.Format(L["Keep stocked: {count} short"], { count = #short }), where = TR.Names(short), figure = #short }
end

-- Your auctions that ended and whose mail waits: told of by the auction house and not yet read from the inbox,
-- within the mail's TR.MAIL_DAYS. { sold, back }.
local function endedAuctions()
  local n, cutoff = { sold = 0, back = 0 }, ns.AuctionPrices.Now() - TR.MAIL_DAYS * 86400
  for _, r in ipairs(ns.AuctionLedger.Book().records) do
    local waiting = r.auction ~= nil and r.mail == nil and (tonumber(r.t) or 0) >= cutoff
    if waiting and r.kind == "sold" then n.sold = n.sold + 1 end
    if waiting and TR.CAME_BACK[r.kind] then n.back = n.back + 1 end
  end
  return n
end

-- The mailbox you used in the zone you're in (Places), for a reason's Show, or nil.
local function mailboxHere()
  return ns.Places.InZone("mailbox", ns.PlainText(ns.Client.Call("GetZoneText")))
end

-- Auctions that ended (while the auction helper keeps its ledger).
local function auctionReason()
  local n = running("AuctionHelper") and endedAuctions()
  if not n or n.sold + n.back == 0 then return nil end
  local one, many = L["1 auction ended: {sold} sold, {back} came back"], L["{count} auctions ended: {sold} sold, {back} came back"]
  return { text = TR.Counted(n.sold + n.back, one, many, n), figure = n.sold + n.back, place = mailboxHere() }
end

-- Mail waiting: the game says only that some waits, so the line has no count.
local function mailReason()
  if ns.PlainCall("HasNewMail") == true then return { text = L["Mail is waiting"], figure = 1, place = mailboxHere() } end
end

-- How many quests in your log are ready to turn in (headers, and anything the client hides, left out).
local function readyQuests()
  local n = 0
  for i = 1, ns.PlainNumber((ns.CallIf(C_QuestLog, "GetNumQuestLogEntries"))) or 0 do
    local info = ns.PlainTable(ns.CallIf(C_QuestLog, "GetInfo", i))
    local id = info and info.isHeader == false and ns.PlainNumber(info.questID)
    if id and ns.IsTrue(ns.CallIf(C_QuestLog, "IsComplete", id)) then n = n + 1 end
  end
  return n
end

-- Quests ready to turn in.
local function questReason()
  local n = readyQuests()
  if n == 0 then return nil end
  return { text = TR.Counted(n, L["1 quest ready to turn in"], L["{count} quests ready to turn in"]), figure = n }
end

-- The ammo forecast ------------------------------------------------------------------------------

-- The session's ammo tally: shots fired and seconds fought with ammo in the slot (from = the count and time a fight
-- started at, while it lasts). Nothing is saved; a login or /reload starts it again.
TR.ammo = { shots = 0, seconds = 0 }
-- The forecast waits for this many shots and minutes of fighting; it is a reason under TR.AMMO_WARN minutes of
-- fighting left, said in steps of TR.AMMO_ROUND minutes.
TR.AMMO_SHOTS, TR.AMMO_MINUTES, TR.AMMO_WARN, TR.AMMO_ROUND = 100, 3, 15, 5

-- The ammo in your ammo slot, on a client whose classes carry ammo (WoW Forever); nil elsewhere or when hidden.
local function ammoCount()
  local IS = ns.GetModule("InfoStrip")
  if not IS.CLASS_SUPPLY.ammo then return nil end
  return ns.PlainNumber(ns.Client.Call("GetInventoryItemCount", "player", IS.AMMO_SLOT))
end

-- A fight ended: its shots and seconds join the tally. A count that rose (another ammo put in the slot) is left out.
local function ammoFightEnded()
  local from, count = TR.ammo.from, ammoCount()
  TR.ammo.from = nil
  if not (from and count) or count > from.count then return end
  TR.ammo.shots = TR.ammo.shots + from.count - count
  TR.ammo.seconds = TR.ammo.seconds + GetTime() - from.at
end

-- A fight starts (before the lockdown) with ammo in the slot: its count and the time, tallied when the fight ends.
-- Only time spent fighting counts, as that is when ammo goes, so the forecast is in minutes of fighting.
local function ammoFightStarted()
  local count = ammoCount()
  if not count or count == 0 then return end
  TR.ammo.from = { count = count, at = GetTime() }
  ns.AfterCombat(ammoFightEnded, "town run ammo")
end

-- How long your ammo lasts at your pace this session, in minutes of fighting; nil before enough shots and minutes.
local function ammoMinutes(count)
  local a = TR.ammo
  if a.shots < TR.AMMO_SHOTS or a.seconds < TR.AMMO_MINUTES * 60 then return nil end
  return count * a.seconds / a.shots / 60
end

-- Ammo running low: under TR.AMMO_WARN minutes of fighting left (rounded to TR.AMMO_ROUND, never under it while any
-- is left), or none left. Its figure grows as the minutes fall.
local function ammoReason()
  local count = ammoCount()
  local minutes = count and ammoMinutes(count)
  if not minutes or minutes >= TR.AMMO_WARN then return nil end
  if count == 0 then return { text = L["Out of ammo"], figure = TR.AMMO_WARN } end
  local shown = math.max(TR.AMMO_ROUND, math.floor(minutes / TR.AMMO_ROUND + 0.5) * TR.AMMO_ROUND)
  return { text = ns.Format(L["Ammo for about {minutes} minutes of fighting"], { minutes = shown }), figure = TR.AMMO_WARN - shown }
end

-- Food and water far under your level ------------------------------------------------------------

-- How far under your level (levels) your best food or water must be; the item class and subclass of food and drink
-- (Consumable, Food & Drink); the spell each kind casts (Drink, Food), whose name the client gives in its own language.
TR.MEAL_GAP, TR.MEAL_CLASS, TR.MEAL_SPELLS = 15, { 0, 5 }, { water = 430, food = 433 }
-- The kinds in the order the line names them, and each one's words.
TR.MEAL_ORDER = { "water", "food" }
TR.MEAL_TEXT = { water = L["Your water is for level {level}"], food = L["Your food is for level {level}"] }

-- Whether an item is food or drink by its class (the client knows an item's class at once, cached or not).
local function isMeal(id)
  local _, _, _, _, _, class, subclass = ns.CallIf(C_Item, "GetItemInfoInstant", id)
  return ns.PlainNumber(class) == TR.MEAL_CLASS[1] and ns.PlainNumber(subclass) == TR.MEAL_CLASS[2]
end

-- Whether an item is water or food (by the spell it casts), or nil: not food or drink, or not known to the client yet.
local function mealKind(id)
  if not isMeal(id) then return nil end
  local spell = ns.PlainText((ns.CallIf(C_Item, "GetItemSpell", id)))
  for kind, spellID in pairs(TR.MEAL_SPELLS) do
    if spell and spell == ns.SpellName(spellID) then return kind end
  end
end

-- An item's name and the level it asks for, or nil while the client has not cached it.
local function itemLevel(id)
  local name, _, _, _, level = ns.CallIf(C_Item, "GetItemInfo", id)
  return ns.PlainNumber(level), ns.PlainText(name)
end

-- Notes the item in a bag slot as the best of its kind so far (best: kind -> the highest level carried).
local function noteCarried(best, bag, slot)
  local info = ns.PlainTable(C_Container.GetContainerItemInfo(bag, slot))
  local id = info and ns.PlainNumber(info.itemID)
  local kind, level = id and mealKind(id), id and itemLevel(id)
  if kind and level and level > (best[kind] or -1) then best[kind] = level end
end

-- The level of the best water and the best food in your bags, by kind.
local function carriedMeals()
  local best = {}
  for bag = 0, ns.GetModule("Merchant").LAST_BAG do
    for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do noteCarried(best, bag, slot) end
  end
  return best
end

-- The kinds whose best carried item is at least TR.MEAL_GAP levels under yours, with that level.
local function farUnder(best, level)
  local out = {}
  for kind, at in pairs(best) do
    if level - at >= TR.MEAL_GAP then out[kind] = at end
  end
  return out
end

-- Notes a remembered merchant item as the pick for its kind when it beats what you carry (far: kind -> that level),
-- you can use it, and it beats the pick so far (picks: kind -> { level, name, entry }).
local function notePick(picks, far, level, id, entry)
  local kind = mealKind(id)
  local at, name = itemLevel(id)
  local floor = kind and far[kind]
  if not (floor and at and name) or at <= floor or at > level or at <= (picks[kind] and picks[kind].level or -1) then return end
  picks[kind] = { level = at, name = name, entry = entry }
end

-- The food and drink among the items vendor memory knows (its store's items), as a list of ids.
local function mealIDs(items)
  local out = {}
  for id in pairs(items) do
    if isMeal(id) then out[#out + 1] = id end
  end
  return out
end

-- The remembered food and drink: worked out again only when vendor memory's item count changes, so a bag change
-- doesn't walk the whole store (up to its 2,000 items).
local function rememberedMeals(store)
  if TR.mealCount ~= store.count then TR.mealList, TR.mealCount = mealIDs(store.items), store.count end
  return TR.mealList
end

-- The best food and water the merchants you know sell (vendor memory) for each kind in far.
local function mealPicks(far, level)
  local picks, store = {}, ns.GetModule("VendorMemory").Store()
  for _, id in ipairs(rememberedMeals(store)) do
    local list = store.items[id]
    if list and list[1] then notePick(picks, far, level, id, list[1]) end
  end
  return picks
end

-- The line's words for the kinds picked: one kind's level, or both.
local function mealText(shown, far)
  if #shown == 2 then return ns.Format(L["Your water is for level {water}, your food for level {food}"], far) end
  return ns.Format(TR.MEAL_TEXT[shown[1]], { level = far[shown[1]] })
end

-- The reason for the kinds a merchant you know sells better of: where to buy under it; its figure grows when a better
-- one becomes known.
local function mealLine(far, picks)
  local shown, places, figure = {}, {}, 0
  for _, kind in ipairs(TR.MEAL_ORDER) do
    local p = picks[kind]
    if p then
      shown[#shown + 1], figure = kind, figure + p.level
      places[#places + 1] = ns.Format(L["{item} at {merchant}"], { item = p.name, merchant = ns.GetModule("VendorMemory").Text(p.entry) })
    end
  end
  if #shown > 0 then return { text = mealText(shown, far), where = table.concat(places, "; "), figure = figure } end
end

-- Food or water far under your level, when a merchant you know sells a better one you can use.
local function mealReason()
  local level = ns.PlainNumber(ns.Client.Call("UnitLevel", "player"))
  if not (level and bagsReadable()) then return nil end
  local far = farUnder(carriedMeals(), level)
  if next(far) == nil then return nil end
  return mealLine(far, mealPicks(far, level))
end

-- A profession at its cap ----------------------------------------------------------------------------

-- Your skills at their cap, as { name, rank }: the skill list's lines (C_SkillInfo, WoW Forever's), headers and hidden
-- values left out. A collapsed header hides its lines, and they are not opened here.
local function skillsAtCap()
  local out = {}
  for i = 1, ns.PlainNumber((ns.CallIf(C_SkillInfo, "GetNumSkillLines"))) or 0 do
    local info = ns.PlainTable(ns.CallIf(C_SkillInfo, "GetSkillLineInfo", i))
    local name, rank, top = info and ns.PlainText(info.name), info and ns.PlainNumber(info.rank), info and ns.PlainNumber(info.maxRank)
    if name and rank and top and info.isHeader == false and top > 0 and rank >= top then out[#out + 1] = { name = name, rank = rank } end
  end
  return out
end

-- The skills at their cap whose next step a trainer you visited teaches (trainer memory), as "Tailoring 150", and the
-- first one's step.
local function cappedWithStep(SR, level)
  local capped, first = {}, nil
  for _, skill in ipairs(skillsAtCap()) do
    local step = SR.NextStep(skill.name, skill.rank, level)
    if step then capped[#capped + 1], first = skill.name .. " " .. skill.rank, first or step end
  end
  return capped, first
end

-- A profession at its cap, and a trainer you know teaches the next step (while trainer memory is on).
local function craftReason()
  local SR, level = running("SpellRanks"), ns.PlainNumber(ns.Client.Call("UnitLevel", "player"))
  if not (SR and SR.settings.trainerMemory and level) then return nil end
  local list, step = cappedWithStep(SR, level)
  if #list == 0 then return nil end
  local where = SR.Where(step)
  return { text = ns.Format(L["At the skill cap: {names}"], { names = TR.Names(list) }), figure = #list,
    where = where and ns.Format(L["A trainer you know teaches the next step: {where}"], { where = where }) }
end

-- Notes your other characters left you (Where to get it: send them an item), with the mailbox's Show.
local function noteReason()
  local notes, names = ns.WhereToGet.MyNotes(), {}
  if #notes == 0 then return nil end
  for i, n in ipairs(notes) do names[i] = ns.Format(L["{count} {item} to {name}"], { count = n.n, item = ns.ItemName(n.id), name = n.to or "?" }) end
  local one, many = L["1 note from your characters: send by mail"], L["{count} notes from your characters: send by mail"]
  return { text = TR.Counted(#notes, one, many), where = TR.Names(names), figure = #notes, place = mailboxHere() }
end

-- The reasons in the order they are listed; past TR.MOST the later ones drop. Running out of ammo stops you
-- fighting, so it follows worn gear; food and water follow Keep stocked; a profession's cap comes next, as you can
-- play on without it, and notes from your other characters last.
TR.REASONS = { trainerReason, sellReason, durabilityReason, ammoReason, stockReason, mealReason, auctionReason, mailReason,
  questReason, craftReason, noteReason }

-- Whether the reason in place `slot` stays off the card: set aside at a figure it hasn't grown past. A reason that went
-- away or grew forgets it was set aside, so it comes back.
local function setAside(slot, r)
  local was = TR.aside[slot]
  if was and r and r.figure <= was then return true end
  TR.aside[slot] = nil
  return false
end

-- The reasons to go to town now, at most TR.MOST, as { text, where, figure, slot } (slot: its place in TR.REASONS),
-- leaving out those set aside; none while the module is off or in a fight.
function TR.Reasons()
  local out = {}
  if not (TR.scope and TR.scope:Running()) or ns.InCombat() then return out end
  for slot, reason in ipairs(TR.REASONS) do
    local r = #out < TR.MOST and reason()
    local kept = r ~= false and not setAside(slot, r)
    if kept and r then r.slot = slot out[#out + 1] = r end
  end
  return out
end

-- "Not for this reason": the reason in place `slot` leaves the card and the count until its figure grows or the
-- session ends; the strip and the card follow (in a fight, once it ends, so Test mode checks only out of one).
function TR.SetAside(slot)
  for _, r in ipairs(TR.reasons or {}) do
    if r.slot == slot then TR.aside[slot] = r.figure end
  end
  TR.Refresh()
  if not ns.InCombat() then ns.Witness("33.1208", not TR.Listed(slot), "the reason set aside is still on the card") end
end

-- Whether the reason in place `slot` is among the reasons as last worked out.
function TR.Listed(slot)
  for _, r in ipairs(TR.reasons or {}) do
    if r.slot == slot then return true end
  end
  return false
end

-- How many reasons there are, as last worked out (0 while off).
function TR.Count()
  return TR.reasons and #TR.reasons or 0
end

-- The count as the card's title and the notice list say it: "1 reason", "3 reasons".
function TR.CountText()
  return TR.Counted(TR.Count(), L["1 reason"], L["{count} reasons"])
end

-- The card --------------------------------------------------------------------------------------

-- The "Not for this reason" button's tooltip: what a click does.
local function asideTip(b)
  GameTooltip:SetOwner(b, "ANCHOR_RIGHT")
  GameTooltip:SetText(L["Not for this reason: it leaves the card until it grows, or until you log in again."], nil, nil, nil, nil, true)
  GameTooltip:Show()
end

-- Line i's "Not for this reason" button: a quiet cross at the card's right edge, beside the reason's first row; its
-- click sets aside the reason painted on that line (card.slots).
local function asideButton(i)
  local b = T.WindowControl(CreateFrame("Button", nil, TR.card), "CloseMark")
  b:SetScript("OnClick", ns.Guard("click town run not for this reason", function() TR.SetAside(TR.card.slots[i]) end))
  b:SetScript("OnEnter", ns.Guard("hover town run not for this reason", asideTip))
  b:SetScript("OnLeave", ns.Guard("leave town run not for this reason", function() GameTooltip:Hide() end))
  TR.card.asides[i] = b
end

-- Line i of the card: a font string that wraps inside the card, its "Not for this reason" button and its Show (Places).
local function cardLine(i)
  local fs = TR.card:CreateFontString(nil, "OVERLAY")
  fs:SetJustifyH("LEFT")
  TR.card.lines[i] = fs
  asideButton(i)
  TR.card.shows[i] = ns.Places.Button(TR.card)
  return fs
end

-- The card's lines: each reason (with its place in TR.REASONS, for its button), and under it where it points
-- (muted); a line when there are none. A reason's spot (Places) goes on its last line, for the Show button.
local function cardTexts(reasons)
  local out = {}
  for _, r in ipairs(reasons) do
    out[#out + 1] = { r.text, "text", r.slot, not r.where and r.place or nil }
    if r.where then out[#out + 1] = { r.where, "text2", nil, r.place } end
  end
  if #out == 0 then out[1] = { L["Nothing calls you to town right now."], "text2" } end
  return out
end

-- Line i's Show button (Places), for a line that points at a spot: `right` units in from the card's right edge, its top on
-- the line's top; returns the room it takes (none while hidden).
local function paintShow(i, line, y, right)
  local b = TR.card.shows[i]
  ns.Places.SetButton(b, line and line[4])
  if not b:IsShown() then return 0 end
  b:ClearAllPoints()
  b:SetPoint("TOPRIGHT", -right, -y)
  return b:GetWidth() + T.SPACE.gap
end

-- Line i's buttons, beside a reason's line y units down the card (their tops on the line's top), or hidden: the cross
-- at the right edge, Show left of it; the line's text stops short of them.
local function paintAside(i, line, y)
  local b, slot = TR.card.asides[i], line and line[3]
  TR.card.slots[i] = slot
  b:SetShown(slot ~= nil)
  b:SetPoint("TOPRIGHT", -TR.PAD, -y)
  local right = TR.PAD + (slot and (T.CONTROL.tile + TR.PAD) or 0)
  TR.card.lines[i]:SetWidth(TR.WIDTH - TR.PAD - right - paintShow(i, line, y, right))
end

-- Shows line i on its font string y units down the card, or hides it; returns the height it takes.
local function paintLine(i, line, y)
  local fs = TR.card.lines[i]
  fs:SetShown(line ~= nil)
  paintAside(i, line, y)
  if not line then return 0 end
  T.Text(fs, line[2] == "text" and "label" or "small", line[2])
  fs:SetText(line[1])
  fs:SetPoint("TOPLEFT", TR.PAD, -y)
  return math.max(line[2] == "text" and TR.ROW or 0, line[4] and T.CONTROL_H + T.SPACE.tight or 0, math.ceil(fs:GetStringHeight()) + T.SPACE.tight)
end

-- Paints the card from the reasons and sizes it to fit.
function TR.Paint()
  local card, lines, y = TR.card, cardTexts(TR.reasons or {}), TR.TOP
  for i = #card.lines + 1, #lines do cardLine(i) end
  for i = 1, #card.lines do y = y + paintLine(i, lines[i], y) end
  card.count:SetText(TR.CountText())
  card:SetHeight(y + TR.PAD)
end

-- The card: a floating panel in the notice lane's spot (/vg unlock moves the lane), hidden until called up, made once
-- a session.
local function buildCard()
  local f = CreateFrame("Frame", "Vanguard_TownRun", UIParent)
  T.Panel(f, { shadow = true })
  f:SetSize(TR.WIDTH, TR.TOP + TR.ROW + TR.PAD)
  f:SetClampedToScreen(true)
  f.lines, f.asides, f.slots, f.shows = {}, {}, {}, {}
  local parts = ns.WindowTitle(f, L["Town run"], { kind = "card", count = "", onClose = T.FadeOut, escape = true })
  f.count = parts.count
  f:Hide()
  return f
end

-- Test mode: the card shows the ammo forecast (docs/SMOKE-TEST.md 33.1221), or food or water far under your level or a
-- profession at its cap (33.1222).
local function witnessReasons()
  for _, r in ipairs(TR.reasons or {}) do
    local reason = TR.REASONS[r.slot]
    if reason == ammoReason then ns.Witness("33.1221") elseif reason == mealReason or reason == craftReason then ns.Witness("33.1222") end
  end
end

-- The lane's turn for the card: painted from the reasons as they are now and shown for a while; nothing once the
-- module stopped meanwhile, or when the reasons went while it waited and nobody asked for it (`asked`).
local function showCard(asked)
  if not TR.scope:Running() then return false end
  TR.Refresh()
  if TR.Count() == 0 and not asked then return false end
  TR.Paint()
  T.FadeIn(TR.card)
  ns.AutoHide(TR.card, TR.STAY)
  ns.WitnessFit("33.1160", TR.card)
  witnessReasons()
  return true
end

-- Puts the card in the notice lane (the reasons worked out again first); with none, only when asked for (`always`,
-- which shows it at once). Not in a fight, and not while the module is off.
function TR.Show(always)
  TR.Refresh()
  if not (TR.card and TR.scope:Running()) or ns.InCombat() or (TR.Count() == 0 and not always) then return end
  ns.Notices.Post({ key = "townrun", frame = TR.card, asked = always == true, title = L["Town run"], link = "run:town",
    text = TR.CountText(), show = showCard, args = { n = 1, always == true } })
end

-- The info strip's click on the count: the card, or away with it.
function TR.Toggle()
  if TR.card and TR.card:IsShown() then return T.FadeOut(TR.card) end
  TR.Show(true)
end

-- /vg town: the card, whatever the count.
function TR.Command()
  if not (TR.scope and TR.scope:Running()) then return ns.Chat(L["Town run is off (/vg > Modules)."]) end
  TR.Show(true)
end

-- Keeping it current ----------------------------------------------------------------------------

-- Works the reasons out again; the strip's count and a card on screen follow. In a fight the last count stays (no
-- reflow of the strip mid-fight); the fight's end works them out again.
function TR.Refresh()
  if ns.InCombat() then return end
  TR.reasons = TR.Reasons()
  ns.GetModule("InfoStrip").Paint("town")
  if TR.card and TR.card:IsShown() then TR.Paint() end
end

-- Something a reason reads changed: work them out again once the burst of events is over.
local function changed()
  ns.Soon("town run", TR.Refresh)
end

-- Login (not a reload): the card, when there are reasons.
local function onEnteringWorld(_, isLogin)
  changed()
  if isLogin == true then ns.Soon("town run login", TR.Show) end
end

-- You entered a resting place (a city or an inn): the card, when there are reasons.
local function onResting()
  if ns.PlainCall("IsResting") == true then TR.Show() end
end

-- You lost control of your character: a moment later, if it was a flight, the card.
local function onControlLost()
  if not ns.HasTimer() then return end
  C_Timer.After(TR.TAXI_WAIT, ns.Guard("timer town run flight", function()
    if ns.IsTrue(ns.Client.Call("UnitOnTaxi", "player")) then TR.Show() end
  end))
end

-- A fight started: the card goes (it would cover the screen), and the ammo forecast notes the count.
local function onFight()
  if TR.card then TR.card:Hide() end
  ammoFightStarted()
end

-- The events after which a reason may have changed.
TR.EVENTS = { "BAG_UPDATE_DELAYED", "UPDATE_INVENTORY_DURABILITY", "UPDATE_PENDING_MAIL", "MAIL_INBOX_UPDATE",
  "QUEST_LOG_UPDATE", "PLAYER_LEVEL_UP", "SPELLS_CHANGED", "TRAINER_CLOSED", "PLAYER_REGEN_ENABLED" }

-- Module entry point (Core/Modules.lua): the card (made once; the notice lane places it) and the listeners go through
-- the scope; the strip's count goes when it stops (Disable).
function TR.Enable(settings, scope)
  TR.settings = settings
  TR.card = scope:Frame(TR.card or buildCard())
  for _, event in ipairs(TR.EVENTS) do scope:On(event, changed) end
  scope:On("PLAYER_ENTERING_WORLD", onEnteringWorld)
  scope:On("PLAYER_UPDATE_RESTING", onResting)
  scope:On("PLAYER_CONTROL_LOST", onControlLost)
  scope:On("PLAYER_REGEN_DISABLED", onFight)
  changed()
end

-- The module stopped: the strip's count goes with it.
function TR.Disable()
  TR.reasons = nil
  ns.GetModule("InfoStrip").Paint("town")
end
