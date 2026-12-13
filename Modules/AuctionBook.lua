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

-- The view the page opens on ("day" or "item"), and the line it has under the table.
AH.bookView, AB.summary = "day", ""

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

-- A row of the table: a header or a record.
local function paintRow(r, item)
  if item.header then paintHeader(r, item) else paintEntry(r, item.record) end
end

-- The table's columns: what it was, how many, the money and when.
AB.COLUMNS = { { key = "what", title = L["What"], width = 70, side = "LEFT", role = "small", color = "text2" },
  { key = "qty", title = L["Qty"], width = 60, side = "RIGHT", role = "small", color = "text2" },
  { key = "amount", title = L["Amount"], width = 100, side = "RIGHT", role = "number", color = "gold" },
  { key = "time", title = L["When"], width = 90, side = "LEFT", role = "small", color = "text2" }, name = L["Item"] }

-- What the page says with nothing recorded: what it is for, and how it fills.
AB.EMPTY = L["Nothing in the ledger yet. Sales and purchases are noted from the mail, and a deposit when a post goes up."]

-- The table for the ledger as it stands (the page shown): its rows, the line under them and, with none, what the page is for.
function AH.PaintBook()
  local page = AH.bookPage
  if not (page and page:IsVisible()) then return end
  local records = AL.Book().records
  AB.summary = AB.Summary(records)
  page.table:SetItems(AB.Items(records, AH.bookView))
  page.table:SetStatus(#records == 0 and AB.EMPTY or "", true)
end

-- The line under the table, as AH.PaintBook worked it out.
local function footer()
  return AB.summary
end

-- Building ---------------------------------------------------------------------------------------

-- The view's choice: by day or by item, under the card's heading, starting on the card's text edge with the heading and
-- the table (Cliff's Ledger, 0.9.16: it stood 64 in).
local function viewChoice(c)
  local choices = { { "day", L["By day"] }, { "item", L["By item"] } }
  c.view = W.LeadChoice(c, choices, function() return AH.bookView end, function(v) AH.bookView = v AH.PaintBook() end, 200)
  c.view:SetPoint("TOPLEFT", 0, -AH.TOOLBAR_H)
end

-- The page (h tall): one card with the view's choice, the table under it and its line of totals.
function AH.BuildBook(h)
  local f = AH.NewPage("Vanguard_AuctionBook")
  local c = AH.Card(f, L["Ledger"], -AH.PAD, h - 2 * AH.PAD)
  viewChoice(c)
  local top = AH.TOOLBAR_H + c.view:GetHeight() + T.SPACE.tight
  c.table = AH.Table(c, AB.COLUMNS, AH.TableRows(AH.Inner(h - 2 * AH.PAD) - top - AH.TABLE_FOOT), { paintRow = paintRow, footer = footer })
  c.table:SetPoint("TOPLEFT", c, "TOPLEFT", 0, -top)
  c.table:SetPoint("TOPRIGHT", c, "TOPRIGHT", 0, -top)
  f.table, AH.bookPage = c.table, f
  f:SetScript("OnShow", ns.Guard("show the ledger page", AH.PaintBook))
  return f
end
