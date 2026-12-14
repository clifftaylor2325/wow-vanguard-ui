-- Auction workbench, the Ledger page (Modules/AuctionWorkbench.lua is the host it sits on, Modules/AuctionLedger.lua keeps
-- the records it shows): what became of your auctions and what you bought, by day or by item (design D8):
--   * Each group (a day, or an item) is a section header (small muted capitals, as every list's section header is: design
--     principles 6.6) with the group's sales after the house's cut, and under it that group's records, newest first: a sale,
--     a purchase, an expiry, a cancel or a deposit paid at posting. A sale shows what the invoice in the mail says it
--     brought after the house's cut (a sale only the house has told of shows what it sold for, until its mail is read).
--   * The line under the table adds it all up: sold after the cut, bought, the deposits paid, expired and cancelled.
--     Nothing is netted against it: no cost is guessed for farmed or crafted goods, and no deposit is added back for an
--     expiry or a cancel (guide sites dispute whether the game returns one), so there is no profit figure.
--   * It reads the ledger's records (up to AL.MAX for AL.MAX_AGE days, purchases and deposits among them) and sends nothing to
--     the house; it is painted when it shows and when the ledger changes while it is shown.
--   * The ledger anywhere: the same table in a window of its own (AH.ToggleLedger: /vg ah ledger, Open the ledger in the
--     options window, a click on the info strip's auction sales), away from the house and in a fight too, with a third
--     view, your auctions as the ledger last saw them up (AL.Book().open). Read only.
--
-- Standing rules here: nothing protected is touched, and no number or name is read from the client except through the
-- ledger, which has already put each through ns.PlainNumber and ns.IsSecret.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")
local AL = ns.AuctionLedger

local AB = {}
ns.AuctionBook = AB

-- The view the page opens on ("day" or "item").
AH.bookView = "day"

-- Numbers ---------------------------------------------------------------------------------------

-- What a sale brought after the house's cut: its price less the cut its invoice names (the whole price while no mail
-- has been read for it).
function AB.Net(r)
  return r.amount - (r.cut or 0)
end

-- How each kind of record adds to the totals (units for the items, copper for the money).
AB.TALLY = {
  -- A sale: its units and what it brought after the cut.
  sold = function(t, r) t.sold, t.net = t.sold + r.qty, t.net + AB.Net(r) end,
  -- A purchase: its units and what was paid.
  bought = function(t, r) t.bought, t.paid = t.bought + r.qty, t.paid + r.amount end,
  -- A deposit paid when an auction went up.
  posted = function(t, r) t.deposits = t.deposits + r.amount end,
  -- Units that ran out.
  expired = function(t, r) t.expired = t.expired + r.qty end,
  -- Units taken back.
  cancelled = function(t, r) t.cancelled = t.cancelled + r.qty end,
}

-- The records added up: { sold, net, bought, paid, deposits, expired, cancelled }.
function AB.Totals(records)
  local t = { sold = 0, net = 0, bought = 0, paid = 0, deposits = 0, expired = 0, cancelled = 0 }
  for _, r in ipairs(records) do
    local add = AB.TALLY[r.kind]
    if add then add(t, r) end
  end
  return t
end

-- The line under the table for records: the totals, or nothing while there are none.
function AB.Summary(records)
  if #records == 0 then return "" end
  local t = AB.Totals(records)
  return ns.Format(L["Sold {sold}, {net} after the cut · Bought {bought}, {paid} · Deposits {deposits} · Expired {expired} · Cancelled {cancelled}"], {
    sold = t.sold, net = AP.Money(t.net), bought = t.bought, paid = AP.Money(t.paid), deposits = AP.Money(t.deposits),
    expired = t.expired, cancelled = t.cancelled })
end

-- The rows ----------------------------------------------------------------------------------------

-- A record's item as the page names it.
local function itemName(r)
  return r.name or L["Unknown item"]
end

-- What a view groups a record by: its key and the text of its header.
AB.GROUPS = {
  -- The computer's day it was noted on, as "today", "yesterday" or "3 days ago".
  day = function(r) return AP.LocalDay(r.t), AP.Ago(r.t) end,
  -- The item's name.
  item = function(r) return itemName(r), itemName(r) end,
}

-- How a view orders its groups: the newest day first, the items by name.
AB.ORDER = {
  -- Newest day first.
  day = function(a, b) return a.key > b.key end,
  -- Alphabetical.
  item = function(a, b) return a.key < b.key end,
}

-- The records in groups by the view, newest record first in each: { key, text, records }, in the view's order.
local function grouped(records, view)
  local groups, byKey = {}, {}
  for i = #records, 1, -1 do
    local key, text = AB.GROUPS[view](records[i])
    byKey[key] = byKey[key] or { key = key, text = text, records = {} }
    if #byKey[key].records == 0 then groups[#groups + 1] = byKey[key] end
    table.insert(byKey[key].records, records[i])
  end
  table.sort(groups, AB.ORDER[view])
  return groups
end

-- What a record adds to its group's header: a sale its units, what it brought and one auction sold; an expiry one auction
-- that came back; a deposit what it cost.
local function tallyHead(head, r)
  if r.kind == "sold" then head.units, head.net, head.sold = head.units + r.qty, head.net + AB.Net(r), head.sold + 1 end
  if r.kind == "expired" then head.expired = head.expired + 1 end
  if r.kind == "posted" then head.deposits = head.deposits + r.amount end
end

-- A group's rows after its header: its records, the header counting the sales, expiries and deposits among them.
local function addGroup(items, g)
  local head = { header = g.text, units = 0, net = 0, sold = 0, expired = 0, deposits = 0 }
  items[#items + 1] = head
  for _, r in ipairs(g.records) do
    items[#items + 1] = { record = r }
    tallyHead(head, r)
  end
end

-- A header's text: the group's name, then what sells ("sold 7 of 8", auctions sold of those that sold or came back) and
-- the deposits it paid, when it has them.
function AB.HeaderText(head)
  local parts = { head.header }
  local ended = head.sold + head.expired
  if ended > 0 then parts[#parts + 1] = ns.Format(L["sold {sold} of {total}"], { sold = head.sold, total = ended }) end
  if head.deposits > 0 then parts[#parts + 1] = ns.Format(L["deposits {money}"], { money = AP.Money(head.deposits) }) end
  return table.concat(parts, " · ")
end

-- The table's items for the records in a view: each group's header, then its records.
function AB.Items(records, view)
  local items = {}
  for _, g in ipairs(grouped(records, view)) do addGroup(items, g) end
  return items
end

-- Painting ---------------------------------------------------------------------------------------

-- What a record's kind is called in the table.
AB.WHAT = { sold = L["Sold"], bought = L["Bought"], expired = L["Expired"], cancelled = L["Cancelled"], posted = L["Deposit"] }

-- The copper a kind of record shows (none for an expiry or a cancel: nothing was paid or received).
AB.MONEY = {
  -- What a sale brought after the cut.
  sold = AB.Net,
  -- What was paid.
  bought = function(r) return r.amount end,
  -- The deposit.
  posted = function(r) return r.amount end,
}

-- A record's row: the item, what it was, how many, the money and when.
local function paintEntry(r, rec)
  local money = AB.MONEY[rec.kind]
  T.Text(r.name, "label", "text")
  r.icon:SetTexture(nil)
  r.name:SetText(itemName(rec))
  r.cells.what:SetText(AB.WHAT[rec.kind] or "")
  r.cells.qty:SetText(ns.Format(L["x {count}"], { count = rec.qty }))
  T.Color(r.cells.amount, rec.kind == "sold" and "gold" or "text2"):SetText(money and AP.Money(money(rec)) or "")
  r.cells.time:SetText(AP.Ago(rec.t))
end

-- A group's header row: its name and what sells as a section header (AB.HeaderText), and the units it sold and what they
-- brought after the cut.
local function paintHeader(r, head)
  local sold = head.units > 0
  r.icon:SetTexture(nil)
  T.SetText(T.Text(r.name, "section", "muted"), AB.HeaderText(head))
  r.cells.what:SetText("")
  r.cells.qty:SetText(sold and ns.Format(L["x {count}"], { count = head.units }) or "")
  T.Color(r.cells.amount, "gold"):SetText(sold and AP.Money(head.net) or "")
  r.cells.time:SetText("")
end

-- One of your auctions as last seen: the item, how many, its price each and when it was first seen up.
local function paintOpen(r, a)
  T.Text(r.name, "label", "text")
  r.icon:SetTexture(nil)
  r.name:SetText(itemName(a))
  r.cells.qty:SetText(ns.Format(L["x {count}"], { count = a.qty }))
  r.cells.amount:SetText(a.unit and AP.Money(a.unit) or "")
  r.cells.time:SetText(AP.Ago(a.t))
end

-- A row of the table: a header, a record, or one of your auctions as last seen.
local function paintRow(r, item)
  if item.header then return paintHeader(r, item) end
  if item.open then return paintOpen(r, item.open) end
  paintEntry(r, item.record)
end

-- The table's columns: what it was, how many, the money and when.
AB.COLUMNS = { { key = "what", title = L["What"], width = 70, side = "LEFT", role = "small", color = "text2" },
  { key = "qty", title = L["Qty"], width = 60, side = "RIGHT", role = "small", color = "text2" },
  { key = "amount", title = L["Amount"], width = 100, side = "RIGHT", role = "number", color = "gold" },
  { key = "time", title = L["When"], width = 90, side = "LEFT", role = "small", color = "text2" }, name = L["Item"] }

-- What the page says with nothing recorded: what it is for, and how it fills.
AB.EMPTY = L["Nothing in the ledger yet. Sales and purchases are noted from the mail, and a deposit when a post goes up."]

-- The columns of your auctions as last seen (the window's third view): how many, the price each, and when first seen up.
AB.OPEN_COLUMNS = { { key = "qty", title = L["Qty"], width = 60, side = "RIGHT", role = "small", color = "text2" },
  { key = "amount", title = L["Price each"], width = 100, side = "RIGHT", role = "number", color = "gold" },
  { key = "time", title = L["Listed"], width = 90, side = "LEFT", role = "small", color = "text2" }, name = L["Item"] }

-- What the window's third view says with no auction seen up.
AB.NONE_UP = L["No auctions seen up yet: Vanguard notes them when your auctions list comes in at the auction house."]

-- Your auctions as the ledger last saw them up, newest first, as table items.
function AB.OpenItems()
  local out = {}
  for _, a in pairs(AL.Book().open) do out[#out + 1] = { open = a } end
  table.sort(out, function(x, y) return x.open.t > y.open.t end)
  return out
end

-- The line under your auctions as last seen: how many, and what they ask in all.
function AB.OpenSummary(items)
  local sum = 0
  for _, item in ipairs(items) do sum = sum + (item.open.unit or 0) * item.open.qty end
  if #items == 0 then return "" end
  return ns.Format(L["{count} up when last seen, asking {money} in all"], { count = #items, money = AP.Money(sum) })
end

-- Fills table t for a view: your auctions as last seen ("up"), else the records by day or by item with their totals.
function AB.Fill(t, view)
  local up, records = view == "up", AL.Book().records
  local columns = up and AB.OPEN_COLUMNS or AB.COLUMNS
  if t.columns ~= columns then t:SetColumns(columns) end
  local items = up and AB.OpenItems() or AB.Items(records, view)
  t.summary = up and AB.OpenSummary(items) or AB.Summary(records)
  t:SetItems(items)
  t:SetStatus(#items == 0 and (up and AB.NONE_UP or AB.EMPTY) or "", true)
end

-- The ledger as it stands, on the page and in the window (each while shown): their rows, the line under them and, with
-- none, what the view is for.
function AH.PaintBook()
  local page, win = AH.bookPage, AB.window
  if page and page:IsVisible() then AB.Fill(page.table, AH.bookView) end
  if win and win:IsVisible() then AB.Fill(win.table, AB.windowView) end
end

-- The line under a table, as AB.Fill worked it out.
local function footer(t)
  return t.summary
end

-- Building ---------------------------------------------------------------------------------------

-- A view's choice under a card's heading (choices, the view's getter and setter), starting on the card's text edge with
-- the heading and the table (Cliff's Ledger, 0.9.16: it stood 64 in).
local function viewChoice(c, choices, get, set, width)
  c.view = W.LeadChoice(c, choices, get, function(v) set(v) AH.PaintBook() end, width)
  c.view:SetPoint("TOPLEFT", 0, -AH.TOOLBAR_H)
end

-- The ledger's table on card c (h tall) under its view's choice, with its line of totals.
local function bookTable(c, h)
  local top = AH.TOOLBAR_H + c.view:GetHeight() + T.SPACE.tight
  c.table = AH.Table(c, AB.COLUMNS, AH.TableRows(AH.Inner(h) - top - AH.TABLE_FOOT), { paintRow = paintRow, footer = footer })
  c.table:SetPoint("TOPLEFT", c, "TOPLEFT", 0, -top)
  c.table:SetPoint("TOPRIGHT", c, "TOPRIGHT", 0, -top)
  return c.table
end

-- The page (h tall): one card with the view's choice (by day or by item), the table under it and its line of totals.
function AH.BuildBook(h)
  local f = AH.NewPage("Vanguard_AuctionBook")
  local c = AH.Card(f, L["Ledger"], -AH.PAD, h - 2 * AH.PAD)
  viewChoice(c, AB.VIEWS, function() return AH.bookView end, function(v) AH.bookView = v end, 200)
  f.table, AH.bookPage = bookTable(c, h - 2 * AH.PAD), f
  f:SetScript("OnShow", ns.Guard("show the ledger page", AH.PaintBook))
  return f
end

-- The ledger anywhere ------------------------------------------------------------------------------

-- The page's two views, and the window's three: by day, by item, and your auctions as last seen.
AB.VIEWS = { { "day", L["By day"] }, { "item", L["By item"] } }
AB.WINDOW_VIEWS = { AB.VIEWS[1], AB.VIEWS[2], { "up", L["Up when last seen"] } }
-- The window's size, how far down it its card starts (under its title line), and the view it opens on; its strata, over
-- the HUD's frames as the game's own windows are.
AB.WINDOW_W, AB.WINDOW_H, AB.WINDOW_TOP, AB.windowView = 560, 440, 36, "day"
AB.WINDOW_STRATA = "HIGH"

-- The window's place: over the HUD, dragged anywhere by its title strip (the card below takes the mouse for its rows), kept
-- on the screen (not saved: it opens in the middle each session).
local function movable(f)
  f:SetFrameStrata(AB.WINDOW_STRATA)
  f:SetMovable(true)
  f:SetClampedToScreen(true)
  f:EnableMouse(true)
  f:RegisterForDrag("LeftButton")
  f:SetScript("OnDragStart", ns.Guard("drag the ledger", function() f:StartMoving() end))
  f:SetScript("OnDragStop", ns.Guard("drop the ledger", function() f:StopMovingOrSizing() end))
end

-- Puts the window away (its close button).
local function closeWindow(f)
  f:Hide()
end

-- The window's card: the view's choice and the table, under the window's title line.
local function windowCard(f)
  local h = AB.WINDOW_H - AB.WINDOW_TOP - AH.PAD
  local c = AH.Card(f, L["Ledger"], -AB.WINDOW_TOP, h)
  viewChoice(c, AB.WINDOW_VIEWS, function() return AB.windowView end, function(v) AB.windowView = v end, 320)
  f.table = bookTable(c, h)
end

-- The window: a plain panel of Vanguard's own, away from the house, with a close button (Escape closes it too) and one
-- card holding the view's choice and the table. Read only: nothing in it sends, posts, buys or cancels.
local function buildWindow()
  local f = CreateFrame("Frame", "Vanguard_LedgerWindow", UIParent)
  T.Panel(f, { shadow = true })
  f:SetSize(AB.WINDOW_W, AB.WINDOW_H)
  f:SetPoint("CENTER")
  movable(f)
  ns.WindowTitle(f, L["Auction ledger"], { onClose = closeWindow, escape = true })
  windowCard(f)
  f:SetScript("OnShow", ns.Guard("show the ledger window", AH.PaintBook))
  f:Hide()
  return f
end

-- The ledger window (/vg ah ledger, the options window's Open the ledger, the info strip's auction sales): shown, or put
-- away when it shows. It opens anywhere, in a fight too (a plain frame of Vanguard's own).
function AH.ToggleLedger()
  if not AH.settings then return ns.Chat(L["The auction helper is off (/vg > Modules)."]) end
  AB.window = AB.window or buildWindow()
  AB.window:SetShown(not AB.window:IsShown())
  if AB.window:IsShown() then ns.Witness("33.1187") end
end

-- /vg ah ledger: the ledger window.
AH.COMMANDS.ledger = function() AH.ToggleLedger() end
