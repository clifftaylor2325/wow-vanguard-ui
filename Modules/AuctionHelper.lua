-- Auction helper: three Vanguard pages, Search, Posting and Ledger (AH.TAB_NAMES), on a host laid over the game's auction window
-- (Modules/AuctionWorkbench.lua), beside the game's own Buy, Sell and Auctions tabs.
--   * Search: a name, level range and category search of the house's own paged browse answers (Modules/AuctionSearch.lua),
--     then the lists at its left; the window opens on it.
--   * Shop: named shopping lists (items by ID or by name); "Search list" runs
--     the list's searches one after another (one in flight, at most 60 a
--     minute) and each row shows the item's cheapest price per unit and how
--     many are up; clicking a row lists that item's auctions, and clicking
--     one shows the item in the game's own list, so buying stays in the
--     game's hands.
--   * Sell: drop an item on the card (or pick one in the game's sell frame:
--     the card takes the item the game's window is given) and it shows the
--     cheapest price someone else asks now, the 7-day low from your scans,
--     the deposit, and the price to ask (undercut by 1 copper, 1 silver, 1 %,
--     or matched); a form sets the quantity (an item's is how many auctions), a typed
--     price, a bid and the length; one press of Post lists all of it (Modules/AuctionBench.lua).
--   * Your auctions: "Check undercuts" asks for your auctions, checks each
--     item's price now, and marks the ones someone else asks less for; each
--     row's Cancel (its cost on hover) cancels that auction, from the click only.
--   * Scan: "Scan the auction house" (once every 15 minutes for the account,
--     the game's own limit for a whole-house query: the button counts down
--     until then) reads every listing and records each
--     item's cheapest unit price, units up and market value
--     (Modules/AuctionPrices.lua), which item tooltips then show everywhere.
--
-- The module is one table over several files, loaded in this order: this one
-- holds the pages' build order and the cards', the search queue and its throttle,
-- event routing, the scan, the slash commands and Enable; Modules/AuctionWorkbench.lua
-- the page host, the page row and what closing the house forgets; Modules/AuctionTable.lua
-- the table the pages' lists share; Modules/AuctionShop.lua the shopping lists and the
-- results view, Modules/AuctionSearch.lua the search page and the Lists pane, Modules/AuctionSell.lua the Sell card
-- and the post, Modules/AuctionBench.lua the Posting page and the card's form, and Modules/AuctionOwned.lua your auctions. Modules/AuctionLedger.lua
-- adds the sales ledger and the sell card's Your history,
-- Modules/AuctionRestock.lua the Restock buy list, Modules/AuctionDeals.lua
-- the Deals entry in the Lists pane and Modules/AuctionUpgrades.lua the Upgrades one.
--
-- The game's auction house is the modern one (C_AuctionHouse) on WoW Forever.
-- The helper's pages sit on a host of its own over the window's content area, and
-- the window's tab row is the game's alone: the helper writes nothing to the window
-- (Modules/AuctionWorkbench.lua says what it does, and the test "the game's window
-- gets no write from Vanguard's pages" in scripts/tests/auction.test.mjs fails on one).
-- A listing opened to buy switches the window to its Buy tab, which puts the host away.
-- Posting and cancelling run only inside a button's
-- click, and a post the game wants confirmed waits for a second click (Confirm). Every price and
-- quantity goes through ns.PlainNumber before any arithmetic, and its events are
-- followed in combat too (no handler touches a protected frame; a scan list or a house opened in a fight
-- must not be lost).

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices

local AH = ns.Module("AuctionHelper", { defaults = { panel = true, tooltip = true, undercut = "silver", scanButton = true } })

-- Seconds between scans, listings read per frame of a scan; the Sell card's column's width, the
-- room between the cards' boxes and the column's edges, and between a box's border and what it
-- holds (a card's inset, T.SPACE.gap, as the theme sets it for the cards that sit on the game's
-- window); the scan card's height; the Lists pane's width, and the height of a card's toolbar
-- line (the heading with buttons on its right).
AH.SCAN_GAP, AH.SCAN_ROWS = 900, 400
-- How long a scan waits for the house's list before it lets the button go (the game sends nothing when it
-- refuses one), and how old the last scan may be (seconds) before its line turns the warning colour.
AH.SCAN_WAIT, AH.SCAN_STALE = 90, 86400
AH.WIDTH, AH.PAD, AH.INSET, AH.SCAN_H = 300, T.SPACE.gap, T.SPACE.gap, 80
AH.PANE_W, AH.TOOLBAR_H = 240, 24
-- The Posting page's view switch (Bags, Up now, Your auctions): its row's height above the view's card, the pad under it.
AH.VIEW_ROW = T.CONTROL_H + AH.PAD
-- The host's insets on the window: from its sides (T.SPACE.tight), under its title and above its money
-- line (30 each: the room the game's own window leaves for them).
AH.PAGE_X, AH.PAGE_TOP, AH.PAGE_BOTTOM = T.SPACE.tight, 30, 30
-- The helper's three pages, as the page row and the window's title name them: the Search page (the search, your lists,
-- Deals, Upgrades and the scan), the Posting page (the Sell card, Up now and your auctions) and the Ledger page
-- (Modules/AuctionBook.lua).
AH.TAB_NAMES = { L["Search"], L["Posting"], L["Ledger"] }
-- Searches: seconds between two (at most 60 a minute), and how long one waits for its results.
AH.SEND_GAP, AH.FALLBACK = 1, 2
-- A result row's height (the shop's rows and your auctions': as tall as an inline control, T.CONTROL_H,
-- so a button in a row fits it), and the icon of an item the client doesn't know.
AH.ROW_H, AH.UNKNOWN_ICON = T.CONTROL_H, "Interface\\Icons\\INV_Misc_QuestionMark"

-- Helpers ------------------------------------------------------------------------------------

-- Follows an event, in combat too: no auction house handler makes a protected call (posting and
-- cancelling run only from a click), and a list that arrives during a fight must not be dropped.
local on = ns.On

-- A card's box on a column: a well (the Windows module's WELL, as the game's lists in the same window), with no
-- hard edge of its own, from y (down from the column's top), h units tall, AH.PAD in from the column's sides.
local function box(f, y, h)
  local b = T.Panel(CreateFrame("Frame", nil, f), ns.GetModule("Windows").WELL)
  b:SetPoint("TOPLEFT", f, "TOPLEFT", AH.PAD, y)
  b:SetPoint("TOPRIGHT", f, "TOPRIGHT", -AH.PAD, y)
  b:SetHeight(h)
  return b
end

-- A card on a column, in its box (h tall from y): what it holds sits AH.INSET in from the box's
-- border, its heading (a card's title, ns.WindowTitle kind "card", on the box at the same spot as the
-- card's own top left, with c.count, a line beside it, when count is given); the card (c.box its box) is what
-- its parts hang on.
function AH.Card(f, title, y, h, count)
  local c = CreateFrame("Frame", nil, box(f, y, h))
  c.box = c:GetParent()
  c:SetPoint("TOPLEFT", AH.INSET, -AH.INSET)
  c:SetPoint("BOTTOMRIGHT", -AH.INSET, AH.INSET)
  local parts = ns.WindowTitle(c.box, title, { kind = "card", count = count })
  c.title, c.count = parts.title, parts.count
  return c
end

-- The inside width of a card of the Sell column (units): the column less its pad and the card's inset, each side.
function AH.CardWidth()
  return AH.WIDTH - 2 * AH.PAD - 2 * AH.INSET
end

-- A choice row (W.Choice) across a card of the Sell column at y, flush with what the card holds: the row reaches its
-- own insets past the card's edges, so its caption starts on the card's text edge and its control ends on the card's
-- right edge, level with the card's buttons (Cliff's Posting page, 0.9.16: both sat 8 in).
function AH.CardChoice(c, caption, choices, get, set, y)
  local width = AH.CardWidth() + W.CAPTION_INSET + W.COLUMN_INSET
  local r = W.Choice(c, caption, choices, get, set, width)
  r:SetPoint("TOPLEFT", -W.CAPTION_INSET, y)
  return r
end

-- The inner size of a card's box h tall: what its parts have room for.
function AH.Inner(h)
  return h - 2 * AH.INSET
end

-- A string of a row in a text role and color, at the row's right edge less x.
local function rowText(r, role, color, x)
  local fs = T.Text(r:CreateFontString(nil, "OVERLAY"), role, color)
  fs:SetPoint("RIGHT", x, 0)
  return fs
end

-- A row's icon (16 px), name, count and price.
function AH.RowParts(r)
  r.icon = T.Crop(r:CreateTexture(nil, "ARTWORK"))
  r.icon:SetSize(16, 16)
  r.icon:SetPoint("LEFT", 2, 0)
  r.name = T.Text(r:CreateFontString(nil, "OVERLAY"), "label")
  r.name:SetPoint("LEFT", r.icon, "RIGHT", T.SPACE.tight, 0)
  r.name:SetPoint("RIGHT", r, "RIGHT", -124, 0)
  r.name:SetWordWrap(false)
  r.price, r.qty = rowText(r, "number", "gold", -2), rowText(r, "small", "text2", -78)
end

-- Result row i of a card, AH.ROW_H tall from y: a list row (W.Row: the hover wash, and row:SetSelected for
-- the one selected look); it takes both mouse buttons.
function AH.Row(c, i, y, onClick)
  local r = W.Row(c, AH.ROW_H)
  r:SetPoint("TOPLEFT", 0, y - (i - 1) * AH.ROW_H)
  r:SetPoint("TOPRIGHT", 0, y - (i - 1) * AH.ROW_H)
  r:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  r:SetScript("OnClick", ns.Guard("click auction row", onClick))
  return r
end

-- A listing's buyout in copper, or nil when it has none: the client leaves it out, or says 0 (a
-- bid-only listing; 0 is never "free"), or hides the number.
function AH.Buyout(amount)
  local n = ns.PlainNumber(amount)
  return n and n > 0 and n or nil
end

-- Searches -----------------------------------------------------------------------------------

-- Sends one search: an item to open in the game's own list, an item's price check (a sell search),
-- the next page of an item's listings (the sell card's: more, the shop's view's: page), your
-- auctions, or the shop's (Modules/AuctionShop.lua: a list entry, an item's listings); always
-- cheapest first. What replaces the client's browse results is noted (AH.lastBrowse): the search page's own query, else
-- the search table (a list entry or an item opened in the game's list), so the page can tell its rows are not the client's now.
function AH.Send(s)
  local api, page = C_AuctionHouse, s.more or s.page
  if s.sell then return api.SendSellSearchQuery(s.sell, AH.SORTS, true) end
  if page then return AH.RequestMore(s.commodity, page) end
  if s.owned then return api.QueryOwnedAuctions(AH.SORTS) end
  if s.browse or s.entry or s.open or s.refresh then AH.lastBrowse = s.browse or s end
  if s.open then return api.SearchForItemKeys({ s.open }, AH.SORTS) end
  if s.refresh then return api.SearchForItemKeys(s.refresh, AH.SORTS) end
  AH.SendShop(s)
end

-- Asks the house for the next page of an item's listings: a commodity's by its itemID, an item's by its key.
function AH.RequestMore(commodity, key)
  local api = C_AuctionHouse
  if commodity then return api.RequestMoreCommoditySearchResults(key.itemID) end
  api.RequestMoreItemSearchResults(key)
end

-- Search result i of an item: a commodity's by its itemID, an item's by its key (nil when there's none).
function AH.SearchResultInfo(key, commodity, i)
  local api = C_AuctionHouse
  if commodity then return api.GetCommoditySearchResultInfo(key.itemID, i) end
  return api.GetItemSearchResultInfo(key, i)
end

-- Waits until AH.SEND_GAP has passed since the last search, then tries the next (one timer at a time).
local function sendLater(wait)
  if AH.waiting then return end
  AH.waiting = true
  C_Timer.After(wait, ns.Guard("timer search queue", function() AH.waiting = false AH.Next() end))
end

-- The place in the queue of the next search to send: the first, but while an item opened in the game's own list shows
-- there (AH.heldForGame) the first that is no list entry or search page query, as their answers would fill that list
-- with other items.
local function nextPlace()
  for i, s in ipairs(AH.queue) do
    if not (AH.heldForGame and (s.entry or s.browse or s.moreBrowse or s.refresh)) then return i end
  end
end

-- Sends the next queued search: one in flight at a time, and AH.SEND_GAP seconds apart (at most
-- 60 a minute, well under the client's 100). The one after follows its results, or AH.FALLBACK seconds (the
-- timer starts before the send, so a send that raises still frees the queue). None goes while a post is sent and not
-- answered, nor while a purchase is sent or a commodity's quote asked (AH.BuyBusy): the game is using the message throttle,
-- and the answers it sends (an error, a dropped message) must be the post's or the purchase's alone; AH.EndSend, and an
-- offer leaving its busy phase (Modules/AuctionBuy.lua), send the next when it is over. A quote held on Confirm asks nothing
-- more, so searches go on then and the buy ignores their answers (AH.OnBuyFailed).
function AH.Next()
  local place = nextPlace()
  if AH.pending or not place or not AH.open or AH.sending or AH.BuyBusy() then return end
  local wait = AH.lastSent + AH.SEND_GAP - GetTime()
  if wait > 0 then return sendLater(wait) end
  local s = table.remove(AH.queue, place)
  AH.pending, AH.lastSent = s, GetTime()
  C_Timer.After(AH.FALLBACK, ns.Guard("timer search fallback", function() if AH.pending == s then AH.Done() end end))
  AH.Send(s)
end

-- Queues a search at the back of the line and sends it if nothing is in flight. A closed house takes none:
-- it would be sent at the next open, long after the click that asked for it.
function AH.Queue(search)
  if not AH.open then return end
  table.insert(AH.queue, search)
  AH.Next()
end

-- Queues a search first in line (ahead of the rest) and sends it if nothing is in flight.
function AH.QueueFirst(search)
  if not AH.open then return end
  table.insert(AH.queue, 1, search)
  AH.Next()
end

-- Drops the queued searches of one kind ("entry", "sell"...).
function AH.DropQueued(kind)
  local kept = {}
  for _, s in ipairs(AH.queue) do if not s[kind] then kept[#kept + 1] = s end end
  AH.queue = kept
end

-- The search in flight is answered (or gave up waiting): count a list entry, and send the next.
function AH.Done()
  local s = AH.pending
  AH.pending = nil
  AH.SellCheckEnded(s)
  AH.SearchEnded(s)
  AH.RefreshEnded(s)
  if s.run and s.run == AH.progress then s.run.done = s.run.done + 1 end
  AH.PaintShop()
  AH.Next()
end

-- The panel ----------------------------------------------------------------------------------

-- Layout ---------------------------------------------------------------------------------------

-- The rows a card has room for in h units (AH.ROW_H each; one at least).
local function fitRows(h)
  return math.max(1, math.floor(h / AH.ROW_H))
end

-- The height of a card in the Posting page's views (Bags, Up now, Your auctions): the column less the view switch's row.
function AH.ViewHeight(cardH)
  return cardH - AH.VIEW_ROW
end

-- How many rows each card gets, from a card's height and the Lists pane's: set before the cards
-- are built, so the lists grow to the room their page has.
local function countRows(cardH, paneH)
  local viewH = AH.ViewHeight(cardH)
  AH.SHOP_ROWS = AH.TableRows(AH.Inner(cardH) - AH.TOOLBAR_H - AH.BUY_H)
  AH.SEARCH_ROWS = math.max(1, AH.SHOP_ROWS - 2)
  AH.VIEW_ROWS = AH.SHOP_ROWS
  AH.PANE_ROWS = fitRows(AH.Inner(paneH) + AH.PANE_ROWS_Y - AH.ACTIONS_H)
  AH.LIST_ROWS = AH.TableRows(AH.Inner(viewH) - AH.TOOLBAR_H)
  AH.OWNED_ROWS = AH.TableRows(AH.Inner(viewH) - AH.TOOLBAR_H - AH.ROW_H)
  AH.BAG_ROWS = AH.TableRows(AH.Inner(viewH) - AH.TOOLBAR_H - AH.TABLE_FOOT - T.CONTROL_H - T.SPACE.tight)
end

-- A column of a page, at its left or right edge (side), width wide and as tall as the page.
function AH.Column(f, side, width)
  local c = CreateFrame("Frame", nil, f)
  c:SetWidth(width)
  c:SetPoint("TOP" .. side)
  c:SetPoint("BOTTOM" .. side)
  return c
end

-- The scan card under the Lists pane: the scan button and when the last scan was, painted again as it shows.
local function buildScan(column, y)
  local c = AH.Card(column, L["Scan"], y, AH.SCAN_H)
  c.scan = W.Button(c, L["Scan the auction house"], function() AH.StartScan() end, 150)
  c.scan:SetPoint("TOPLEFT", 0, -20)
  c.scan:SetPoint("TOPRIGHT", 0, -20)
  c.last = ns.EndAt(T.Text(c:CreateFontString(nil, "OVERLAY"), "small", "text2"), c, 0)
  c.last:SetPoint("TOPLEFT", 0, -50)
  c:SetScript("OnShow", ns.Guard("show scan card", function() AH.PaintScan() end))
  AH.scanCard = c
end

-- The Lists page (h tall, w wide): the Lists pane with the scan under it in a column on the
-- left, and the list shown (the Shop card) on the right.
local function buildShopping(h, w)
  local f = AH.NewPage("Vanguard_AuctionShopping")
  local cardH, paneH = h - 2 * AH.PAD, h - 3 * AH.PAD - AH.SCAN_H
  local side = AH.Column(f, "LEFT", AH.PANE_W)
  AH.BuildPane(side, paneH)
  buildScan(side, -(2 * AH.PAD + paneH))
  AH.BuildShop(AH.Column(f, "RIGHT", w - AH.PANE_W), cardH)
  return f
end

-- The window's tab row and pages -------------------------------------------------------------

-- Whether the window shows the game's Buy list or the buy frame a row of it opens, whose Back returns to that list
-- (SelectBrowseResult sets ItemBuy or CommoditiesBuy: Interface/AddOns/Blizzard_AuctionHouseUI/Shared/
-- Blizzard_AuctionHouseFrame.lua).
local function onGameBuyList(mode)
  local modes = AuctionHouseFrameDisplayMode
  return mode ~= nil and type(modes) == "table" and (mode == modes.Buy or mode == modes.ItemBuy or mode == modes.CommoditiesBuy)
end

-- The window's display mode was set (AH.BuildWorkbench's hook; the host has stepped aside): the sell card is painted
-- again (the game's own Sell tab may have changed the length meanwhile). A list's searches held for an item opened in
-- the game's list (AH.OpenInGame) go on once the window leaves that list and the buy frames it opens (AH.ReleaseHeld).
function AH.OnGameMode(mode)
  AH.PaintSell()
  if not onGameBuyList(mode) then AH.ReleaseHeld() end
end

-- The searches held for an item opened in the game's list go on: the player has left that list (for another page of the
-- game's, or for one of Vanguard's, which the host shows over it).
function AH.ReleaseHeld()
  if not AH.heldForGame then return end
  AH.heldForGame = nil
  AH.Next()
end

-- The game's own Buy page, so an item just searched shows in its list; the page row brings you back. True when it was set.
function AH.ShowInGame()
  local w, modes = AuctionHouseFrame, AuctionHouseFrameDisplayMode
  if not (type(modes) == "table" and type(w) == "table" and type(w.SetDisplayMode) == "function") then return false end
  w:SetDisplayMode(modes.Buy)
  return true
end

-- An item to buy in the game's own list (a listing, deal, upgrade or price alert opened), searched first in line and
-- shown on its Buy page. The list searches still queued wait (AH.Next) until the window leaves that page or closes:
-- each answer would fill the game's list with another item (its results frame shows every browse answer:
-- Interface/AddOns/Blizzard_AuctionHouseUI/Shared/Blizzard_AuctionHouseBrowseResultsFrame.lua). Held only when the
-- page was set and Vanguard's pages follow the window's mode (AH.OnGameMode lets them go; with the pages off nothing
-- would), and set after the page change.
function AH.OpenInGame(key)
  if not AH.open then return end
  AH.QueueFirst({ open = key })
  AH.heldForGame = AH.ShowInGame() and AH.pages ~= nil or nil
end

-- The pages, built the first time the window shows: Search (the Lists pane with the scan, and the list shown) and Posting
-- (the bench, Modules/AuctionBench.lua), sized to the host, which is the window's content area; Posting has the listings up now
-- and your auctions on its right.
local function buildPages()
  local w = AuctionHouseFrame
  local h, width = w:GetHeight() - AH.PAGE_TOP - AH.PAGE_BOTTOM, w:GetWidth() - 2 * AH.PAGE_X
  countRows(h - 2 * AH.PAD, h - 3 * AH.PAD - AH.SCAN_H)
  AH.AddPage(AH.TAB_NAMES[AH.LISTS], buildShopping(h, width))
  AH.AddPage(AH.TAB_NAMES[AH.POSTING], AH.BuildBench(h, width))
  AH.AddPage(AH.TAB_NAMES[AH.LEDGER], AH.BuildBook(h))
end

-- The helper's pages on the window, the first time it shows. Without the window this client knows (its tab row and
-- methods) nothing is built.
function AH.Build()
  return AH.BuildWorkbench(buildPages)
end

-- A scan stamp from the future (the computer's clock was ahead, then put right) is brought back to
-- now, so the wait runs one gap from here. Nothing is changed while the client can't say the time.
local function clampScanStamps()
  local now, store, house = AP.Now(), AP.Store(), AP.House()
  if now <= 0 then return end
  if (ns.PlainNumber(store.scannedAt) or 0) > now then store.scannedAt = now end
  if house.lastScan > now then house.lastScan = now end
end

-- What was found before the house last closed: kept (its stamps clamped, a paused judging walk going on) or, past keeping, dropped.
local function keepFound()
  clampScanStamps()
  AH.DropExpired()
  AH.ResumeJudging()
end

-- Every card painted: the upgrades, the sell card, the scan, your auctions and the bag view.
function AH.PaintCards()
  AH.PaintUpgrades()
  AH.PaintSell()
  AH.PaintScan()
  AH.PaintOwned()
  AH.PaintBags()
end

-- The auction house opened: the pages go on the window the first time (unless switched off, or
-- the window has no tab row), the cards are painted, and the window opens on the Search page (design D14: the game's
-- own tabs stay beside it, and picking one shows its page). The switch applies at the next reload: pages
-- already built stay and keep being painted.
function AH.OnShow()
  AH.open = true
  keepFound()
  if not (AH.pages or AH.settings.panel) or type(AuctionHouseFrame) ~= "table" then return end
  if not AH.pages and not AH.Build() then return end
  AH.PaintCards()
  ns.Every("auction scan countdown", AH.COUNTDOWN_TICK, AH.PaintScan, AH.scanCard)
  AH.ShowPage(AH.LISTS)
end

-- The auction house closed: searches waiting and a scan still reading listings stop (the pages go with the
-- window), and what each page registered to forget (AH.OnClose) goes. A scan that has read every listing goes on
-- recording its prices (a few frames), so none are lost.
function AH.OnClosed()
  local recording = AH.scan and AH.scan.ids and AH.scan
  AH.open, AH.scan, AH.pending, AH.queue = false, recording, nil, {}
  AH.lateScan, AH.heldForGame = nil, nil
  AH.RunClosers()
  if not recording then AH.walker:Hide() end
  ns.Every("auction scan countdown", nil)
end

-- Scan ---------------------------------------------------------------------------------------

-- How often the scan card's countdown is painted again while it shows (seconds).
AH.COUNTDOWN_TICK = 15

-- Seconds until the next scan may start: the game allows one whole-house query every 15 minutes for the
-- account, so the account's last finished scan counts (and this house's, for scans kept before that).
-- A stamp from the future is brought back to now when the house opens (clampScanStamps), and a clock set
-- back while it is open still never makes the wait run past one gap; if the server still refuses, the
-- refusal starts its own countdown.
function AH.NextScanIn()
  local last = math.max(ns.PlainNumber(AP.Store().scannedAt) or 0, AP.House().lastScan, AH.refusedAt or 0)
  return math.max(0, math.min(AH.SCAN_GAP, last + AH.SCAN_GAP - AP.Now()))
end

-- How long ago a time was, in words: "2 min ago", "3 h ago", "1 day ago", "2 days ago".
local function ago(t)
  local seconds = math.max(0, AP.Now() - t)
  if seconds < 3600 then return ns.Format(L["{count} min ago"], { count = math.floor(seconds / 60) }) end
  if seconds < 86400 then return ns.Format(L["{count} h ago"], { count = math.floor(seconds / 3600) }) end
  local days = math.floor(seconds / 86400)
  return days == 1 and L["1 day ago"] or ns.Format(L["{count} days ago"], { count = days })
end
AH.SinceText = ago

-- The line under the button: "scanning 400 of 12000", "no scan yet", or "Scanned 2 min ago · 8,412 items",
-- the last in the warning colour once the prices are over a day old.
local function paintScanLine(line, s, last)
  T.Color(line, not s and last > 0 and AP.Now() - last > AH.SCAN_STALE and "warn" or "text2")
  if s then return line:SetText(ns.Format(L["scanning {done} of {total}"], { done = s.next, total = s.total or 0 })) end
  if last == 0 then return line:SetText(L["no scan yet"]) end
  line:SetText(ns.Format(L["Scanned {ago} · {count} items"], { ago = ago(last), count = ns.Grouped(AP.House().count) }))
end

-- The scan button: greyed and counting down ("Next scan in 12 min") inside the 15 minutes, else ready.
local function paintScanButton(button)
  local wait = AH.NextScanIn()
  button.text:SetText(wait > 0 and ns.Format(L["Next scan in {minutes} min"], { minutes = math.ceil(wait / 60) }) or L["Scan the auction house"])
  if wait > 0 then button:Disable() else button:Enable() end
end

-- The scan card: the button (with its switch) and the line under it.
function AH.PaintScan()
  local c = AH.scanCard
  if not c then return end
  c.scan:SetShown(AH.settings.scanButton)
  paintScanButton(c.scan)
  paintScanLine(c.last, AH.scan, AP.House().lastScan)
end

-- A new scan: where the walk is, each item's listings and how many, the gear to judge for
-- upgrades (link -> cheapest unit price, one link per item, and keys: item -> that link; Modules/AuctionUpgrades.lua), your listings left out (and your name, alone and as
-- "Name-Realm", to know them by), and when it started.
local function newScan()
  local me = UnitName("player")
  return { next = 0, items = {}, listings = {}, gear = {}, keys = {}, mine = 0, me = me, meFull = string.format("%s-%s", tostring(me), AP.Realm()), started = AP.Now() }
end

-- Asks the house for every listing (ReplicateItems), at most once every AH.SCAN_GAP seconds (only a
-- finished scan counts: one cut short by closing the house doesn't); the rows are read once
-- REPLICATE_ITEM_LIST_UPDATE says they're in.
function AH.StartScan()
  local wait = AH.NextScanIn()
  AH.PaintScan()
  if not AH.open then return ns.Chat(L["Open the auction house to scan it."]) end
  if AH.scan then return ns.Chat(ns.Format(L["Already scanning: {done} of {total} read."], { done = AH.scan.next, total = AH.scan.total or 0 })) end
  if wait > 0 then return ns.Chat(ns.Format(L["One auction house scan every 15 minutes: the next in {minutes} min."], { minutes = math.ceil(wait / 60) })) end
  local s = newScan()
  AH.scan, AH.lateScan = s, nil
  C_AuctionHouse.ReplicateItems()
  C_Timer.After(AH.SCAN_WAIT, ns.Guard("timer scan unanswered", function() AH.ScanUnanswered(s) end))
  AH.PaintScan()
end

-- A scan still without its list after AH.SCAN_WAIT seconds (the game refused it, as it does inside 15
-- minutes of a scan by another character or another auction addon): the button counts down 15 minutes
-- from the try (so it doesn't ask again inside the game's limit), and a list that still comes this visit is read.
function AH.ScanUnanswered(s)
  if AH.scan ~= s or s.total then return end
  AH.scan, AH.lateScan, AH.refusedAt = nil, s, s.started
  ns.Chat(L["The auction house hasn't answered the scan: another character or auction addon may have scanned in the last 15 minutes. The button counts down to the next try."])
  AH.PaintScan()
end

-- The listings are in (for the scan running, or one given up on during this visit): walk them,
-- AH.SCAN_ROWS per frame.
local function onReplicate()
  local s = AH.scan or AH.lateScan
  if not s or s.total then return end
  AH.scan, AH.lateScan = s, nil
  s.total = ns.PlainNumber(C_AuctionHouse.GetNumReplicateItems()) or 0
  AH.walker:Show()
end

-- Whether a listing is yours: GetReplicateItemInfo names its seller (owner, and ownerFullName as
-- "Name-Realm"); a seller the client hides or hasn't loaded yet isn't you.
local function isMine(s, owner, ownerFull)
  if ns.IsSecret(owner) or ns.IsSecret(ownerFull) then return false end
  return (owner ~= nil and owner == s.me) or (ownerFull ~= nil and ownerFull == s.meFull)
end

-- Listing i (0-based): its units at its unit price (buyout over count) join its item's listings
-- (s.items[itemID] = { [unit price] = units }) and its count, and gear joins the scan's gear to
-- judge; skipped without a buyout or when the client hides a number, and counted apart when it's yours.
function AH.ScanRow(s, i)
  local _, _, count, _, _, _, _, _, _, buyout, _, _, _, owner, ownerFull, _, id = C_AuctionHouse.GetReplicateItemInfo(i)
  count, buyout, id = ns.PlainNumber(count), ns.PlainNumber(buyout), ns.PlainNumber(id)
  if not (count and buyout and id) or count < 1 or buyout < 1 then return end
  if isMine(s, owner, ownerFull) then s.mine = s.mine + 1 return end
  local unit, prices = math.floor(buyout / count), s.items[id] or {}
  prices[unit], s.items[id] = (prices[unit] or 0) + count, prices
  s.listings[id] = (s.listings[id] or 0) + 1
  AH.ScanGear(s, i, id, unit)
end

-- One item's prices go in the price store (the scan's own moment, s.now, the same for every item).
local function recordItem(s, id)
  local low, units, market = AP.Summary(s.items[id])
  AP.Record(id, low, s.now, { units = units, market = market, listings = s.listings[id] })
end

-- Every listing is read: the items to record are listed, to go in the store AH.SCAN_ROWS a frame (RecordStep).
local function beginRecording(s)
  s.ids, s.recorded, s.now = {}, 0, AP.Now()
  for id in pairs(s.items) do s.ids[#s.ids + 1] = id end
end

-- One frame of recording: the next AH.SCAN_ROWS items; after the last, the scan is finished.
local function recordStep(s)
  local last = math.min(s.recorded + AH.SCAN_ROWS, #s.ids)
  for i = s.recorded + 1, last do recordItem(s, s.ids[i]) end
  s.recorded = last
  if last >= #s.ids then AH.FinishScan() end
end

-- One frame of the scan: the next AH.SCAN_ROWS listings; after the last, the prices are recorded the same way, the
-- first of them in the same frame (so a small scan is done in one).
function AH.ScanStep()
  local s = AH.scan
  if s.ids then return recordStep(s) end
  local last = math.min(s.next + AH.SCAN_ROWS, s.total) - 1
  for i = s.next, last do AH.ScanRow(s, i) end
  s.next = last + 1
  AH.PaintScan()
  if s.next < s.total then return end
  beginRecording(s)
  recordStep(s)
end

-- The game is logging out or reloading while a scan is still recording its prices: the rest are recorded now (one
-- frame's hitch), so the store is capped and the scan stamped, as a scan that finished.
function AH.OnLogout()
  local s = AH.scan
  while s and s.ids and AH.scan == s do recordStep(s) end
end

-- Every item is recorded: the store is capped, the gear found goes to be judged, and the 15 minutes run from
-- the scan's start.
function AH.FinishScan()
  local s = AH.scan
  AP.Cap()
  AP.House().lastScan, AP.Store().scannedAt, AH.scan = s.started, s.started, nil
  AH.walker:Hide()
  AH.JudgeGear(s.gear)
  local line = ns.Format(L["Auction house scanned: {listings} listings, prices for {items} items."], { listings = s.total, items = #s.ids })
  if s.mine > 0 then line = line .. " " .. ns.Format(L["{count} of them were yours and are left out."], { count = s.mine }) end
  ns.Chat(line)
  AH.PaintScan()
end

-- Slash command ------------------------------------------------------------------------------

-- A list's entries by name, for chat.
local function entryNames(list)
  local names = {}
  for i, entry in ipairs(list) do names[i] = (AH.EntryLook(entry)) end
  return table.concat(names, ", ")
end

-- /vg ah list [name]: picks (or makes) a list, and says what's on the list in use.
function AH.ListCommand(arg)
  if arg ~= "" and not AH.NewList(arg) then return end
  local name, list = AH.CurrentList()
  if not name then return ns.Chat(L["No shopping lists yet: /vg ah list <name> makes one."]) end
  ns.Chat(ns.Format(L["Shopping list {name} ({count}): {entries}"], { name = name, count = #list, entries = #list > 0 and entryNames(list) or L["empty"] }))
end

-- Whether /vg ah add's words start with an item (a link, item:123 or a bare ID) rather than a list name.
local function startsWithItem(arg)
  local first = arg:match("^(%S+)") or ""
  return first:find("^|[cH]") or first:find("item:%d") or first:find("^%d+$")
end

-- /vg ah add <item>, no list named: the item goes on the list in use (else Shopping), and chat says which.
local function addToListInUse(arg)
  if AH.AddEntry(arg) then ns.Chat(ns.Format(L["Added to the shopping list {name}."], { name = AP.Store().list })) end
end

-- /vg ah add <list> <item>: the list is the longest list name the words start with, else the first word
-- (unless the words start with an item: then it's the list in use).
function AH.AddCommand(arg)
  local best
  for name in pairs(AP.Store().lists) do
    if arg:sub(1, #name + 1) == name .. " " and #name > #(best or "") then best = name end
  end
  if not best and startsWithItem(arg) then return addToListInUse(arg) end
  local list = best or arg:match("^(%S+)") or ""
  AH.AddEntry(arg:sub(#list + 2), list)
end

-- /vg ah's words: list, add, scan, and prices clear (Modules/AuctionShop.lua adds the list in use's words).
AH.COMMANDS = {
  -- Picks or makes a list.
  list = function(arg) AH.ListCommand(arg) end,
  -- Adds to a list.
  add = function(arg) AH.AddCommand(arg) end,
  -- Scans the auction house.
  scan = function() AH.StartScan() end,
  -- Forgets every price (of every realm and faction).
  prices = function(arg)
    if arg:lower() ~= "clear" then return AH.Status() end
    AH.ClearPrices()
  end,
}

-- Forgets every price Vanguard has recorded (of every realm and faction) and says so: /vg ah prices clear,
-- and the Clear prices button in the options window (which asks first).
function AH.ClearPrices()
  AP.Store().houses = {}
  ns.Chat(L["Forgot every auction price."])
end

-- What the helper knows: how many prices on this realm and faction, and the last scan there.
function AH.Status()
  local store = AP.House()
  local last = store.lastScan > 0 and AP.Ago(store.lastScan) or L["never"]
  ns.Chat(ns.Format(L["Auction prices for {count} item(s); last scan: {last}. /vg ah list <name>, add <list> <item>, rename <name>, duplicate, delete, export, import, recent, scan (at the auction house), prices clear, restock."], { count = store.count, last = last }))
end

-- /vg ah [list <name>|add <list> <item>|rename <name>|duplicate|delete|export|import|recent|restock|ledger|scan|prices clear].
function AH.Command(rest)
  if not AH.settings then return ns.Chat(L["The auction helper is off (/vg > Modules)."]) end
  local word, arg = (rest or ""):match("^(%S*)%s*(.-)%s*$")
  local fn = AH.COMMANDS[word:lower()]
  if fn then return fn(arg) end
  AH.Status()
end

-- The helper's state: searches sorted cheapest first, nothing queued or found, and the scan's frame walker.
function AH.Start()
  local order = Enum.AuctionHouseSortOrder
  AH.SORTS = { { sortOrder = order and order.Price or 0, reverseSort = false } }
  AH.queue, AH.found, AH.owned, AH.lastSent = {}, {}, {}, -AH.SEND_GAP
  AH.walker = CreateFrame("Frame")
  AH.walker:Hide()
  AH.walker:SetScript("OnUpdate", AH.ScanStep)
end

-- An item's search results: a search answered (UPDATED), or a further page of it (ADDED).
AH.SEARCH_EVENTS = { "ITEM_SEARCH_RESULTS_UPDATED", "COMMODITY_SEARCH_RESULTS_UPDATED", "ITEM_SEARCH_RESULTS_ADDED", "COMMODITY_SEARCH_RESULTS_ADDED" }
-- The events that paint the sell card again: the game's message throttle busy or ready (as the
-- game's own sell frame follows it), and the bags changed.
AH.SELL_EVENTS = { "AUCTION_HOUSE_THROTTLED_MESSAGE_SENT", "AUCTION_HOUSE_THROTTLED_SYSTEM_READY", "BAG_UPDATE_DELAYED" }

-- An item's search results go to the shop's view and to the sell card, both against the search in
-- flight when they came: only the one whose search it is (their kinds differ) marks it done, which
-- may send the next search at once.
function AH.OnSearchEvent(event, arg)
  local s, id = AH.pending, type(arg) == "table" and arg.itemID or arg
  AH.OnListings(event, id, s)
  AH.OnSearchResults(event, id, s)
  AH.OnCostResults(event, id, s)
  AH.OnBuyResults(event, id, s)
end

-- Each file's own events.
local function listenFiles(follow)
  local listeners = { AH.ListenRun, AH.ListenShop, AH.ListenSearch, AH.ListenOwned, AH.ListenLedger, AH.ListenDeals,
    AH.ListenBuy, AH.ListenUpgrades, AH.ListenAlerts, AH.ListenCrafting }
  for _, each in ipairs(listeners) do each(follow) end
end

-- The auction house's events the helper follows, then each file's own.
local function listen()
  on("AUCTION_HOUSE_SHOW", function() ns.Soon("auctionhelper", AH.OnShow) end)
  on("PLAYER_LOGOUT", AH.OnLogout) -- a scan that is recording its prices ends first
  ns.On("AUCTION_HOUSE_CLOSED", AH.OnClosed) -- only clears Vanguard's own state, however the house closed
  on("REPLICATE_ITEM_LIST_UPDATE", onReplicate)
  on("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED", AH.OnBrowse)
  for _, e in ipairs(AH.SEARCH_EVENTS) do on(e, AH.OnSearchEvent) end
  -- The sell card again when the game goes busy (a message sent) or is ready for a post again, or a
  -- post left the bags, so Post is on only while it can post.
  for _, e in ipairs(AH.SELL_EVENTS) do on(e, function() AH.PaintSell() end) end
  -- What the game answers to a post: said in chat, and the one that lists it counts it.
  AH.ListenPost(on)
  listenFiles(on)
end

-- Module entry point (Core/Modules.lua): prices in tooltips, Recent's old alerts dropped (once), and the panel at the auction house.
function AH.Enable(settings)
  AH.settings = settings
  AP.Enable(settings)
  AH.MigrateRecent()
  if type(C_AuctionHouse) ~= "table" then return end
  AH.Start()
  listen()
end
