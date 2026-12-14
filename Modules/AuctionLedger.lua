-- Auction helper, the sales ledger (Modules/AuctionHelper.lua holds the tabs,
-- the search queue and the event routing): what became of your auctions, each
-- sale (when, the item, how many, for how much), expiry and cancel, kept per
-- realm and faction beside the prices (VanguardDB.ah.ledgers["Realm-Faction"],
-- next to Modules/AuctionPrices.lua's houses), at most AL.MAX records each and
-- for AL.MAX_AGE days. It hears of them two ways and counts each once:
--   * the auction events: your auctions list (OWNED_AUCTIONS_UPDATED: a sold
--     row is a sale, and each auction up is remembered for the events that
--     name only its ID), the game's notices that one sold or ran out
--     (AUCTION_HOUSE_SHOW_FORMATTED_NOTIFICATION), AUCTION_HOUSE_AUCTIONS_EXPIRED
--     and AUCTION_CANCELED; one auction is one record of each kind;
--   * the mail: each "seller" invoice in the inbox (an auction sold, with the house's cut
--     the invoice names: GetInboxInvoiceInfo), each "buyer" invoice (a purchase; a commodity's
--     invoice names no seller and none is read) and each mail whose subject is the game's
--     "Auction expired" or "Auction cancelled" line (AUCTION_EXPIRED_MAIL_SUBJECT and
--     AUCTION_REMOVED_MAIL_SUBJECT, where the client has them), read whenever the inbox
--     changes; nothing is opened, taken or deleted. A mail is never known by its sender (Forever's
--     read as one city's house for every player), only by its invoice and its subject.
--   * a post: the deposit the game quoted when the post was listed (AL.Posted, never worked out
--     here), a record of kind "posted". Whether a deposit comes back on expiry or cancel is
--     disputed, so nothing here adds one back.
-- A mail that tells of an outcome an event already recorded joins that record
-- (the same item and kind, at the same price each or, for a sale, the mail's price under the buyout
-- the event knew, read after it within AL.BID_AGE; within AL.LINK_AGE otherwise) rather than adding one, and the mail's figures stand; a mail read again is known by its expiry
-- time and contents. The Up now card's "Your history" shows the item's last
-- records, how many of its auctions sold out of those that sold or ran out,
-- and the average price each; the info strip can show this session's sales.
--
-- Standing rules here: nothing posts, cancels or searches (no restricted
-- call, no search through the queue); nothing writes into the game's frames;
-- every number from the client goes through ns.PlainNumber and every string
-- past ns.IsSecret before it is compared or added up.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

local AL = {}
ns.AuctionLedger = AL

-- Records kept per realm and faction (sales and the like; deposits and purchases have their own, smaller cap), and days
-- a record is kept; how far apart (seconds) a mail and an event's record of one outcome may be, and how far a mail's expiry time may drift between
-- two reads of the inbox (past any change in the computer's clock, a mail's skew); how long an
-- auction seen up is remembered (the longest lasts 48 hours).
AL.MAX, AL.MAX_BOOKKEEPING, AL.MAX_AGE = 2000, 500, 90
AL.LINK_AGE, AL.SAME_MAIL, AL.OPEN_AGE = 30 * 86400, 120, 3 * 86400
-- How far apart (seconds) an event's sale and a mail's are read at most to be one bid win (a cheaper mail weeks
-- from the event is another sale of the item).
AL.BID_AGE = 3 * 86400

-- The ledger -----------------------------------------------------------------------------------

-- This realm and faction's ledger (ns.Home.Key, the ruleset in it when the client names one; a neutral house has no key of its
-- own until design D9's A1b, so its records share that one, each with the cut its invoice names):
-- { records = { a record, oldest first }, open = { [auctionID] =
-- an auction up } }. A record is { kind ("sold", "expired" or "cancelled"), id (the item's ID,
-- when known), name, qty, amount (a sale's copper for all its units), t (when noted), auction (its
-- auction's ID, from an event), cut (a sale's copper the house kept, from its invoice), mail (the expiry time of the
-- mail that told of it); a purchase is kind "bought" (amount: what was paid) and a deposit paid at posting kind
-- "posted" (amount: the deposit, qty: the units or auctions posted); an auction
-- up is { id, name, qty, unit (price each), t (when first seen) }.
function AL.Book()
  local books = ns.Fill(AP.Store(), { ledgers = {} }).ledgers
  local key = ns.Home.Adopt(books)
  books[key] = ns.Fill(type(books[key]) == "table" and books[key] or {}, { records = {}, open = {} })
  return books[key]
end

-- A string the client shows plainly, else nil (none, or one it hides).
local function plain(s)
  if not ns.IsSecret(s) and type(s) == "string" then return s end
end

-- An item's name as the client knows it (C_Item.GetItemInfo), else nil.
local function nameOf(id)
  return id and plain((C_Item.GetItemInfo(id))) or nil
end

-- An item's ID from its name, when the client knows the name (C_Item.GetItemInfoInstant), else nil.
local function idOf(name)
  return name and ns.PlainNumber((C_Item.GetItemInfoInstant(name))) or nil
end

-- Whether a record and o are of the same item: the same ID when both have one, else the same name.
local function sameItem(r, o)
  if r.id and o.id then return r.id == o.id end
  return r.name ~= nil and r.name == o.name
end

-- Whether a record and o are the same money: anything but a sale is; a sale for the same amount
-- or the same price each.
local function samePrice(r, o)
  if r.kind ~= "sold" then return true end
  return r.amount == o.amount or math.floor(r.amount / r.qty) == math.floor(o.amount / o.qty)
end

-- How far an event's sale and a mail's are from one bid win (the buyout the event knew less what the mail says the
-- buyer paid, plus one, so a same-price match still ranks first), or nil: the same units, the mail read at or
-- after the event and within AL.BID_AGE.
local function bidGap(r, o)
  local mail, event = o.mail and o or r, o.mail and r or o
  local under = event.amount - mail.amount
  local near = r.kind == "sold" and r.qty == o.qty and mail.t >= event.t and math.abs(r.t - o.t) <= AL.BID_AGE
  return near and under >= 0 and under + 1 or nil
end

-- How far apart two reads put a mail's expiry time: as read, or once the change in the computer's clock
-- between them is taken off (its days left may count by the realm's clock, so a clock put right moves the
-- time read by as much), whichever is less. A record from before skews were kept has none.
local function expiryGap(r, o)
  local gap = math.abs(r.mail - o.mail)
  if type(r.skew) ~= "number" or type(o.skew) ~= "number" then return gap end
  return math.min(gap, math.abs(o.mail - r.mail - (o.skew - r.skew)))
end

-- How near record r is to being the one o tells of again from the same source (0 for the same auction;
-- for a mail, its expiry gap within AL.SAME_MAIL with the same units and amount), or nil when it is not.
local function sourceGap(r, o)
  if o.auction then return r.auction == o.auction and 0 or nil end
  if r.mail == nil or r.qty ~= o.qty or r.amount ~= o.amount then return nil end
  local gap = expiryGap(r, o)
  return gap <= AL.SAME_MAIL and gap or nil
end

-- How near record r is to being the other source's telling of o (an event's for a mail, a mail's for an event),
-- within AL.LINK_AGE: 0 at the same price, a bid win's gap (bidGap) after that, else nil.
local function otherSource(r, o)
  local only = o.auction and r.auction == nil or o.mail and r.mail == nil
  if not only or math.abs(r.t - o.t) > AL.LINK_AGE then return nil end
  if samePrice(r, o) then return 0 end
  return bidGap(r, o)
end

-- The record o tells of again (the nearest, so alike mails a minute apart each keep their own), else nil
-- and the record of the other source it joins, the closest in price first, then the oldest (or nil); records
-- already matched in this read of the inbox (used) are passed over.
local function find(book, o, used)
  local same, best, other, rank = nil, math.huge, nil, math.huge
  for i = #book.records, 1, -1 do
    local r = book.records[i]
    if not used[r] and r.kind == o.kind and sameItem(r, o) then
      local gap, near = sourceGap(r, o), otherSource(r, o)
      if gap and gap < best then same, best = r, gap
      elseif near and near <= rank then other, rank = r, near end
    end
  end
  return same, other
end

-- o joins record r from the other source: a mail's units and amount stand (the money it brought),
-- an event's auction is kept, and what either knows of the item fills in.
local function join(r, o)
  if o.mail then r.mail, r.skew, r.qty, r.amount, r.cut = o.mail, o.skew, o.qty, o.amount, o.cut else r.auction = o.auction end
  r.id, r.name = r.id or o.id, r.name or o.name
end

-- Drops the oldest records of o's class past that class's cap: deposits and purchases (AL.NOT_HISTORY) have their own
-- (AL.MAX_BOOKKEEPING), so a long Posting run cannot push sales out of the book.
local function trim(book, o)
  local bookkeeping = AL.NOT_HISTORY[o.kind] == true
  local cap, kept = bookkeeping and AL.MAX_BOOKKEEPING or AL.MAX, 0
  for i = #book.records, 1, -1 do
    if (AL.NOT_HISTORY[book.records[i].kind] == true) == bookkeeping then
      kept = kept + 1
      if kept > cap then table.remove(book.records, i) end
    end
  end
end

-- What hears of each new record (AL.OnRecord): functions called with the record.
AL.recordListeners = {}

-- Adds fn(record) to what is told of each new record the ledger keeps (a sale the auction house told of carries its
-- auction's ID; one first read from a mail doesn't): the AFK screen's away board.
function AL.OnRecord(fn)
  AL.recordListeners[#AL.recordListeners + 1] = ns.Guard("auction ledger record", fn)
end

-- A new record, the oldest of its class going past that class's cap; its listeners hear of it.
local function add(book, o)
  book.records[#book.records + 1] = o
  trim(book, o)
  for _, fn in ipairs(AL.recordListeners) do fn(o) end
end

-- Notes the outcome o tells of (a record's fields; o.auction or o.mail says where from): nothing
-- when a record has it from the same source but its mail's latest read (so the next read is matched
-- against it, clock and all), joined to the other source's record of it, else a new record. used (a
-- read of the inbox's) keeps one record per mail; the card and strip follow.
function AL.Note(o, used)
  used = used or {}
  local same, other = find(AL.Book(), o, used)
  local r = same or other or o
  used[r] = true
  if same and o.mail then same.mail, same.skew = o.mail, o.skew end
  if same then return end
  if other then join(other, o) else add(AL.Book(), o) end
  AL.Changed()
end

-- The ledger changed: the sell card's history, the Ledger page (and its window), the Front desk and the info strip's auction
-- sales follow.
function AL.Changed()
  AH.PaintSell()
  AH.PaintBook()
  AH.DeskChanged()
  ns.GetModule("InfoStrip").Paint("ahgold")
end

-- The auction events -------------------------------------------------------------------------

-- One of your auctions (AH.ReadOwned's row) as the ledger keeps it while it's up: its item, name,
-- units and price each, and when first seen (was: as kept before).
local function openOf(a, was)
  local id = ns.PlainNumber(a.key.itemID)
  return { id = id, name = nameOf(id), qty = a.qty, unit = a.unit, t = was and was.t or AP.Now() }
end

-- A record of auction auctionID's outcome (a kind) from what it was (a), and a sale's amount.
local function eventRecord(kind, auctionID, a, amount)
  return { kind = kind, auction = auctionID, id = a.id, name = a.name, qty = a.qty, amount = amount, t = AP.Now() }
end

-- Your auctions list came in (OWNED_AUCTIONS_UPDATED): a sold row is a sale, and each auction up
-- is remembered, for the events that name only its ID (the ledger's window, on Up when last seen, follows).
function AL.OnOwned()
  local open = AL.Book().open
  for _, a in ipairs(AH.ReadOwned()) do
    local auctionID = a.id
    if a.status == "sold" then AL.Sold(auctionID, a) else open[auctionID] = openOf(a, open[auctionID]) end
  end
  AH.PaintBook()
end

-- The records an auction event cannot join (as a set): those read from a mail only, before moment. A mail
-- cannot tell of a sale announced after it was read.
local function mailOnlyBefore(book, moment)
  local out = {}
  for _, r in ipairs(book.records) do
    if r.auction == nil and r.t < moment then out[r] = true end
  end
  return out
end

-- Auction id sold (row: its sold row from your auctions list, else it is as it was up): a sale of
-- its units at its price, unless the ledger never saw it; it is up no more.
function AL.Sold(auctionID, row)
  local book = AL.Book()
  local a = row and openOf(row) or book.open[auctionID]
  book.open[auctionID] = nil
  local amount = row and row.amount or a and a.unit and a.unit * a.qty
  if not amount then return end
  AL.Note(eventRecord("sold", auctionID, a, amount), mailOnlyBefore(book, row and AL.since or math.huge))
end

-- Auction id ran out ("expired") or was cancelled ("cancelled"): a record of what it was; for a
-- notice about one the ledger never saw up, of one of the item it names. It is up no more.
function AL.Ended(kind, auctionID, name)
  if not auctionID then return end
  local book = AL.Book()
  local a = book.open[auctionID] or name and { id = idOf(name), name = name, qty = 1 }
  book.open[auctionID] = nil
  if a then AL.Note(eventRecord(kind, auctionID, a)) end
end

-- The game's notice about an auction (AUCTION_HOUSE_SHOW_FORMATTED_NOTIFICATION: the notice, its
-- text, which is the item's name, and the auction): one of yours sold, or ran out.
function AL.OnNotice(_, note, text, auctionID)
  auctionID = ns.PlainNumber(auctionID)
  if note == AH.SOLD_NOTE and auctionID then AL.Sold(auctionID) end
  if note == AH.EXPIRED_NOTE then AL.Ended("expired", auctionID, plain(text)) end
end

-- The deposit ------------------------------------------------------------------------------------

-- A post of sale s (its item's ID and name) was listed, `count` of its `total` units or auctions: the deposit the game
-- quoted for all of it (deposit, copper; nil when it named none) is kept as paid, in proportion to what went up. The
-- game's figure is only recorded here, never worked out.
function AL.Posted(s, deposit, count, total)
  if not (deposit and deposit > 0 and count > 0 and total > 0) then return end
  AL.Note({ kind = "posted", id = s.id, name = nameOf(s.id), qty = count, amount = math.floor(deposit * count / total), t = AP.Now() })
end

-- The mail ---------------------------------------------------------------------------------------

-- The kinds a mail's subject can tell of, with the game's global for each line ("Auction expired: %s", "Auction
-- cancelled: %s"), in the order they are tried.
AL.SUBJECTS = { { "expired", "AUCTION_EXPIRED_MAIL_SUBJECT" }, { "cancelled", "AUCTION_REMOVED_MAIL_SUBJECT" } }

-- The game's subject line named by global as a pattern that captures the item's name, or nil where the client has
-- no such line.
local function subjectPattern(global)
  local fmt = plain(_G[global])
  if not fmt then return nil end
  local escaped = fmt:gsub("[%(%)%.%+%-%*%?%[%]%^%$]", "%%%0")
  return "^" .. escaped:gsub("%%s", "(.+)", 1) .. "$"
end

-- The ledger kind of each invoice type the game names: a sale (seller) and a purchase (buyer).
local INVOICE_KINDS = { seller = "sold", buyer = "bought" }

-- What an invoice of this kind says went for: a purchase's bid, else its buyout (when the bid is nothing; nil for no price); a sale's bid.
local function paidOf(kind, bid, buyout)
  bid = ns.PlainNumber(bid)
  if kind ~= "bought" then return bid end
  local paid = bid and bid > 0 and bid or ns.PlainNumber(buyout)
  return paid and paid > 0 and paid or nil
end

-- Mail i as a sale or a purchase, or nil: a "seller" or "buyer" invoice (GetInboxInvoiceInfo: the item's name, the
-- amount it went for, the house's cut, how many; Blizzard_MailFrame/MailFrame.lua reads the same). The seller or
-- buyer named on it is not read: a commodity's invoice names none.
local function invoiceOf(i)
  local kind, name, _, bid, buyout, _, cut, _, _, _, count = GetInboxInvoiceInfo(i)
  kind, name = INVOICE_KINDS[plain(kind) or ""], plain(name)
  local amount = paidOf(kind, bid, buyout)
  if not (kind and name and amount) then return nil end
  return { kind = kind, name = name, qty = math.max(1, ns.PlainNumber(count) or 1), amount = amount,
    cut = kind == "sold" and ns.PlainNumber(cut) or nil }
end

-- A mail with one of the game's subject lines (AL.SUBJECTS) as an outcome of the item it names (how many came back:
-- its first item's count), or nil.
local function subjectOf(subject, qty)
  for _, line in ipairs(AL.SUBJECTS) do
    local pattern = subject and subjectPattern(line[2])
    local name = pattern and subject:match(pattern)
    if name then return { kind = line[1], name = name, qty = qty or 1 } end
  end
end

-- What mail i tells of (a sale, a purchase, an expiry or a cancel), or nil; its mail is its expiry time (now plus its
-- days left, GetInboxHeaderInfo's seventh return), which tells it apart on the next read.
local function mailOf(i, now, skew)
  local _, _, _, subject, _, _, days, _, _, _, _, _, _, firstQty = GetInboxHeaderInfo(i)
  days = ns.PlainNumber(days)
  local o = days and (invoiceOf(i) or subjectOf(plain(subject), ns.PlainNumber(firstQty)))
  if o then o.mail, o.t, o.id, o.skew = math.floor(now + days * AP.DAY), now, idOf(o.name), skew end
  return o
end

-- How far the computer's clock (now) runs ahead of the realm's, in seconds, or nil when the client
-- doesn't say (GetServerTime).
local function clockSkew(now)
  local server = type(GetServerTime) == "function" and ns.PlainNumber(GetServerTime()) or nil
  return server and now - server
end

-- The inbox changed (MAIL_INBOX_UPDATE): what each mail tells of is noted, once per mail however
-- often the inbox is read.
function AL.ReadInbox()
  local n, now, used = ns.PlainNumber((GetInboxNumItems())) or 0, AP.Now(), {}
  local skew = clockSkew(now)
  for i = 1, n do
    local o = mailOf(i, now, skew)
    if o then AL.Note(o, used) end
  end
end

-- Keeping it small ----------------------------------------------------------------------------

-- Whether v is a record or an auction (a table with a time) from cutoff on.
local function fresh(v, cutoff)
  return type(v) == "table" and (tonumber(v.t) or 0) >= cutoff
end

-- An entry stamped after now (noted under a clock that was set ahead) moves back a day, so it is no
-- sale of this session and its history row says yesterday, not today. Not when now is no real time
-- (0, or -math.huge from an untrusted clock).
local function notAhead(v, now)
  if now > 0 and (tonumber(v.t) or 0) > now then v.t = now - AP.DAY end
end

-- Drops a ledger's records older than AL.MAX_AGE days and auctions first seen up more than
-- AL.OPEN_AGE ago (and anything broken); true when nothing is left.
local function pruneBook(book, now)
  local records = {}
  for _, r in ipairs(book.records) do
    if fresh(r, now - AL.MAX_AGE * AP.DAY) then notAhead(r, now) records[#records + 1] = r end
  end
  book.records = records
  for id, a in pairs(book.open) do
    if fresh(a, now - AL.OPEN_AGE) then notAhead(a, now) else book.open[id] = nil end
  end
  return #records == 0 and next(book.open) == nil and book.visit == nil
end

-- Prunes every realm and faction's ledger; one left empty (or not a ledger) is forgotten, unless it keeps the Front desk's
-- last visit.
function AL.Prune(now)
  local books = ns.Fill(AP.Store(), { ledgers = {} }).ledgers
  for key, book in pairs(books) do
    local broken = type(book) ~= "table" or type(book.records) ~= "table" or type(book.open) ~= "table"
    if broken or pruneBook(book, now) then books[key] = nil end
  end
end

-- Reading ---------------------------------------------------------------------------------------

-- The kinds the item's history leaves out: what you bought and the deposits paid are not how it sold.
AL.NOT_HISTORY = { bought = true, posted = true }

-- An item's records of how it sold, newest first (its name finds the records a mail named only by name).
function AL.History(itemID)
  local o, records = { id = itemID, name = nameOf(itemID) }, AL.Book().records
  local out = {}
  for i = #records, 1, -1 do
    if not AL.NOT_HISTORY[records[i].kind] and sameItem(records[i], o) then out[#out + 1] = records[i] end
  end
  return out
end

-- Records summed up: how many of each kind, and the average price each over every unit sold
-- (rounded down; nil with no sale).
function AL.Summary(records)
  local n, units, copper = { sold = 0, expired = 0, cancelled = 0 }, 0, 0
  for _, r in ipairs(records) do
    n[r.kind] = (n[r.kind] or 0) + 1
    if r.kind == "sold" then units, copper = units + r.qty, copper + r.amount end
  end
  return n, units > 0 and math.floor(copper / units) or nil
end

-- Two tables of one item's facts (one found by ID, one by name, before a record named both) as one: the counts summed,
-- the first's last and paid kept where it has them.
local function mergeFacts(f, g)
  if not g or g == f then return f end
  f.sold, f.expired = f.sold + g.sold, f.expired + g.expired
  f.last, f.paid = f.last or g.last, f.paid or g.paid
  return f
end

-- The facts the ledger holds of one item, found by the record's ID and by its name (a mail names only the item): one
-- table for both, made the first time either is seen, and joined when a record names both.
local function factOf(facts, r)
  local byId, byName = r.id and facts.byId[r.id], r.name and facts.byName[r.name]
  local f = byId and mergeFacts(byId, byName) or byName or { sold = 0, expired = 0 }
  if r.id then facts.byId[r.id] = f end
  if r.name then facts.byName[r.name] = f end
  return f
end

-- A record, newest first, added to its item's facts: a sale or an expiry counted (the newest of them kept as last), and
-- the price each of the newest purchase.
local function noteFact(facts, r)
  local f = factOf(facts, r)
  if r.kind == "sold" or r.kind == "expired" then f[r.kind], f.last = f[r.kind] + 1, f.last or r.kind end
  if r.kind == "bought" and not f.paid and r.qty > 0 then f.paid = math.floor(r.amount / r.qty) end
end

-- The facts last worked out, and the ledger they came from (its records, their count and the newest), so the bag
-- list, read on every bag change in a run, walks the ledger again only once it has changed.
local factsFor = {}

-- One pass over the ledger for the bag list: each item's facts { sold, expired, last (the kind of the newest sale or
-- expiry), paid (what the newest purchase cost each) }, by ID and by name (read with AL.FactsFor).
function AL.Facts()
  local records, c = AL.Book().records, factsFor
  if c.records == records and c.n == #records and c.newest == records[#records] then return c.facts end
  local facts = { byId = {}, byName = {} }
  for i = #records, 1, -1 do noteFact(facts, records[i]) end
  factsFor = { records = records, n = #records, newest = records[#records], facts = facts }
  return facts
end

-- An item's facts from AL.Facts, by its ID, else by its name; nil when the ledger has none.
function AL.FactsFor(facts, id)
  return facts.byId[id] or facts.byName[nameOf(id) or false]
end

-- What your sales seen since a moment (the login without one) came to, in copper (0 before the ledger
-- starts). Only a sale the auction house told of counts: one first read from the mail is stamped when
-- the inbox was read, which may be days after it sold.
function AL.SessionSales(since)
  local sum, from = 0, since or AL.since
  for _, r in ipairs(AL.since and AL.Book().records or {}) do
    if r.kind == "sold" and r.auction and r.t >= from then sum = sum + r.amount end
  end
  return sum
end

-- Your history on the Up now card ------------------------------------------------------------

-- What a record that didn't sell says in the price column, by its kind.
AL.ENDINGS = { expired = L["expired"], cancelled = L["cancelled"] }

-- The history's columns: a sale's price each (else what became of it), how many, and when.
AH.HISTORY_COLUMNS = { { key = "price", title = L["Price each"], width = 100, side = "RIGHT", role = "number", color = "gold" },
  { key = "qty", title = L["Qty"], width = 60, side = "RIGHT", role = "small", color = "text2" },
  { key = "time", title = L["When"], width = 90, side = "LEFT", role = "small", color = "text2" } }

-- The history's line: how many of the item's auctions sold of those that sold or ran out, and the
-- average price each; or that there is nothing yet, or no item.
local function summaryText(s, records)
  if not s then return L["Put an item on the Sell card to see how it sold."] end
  local n, avg = AL.Summary(records)
  if n.sold + n.expired == 0 then return L["No sales or expiries of this item yet."] end
  local text = ns.Format(L["sold {sold} of {total}"], { sold = n.sold, total = n.sold + n.expired })
  return avg and ns.Format(L["{sold} · avg {money}"], { sold = text, money = AP.Money(avg) }) or text
end

-- A history row: a sale's price each (in gold), else what became of it; how many, and when (the
-- item is the sell card's, so the row names none).
local function paintRecord(r, rec)
  local sold = rec.kind == "sold"
  r.icon:SetTexture(nil)
  r.name:SetText("")
  T.Color(r.cells.price, sold and "gold" or "text2"):SetText(sold and AP.Money(math.floor(rec.amount / rec.qty)) or AL.ENDINGS[rec.kind])
  r.cells.qty:SetText(ns.Format(L["x {count}"], { count = rec.qty }))
  r.cells.time:SetText(AP.Ago(rec.t))
end

-- The Up now card's other view: the item's history (its line beside the heading, its last
-- records in the listings' place) while Your history is on, else the listings; the toggle names
-- the other view.
function AH.PaintHistory(c, s)
  local on = AH.showHistory == true
  local records = on and s and AL.History(s.id) or {}
  c.table:SetShown(not on)
  c.history:SetShown(on)
  c.historyToggle.text:SetText(on and L["Up now"] or L["Your history"])
  c.summary:SetText(on and summaryText(s, records) or "")
  c.history:SetItems(records)
end

-- The sell card's history line: how its item sold ("sold 5 of 8 · avg 1s 12c"), nothing without an item.
function AH.PaintHistoryLine(c, s)
  c.historyLine:SetText(s and summaryText(s, AL.History(s.id)) or "")
end

-- Your history / Up now: the Up now card switches view.
function AH.ToggleHistory()
  AH.showHistory = not AH.showHistory
  AH.PaintSell()
end

-- The toggle's width: as wide as the longer of its two labels (Up now, Your history) needs, so a translation is never
-- cut and the button does not change size when it is clicked.
local function widenToggle(b)
  for _, text in ipairs({ L["Up now"], L["Your history"] }) do b.text:SetText(text) ns.WidenToLabel(b) end
end

-- The line beside the heading: one line, ending before the toggle.
local function buildSummary(c)
  c.summary = T.Text(c:CreateFontString(nil, "OVERLAY"), "small", "text2")
  c.summary:SetPoint("LEFT", c.title, "RIGHT", 8, 0)
  c.summary:SetPoint("RIGHT", c.historyToggle, "LEFT", -6, 0)
  c.summary:SetWordWrap(false)
end

-- The history's table in the listings' place (hidden until Your history), its line beside the
-- heading, and the toggle on the card's heading line.
function AH.BuildHistory(c)
  c.history = AH.Table(c, AH.HISTORY_COLUMNS, AH.LIST_ROWS, { paintRow = paintRecord })
  AH.TableUnder(c.history, c)
  c.history:Hide()
  c.historyToggle = W.Button(c, L["Your history"], function() AH.ToggleHistory() end, 90)
  c.historyToggle:SetSize(90, 18)
  c.historyToggle:SetPoint("TOPRIGHT", 0, 2)
  widenToggle(c.historyToggle)
  buildSummary(c)
end

-- The ledger's events, through the helper's on: your auctions list, the notices,
-- an auction run out or cancelled, and the inbox. The session's sales count from now, and old
-- records go, except at a login where the computer's clock is more than a day off the realm's
-- (AP.ClockTrusted, as for prices): a clock far ahead would age out every record, so then only
-- what is broken goes.
function AH.ListenLedger(on)
  AL.since = AP.Now()
  AL.Prune(AP.ClockTrusted(AL.since) and AL.since or -math.huge)
  on("OWNED_AUCTIONS_UPDATED", AL.OnOwned)
  on("AUCTION_HOUSE_SHOW_FORMATTED_NOTIFICATION", AL.OnNotice)
  on("AUCTION_HOUSE_AUCTIONS_EXPIRED", function(_, id) AL.Ended("expired", ns.PlainNumber(id)) end)
  on("AUCTION_CANCELED", function(_, id) AL.Ended("cancelled", ns.PlainNumber(id)) end)
  if type(GetInboxNumItems) == "function" then on("MAIL_INBOX_UPDATE", AL.ReadInbox) end
end
