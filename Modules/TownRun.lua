-- Town run: is it worth going to town yet? Vanguard works out the reasons from what it already knows about your
-- play, at most seven of them:
--   * spells waiting at your trainer (trainer memory, Modules/SpellRanks.lua: what you can learn at your level and
--     don't know yet, what it costs, and the trainer you saw last);
--   * full bags and what your grays and sell list fetch at a merchant (Modules/Merchant.lua);
--   * worn gear (your most worn item at half durability or less);
--   * Keep stocked items you are short of (Modules/Errands.lua);
--   * auctions that ended and wait at the mailbox (the sales ledger, Modules/AuctionLedger.lua);
--   * mail waiting (the game says only that some waits, so that line has no count);
--   * quests in your log that are ready to turn in.
-- The count shows on the info strip under the minimap ("Town 5"), and a card lists the reasons with their figures
-- when you log in, enter a city or an inn, and take a flight, and when you click the count. The card is a notice: it
-- shows in the notice lane's spot, one notice at a time (Core/Notices.lua). Each reason on the card has a quiet cross,
-- "Not for this reason": it leaves the card and the count until its figure grows (more gold of grays, lower
-- durability, more items short) or the session ends (a login or a /reload). One switch; no new saved data. Nothing
-- is read in combat that could be hidden, and a value the client hides is left out.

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

-- A count's words: the first form for one, the second for any other number; values fills the rest of both.
local function counted(n, one, many, values)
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

-- The first TR.NAMES names, then "and N more".
local function names(list)
  local shown = table.concat({ unpack(list, 1, math.min(#list, TR.NAMES)) }, ", ")
  if #list <= TR.NAMES then return shown end
  return ns.Format(L["{names} and {count} more"], { names = shown, count = #list - TR.NAMES })
end

-- The reasons ---------------------------------------------------------------------------------

-- What a list of trainer services costs in all.
local function costOf(list)
  local sum = 0
  for _, s in ipairs(list) do sum = sum + (s.cost or 0) end
  return sum
end

-- The service seen most lately, for "the trainer you used".
local function latest(list)
  local best = list[1]
  for _, s in ipairs(list) do
    if (s.t or 0) > (best.t or 0) then best = s end
  end
  return best
end

-- Spells you can learn now and don't know, from trainer memory (on WoW Forever, while it remembers).
local function trainerReason()
  local SR, level = running("SpellRanks"), ns.PlainNumber(ns.Client.Call("UnitLevel", "player"))
  if not (SR and SR.settings.trainerMemory and level) then return nil end
  local list = SR.Waiting(level)
  if #list == 0 then return nil end
  local where = SR.Where(latest(list))
  local one, many = L["1 spell waiting at your trainer · {money}"], L["{count} spells waiting at your trainer · {money}"]
  return { text = counted(#list, one, many, { money = money(costOf(list)) }),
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
  local text = counted(free, one, many, { money = money(worth) })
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
  return { text = ns.Format(L["Keep stocked: {count} short"], { count = #short }), where = names(short), figure = #short }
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

-- Auctions that ended (while the auction helper keeps its ledger).
local function auctionReason()
  local n = running("AuctionHelper") and endedAuctions()
  if not n or n.sold + n.back == 0 then return nil end
  local one, many = L["1 auction ended: {sold} sold, {back} came back"], L["{count} auctions ended: {sold} sold, {back} came back"]
  return { text = counted(n.sold + n.back, one, many, n), figure = n.sold + n.back }
end

-- Mail waiting: the game says only that some waits, so the line has no count.
local function mailReason()
  if ns.PlainCall("HasNewMail") == true then return { text = L["Mail is waiting"], figure = 1 } end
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
  return { text = counted(n, L["1 quest ready to turn in"], L["{count} quests ready to turn in"]), figure = n }
end

-- The reasons in the order they are listed.
TR.REASONS = { trainerReason, sellReason, durabilityReason, stockReason, auctionReason, mailReason, questReason }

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
-- session ends; the strip and the card follow.
function TR.SetAside(slot)
  for _, r in ipairs(TR.reasons or {}) do
    if r.slot == slot then TR.aside[slot] = r.figure end
  end
  TR.Refresh()
end

-- How many reasons there are, as last worked out (0 while off).
function TR.Count()
  return TR.reasons and #TR.reasons or 0
end

-- The count as the card's title and the notice list say it: "1 reason", "3 reasons".
function TR.CountText()
  return counted(TR.Count(), L["1 reason"], L["{count} reasons"])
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

-- Line i of the card: a font string that wraps inside the card, and its "Not for this reason" button.
local function cardLine(i)
  local fs = TR.card:CreateFontString(nil, "OVERLAY")
  fs:SetJustifyH("LEFT")
  TR.card.lines[i] = fs
  asideButton(i)
  return fs
end

-- The card's lines: each reason (with its place in TR.REASONS, for its button), and under it where it points
-- (muted); a line when there are none.
local function cardTexts(reasons)
  local out = {}
  for _, r in ipairs(reasons) do
    out[#out + 1] = { r.text, "text", r.slot }
    if r.where then out[#out + 1] = { r.where, "text2" } end
  end
  if #out == 0 then out[1] = { L["Nothing calls you to town right now."], "text2" } end
  return out
end

-- Line i's button, beside a reason's line y units down the card (its top on the line's top), or hidden; the line's
-- text stops short of it.
local function paintAside(i, line, y)
  local b, slot = TR.card.asides[i], line and line[3]
  TR.card.slots[i] = slot
  b:SetShown(slot ~= nil)
  b:SetPoint("TOPRIGHT", -TR.PAD, -y)
  local room = TR.WIDTH - 2 * TR.PAD - (slot and (T.CONTROL.tile + TR.PAD) or 0)
  TR.card.lines[i]:SetWidth(room)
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
  return math.max(line[2] == "text" and TR.ROW or 0, math.ceil(fs:GetStringHeight()) + T.SPACE.tight)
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
  f.lines, f.asides, f.slots = {}, {}, {}
  local parts = ns.WindowTitle(f, L["Town run"], { kind = "card", count = "", onClose = T.FadeOut, escape = true })
  f.count = parts.count
  f:Hide()
  return f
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
  ns.Witness("33.1160", TR.card:IsShown(), "the Town run card did not show")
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

-- A fight started: the card goes (it would cover the screen).
local function onFight()
  if TR.card then TR.card:Hide() end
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
