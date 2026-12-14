-- Auction workbench, the Front desk (Modules/AuctionSearch.lua holds the search page it sits on): what the window opens
-- on before anything is searched, in the search's table's place under the search bar, so a name and Enter search as
-- fast as before. One line for each job that is waiting, each with the button that starts it:
--   * what sold and what came back unsold since your last visit (the ledger's records since the house last closed on
--     this realm and faction: AL.Book().visit), and Ledger;
--   * your auctions: how many are undercut once this visit's Check undercuts has answered (Show; "checking" while it
--     runs), else how many were up when last seen (this session's list, else the ledger's), with Check undercuts;
--   * what your bags would bring after the house's cut (the Posting page's bag list, ticked rows) and how many came back
--     unsold, with Price the bag;
--   * what Restock is short of (Instance prep's buy rows), with Restock;
--   * this visit's deals and this session's price alerts, with Show.
-- A line with nothing to say is left out; with none, one line says nothing is waiting. Front desk on the search's
-- heading line brings the desk back after a search.
--
-- Standing rules here: the desk only reads what is kept and what the other pages hold; its buttons do what the button
-- they stand for does (the same functions), so a search goes through AH.Queue and nothing posts, buys or cancels from
-- here. Every frame is Vanguard's own, so it shows in a fight like the other pages.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")
local AL = ns.AuctionLedger

-- How many lines the desk has room for (one per job), a line's height, the width its buttons start at, and its top on the
-- search page: under the bar, where the results' table starts.
AH.DESK_LINES, AH.DESK_LINE_H, AH.DESK_W = 5, T.CONTROL_H + T.SPACE.tight, 80
AH.DESK_TOP = AH.TOOLBAR_H + T.CONTROL_H + T.SPACE.tight

-- What the lines read ------------------------------------------------------------------------------

-- The ledger's sales and expiries noted since the last visit: how many sold, what they brought after the cut, and
-- how many came back. Nothing before the first visit is stamped.
function AH.SinceVisit()
  local visit, out = AL.Book().visit, { sold = 0, net = 0, back = 0 }
  for _, r in ipairs(visit and AL.Book().records or {}) do
    if r.t > visit and r.kind == "sold" then out.sold, out.net = out.sold + 1, out.net + ns.AuctionBook.Net(r) end
    if r.t > visit and r.kind == "expired" then out.back = out.back + 1 end
  end
  return out
end

-- The house closed: this is the moment the next visit's "since your last visit" counts from.
function AH.StampVisit()
  AL.Book().visit = AP.Now()
end

-- Whether one of your auctions is still up (neither sold nor expired).
local function up(a)
  return a.status ~= "sold" and a.status ~= "expired"
end

-- Your auctions: how many are up and how many of them are undercut, from this session's list, else (none read yet: no
-- list has come in for a check) how many the ledger saw up when last seen.
function AH.OwnedCounts()
  local total, undercut = 0, 0
  for _, a in ipairs(AH.owned) do
    if up(a) then total, undercut = total + 1, undercut + (a.undercut and 1 or 0) end
  end
  if #AH.owned == 0 and not AH.checkedItems then for _ in pairs(AL.Book().open) do total = total + 1 end end
  return total, undercut
end

-- What the bags offer: how many rows, what the ticked ones bring after the house's cut, and how many came back unsold.
function AH.BagCounts()
  local rows, sum, back = AH.BagQueue(), 0, 0
  for _, e in ipairs(rows) do
    if AH.Ticked(e) then sum = sum + (e.total or 0) end
    if e.back then back = back + 1 end
  end
  return #rows, select(2, AH.Receipt(sum)), back
end

-- How many price alerts rang this session (an item alerts once a session for each drop in its price).
function AH.AlertCount()
  local count = 0
  for _ in pairs(AH.alerted) do count = count + 1 end
  return count
end

-- The lines ---------------------------------------------------------------------------------------

-- The parts of a line that have something to say, joined by " · ".
local function joined(parts)
  return table.concat(parts, " · ")
end

-- Shows the Posting page with one of its views (bags, owned).
local function posting(view)
  AH.ShowPage(AH.POSTING)
  AH.ShowView(view)
end

-- The Ledger page.
local function ledgerPage()
  AH.ShowPage(AH.LEDGER)
end

-- Your auctions on the Posting page.
local function ownedView()
  posting("owned")
end

-- The bag list on the Posting page.
local function bagsView()
  posting("bags")
end

-- Your auctions on the Posting page, checked: Check undercuts, as its own button does.
function AH.DeskCheck()
  posting("owned")
  AH.CheckUndercuts()
end

-- The deals entry while there are deals, else the alerted item first by item ID, in the game's list.
function AH.DeskFound()
  if AH.settings.deals and AH.DealCount() > 0 then return AH.PickEntry(AH.DEALS) end
  local first
  for id in pairs(AH.alerted) do first = math.min(first or id, id) end
  if first then AH.OpenInGame(C_AuctionHouse.MakeItemKey(first)) end
end

-- Since your last visit: what sold and what came back, with Ledger.
local function soldLine()
  local s, parts = AH.SinceVisit(), {}
  if s.sold > 0 then parts[1] = ns.Format(L["Since your last visit: {count} sold for {money} after the cut"], { count = s.sold, money = AP.Money(s.net) }) end
  if s.back > 0 then parts[#parts + 1] = ns.Format(L["{count} came back unsold"], { count = s.back }) end
  if #parts > 0 then return { text = joined(parts), button = L["Ledger"], press = ledgerPage } end
end

-- Your auctions: the undercut ones once this visit's check has answered (Show), "checking" while it runs, else how many
-- were up, with Check undercuts.
local function ownedLine()
  local total, undercut = AH.OwnedCounts()
  if AH.checked and not AH.CheckAnswered() then return { text = L["Checking your auctions..."], button = L["Show"], press = ownedView } end
  if AH.checked and total > 0 then
    local text = undercut > 0 and L["Undercut: {count} of your {total} auctions"] or L["None of your {total} auctions is undercut"]
    return { text = ns.Format(text, { count = undercut, total = total }), button = L["Show"], press = ownedView }
  end
  if total == 0 then return nil end
  return { text = ns.Format(L["Your auctions up when last seen: {total}"], { total = total }), button = L["Check undercuts"], press = AH.DeskCheck }
end

-- The bags: how many things can be sold and what they bring, with Price the bag.
local function bagsLine()
  local count, money, back = AH.BagCounts()
  if count == 0 then return nil end
  local parts = { ns.Format(L["Sellable in your bags: {count}, about {money} after the cut"], { count = count, money = AP.Money(money) }) }
  if back > 0 then parts[2] = ns.Format(L["{count} came back unsold"], { count = back }) end
  return { text = joined(parts), button = L["Price the bag"], press = bagsView }
end

-- Restock: how many items you are short of, with Restock (the list made and searched).
local function restockLine()
  local short = #ns.GetModule("InstancePrep").BuyRows()
  if short > 0 then return { text = ns.Format(L["Restock: {count} short"], { count = short }), button = L["Restock"], press = AH.Restock } end
end

-- This visit's deals and this session's price alerts, with Show.
local function foundLine()
  local deals, alerts, parts = AH.settings.deals and AH.DealCount() or 0, AH.AlertCount(), {}
  if deals > 0 then parts[1] = ns.Format(L["Deals: {count}"], { count = deals }) end
  if alerts > 0 then parts[#parts + 1] = ns.Format(L["Price alerts: {count}"], { count = alerts }) end
  if #parts > 0 then return { text = joined(parts), button = L["Show"], press = AH.DeskFound } end
end

-- The desk's lines, in the order the jobs are best done: each a function giving { text, button, press } or nil.
AH.DESK = { soldLine, ownedLine, bagsLine, restockLine, foundLine }

-- The lines that have something to say now, in the desk's order.
function AH.DeskLines()
  local out = {}
  for _, line in ipairs(AH.DESK) do out[#out + 1] = line() end
  return out
end

-- Painting ----------------------------------------------------------------------------------------

-- Row i of the desk with a line (hidden without one): its text, and its button named for the job, as wide as its
-- label needs; the width it took.
local function paintLine(r, line)
  r:SetShown(line ~= nil)
  if not line then return 0 end
  r.text:SetText(line.text)
  r.go.text:SetText(line.button)
  r.go:SetWidth(AH.DESK_W)
  r.press = line.press
  return ns.WidenToLabel(r.go):GetWidth()
end

-- The desk as it stands, while it shows: its lines, their buttons as wide as the widest (one column of them), or the line
-- saying nothing is waiting.
function AH.PaintDesk()
  local d = AH.desk
  if not (d and d:IsVisible()) then return end
  local lines, width = AH.DeskLines(), 0
  for i, r in ipairs(d.rows) do width = math.max(width, paintLine(r, lines[i])) end
  for _, r in ipairs(d.rows) do r.go:SetWidth(width) end
  d.empty:SetShown(#lines == 0)
  ns.Witness("33.1186")
end

-- The desk painted once the burst of changes that called for it is over (a scan records thousands of prices a frame).
function AH.DeskChanged()
  ns.Soon("auction desk", AH.PaintDesk)
end

-- Building ----------------------------------------------------------------------------------------

-- Desk row i: its text from the left, cut before its button at the right edge (with the bar's Search above it); a click on
-- the button does the row's job. The row only groups them (shown or hidden together): each part is placed on the desk
-- itself, by one point where it can, so the layout has fewer frames to walk through.
local function deskRow(d, i)
  local r, y = CreateFrame("Frame", nil, d), -(AH.TABLE_HEAD + (i - 1) * AH.DESK_LINE_H)
  r:SetAllPoints()
  r.go = W.Button(r, L["Show"], function() r.press() end, AH.DESK_W)
  r.go:SetHeight(T.CONTROL_H)
  r.go:SetPoint("TOPRIGHT", d, "TOPRIGHT", 0, y)
  r.text = ns.SingleLine(T.Text(r:CreateFontString(nil, "OVERLAY"), "label", "text"))
  r.text:SetPoint("LEFT", d, "TOPLEFT", 0, y - T.CONTROL_H / 2)
  r.text:SetPoint("RIGHT", r.go, "LEFT", -T.SPACE.gap, 0)
  return r
end

-- The desk's heading (the section header every list has) and the line it says with nothing waiting.
local function deskTexts(d)
  d.head = T.Text(d:CreateFontString(nil, "OVERLAY"), "section", "muted")
  T.SetText(d.head, L["Front desk"])
  d.head:SetPoint("TOPLEFT", 0, 0)
  d.empty = ns.EndAt(T.Text(d:CreateFontString(nil, "OVERLAY"), "label", "muted"), d, 0)
  d.empty:SetText(L["Nothing is waiting. Type a name above and press Enter to search."])
  d.empty:SetPoint("TOPLEFT", 0, -AH.TABLE_HEAD)
end

-- The desk in the search table's place on the search page f (painted as it shows), and Front desk on the heading line,
-- left of Usable only, which brings it back after a search.
function AH.BuildDesk(f)
  local d = CreateFrame("Frame", "Vanguard_AuctionDesk", f)
  d:SetPoint("TOPLEFT", f, "TOPLEFT", 0, -AH.DESK_TOP)
  d:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT")
  deskTexts(d)
  d.rows = {}
  for i = 1, AH.DESK_LINES do d.rows[i] = deskRow(d, i) end
  d:SetScript("OnShow", ns.Guard("show the front desk", AH.PaintDesk))
  f.desk, f.toDesk, AH.desk = d, AH.ToolButton({ body = f }, L["Front desk"], function() AH.ShowDesk() end, AH.DESK_W, f.usable), d
end

-- Front desk: the search is put aside (its rows forgotten, a page of them still asked for dropped) and the desk shows.
function AH.ShowDesk()
  AH.search = nil
  AH.DropQueued("moreBrowse")
  AH.PaintShop()
end

-- The search page shows the desk while nothing is searched, the table once something is, and Front desk with the table.
function AH.ShowSearchOrDesk(f, st)
  f.desk:SetShown(st == nil)
  f.table:SetShown(st ~= nil)
  f.toDesk:SetShown(st ~= nil)
  AH.DeskChanged()
end

AH.OnClose(AH.StampVisit)
