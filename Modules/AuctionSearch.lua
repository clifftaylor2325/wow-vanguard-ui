-- Auction helper, the search page (Modules/AuctionHelper.lua holds the pages' build order and the search queue;
-- Modules/AuctionShop.lua the shopping lists and the results view): the first page of the workbench. The card on
-- the right shows what the Lists pane on the left has picked; with no list picked it is the search:
--   * A name box, a level range and a category (read from the game's own category table, never copied: Forever's
--     differs from Retail's), and Search. The query goes out through AH.Queue (one in flight, at most 60 a minute)
--     as the game's own browse query (SendBrowseQuery), and the answer is the game's paged browse results: one row
--     per item with its lowest price and how many are up. More rows are asked for (RequestMoreBrowseResults)
--     as the table is scrolled near its end, one request at a time, until the game says it has them all. Nothing
--     here needs a scan: the usual price (Deals' reference) is only a column.
--   * Gear: a row names the item as its link names it (the suffix, "of the Bear", where the item key carries one),
--     and shows the required level (the game's GetItemKeyRequiredLevel) and the item level of its key. A heading
--     click sorts the rows loaded, and the line under the table says so: a sort covers what is loaded, never the house.
--   * A click on a row opens the item's listings in the card's results view (Modules/AuctionShop.lua), where an item
--     listing's Buy and a commodity's quantity and Buy buy it in two presses (Modules/AuctionBuy.lua).
--
-- Standing rules here: every search goes through AH.Queue; every price, count and level goes through ns.PlainNumber
-- before arithmetic; nothing is written to the game's frames.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- The Lists pane's rows and buttons ----------------------------------------------------------------

-- The Lists pane: its rows (how many, from where), and the List menu at its foot (one control: the six list actions,
-- of which only those that work now are offered, used to hold three rows of buttons) and the height it takes.
AH.PANE_ROWS, AH.PANE_ROWS_Y = 6, -20
AH.ACTIONS_H = T.CONTROL_H
AH.ACTIONS = {
  { AH.NEW, L["New list"] }, { AH.RENAME, L["Rename"] }, { AH.COPY, L["Copy"] },
  { AH.DELETE, L["Delete"] }, { AH.IMPORT, L["Import"] }, { AH.EXPORT, L["Export"] },
}

-- The Lists pane -------------------------------------------------------------------------------

-- The lists as pane entries, by name.
local function listEntries()
  local out = {}
  for name, list in pairs(AP.Store().lists) do out[#out + 1] = { key = name, name = name, count = #list } end
  table.sort(out, function(a, b) return a.name < b.name end)
  return out
end

-- The pane's entries, each { key, name, count }: the search, the pinned searches (Modules/AuctionPins.lua, each with
-- its place as `pin`), the lists by name, Recent (once something was searched, or while it is shown), then what the
-- other files add (Deals, Upgrades: AH.PANE_EXTRAS, each a function giving an entry or nil).
function AH.PaneEntries()
  local out = { { key = AH.SEARCH, name = L["Search"], count = 0 } }
  for _, e in ipairs(AH.PinEntries()) do out[#out + 1] = e end
  for _, e in ipairs(listEntries()) do out[#out + 1] = e end
  if #AH.Recent() > 0 or AH.ListKey() == AH.RECENT then out[#out + 1] = { key = AH.RECENT, name = L["Recent"], count = #AH.Recent() } end
  for _, extra in ipairs(AH.PANE_EXTRAS) do out[#out + 1] = extra() end
  return out
end
AH.PANE_EXTRAS = {}

-- An entry picked in the pane: its list shown from the top (a results view open closes), and a Buy next walk starts
-- over (it walks the list shown). The search is the
-- card's own when no list is picked, so it is picked by clearing the list in use.
function AH.PickEntry(key)
  AH.buyNote = nil
  AH.ForgetWalk()
  AP.Store().list = key ~= AH.SEARCH and key or nil
  AH.ShopTop()
  if AH.view then return AH.CloseListings() end
  AH.PaintShop()
end

-- A pane row: the entry's name and count, with the row's selected look (W.Row) when it's the one shown.
local function paintPaneRow(r, e)
  r:SetShown(e ~= nil)
  r.entry = e
  if not e then return end
  r.name:SetText(e.name)
  r.count:SetText(e.count > 0 and tostring(e.count) or "")
  r:SetSelected(e.key == (AH.ListKey() or AH.SEARCH))
end

-- Which actions work now: on a list all six; on Recent new, import, copy, export and delete (as
-- Clear); with nothing shown, new and import.
local function actionsOn()
  if AH.ListInUse() then return { [AH.NEW] = true, [AH.RENAME] = true, [AH.COPY] = true, [AH.DELETE] = true, [AH.IMPORT] = true, [AH.EXPORT] = true } end
  local recent = AH.ListKey() == AH.RECENT
  return { [AH.NEW] = true, [AH.IMPORT] = true, [AH.COPY] = recent, [AH.EXPORT] = recent, [AH.DELETE] = recent }
end

-- The List menu's choices: the actions that work now, in their order (Delete reads Clear on Recent).
function AH.ActionChoices()
  local on, recent, out = actionsOn(), AH.ListKey() == AH.RECENT, {}
  for _, choice in ipairs(AH.ACTIONS) do
    if on[choice[1]] then out[#out + 1] = (recent and choice[1] == AH.DELETE) and { AH.DELETE, L["Clear"] } or choice end
  end
  return out
end

-- The pane: its entries from the scroll offset (kept within them), and the actions.
function AH.PaintPane()
  local p = AH.pane
  if not p then return end
  local entries = AH.PaneEntries()
  p.offset = math.max(0, math.min(p.offset, #entries - #p.rows))
  for i, r in ipairs(p.rows) do paintPaneRow(r, entries[p.offset + i]) end
end

-- The wheel over the pane scrolls its entries.
local function scrollPane(p, delta)
  p.offset = math.max(0, p.offset - delta)
  AH.PaintPane()
end

-- A click on a pane row: a pinned search is run (the right button unpins it), any other entry is shown.
local function clickPaneRow(r, button)
  local e = r.entry
  if not e then return end
  if not e.pin then return AH.PickEntry(e.key) end
  if button == "RightButton" then return AH.Unpin(e.pin) end
  AH.RunPin(e.pin)
end

-- Pane row i: a click shows its entry (clickPaneRow); its name on the left, its count on the right.
local function paneRow(p, i)
  local r = AH.Row(p, i, AH.PANE_ROWS_Y, clickPaneRow)
  r.name = T.Text(r:CreateFontString(nil, "OVERLAY"), "label")
  r.name:SetPoint("LEFT", T.SPACE.gap, 0)
  r.name:SetPoint("RIGHT", -40, 0)
  r.name:SetJustifyH("LEFT")
  r.name:SetWordWrap(false)
  r.count = T.Text(r:CreateFontString(nil, "OVERLAY"), "small", "text2")
  r.count:SetPoint("RIGHT", -T.SPACE.tight, 0)
  return r
end

-- The List menu across the pane's foot: a dropdown that always reads "List actions" and offers what works now
-- (AH.ActionChoices); a pick runs its action.
local function actionMenu(p)
  local d = W.Dropdown(p, AH.ActionChoices, function() end, function(v) AH.LIST_ACTIONS[v]() end, AH.PANE_W - 2 * AH.PAD - 2 * AH.INSET)
  -- The menu's own caption, whatever was picked last.
  d.Refresh = function(self) self.text:SetText(L["List actions"]) end
  d:Refresh()
  d:SetPoint("BOTTOMLEFT", p, "BOTTOMLEFT", 0, 0)
  d:SetPoint("BOTTOMRIGHT", p, "BOTTOMRIGHT", 0, 0)
  return d
end

-- The Lists pane on a column (h tall): the entries' rows (the wheel scrolls them), the List menu, and items dropped on
-- it (Modules/AuctionPins.lua).
function AH.BuildPane(column, h)
  local p = AH.Card(column, L["Lists"], -AH.PAD, h)
  p.rows, p.offset = {}, 0
  for i = 1, AH.PANE_ROWS do p.rows[i] = paneRow(p, i) end
  p.actions = actionMenu(p)
  p:EnableMouseWheel(true)
  p:SetScript("OnMouseWheel", scrollPane)
  AH.AcceptDrops(p, p.rows)
  AH.pane = p
end

-- The dropdown's actions, by value.
AH.LIST_ACTIONS = {
  -- Each action runs one list command: new, rename, copy, delete, export, import.
  [AH.NEW] = function() ns.AskText(L["New shopping list"], AH.NewList, L["Create"]) end,
  [AH.RENAME] = function() AH.AskRename() end,
  [AH.COPY] = function() AH.DuplicateList() end,
  [AH.DELETE] = function() AH.AskDelete() end,
  [AH.EXPORT] = function() AH.ExportList() end,
  [AH.IMPORT] = function() AH.AskImport() end,
}


-- The search ------------------------------------------------------------------------------------

-- The search: its pane key (no list picked), the category choice "all", how many result rows the table has (until
-- AH.Build counts them from the room), the bar's boxes (the level boxes' and the category's widths and the Search
-- button's), and the table's columns (Modules/AuctionTable.lua's form): the required level, the item level, the
-- lowest price per unit, how many are up and how that price stands against the item's usual one (an abbreviated
-- heading has its full name in `long`, for the sort's footer). A search that found only gear trades Up and Usual for
-- the slot and the gain over what you wear (AH.GEAR_COLUMNS): a usual price is kept per item, not per suffix, so it
-- would judge "of the Bear" by "of the Owl".
AH.SEARCH, AH.ALL_CATEGORIES, AH.SEARCH_ROWS = "\1search", "all", 4
AH.LEVEL_W, AH.CATEGORY_W, AH.GO_W = 36, 150, 70
AH.SEARCH_COLUMNS = { { key = "level", title = L["Lvl"], long = L["Required level"], width = 34, side = "RIGHT", role = "small", color = "text2" },
  { key = "ilvl", title = L["iLvl"], long = L["Item level"], width = 40, side = "RIGHT", role = "small", color = "text2" },
  { key = "price", title = L["Price"], width = 90, side = "RIGHT", role = "number", color = "gold" },
  { key = "qty", title = L["Up"], width = 40, side = "RIGHT", role = "small", color = "text2" },
  { key = "usual", title = L["Usual"], long = L["Against the usual price"], width = 60, side = "RIGHT", role = "small", color = "text2" }, name = L["Item"] }
AH.GEAR_COLUMNS = { AH.SEARCH_COLUMNS[1], AH.SEARCH_COLUMNS[2],
  { key = "slot", title = L["Slot"], width = 70, side = "LEFT", role = "small", color = "text2" },
  { key = "gain", title = L["Gain"], long = L["Gain over what you wear"], width = 54, side = "RIGHT", role = "small", color = "text2" },
  AH.SEARCH_COLUMNS[3], name = L["Item"] }
-- Enum.AuctionHouseFilter's UsableOnly (AuctionHouseEnumsDocumentation.lua): the bar's Usable only switch adds it.
AH.USABLE_FILTER = 2
-- The Usable only switch's width on the search's heading line (its caption and the switch).
AH.USABLE_W = 130
-- The search in hand: { query, rows, loaded (browse results read), full, asked (more is asked for), answered, sort, reverse }.
AH.search = nil
-- The category picked, as its path in the game's table ("3" a category, "3.2" its second sub-category), and whether
-- the search asks for usable items only (both for this session, as the bar's boxes are).
AH.searchCategory, AH.searchUsable = AH.ALL_CATEGORIES, false

-- Categories ---------------------------------------------------------------------------------------

-- The game's category choices: All, then each category and each of its sub-categories ("Armor: Plate"), valued by
-- their path in AuctionCategories. The table is the game's (Blizzard_AuctionData.lua), loaded with its window.
function AH.CategoryChoices()
  local out = { { AH.ALL_CATEGORIES, L["All categories"] } }
  for i, category in ipairs(_G.AuctionCategories or {}) do
    out[#out + 1] = { tostring(i), category.name }
    for j, sub in ipairs(category.subCategories or {}) do out[#out + 1] = { i .. "." .. j, category.name .. ": " .. sub.name } end
  end
  return out
end

-- The category at a path ("3", "3.2"), or nil for all (or a path the game's table no longer has).
local function categoryAt(path)
  local i, j = tostring(path):match("^(%d+)%.?(%d*)$")
  local category = i and (_G.AuctionCategories or {})[tonumber(i)]
  if category and j ~= "" then category = (category.subCategories or {})[tonumber(j)] end
  return category
end

-- A category's filters for a browse query: the item class filters it holds, and its implicit filter (a game
-- filter such as the tradeable one) among the query's filters.
local function categoryFilters(path)
  local category, filters = categoryAt(path), {}
  if category and category.implicitFilter then filters[1] = category.implicitFilter end
  if AH.searchUsable then filters[#filters + 1] = AH.USABLE_FILTER end
  return filters, category and category.filters or {}
end

-- The search ---------------------------------------------------------------------------------------

-- The browse query from the bar: its text, its level range and its category.
local function searchQuery(bar)
  local filters, classes = categoryFilters(AH.searchCategory)
  return { searchString = bar.name:GetText() or "", sorts = AH.SORTS, filters = filters, itemClassFilters = classes,
    minLevel = AH.TypedLevel(bar.minLevel), maxLevel = AH.TypedLevel(bar.maxLevel) }
end

-- Searches: the bar's query goes first in line (the search ahead of it, if one is in flight, is not cut short), and
-- the rows of the last one are forgotten. A search asked while the house is closed goes nowhere (AH.Queue).
function AH.StartSearch()
  local bar = AH.shopCard.finder
  local query = searchQuery(bar)
  AH.DropQueued("browse")
  AH.DropQueued("moreBrowse")
  AH.search = { query = query, rows = {}, loaded = 0, full = false, asked = false, answered = false }
  bar.table.offset = 0
  AH.QueueFirst({ browse = query })
  AH.PaintShop()
end

-- An item key's link as the game's links write one: the item and its suffix.
function AH.KeyLink(key)
  return "item:" .. key.itemID .. ":0:0:0:0:0:" .. (ns.PlainNumber(key.itemSuffix) or 0)
end

-- The game's required level for an item key (nil while the client has none, or says 0).
local function requiredLevel(key)
  local read = C_AuctionHouse.GetItemKeyRequiredLevel
  local level = type(read) == "function" and ns.PlainNumber(read(key))
  if level and level > 0 then return level end
end

-- A browse result as a row: its key, lowest price, how many are up and the key's item level; nil when the client hides a
-- number. Its level and stored price are read when painted or sorted (the item may not be loaded yet), and n is
-- its place in the game's own order, which a sort falls back on.
local function newRow(r, n)
  local price, qty = ns.PlainNumber(r.minPrice), ns.PlainNumber(r.totalQuantity)
  if not (price and qty) then return nil end
  return { key = r.itemKey, price = price, qty = qty, ilvl = ns.PlainNumber(r.itemKey.itemLevel) or 0, n = n }
end

-- A row's required level: read once the client has it, else 0.
local function rowLevel(row)
  row.level = row.level or requiredLevel(row.key)
  return row.level or 0
end

-- An item's usual price on this realm and faction: the middle of its daily market values over the last 7 days (Deals'
-- reference), else its lowest price on the six days before today; nil without either.
function AH.UsualPrice(itemID)
  local now = AP.Now()
  return AH.Market7(itemID, now) or AH.LowBefore(itemID, now)
end

-- How far a row's price is from its item's usual one, in whole per cent (under it is negative); nil without a usual price.
local function usualShare(row)
  local usual = AH.UsualPrice(row.key.itemID)
  if usual and usual > 0 then return math.floor((row.price - usual) * 100 / usual + 0.5) end
end

-- What a gear row's gain is for an empty slot it fills (its gain is no per cent then).
AH.FILLS = "fills"

-- A gear row's gain over what you wear by Gear upgrades' weights (UP.Compare, judged on the key's link): a whole per
-- cent, AH.FILLS for an empty slot it fills; nil when it can't be judged (Gear upgrades off, gear you can't wear, the
-- item's stats not loaded yet).
local function rowGain(row)
  local UP = ns.GetModule("Upgrades")
  if not (UP and UP.settings) then return nil end
  local pct, empty = UP.Compare(AH.KeyLink(row.key))
  if empty then return AH.FILLS end
  return pct and math.floor(pct + 0.5) or nil
end

-- A gain as a number to sort by, smallest first, so the first click puts the best on top: an empty slot filled first
-- of all, then the biggest gain, none last.
local function gainOrder(row)
  local gain = rowGain(row)
  if gain == AH.FILLS then return -math.huge end
  return gain and -gain or math.huge
end

-- A row's slot, as the game names its equip location ("Legs"), "" for none.
local function rowSlot(row)
  return AH.SlotName(select(4, C_Item.GetItemInfoInstant(row.key.itemID)))
end

-- What the rows sort by, per column: a function of the row.
AH.SEARCH_SORTS = { price = function(row) return row.price end, qty = function(row) return row.qty end, level = rowLevel,
  ilvl = function(row) return row.ilvl end, usual = function(row) return usualShare(row) or math.huge end, slot = rowSlot, gain = gainOrder }

-- Sorts the rows loaded by the search's column (equal rows keep the game's order), reversed when asked.
local function sortRows(st)
  local of = AH.SEARCH_SORTS[st.sort]
  table.sort(st.rows, function(a, b)
    local x, y = of(a), of(b)
    if x == y then return a.n < b.n end
    if st.reverse then return x > y end
    return x < y
  end)
end

-- Reads the browse results the search has not read yet as rows; the rows are sorted again when a sort is on.
local function loadRows(st, results)
  for i = st.loaded + 1, #results do
    st.rows[#st.rows + 1] = newRow(results[i], i)
  end
  st.loaded, st.full = #results, C_AuctionHouse.HasFullBrowseResults()
  if st.sort then sortRows(st) end
end

-- The search's answer: the query in flight is the search page's, so its rows are read (when it is still the search in
-- hand) and it is done. True when it was; false leaves the answer to the list searches (AH.OnBrowse).
function AH.TakeSearch(results)
  local s, st = AH.pending, AH.search
  if not (s and s.browse) then return false end
  if st and st.query == s.browse then loadRows(st, results) end
  AH.Done()
  return true
end

-- The next page of rows came in (AUCTION_HOUSE_BROWSE_RESULTS_ADDED): read when it answers the page asked for.
function AH.OnBrowseAdded()
  local s, st = AH.pending, AH.search
  if not (s and s.moreBrowse) then return end
  if st then loadRows(st, C_AuctionHouse.GetBrowseResults()) end
  AH.Done()
end

-- A search of the page's kind ended (answered, or gave up waiting): the search in hand has its answer, and may ask for
-- more again.
function AH.SearchEnded(s)
  local st = AH.search
  if not (s and st and (s.browse or s.moreBrowse)) then return end
  st.answered, st.asked = true, false
end

-- Whether the rows of the search on the page are no longer what the client pages: another browse query went out since
-- (a list's name search, an item opened in the game's list, the game's own Buy tab; AH.lastBrowse).
function AH.SearchStale()
  local st = AH.search
  return st ~= nil and st.answered and AH.lastBrowse ~= st.query
end

-- The page's rows stay but no more are asked for, and the foot says to search again (the client's paging is another search's now).
function AH.MarkSearchStale()
  AH.search.stale = true
  AH.PaintSearch()
end

-- Sends the next page request of the browse results, unless another search has replaced them (the page is marked stale
-- and the request is done with, as nothing was sent).
function AH.MoreBrowse()
  if not AH.SearchStale() then return C_AuctionHouse.RequestMoreBrowseResults() end
  AH.MarkSearchStale()
  AH.Done()
end

-- Asks for the next page of rows (through the queue, one at a time) when the table is near its last row and the
-- game has more, and the client still pages this search.
local function moreIfNear()
  local st = AH.search
  if not st or st.full or st.asked or st.stale or not AH.shopCard.finder.table:NearEnd() then return end
  if AH.SearchStale() then return AH.MarkSearchStale() end
  st.asked = true
  AH.Queue({ moreBrowse = true })
end

-- A heading clicked: the rows loaded sort by that column, the same one again turns the order round.
function AH.SortSearch(column)
  local st = AH.search
  if not (st and AH.SEARCH_SORTS[column]) then return end
  st.reverse = st.sort == column and not st.reverse
  st.sort = column
  sortRows(st)
  AH.shopCard.finder.table.offset = 0
  AH.PaintShop()
end

-- The rows ------------------------------------------------------------------------------------------

-- The part of a suffixed name after the item's own name (" of the Owl"), when the one starts with the other; nil otherwise.
local function tailOf(suffixed, base)
  if type(suffixed) ~= "string" or type(base) ~= "string" or #suffixed <= #base then return nil end
  if suffixed:sub(1, #base) == base then return suffixed:sub(#base + 1) end
end

-- An item key's name, icon, quality and the name's suffix part: the item's name as its link writes it (with its suffix,
-- when the key has one and the client has the link's name), else the key's name; "item 123" until the client has the item.
function AH.KeyLook(key)
  local info = C_AuctionHouse.GetItemKeyInfo(key)
  if not info then return ns.Format(L["item {id}"], { id = key.itemID }), AH.UNKNOWN_ICON end
  local suffixed = (ns.PlainNumber(key.itemSuffix) or 0) ~= 0 and C_Item.GetItemInfo(AH.KeyLink(key))
  return suffixed or info.itemName, info.iconFileID, info.quality, tailOf(suffixed, info.itemName)
end

-- A level as text: blank for none.
local function levelText(level)
  return level > 0 and tostring(level) or ""
end

-- How a row's price stands against its item's usual one, "-35 %" (in the good colour) or "+12 %"; blank without a usual price.
local function paintUsual(fs, row)
  local share = usualShare(row)
  T.Color(fs, share and share < 0 and "good" or "text2")
  fs:SetText(share and string.format("%+d %%", share) or "")
end

-- A gear row's gain, "+12 %" (in the good colour when it is one) or "empty slot"; blank when it can't be judged.
local function paintGain(fs, row)
  local gain = rowGain(row)
  T.Color(fs, "good")
  if gain == AH.FILLS then return fs:SetText(L["empty slot"]) end
  fs:SetText(gain and gain > 0 and string.format("%+d %%", gain) or "")
end

-- The cells only one set of columns has: Up and Usual, or the slot and the gain (AH.GEAR_COLUMNS).
local function paintMode(cells, row)
  if cells.qty then cells.qty:SetText(tostring(row.qty)) end
  if cells.usual then paintUsual(cells.usual, row) end
  if cells.slot then cells.slot:SetText(rowSlot(row)) end
  if cells.gain then paintGain(cells.gain, row) end
end

-- A result row: the item (in its quality's colour, its suffix kept when the name is cut), its levels and lowest price,
-- and the cells of the columns shown.
local function paintResult(r, row)
  local name, icon, quality, tail = AH.KeyLook(row.key)
  r.icon:SetTexture(icon)
  AH.FitName(r.name, name, tail)
  AH.PaintName(r.name, quality)
  r.cells.level:SetText(levelText(rowLevel(row)))
  r.cells.ilvl:SetText(levelText(row.ilvl))
  r.cells.price:SetText(AP.Money(row.price))
  paintMode(r.cells, row)
end

-- A result row clicked: its item's listings in the card's results view (the right button does nothing here).
local function clickResult(r, button)
  if button ~= "RightButton" and r.item then AH.OpenListings(r.item.key) end
end

-- The name of the column a sort is on: its full name where the heading is an abbreviation, else its heading.
local function sortTitle(key)
  for _, columns in ipairs({ AH.SEARCH_COLUMNS, AH.GEAR_COLUMNS }) do
    for _, column in ipairs(columns) do
      if column.key == key then return column.long or column.title end
    end
  end
end

-- The line under the table: how many rows, whether there are more to come, and, once a heading is clicked, that the
-- sort covers the rows loaded (all of them only when the game has sent every one).
local function footText()
  local st = AH.search
  if not st or #st.rows == 0 then return "" end
  if st.stale then return L["Another search replaced these results: press Search to run it again."] end
  local text = st.full and L["{count} found"] or L["{count} found so far"]
  if st.sort then text = st.full and L["Sorted by {column}: all {count} rows"] or L["Sorted by {column}: the {count} rows loaded, not the whole house"] end
  return ns.Format(text, { count = #st.rows, column = st.sort and sortTitle(st.sort) })
end

-- The status line while there are no rows: how to start, "searching..." until the house answers, then nothing found.
local function searchStatus(st)
  if not st then return L["Type a name, a level range or a category, then Search."], true end
  if #st.rows > 0 then return "" end
  return st.answered and L["Nothing found."] or L["searching..."]
end

-- Whether a row's item is gear, as the house says (nil until the client has the item).
local function rowGear(row)
  local info = C_AuctionHouse.GetItemKeyInfo(row.key)
  if info then return info.isEquipment == true end
end

-- Whether the rows loaded are all gear: one at least known to be, none known to be anything else.
local function allGear(rows)
  local any = false
  for _, row in ipairs(rows) do
    local gear = rowGear(row)
    if gear == false then return false end
    any = any or gear == true
  end
  return any
end

-- Whether a set of columns has the column key.
function AH.HasColumn(columns, key)
  for _, column in ipairs(columns) do
    if column.key == key then return true end
  end
  return false
end

-- The columns the search's rows take: the gear's when every row is gear, else the plain ones. A sort on a column the
-- other set lacks is dropped (the rows keep their order).
local function searchColumns(t, st)
  local columns = st and allGear(st.rows) and AH.GEAR_COLUMNS or AH.SEARCH_COLUMNS
  if t.columns == columns then return end
  t:SetColumns(columns)
  if st and st.sort and not AH.HasColumn(columns, st.sort) then st.sort, st.reverse = nil, false end
end

-- The search on the card: its columns, rows, status, sort mark, category and Usable only switch; the Front desk in the
-- table's place while nothing is searched.
function AH.PaintSearch()
  local f, st = AH.shopCard.finder, AH.search
  searchColumns(f.table, st)
  f.table:SetItems(st and st.rows or {})
  f.table:SetStatus(searchStatus(st))
  f.table:SetSort(st and st.sort, st and st.reverse)
  f.category:Refresh()
  f.usable:Refresh()
  AH.ShowSearchOrDesk(f, st)
end

-- What the card shows with no list picked: the search page (its table is the card's search table).
AH.Sources[AH.SEARCH] = { name = L["Search"], own = true, count = function() return "" end,
  items = function() return AH.search and AH.search.rows or {} end }

-- The bar ----------------------------------------------------------------------------------------

-- A box that searches on Enter.
local function searchOnEnter(box)
  box:SetScript("OnEnterPressed", ns.Guard("search on enter", function(self) self:ClearFocus() AH.StartSearch() end))
  return box
end

-- The level boxes, "Level [min] to [max]", right to left from the category's left edge.
local function levelBoxes(f)
  f.maxLevel = searchOnEnter(W.CentreNumber(W.Input(f, AH.LEVEL_W)))
  f.maxLevel:SetPoint("RIGHT", f.category, "LEFT", -T.SPACE.tight, 0)
  f.to = T.Text(f:CreateFontString(nil, "OVERLAY"), "label")
  f.to:SetText(L["to"])
  f.to:SetPoint("RIGHT", f.maxLevel, "LEFT", -T.SPACE.tight, 0)
  f.minLevel = searchOnEnter(W.CentreNumber(W.Input(f, AH.LEVEL_W)))
  f.minLevel:SetPoint("RIGHT", f.to, "LEFT", -T.SPACE.tight, 0)
  f.levelCaption = T.Text(f:CreateFontString(nil, "OVERLAY"), "label")
  f.levelCaption:SetText(L["Level"])
  f.levelCaption:SetPoint("RIGHT", f.minLevel, "LEFT", -T.SPACE.tight, 0)
end

-- The bar's controls on the card's top (T.CONTROL_H tall, under the heading line): the name box taking the room that
-- is left, the level range, the category and Search at the right.
local function searchBar(f)
  f.go = ns.WidenToLabel(W.Primary(f, L["Search"], function() AH.StartSearch() end, AH.GO_W))
  f.go:SetHeight(T.CONTROL_H)
  f.go:SetPoint("TOPRIGHT", f, "TOPRIGHT", 0, -AH.TOOLBAR_H)
  f.category = W.Dropdown(f, AH.CategoryChoices, function() return AH.searchCategory end, function(v) AH.searchCategory = v end, AH.CATEGORY_W)
  f.category:SetPoint("RIGHT", f.go, "LEFT", -T.SPACE.tight, 0)
  levelBoxes(f)
  f.name = searchOnEnter(W.Search(f, 100, L["Name"], function() end))
  f.name:SetPoint("TOPLEFT", f, "TOPLEFT", 0, -AH.TOOLBAR_H)
  f.name:SetPoint("RIGHT", f.levelCaption, "LEFT", -T.SPACE.gap, 0)
end

-- The heading line's controls, from the right: Pin (Modules/AuctionPins.lua) and the Usable only switch, which takes
-- effect at the next Search.
local function headingLine(f)
  AH.BuildPin(f)
  f.usable = W.Check(f, L["Usable only"], function() return AH.searchUsable end, function(v) AH.searchUsable = v end, AH.USABLE_W)
  f.usable:SetPoint("RIGHT", f.pin, "LEFT", -T.SPACE.gap, 0)
end

-- The item link a result row's tooltip shows.
local function rowLink(row)
  return AH.KeyLink(row.key)
end

-- The results' table under the bar, with a footer line; a row's hover is its item's tooltip, and an item dropped on it
-- comes to the page (Modules/AuctionPins.lua).
local function resultsTable(f)
  f.table = AH.Table(f, AH.SEARCH_COLUMNS, AH.SEARCH_ROWS, { paintRow = paintResult, onClick = clickResult, onSort = AH.SortSearch,
    onNear = moreIfNear, link = rowLink, footer = footText })
  f.table:SetPoint("TOPLEFT", f, "TOPLEFT", 0, -(AH.TOOLBAR_H + T.CONTROL_H + T.SPACE.tight))
  f.table:SetPoint("TOPRIGHT", f, "TOPRIGHT", 0, -(AH.TOOLBAR_H + T.CONTROL_H + T.SPACE.tight))
  AH.AcceptDrops(f.table, f.table.rows)
end

-- The search page on the card c (a frame over its body, hidden until the card shows the search): the heading line,
-- the bar and the results under it, or the Front desk in their place until something is searched (Modules/AuctionDesk.lua).
function AH.BuildSearch(c)
  local f = CreateFrame("Frame", nil, c.body)
  f:SetAllPoints()
  c.finder = f
  AH.HookGameBrowse(AuctionHouseFrame)
  AH.HookLinks()
  searchBar(f)
  resultsTable(f)
  headingLine(f)
  AH.BuildDesk(f)
  f:Hide()
end

-- The game's own Buy tab sending a browse query replaces the client's results (a hook on the window's method, run after
-- the game's own; nothing is written to the window): the page's rows are then another search's to page.
function AH.HookGameBrowse(w)
  if type(w) ~= "table" or type(w.SendBrowseQuery) ~= "function" then return end
  hooksecurefunc(w, "SendBrowseQuery", ns.Guard("hook SendBrowseQuery", function() AH.lastBrowse = "game" end))
end

-- The auction house events the search follows: the next page of browse rows.
function AH.ListenSearch(on)
  on("AUCTION_HOUSE_BROWSE_RESULTS_ADDED", AH.OnBrowseAdded)
end

-- The auction house closed: the search is forgotten (its rows are the old house's).
function AH.ForgetSearch()
  AH.search, AH.lastBrowse = nil, nil
end

AH.OnClose(AH.ForgetSearch)
