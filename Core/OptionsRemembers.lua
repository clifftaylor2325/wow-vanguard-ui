-- What Vanguard remembers: the General page's last tab lists everything Vanguard keeps about your play, one line each
-- (merchants, trainers, places, your finds, what drops in dungeons, your characters' items, auction prices and the
-- ledger, quests turned in, your lists, notes for your characters, recent waypoints): how many, whose it is (this
-- character, this realm and side, the account, the profile), how fresh when it keeps a time, and Forget, which asks
-- first. The auction ledger's line also opens the ledger, wherever you are. /vg remembers opens the tab. Nothing here
-- is new data: each line reads the store its feature keeps, and Forget empties that store as the feature's own clear
-- does.

local ADDON, ns = ...

local L = ns.L

local T, W, O = ns.Theme, ns.Widgets, ns.Options

local R = {}
O.Remembers = R

-- The card's title, which is also its tab's name (Core/OptionsTabs.lua).
R.TITLE = L["What Vanguard remembers"]

-- Whose each kind of memory is.
R.WHOSE = { char = L["this character"], home = L["this realm and side"], account = L["the account"], profile = L["the profile"] }

-- Counting ---------------------------------------------------------------------------------------

-- How many entries a table holds (0 for anything that isn't one).
local function size(t)
  local n = 0
  for _ in pairs(type(t) == "table" and t or {}) do n = n + 1 end
  return n
end

-- The newest time among a table's entries' field `key` (0 with none).
local function newest(t, key)
  local at = 0
  for _, e in pairs(type(t) == "table" and t or {}) do at = math.max(at, type(e) == "table" and tonumber(e[key]) or 0) end
  return at
end

-- The trainers' services kept for every class, and the newest's time.
local function trainers()
  local n, at = 0, 0
  for _, c in pairs(type(VanguardDB.trainers) == "table" and VanguardDB.trainers or {}) do
    n, at = n + size(type(c) == "table" and c.list), math.max(at, newest(type(c) == "table" and c.list, "t"))
  end
  return n, at
end

-- The memories ---------------------------------------------------------------------------------

-- Forgets this realm and side's auction ledger.
function R.ForgetLedger()
  ns.Fill(ns.AuctionPrices.Store(), { ledgers = {} }).ledgers[ns.Home.Key()] = nil
end

-- Each memory: a function giving its line { label, whose, t (when, 0 for none), forget, open } now, or nil on a client
-- without it. They are listed in groups (R.GROUPS).
R.MEMORIES = {
  function()
    local merchants, items, at = ns.GetModule("VendorMemory").Count()
    local label = ns.Format(L["Merchants: {count} · items they sell: {items}"], { count = merchants, items = items })
    return { label, "account", at, function() VanguardDB.vendors = nil end }
  end,
  function()
    if not ns.GetModule("SpellRanks") then return nil end
    local n, at = trainers()
    local label = ns.Format(L["Spells your trainers teach: {count}"], { count = n })
    return { label, "account", at, function() VanguardDB.trainers, VanguardCharDB.trainersLearned = nil, nil end }
  end,
  function()
    local n, at = ns.Places.Count()
    return { ns.Format(L["Places you used: {count}"], { count = n }), "account", at, ns.Places.Forget }
  end,
  function()
    local n, at = ns.MapFinds.Count()
    return { ns.Format(L["Herbs, ore and chests you found: {count}"], { count = n }), "account", at, ns.MapFinds.Forget }
  end,
  function()
    local n, at = ns.DungeonDrops.Count()
    return { ns.Format(L["Items seen drop in dungeons: {count}"], { count = n }), "account", at, ns.DungeonDrops.Forget }
  end,
  function()
    local chars = ns.GetModule("Inventory").Characters()
    local label = ns.Format(L["Your characters' bags and banks: {count}"], { count = size(chars) })
    return { label, "home", newest(chars, "updated"), function() VanguardDB.inventory[ns.Home.Key()] = nil end }
  end,
  function()
    local quests = ns.GetModule("QuestHistory").Store().quests
    local label = ns.Format(L["Quests turned in: {count}"], { count = size(quests) })
    return { label, "account", newest(quests, "t"), function() VanguardDB.questHistory = nil end }
  end,
  function()
    local house = ns.AuctionPrices.House()
    local label = ns.Format(L["Items with an auction price: {count}"], { count = size(house.prices) })
    return { label, "home", math.max(house.lastScan, newest(house.prices, "t")), function() ns.AuctionPrices.Store().houses[ns.Home.Key()] = nil end }
  end,
  function()
    local book = ns.AuctionLedger.Book()
    local label = ns.Format(L["Auction ledger entries: {count}"], { count = #book.records })
    return { label, "home", newest(book.records, "t"), R.ForgetLedger, ns.GetModule("AuctionHelper").ToggleLedger }
  end,
  function()
    local label = ns.Format(L["Items not for sale: {count}"], { count = size(ns.GetModule("AuctionHelper").NotForSale()) })
    return { label, "account", 0, function() ns.AuctionPrices.Store().notForSale = {} end }
  end,
  function()
    local label = ns.Format(L["Items on your sell list: {count}"], { count = size(ns.GetModule("Merchant").SellList()) })
    return { label, "char", 0, function() VanguardCharDB.sellList = {} end }
  end,
  function()
    local label = ns.Format(L["Items on Keep stocked: {count}"], { count = size(ns.GetModule("Errands").StockList()) })
    return { label, "char", 0, ns.GetModule("Errands").ClearStock }
  end,
  function()
    return { ns.Format(L["Items on your wanted list: {count}"], { count = ns.Wanted.Count() }), "char", 0, ns.Wanted.Forget }
  end,
  function()
    local n, at = ns.WhereToGet.NoteCount()
    return { ns.Format(L["Notes for your characters: {count}"], { count = n }), "home", at, ns.WhereToGet.ForgetNotes }
  end,
  function()
    local saved = ns.Settings("Waypoints", ns.GetModule("Waypoints").defaults)
    return { ns.Format(L["Recent waypoints: {count}"], { count = size(saved.recent) }), "profile", 0, function() saved.recent = {} end }
  end,
}

-- The groups the memories are listed in: a label each, and how many memories (in R.MEMORIES' order) it takes.
R.GROUPS = { { L["Places and people"], 5 }, { L["Your characters"], 2 }, { L["The auction house"], 3 }, { L["Your lists"], 5 } }

-- Which group memory i is in (the last for any past the counts).
local function groupOf(i)
  for g, group in ipairs(R.GROUPS) do
    if i <= group[2] or g == #R.GROUPS then return g end
    i = i - group[2]
  end
end

-- The lines as they stand: each memory's line, where this client has it, with its group (line.group).
function R.Lines()
  local out = {}
  for i, memory in ipairs(R.MEMORIES) do
    local ok, line = ns.Try("what Vanguard remembers", memory)
    if ok and line then line.group = groupOf(i) out[#out + 1] = line end
  end
  return out
end

-- "the account · 3 days ago", or whose alone when it keeps no time.
function R.Detail(line)
  local whose = R.WHOSE[line[2]]
  if (tonumber(line[3]) or 0) <= 0 then return whose end
  return whose .. " · " .. ns.AuctionPrices.Ago(line[3])
end

-- Forgetting -------------------------------------------------------------------------------------

-- Forget asks first (it can't be undone), then forgets and shows the tab again.
function R.AskForget(line)
  local question = ns.Format(L["Forget {what}? This can't be undone."], { what = line[1] })
  ns.Ask(question, L["Forget"], function() line[4]() R.Refresh() end, nil, "danger")
end

-- The tab painted again while the options window shows it.
function R.Refresh()
  local window = O.Frame()
  if window and window:IsShown() and O.current == "general" then O.RebuildPage("general") end
end

-- Opens the options window on the tab (/vg remembers).
function R.Show()
  O.Show("general")
  O.ShowTab(R.TITLE)
end

-- The row ----------------------------------------------------------------------------------------

-- A small button at the row's right, `right` units in from it.
local function rowButton(r, label, onClick, right)
  local b = ns.WidenToLabel(W.Button(r, label, onClick))
  b:SetHeight(T.CONTROL_H)
  b:SetPoint("RIGHT", -right, 0)
  return b
end

-- A row's height: two lines, the label over whose it is and how fresh.
R.ROW_H, R.LINE_H = 40, 18

-- A line of text `width` wide at the row's top or bottom (edge), fitted to it on one line.
local function slotText(r, edge, width, role, color)
  local slot = CreateFrame("Frame", nil, r)
  slot:SetSize(width, R.LINE_H)
  slot:SetPoint(edge .. "LEFT", T.SPACE.gap, 0)
  local fs = T.FitText(T.Text(r:CreateFontString(nil, "OVERLAY"), role, color), slot, 0)
  fs:SetJustifyH("LEFT")
  return fs
end

-- A memory's row { "memory", label, line = its line }: the label over whose it is and how fresh, and at the right
-- Forget (and Open, left of it, for the ledger).
local function memoryRow(parent, row, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, R.ROW_H)
  local forget = rowButton(r, L["Forget"], function() R.AskForget(row.line) end, W.COLUMN_INSET)
  local right = forget:GetWidth() + W.COLUMN_INSET + T.SPACE.gap
  if row.line[5] then right = right + rowButton(r, L["Open"], row.line[5], right):GetWidth() + T.SPACE.gap end
  r.label = slotText(r, "TOP", width - right - T.SPACE.gap, "label", "text")
  r.detail = slotText(r, "BOTTOM", width - right - T.SPACE.gap, "small", "muted")
  r.label:SetText(row[2]) r.detail:SetText(R.Detail(row.line))
  return r
end

O.AddRowKind("memory", memoryRow, R.ROW_H, true)

-- The card ---------------------------------------------------------------------------------------

-- The card: what it is, then a row per memory.
function R.Rows()
  local about = L["Everything Vanguard keeps about your play, whose it is and how fresh. Forget empties one; your settings stay."]
  local rows = { { "header", R.TITLE }, { "text", about } }
  local group
  for _, line in ipairs(R.Lines()) do
    if line.group ~= group then group = line.group rows[#rows + 1] = { "subhead", R.GROUPS[group][1] } end
    rows[#rows + 1] = { "memory", line[1], line = line, tip = R.Detail(line) }
  end
  return rows
end

O.AddRows("general", R.Rows)
