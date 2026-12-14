-- Auction helper, your auctions (Modules/AuctionHelper.lua holds the tabs,
-- the search queue, the scan and the slash commands; the rows sit on the
-- Posting tab's Your auctions card, a table under the card's toolbar): Check
-- undercuts asks for your auctions (ReadOwned) and checks each item's price
-- now, MarkUndercuts marks the ones someone else asks less for, and a line
-- on the toolbar says how many ("3 undercut"). Each
-- row's Cancel (its cost on hover) cancels one; Cancel next undercut
-- cancels the first undercut auction on each click and moves to the next.
-- With "check again" on, a post or a cancel checks them all again.
-- Each row says how its auction stands: up (your price per unit and
-- Cancel), sold (the amount), or expired (coming back by mail; once it is
-- in the bags, Relist puts it on the sell card through AH.TakeItem). The
-- rows stay while the house is closed, so an expired one is still there
-- after the walk to the mailbox.
--
-- Standing rules here: CancelAuction runs only inside a Cancel click (a
-- row's, or Cancel next undercut's: one auction per click); asking for your
-- auctions and each price check go through AH.Queue (one in flight, at most
-- 60 a minute); every price and quantity goes through ns.PlainNumber before
-- arithmetic; both paths work (a commodity's buyout is per unit, an item's
-- per auction; an auction waits for its item key info to say which); nothing writes into the game's frames.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- Your auctions: how many rows (until AH.Build counts them), and the table's columns: what the
-- price column says (your price per unit, sold and the amount, expired and where the item is),
-- and the room for a row's Cancel or Relist button (OWNED_BUTTON_W wide, wider for a longer translation); before them,
-- after Check undercuts, how many units others ask less for (Ahead of you: numbers only, no advice).
AH.OWNED_ROWS = 4
AH.OWNED_BUTTON_W = 60
AH.OWNED_COLUMNS = { { key = "ahead", title = L["Ahead"], width = 90, side = "RIGHT", role = "small", color = "bad" },
  { key = "price", title = L["Your price"], width = 96, side = "RIGHT", role = "number", color = "gold" },
  { key = "action", title = "", width = 64, side = "RIGHT", role = "small", color = "text" }, name = L["Item"] }
-- A row's status by Enum.AuctionStatus (Active 0, Sold 1; AuctionHouseDocumentation.lua); an
-- expired auction has no status of its own: AUCTION_HOUSE_AUCTIONS_EXPIRED says so.
AH.STATUS = { [0] = "active", [1] = "sold" }
-- Enum.AuctionHouseNotification's AuctionSold and AuctionExpired (AuctionHouseEnumsDocumentation.lua),
-- as AUCTION_HOUSE_SHOW_FORMATTED_NOTIFICATION gives them.
AH.SOLD_NOTE, AH.EXPIRED_NOTE = 4, 5
-- Check your auctions again after each post and cancel: off until switched on, since each
-- check is a search per item (Town and gear > Auction house).
AH.defaults.recheck = false

-- Your auctions ------------------------------------------------------------------------------

-- An auction's price per unit and the whole auction's, from its buyout (a commodity's buyout is
-- per unit, an item's per auction); nothing without a buyout, and false while the game has not
-- said what kind of item it is (guessing would price a commodity wrong).
local function prices(key, buyout, qty)
  if not buyout then return nil, nil end
  local info = C_AuctionHouse.GetItemKeyInfo(key)
  if not info then return false end
  if info.isCommodity then return buyout, buyout * qty end
  return math.floor(buyout / qty), buyout
end

-- One of your auctions as a row's data, or nil (one up without a buyout, or a number the client
-- hides, or one whose item key info has not come in yet). A sold one's amount is the whole auction's buyout, else the bid it sold on.
local function ownedAuction(a)
  local buyout, bid = AH.Buyout(a.buyoutAmount), ns.PlainNumber(a.bidAmount)
  local qty, id, status = ns.PlainNumber(a.quantity), ns.PlainNumber(a.auctionID), AH.STATUS[a.status]
  if not (status and qty and id) or qty < 1 or not (buyout or status == "sold" and bid) then return nil end
  local unit, total = prices(a.itemKey, buyout, qty)
  if unit == false then AH.ownedMissing = true return nil end
  return { id = id, key = a.itemKey, buyout = buyout, qty = qty, unit = unit, amount = total or bid, status = status }
end

-- Your auctions as the game lists them: up with a buyout, or sold. AH.ownedMissing says whether one was
-- left out for want of its item key info.
function AH.ReadOwned()
  local out = {}
  AH.ownedMissing = false
  for _, a in ipairs(C_AuctionHouse.GetOwnedAuctions() or {}) do out[#out + 1] = ownedAuction(a) end
  return out
end

-- True for an auction still up (neither sold nor expired).
local function up(a)
  return a.status ~= "sold" and a.status ~= "expired"
end

-- Your auctions as the game lists them now, each keeping its undercut mark (until the next check)
-- and a cancel on its way from the list before; the expired ones (the game drops them) stay at
-- the end until relisted.
local function keep(old, new)
  local was = {}
  for _, o in ipairs(old) do was[o.id] = o end
  for _, a in ipairs(new) do
    local o = was[a.id]
    was[a.id] = nil
    if o then a.undercut, a.cancelling, a.ahead = o.undercut, o.cancelling, o.ahead end
  end
  for _, o in ipairs(old) do if was[o.id] and o.status == "expired" then new[#new + 1] = o end end
  return new
end

-- A price check for each item among your auctions not yet in checked (one per item); checked gains them.
local function checkPrices(checked)
  for _, a in ipairs(AH.owned) do
    local id = a.key.itemID
    if not checked[id] then checked[id] = true AH.Queue({ sell = C_AuctionHouse.MakeItemKey(id), check = true }) end
  end
end

-- An item key's info came in: the auctions left out of the last read for lack of it are read again
-- (the client's cached list; no new search, so a check under way is untouched), shown and noted, and the
-- ones Check undercuts' round has not priced yet are checked (AH.checkedItems holds that round's items).
-- Nothing while the last read left none out (the info of browse and shop results comes in the same way).
function AH.OnOwnedInfo()
  if not AH.ownedMissing then return end
  AH.owned = keep(AH.owned, AH.ReadOwned())
  if AH.checkedItems then checkPrices(AH.checkedItems) end
  AH.PaintOwned()
  ns.AuctionLedger.OnOwned()
end

-- Check undercuts: asks for your auctions (their prices are checked when they come in).
function AH.CheckUndercuts()
  AH.checked = true
  AH.Queue({ owned = true })
  AH.PaintOwned()
end

-- The auction house closed: an undercut mark is a fact about the prices of that visit, so none outlives it (the
-- rows stay, expired ones too). Cancel next undercut waits for the next Check undercuts, which would otherwise
-- cancel an auction nobody undercuts any more, with no question when the game charges nothing.
function AH.ForgetUndercuts()
  for _, a in ipairs(AH.owned) do a.undercut, a.ahead = nil, nil end
  AH.checked = nil
end

-- After a post or a cancel, with "check again" on: your auctions are checked again (a check still
-- waiting is dropped first, so the searches never pile up).
function AH.Recheck()
  if not (AH.settings.recheck and AH.open) then return end
  AH.DropQueued("owned")
  AH.DropQueued("check")
  AH.CheckUndercuts()
end

-- Your auctions' events, through the helper's on: the list came in,
-- an auction was cancelled, one was posted (AUCTION_HOUSE_AUCTION_CREATED, the game's own signal
-- for addons), one ran out, and the game's notices (one sold or ran out).
function AH.ListenOwned(on)
  on("OWNED_AUCTIONS_UPDATED", AH.OnOwned)
  on("ITEM_KEY_ITEM_INFO_RECEIVED", function() ns.Soon("auction owned info", AH.OnOwnedInfo) end)
  on("AUCTION_CANCELED", AH.OnCanceled)
  on("AUCTION_HOUSE_AUCTION_CREATED", AH.Recheck)
  on("AUCTION_HOUSE_AUCTIONS_EXPIRED", AH.OnExpired)
  on("AUCTION_HOUSE_SHOW_FORMATTED_NOTIFICATION", AH.OnNotice)
end

-- Your auctions came in: kept and shown; after Check undercuts, each item's price is checked (a new round:
-- AH.checkedItems starts empty).
function AH.OnOwned()
  local s = AH.pending
  AH.owned = keep(AH.owned, AH.ReadOwned())
  if s and s.owned then
    AH.checkedItems = {}
    checkPrices(AH.checkedItems)
    AH.Done()
  end
  AH.PaintOwned()
end

-- An item's price check answered: each of your auctions of it is undercut when someone else
-- asks less per unit (a commodity's buyout is per unit, an item's per auction), and notes what is ahead of it.
function AH.MarkUndercuts(id, commodity, key)
  if AH.pending then AH.pending.answered = true end
  for _, a in ipairs(AH.owned) do
    if a.key.itemID == id and up(a) then
      a.unit = commodity and a.buyout or math.floor(a.buyout / a.qty)
      a.ahead = AH.Ahead(commodity, key, a.key.itemSuffix, a.unit)
      a.undercut = a.ahead ~= nil
    end
  end
  AH.PaintOwned()
end

-- True while Check undercuts' searches (your auctions, then each item's price) wait or run.
local function checking()
  local s = AH.pending
  if s and (s.owned or s.check) and not s.answered then return true end
  for _, q in ipairs(AH.queue) do if q.owned or q.check then return true end end
  return false
end

-- Whether this visit's Check undercuts has answered: your auctions came in and every price check has been read (the
-- undercut marks are then the whole story).
function AH.CheckAnswered()
  return AH.checked == true and AH.checkedItems ~= nil and not checking()
end

-- Seconds a cancel sent by Cancel next undercut counts as on its way. Past them with the auction still
-- listed, the game dropped or refused it, and the auction is offered again.
AH.CANCEL_WAIT = 5

-- Whether Cancel next undercut's cancel of auction a may still be on its way (sent under AH.CANCEL_WAIT ago).
local function onItsWay(a)
  return a.cancelling ~= nil and GetTime() - a.cancelling < AH.CANCEL_WAIT
end

-- The undercut auctions left to cancel (none already on its way), in the list's order.
local function undercuts()
  local out = {}
  for _, a in ipairs(AH.owned) do
    if a.undercut and not onItsWay(a) and up(a) then out[#out + 1] = a end
  end
  return out
end

-- The next undercut auction the game lets you cancel, or nil.
function AH.NextUndercut()
  for _, a in ipairs(undercuts()) do
    if C_AuctionHouse.CanCancelAuction(a.id) then return a end
  end
end

-- Says that a cancel went nowhere: the house closed, the auction can no longer be cancelled, or its cost changed.
local function nothingCancelled()
  ns.Chat(L["Nothing cancelled: the auction house closed or the auction changed."])
end

-- Cancels auction id when the house is open and the game still allows it; true when the cancel was sent,
-- else chat says nothing was.
local function sendCancel(id)
  if not (AH.open and C_AuctionHouse.CanCancelAuction(id)) then return nothingCancelled() end
  C_AuctionHouse.CancelAuction(id)
  return true
end

-- The item name of your auction id, or nil when the client has none cached or hides it.
local function ownedName(id)
  for _, a in ipairs(AH.owned) do
    if a.id == id then
      local info = C_AuctionHouse.GetItemKeyInfo(a.key)
      local name = info and info.itemName
      if not ns.IsSecret(name) and type(name) == "string" and name ~= "" then return name end
    end
  end
end

-- What the question before a paid cancel says: the item when it is named, and the cost or that the game would not say.
local function cancelQuestion(cost, name)
  local named = { item = name, money = cost and AP.Money(cost) }
  if not cost then
    local text = name and L["Cancel {item}? The game would not say what it costs."]
    return ns.Format(text or L["Cancel this auction? The game would not say what it costs."], named)
  end
  local text = name and L["Cancel {item}? It costs {money}."]
  return ns.Format(text or L["Cancel this auction? It costs {money}."], named)
end

-- The question's No handler: it only marks the question as this addon's, for AH.CloseCancelQuestion to find.
local function cancelDeclined() end

-- The auction house closed: its "Cancel auction?" question goes, as the game closes its own popup.
function AH.CloseCancelQuestion()
  ns.CancelAsk(cancelDeclined)
end

-- The auction house closed: the round of checks, the undercut marks and the cancel question are forgotten.
function AH.ForgetChecks()
  AH.checkedItems = nil
  AH.ForgetUndercuts()
  AH.CloseCancelQuestion()
end

AH.OnClose(AH.ForgetChecks)

-- Whether a cancel is still what the question said: the house open, the auction cancellable, the same cost.
local function stillAsked(id, cost)
  return AH.open and C_AuctionHouse.CanCancelAuction(id) and ns.PlainNumber(C_AuctionHouse.GetCancelCost(id)) == cost
end

-- Cancels auction id from a click, then runs onSent. A cancel that costs anything, or whose cost the game
-- hides, asks first (the game's own CANCEL_AUCTION always does); the Yes click is the click the cancel needs.
local function cancelOrAsk(id, onSent)
  local cost = ns.PlainNumber(C_AuctionHouse.GetCancelCost(id))
  if cost == 0 then return sendCancel(id) and onSent() end
  local question = cancelQuestion(cost, ownedName(id))
  -- Yes checks the house, the auction and its cost again, then cancels.
  local function stillSame() return stillAsked(id, cost) end
  local function cancelIt() if sendCancel(id) then onSent() end end
  ns.Irreversible({ question = question, yes = L["Cancel auction"], no = cancelDeclined, gone = nothingCancelled, still = stillSame, act = cancelIt })
end

-- The row of auction id and its place in the list, or nil.
local function findOwned(id)
  id = ns.PlainNumber(id)
  if not id then return end
  for i, a in ipairs(AH.owned) do
    if a.id == id then return a, i end
  end
end

-- Marks auction id as on its way (for AH.CANCEL_WAIT). It looks the row up when the cancel is sent, because
-- the list may have been read again (new row tables) while a question was open.
local function markSent(id)
  local a = findOwned(id)
  if a then a.cancelling = GetTime() end
  AH.PaintOwned()
end

-- Cancel (the row's click, never a timer or an event): cancels one of your auctions if the game allows it,
-- after a question when that costs anything. Marked as on its way (for AH.CANCEL_WAIT) as Cancel next
-- undercut's is, so a second click on the row cannot send or ask again.
function AH.Cancel(id)
  local a = findOwned(id)
  if not id or (a and onItsWay(a)) then return end
  if not C_AuctionHouse.CanCancelAuction(id) then return nothingCancelled() end
  cancelOrAsk(id, function() markSent(id) end)
end

-- Cancel next undercut (the button's click, never a timer or an event): cancels one auction, the
-- next undercut one, marked as on its way (for AH.CANCEL_WAIT) so the next click takes the one after.
-- A cancel that costs anything asks first, and is marked once it is sent.
function AH.CancelNext()
  local a = AH.NextUndercut()
  if not a then return end
  cancelOrAsk(a.id, function() markSent(a.id) end)
end

-- An auction was cancelled: its row goes (and with "check again" on, the rest are checked again).
function AH.OnCanceled(_, id)
  local _, i = findOwned(id)
  if i then table.remove(AH.owned, i) end
  AH.PaintOwned()
  AH.Recheck()
end

-- An auction ran out (AUCTION_HOUSE_AUCTIONS_EXPIRED): its row stays, as expired, until relisted.
function AH.OnExpired(_, id)
  local a = findOwned(id)
  if a then a.status = "expired" end
  AH.PaintOwned()
end

-- The game's notice about an auction (AUCTION_HOUSE_SHOW_FORMATTED_NOTIFICATION: the notice, its
-- text and, when it has one, the auction): one of yours sold, or ran out.
function AH.OnNotice(_, note, _, id)
  local a = findOwned(id)
  if not a then return end
  a.status = note == AH.SOLD_NOTE and "sold" or note == AH.EXPIRED_NOTE and "expired" or a.status
  AH.PaintOwned()
end

-- The first bag slot (the backpack to bag AH.LAST_BAG) holding the item of an item key, with its
-- level and suffix, not locked and one the house takes (the sell card's own tests), as an
-- ItemLocation, or nil. A bound copy of the same item is passed over.
function AH.FindInBags(key)
  local sale = { id = key.itemID, key = key }
  for bag = 0, AH.LAST_BAG do
    for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do
      local loc = AH.Holds(sale, bag, slot)
      if loc and C_AuctionHouse.IsSellItemValid(loc, false) then return loc end
    end
  end
end

-- Relist (an expired row's click): once the item is back in the bags, the item goes on the sell
-- card (the sell card's own TakeItem, which checks its price now) and then its row goes. A card that
-- refuses the item leaves the row.
function AH.Relist(id)
  local a, i = findOwned(id)
  local loc = a and AH.FindInBags(a.key)
  if not (loc and AH.TakeItem(loc)) then return end
  table.remove(AH.owned, i)
  AH.PaintOwned()
end

-- An auction's item name ("item 123" until the client knows it), icon and quality.
local function itemLook(key)
  local info = C_AuctionHouse.GetItemKeyInfo(key)
  return info and info.itemName or ns.Format(L["item {id}"], { id = key.itemID }), info and info.iconFileID or AH.UNKNOWN_ICON,
    info and info.quality
end

-- What is ahead of an auction, in words: the lots and units cheaper, and how far under it the cheapest is; nil for none.
local function aheadText(a)
  local ahead = a and a.ahead
  if not ahead then return nil end
  local values = { lots = ahead.lots, units = ahead.units, money = AP.Money(ahead.by) }
  if ahead.lots == 1 then return ns.Format(L["Ahead of you: {units} units in one listing, {money} under yours"], values) end
  return ns.Format(L["Ahead of you: {units} units in {lots} listings, the cheapest {money} under yours"], values)
end

-- A tooltip on b: what a click does, what is ahead of the auction, and what cancelling auction id costs (when the game says).
local function costTip(b, title, id)
  local cost, ahead = ns.PlainNumber(C_AuctionHouse.GetCancelCost(id)), aheadText(findOwned(id))
  GameTooltip:SetOwner(b, "ANCHOR_RIGHT")
  GameTooltip:SetText(title)
  if ahead then GameTooltip:AddLine(ahead, T.RGB("text2")) end
  if cost then GameTooltip:AddLine(ns.Format(L["Costs {money}"], { money = AP.Money(cost) }), T.RGB("text2")) end
  GameTooltip:Show()
end

-- Cancel's tooltip: what cancelling costs.
local function cancelTip(b)
  costTip(b, L["Cancel this auction"], b:GetParent().id)
end

-- Cancel next undercut's tooltip: the auction it cancels next, and what that costs.
local function nextTip(b)
  local a = AH.NextUndercut()
  if a then costTip(b, ns.Format(L["Cancel {item}"], { item = (itemLook(a.key)) }), a.id) end
end

-- What a row's price column says, and in which color: your price per unit while up, "sold" and
-- the amount, or "expired" and where the item is (coming back by mail, or in the bags).
local function statusText(a, home)
  if a.status == "sold" then return ns.Format(L["sold · {money}"], { money = AP.Money(a.amount) }), "good" end
  if a.status == "expired" then return home and L["expired · in bags"] or L["expired · by mail"], "text2" end
  return AP.Money(a.unit), "gold"
end

-- A row's red flag (undercut, while up) and its button: Cancel while up, Relist once expired
-- (working when the item is back in the bags); a sold row has none.
local function paintActions(r, a, home)
  r.flag:SetShown(a.undercut == true and up(a))
  r.cancel:SetShown(up(a))
  r.relist:SetShown(a.status == "expired")
  if home then r.relist:Enable() else r.relist:Disable() end
  T.Color(r.relist.text, home and "text" or "disabled")
end

-- The price column's text, shrunk to the column when a long translation's status line is wider than it.
local function paintPrice(fs, color, text)
  T.Color(fs, color):SetText(text)
  fs:SetWidth(AH.OWNED_COLUMNS[2].width - 4)
  AH.ShrinkToRoom(fs)
end

-- An auction's row: the item, what the price column says by status, the flag and the button.
local function paintOwnedRow(r, a)
  local name, icon, quality = itemLook(a.key)
  local home = a.status == "expired" and AH.FindInBags(a.key) ~= nil
  local text, color = statusText(a, home)
  r.id = a.id
  r.icon:SetTexture(icon)
  AH.FitName(r.name, name)
  AH.PaintName(r.name, quality)
  r.cells.ahead:SetText(a.ahead and up(a) and ns.Format(L["{count} ahead"], { count = a.ahead.units }) or "")
  paintPrice(r.cells.price, color, text)
  paintActions(r, a, home)
end

-- Paints your auctions again in AH.SEND_GAP seconds (one wait at a time) while a check runs: its
-- last search may give up without an answer, and the line then still has to say how many are undercut.
local function paintLater()
  if AH.paintWait then return end
  AH.paintWait = true
  C_Timer.After(AH.SEND_GAP, ns.Guard("timer repaint owned", function() AH.paintWait = false AH.PaintOwned() end))
end

-- The summary of a check: nothing before one, "checking..." while one runs, then how many are undercut.
local function summaryText(checked, busy, undercutCount)
  if not checked then return "" end
  if busy then return L["checking..."] end
  if undercutCount > 0 then return ns.Format(L["{count} undercut"], { count = undercutCount }) end
  return L["none undercut"]
end

-- The heading's count: how many auctions are listed, then the check's summary (summaryText) once you've
-- checked: "12 · 1 undercut".
local function countText(total, summary)
  if total == 0 then return summary end
  if summary == "" then return tostring(total) end
  return ns.Format(L["{count} · {note}"], { count = total, note = summary })
end

-- The heading's count once you've checked (see countText), and
-- Cancel next undercut, which works while an undercut auction is left to cancel.
local function paintNext(c)
  local busy, n, nextOne = checking(), #undercuts(), AH.NextUndercut()
  if busy then paintLater() end
  c.count:SetText(countText(#AH.owned, summaryText(AH.checked, busy, n)))
  if nextOne then c.cancelNext:Enable() else c.cancelNext:Disable() end
  T.Color(c.cancelNext.text, nextOne and "text" or "disabled")
end

-- The status line while there are no rows, an empty-state line (the table's second return): what Check
-- undercuts does, or that none are up.
local function ownedStatus()
  if #AH.owned > 0 then return "" end
  return AH.checked and L["No auctions of yours are up."] or L["Check undercuts lists your auctions and marks the ones someone asks less for."], true
end

-- Your auctions from the table's scroll offset, and the toolbar's line and button; the Front desk's line follows.
function AH.PaintOwned()
  local c = AH.ownedCard
  if not c then return end
  c.table:SetItems(AH.owned)
  c.table:SetStatus(ownedStatus())
  paintNext(c)
  AH.DeskChanged()
end

-- A button whose tooltip says what it costs (Cancel and Cancel next undercut), T.CONTROL_H high.
local function costButton(parent, text, onClick, width, tip)
  local b = W.Button(parent, text, onClick, width)
  b:SetHeight(T.CONTROL_H)
  b:HookScript("OnEnter", ns.Guard("cost tip", tip))
  b:HookScript("OnLeave", ns.Guard("cost tip", function() GameTooltip:Hide() end))
  return b
end

-- An auction row's buttons, at its right: Cancel (its cost on hover) and Relist in the same place, each as wide as
-- its label needs.
local function ownedButtons(r)
  r.cancel = costButton(r, L["Cancel"], function(self) AH.Cancel(self:GetParent().id) end, AH.OWNED_BUTTON_W, cancelTip)
  r.relist = W.Button(r, L["Relist"], function(self) AH.Relist(self:GetParent().id) end, AH.OWNED_BUTTON_W)
  for _, b in ipairs({ r.cancel, r.relist }) do ns.WidenToLabel(b):SetHeight(T.CONTROL_H) b:SetPoint("RIGHT", 0, 0) end
end

-- The action column as wide as the wider of Cancel and Relist plus its room beside them, so a translation's longer
-- label moves the price column left instead of running over it; the name column takes what is left.
local function fitActionColumn(t)
  local r, action = t.rows[1], AH.OWNED_COLUMNS[3]
  local need = math.max(r.cancel:GetWidth(), r.relist:GetWidth()) - AH.OWNED_BUTTON_W
  if need > 0 then action.width = action.width + need t:SetColumns(AH.OWNED_COLUMNS) end
end

-- The count sits in the card's foot row, after Cancel next undercut and up to the card's right edge, fitted to that room on one
-- line (a long translation shrinks, then ends in "..."): the card is narrow beside the bag view, so the count no longer
-- shares the table's heading line, and it never shares the heading with the buttons either. The room is the button's
-- height (the button sits on the card's foot), so the count centres on the button's label.
local function countLine(c)
  local room = CreateFrame("Frame", nil, c)
  room:SetPoint("TOPLEFT", c.cancelNext, "TOPRIGHT", T.SPACE.gap, 0)
  room:SetPoint("BOTTOMRIGHT", c, "BOTTOMRIGHT", 0, 0)
  c.count:ClearAllPoints()
  T.FitText(ns.SingleLine(c.count), room, 0)
end

-- The card's toolbar: Check undercuts at the right of the heading, and Cancel next undercut (what it cancels next and the cost
-- on hover) in a row of its own at the card's foot, under the table (the card is narrow beside the bag view), each as wide as its
-- label needs (the count is on the table's heading line, countLine).
local function toolbar(c)
  c.check = ns.WidenToLabel(W.Button(c, L["Check undercuts"], function() AH.CheckUndercuts() end, 120))
  c.check:SetHeight(T.CONTROL_H)
  c.check:SetPoint("TOPRIGHT", 0, 2)
  c.cancelNext = ns.WidenToLabel(costButton(c, L["Cancel next undercut"], function() AH.CancelNext() end, 140, nextTip))
  c.cancelNext:SetPoint("BOTTOMLEFT", 0, 0)
end

-- The Your auctions card on a column, from y (h tall): the toolbar, and the rows as a table
-- (the undercut flag in red, each row's Cancel or Relist at its right; the wheel scrolls).
function AH.BuildOwned(column, y, h)
  local c = AH.Card(column, L["Your auctions"], y, h, "")
  AH.ownedCard = c
  toolbar(c)
  c.table = AH.Table(c, AH.OWNED_COLUMNS, AH.OWNED_ROWS, { flag = "bad", paintRow = paintOwnedRow })
  AH.TableUnder(c.table, c)
  for _, r in ipairs(c.table.rows) do ownedButtons(r) end
  fitActionColumn(c.table)
  countLine(c)
end
