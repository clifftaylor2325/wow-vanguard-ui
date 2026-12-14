-- Auction helper, the table (Modules/AuctionHelper.lua holds the tabs, the
-- search queue, the scan and the slash commands): the one widget the pages'
-- lists share. The Shopping page's list, its listings view, Deals and
-- Upgrades, and the Selling page's listings and your auctions are each a
-- table: a header line with a heading per column (a click sorts by it, the
-- sorted one in the accent with an arrow for the order), a status line for
-- what to say while there are no rows, and the rows, each an icon and a
-- name on the left and a cell per column on the right (the name takes the
-- rest of the width), scrolled by the mouse wheel and, when the owner asks,
-- taken by the keyboard while the mouse is over them (Up and Down mark a
-- row, Enter opens it; every other key stays the game's). A table with more
-- rows than it shows has a scroll bar (a thumb at its right edge that a drag
-- moves), and its owner may give it a footer line (a row count, what a sort
-- covers) and an item tooltip on a row's hover.
--
-- Standing rules here: the table shows what it is given and asks nothing of
-- the house; its owner paints each row and answers its clicks, sorts and
-- scrolls, so no price or count is read here.

local ADDON, ns = ...

local T, W = ns.Theme, ns.Widgets
local AH = ns.GetModule("AuctionHelper")

-- The header line's height, the most columns a table has beside the name, and the room between two
-- columns (the theme's gutter between columns, T.SPACE.col).
AH.TABLE_HEAD, AH.TABLE_CELLS, AH.TABLE_GAP = 16, 5, T.SPACE.col
-- The room kept at the table's right edge for its scroll bar, and the height of the footer line a table with a footer has
-- under its rows. The track sits on the edge; the room is the thumb's capsule (the track less its inner gutter), so the
-- columns, a row's Buy and Filters buttons and what lines up with them keep their places, the track's faint inner rim
-- passing under a row's button.
AH.TABLE_BAR, AH.TABLE_FOOT = T.SCROLL.track - T.SCROLL.gutter, 16
-- The sort arrow's size, and the room a heading keeps beside its text: the inset at the column's side, the
-- arrow and the gap before it.
AH.TABLE_ARROW = 10
AH.TABLE_HEAD_ROOM = 2 + 2 + AH.TABLE_ARROW

-- How many rows fit in h units with the header (one at least).
function AH.TableRows(h)
  return math.max(1, math.floor((h - AH.TABLE_HEAD) / AH.ROW_H))
end

-- Columns --------------------------------------------------------------------------------------

-- Each column's width: its own, or wider when its heading needs more (a translation often runs longer than the
-- English), with the sort arrow's room beside it.
local function widthsOf(t, columns)
  local widths = {}
  for i, col in ipairs(columns) do
    t.heads[i].text:SetText(col.title)
    widths[i] = math.max(col.width, math.ceil(t.heads[i].text:GetStringWidth()) + AH.TABLE_HEAD_ROOM)
  end
  return widths
end

-- Where the columns sit: each one's right edge from the table's right (the last AH.TABLE_BAR in, for the scroll
-- bar, each before it further in, AH.TABLE_GAP apart), and where the name column ends.
local function place(widths)
  local xs, x = {}, AH.TABLE_BAR
  for i = #widths, 1, -1 do xs[i], x = x, x + widths[i] + AH.TABLE_GAP end
  return xs, x
end

-- Heading i at its column: the column's width, its title kept to the column's side.
local function placeHead(t, i, col, x)
  local h = t.heads[i]
  h.key, h.side = col.key, col.side
  h:ClearAllPoints()
  h:SetPoint("TOPRIGHT", t, "TOPRIGHT", -x, 0)
  h:SetWidth(t.widths[i])
  h.text:ClearAllPoints()
  h.text:SetPoint(col.side, col.side == "RIGHT" and -2 or 2, 0)
  h:Show()
end

-- A row's cell i at its column: in the column's text role and color, kept to its side. A column marked `fit` (a text
-- the game supplies, which can run long: a merchant and where) keeps its text to its width on one line, cut short.
local function placeCell(t, r, i, col)
  local fs, x = T.Text(r.cells[i], col.role or "small", col.color or "text"), t.xs[i]
  fs:ClearAllPoints()
  fs:SetWidth(col.fit and t.widths[i] - T.SPACE.tight or 0)
  fs:SetWordWrap(col.fit ~= true)
  if col.side == "RIGHT" then fs:SetPoint("RIGHT", r, "RIGHT", -(x + 2), 0) else fs:SetPoint("LEFT", r, "RIGHT", 2 - x - t.widths[i], 0) end
  r.cells[col.key] = fs
  fs:Show()
end

-- A row's cells for the table's columns (by key too; the cells past them hidden, old keys dropped),
-- and its name up to the first column.
local function placeCells(t, r)
  for k in pairs(r.cells) do if type(k) == "string" then r.cells[k] = nil end end
  for i = 1, AH.TABLE_CELLS do
    local col = t.columns[i]
    if col then placeCell(t, r, i, col) else r.cells[i]:Hide() r.cells[i]:SetText("") end
  end
  r.name:SetPoint("RIGHT", r, "RIGHT", -(t.nameEnd + T.SPACE.tight), 0)
end

-- The sort arrow beside a heading: up for low first, down for high first.
local function paintArrow(t, h, reverse)
  local right = h.side == "RIGHT"
  t.arrow:ClearAllPoints()
  t.arrow:SetPoint(right and "RIGHT" or "LEFT", h.text, right and "LEFT" or "RIGHT", right and -2 or 2, 0)
  t.arrow:SetTexture(T.Icon(reverse and "Down" or "Up"))
  t.arrow:Show()
end

-- The sorted column, by key (none for a table that doesn't sort): its heading in the accent with
-- the arrow, the others plain.
local function setSort(t, key, reverse)
  t.sort, t.reverse = key, reverse
  t.arrow:Hide()
  for i = 1, AH.TABLE_CELLS do
    local h = t.heads[i]
    local on = key ~= nil and h.key == key
    T.Color(h.text, on and "accentText" or "text2")
    if on then paintArrow(t, h, reverse) end
  end
end

-- The table's columns, at most AH.TABLE_CELLS, as { key, title, width, side (the text's, RIGHT or
-- LEFT), role, color } (and name, the name column's heading, when its rows name an item): the
-- headings and every row's cells laid out again, nothing sorted.
local function setColumns(t, columns)
  t.columns, t.widths = columns, widthsOf(t, columns)
  t.xs, t.nameEnd = place(t.widths)
  t.nameHead:SetText(columns.name or "")
  for i = 1, AH.TABLE_CELLS do
    if columns[i] then placeHead(t, i, columns[i], t.xs[i]) else t.heads[i]:Hide() t.heads[i].key = nil end
  end
  for _, r in ipairs(t.rows) do placeCells(t, r) end
  setSort(t, nil)
  return t
end

-- A heading under the mouse in the body text, when its table sorts and it is not the sorted column.
local function lightHead(t, h)
  if t.onSort and h.key and h.key ~= t.sort then T.Color(h.text, "text") end
end

-- A heading the mouse left, back in its rest colour.
local function restHead(t, h)
  if h.key ~= t.sort then T.Color(h.text, "text2") end
end

-- Heading i: a button on the header line, sorting by its column on a click (the owner's onSort).
local function head(t)
  local h = CreateFrame("Button", nil, t)
  h:SetHeight(AH.TABLE_HEAD)
  h.text = T.Text(h:CreateFontString(nil, "OVERLAY"), "small", "text2")
  h:SetScript("OnClick", ns.Guard("click sort header", function(self) if t.onSort and self.key then t.onSort(self.key) end end))
  h:SetScript("OnEnter", ns.Guard("sort header hover", function(self) lightHead(t, self) end))
  h:SetScript("OnLeave", ns.Guard("sort header rest", function(self) restHead(t, self) end))
  return h
end

-- Rows -----------------------------------------------------------------------------------------

-- The table has the keyboard while the mouse is over it, out of combat; lets it go otherwise.
local function focusKeys(t, on)
  t:EnableKeyboard(on and not ns.InCombat())
end

-- A row's item tooltip, when the owner gives a link for the row's item (opts.link): the game's own item tooltip,
-- which Vanguard's tooltip lines (prices) are added to.
local function showItem(t, r)
  local link = t.link and r.item and t.link(r.item)
  if not link then return end
  GameTooltip:SetOwner(r, "ANCHOR_RIGHT")
  GameTooltip:SetHyperlink(link)
  GameTooltip:Show()
end

-- The mouse over a row: the keyboard (when the table takes it), the item tooltip, then the owner's onEnter.
local function enterRow(r)
  local t = r:GetParent()
  if t.keys then focusKeys(t, true) end
  showItem(t, r)
  if t.onEnter then t.onEnter(r) end
end

-- The mouse off a row: the keyboard stays while it is still over the table; the item tooltip goes; then the owner's onLeave.
local function leaveRow(r)
  local t = r:GetParent()
  if t.keys then focusKeys(t, t:IsMouseOver()) end
  if t.link then GameTooltip:Hide() end
  if t.onLeave then t.onLeave(r) end
end

-- A row's flag: a small square before the icon, in the table's flag color (hidden until painted).
local function flagMark(r, color)
  r.flag = W.Flat(r, "ARTWORK", color)
  r.flag:SetSize(6, 6)
  r.flag:SetPoint("LEFT", 0, 0)
  r.flag:Hide()
  r.icon:SetPoint("LEFT", 10, 0)
end

-- A row's name after its icon, kept to the left on one line (its right edge set with the columns).
local function rowName(r)
  r.name = T.Text(r:CreateFontString(nil, "OVERLAY"), "label")
  r.name:SetPoint("LEFT", r.icon, "RIGHT", T.SPACE.tight, 0)
  r.name:SetJustifyH("LEFT")
  r.name:SetWordWrap(false)
end

-- A row's icon (16 px) and name, and its cells (each with a font from the start, so one past the
-- columns can be cleared; placed and styled when the columns are set).
local function rowParts(t, r)
  r.icon = T.Crop(r:CreateTexture(nil, "ARTWORK"))
  r.icon:SetSize(16, 16)
  r.icon:SetPoint("LEFT", 2, 0)
  rowName(r)
  r.cells = {}
  for i = 1, AH.TABLE_CELLS do r.cells[i] = T.Text(r:CreateFontString(nil, "OVERLAY"), "small") end
  if t.flag then flagMark(r, t.flag) end
end

-- Row i, AH.ROW_H tall under the header: a click goes to the owner's onClick with the row (its
-- item and index on it), the mouse over it to its onEnter and onLeave. The hover wash comes from
-- W.Row's hooks, so these are hooked, never set, to keep it.
local function row(t, i)
  local r = AH.Row(t, i, -AH.TABLE_HEAD, function(self, button) if t.onClick then t.onClick(self, button) end end)
  rowParts(t, r)
  r:HookScript("OnEnter", enterRow)
  r:HookScript("OnLeave", leaveRow)
  return r
end

-- Names ----------------------------------------------------------------------------------------

-- An item name's colour on a row: its quality's, from Uncommon up (the game's own colours, C_Item.GetItemQualityColor),
-- else the theme's text colour.
function AH.PaintName(fs, quality)
  local q, get = ns.PlainNumber(quality), C_Item.GetItemQualityColor
  if not (q and q >= 2 and type(get) == "function") then return T.Color(fs, "text") end
  local r, g, b = get(q)
  fs:SetTextColor(r, g, b)
end

-- A UTF-8 character: one lead byte and its continuation bytes.
local UTF8_CHAR = "[%z\1-\127\194-\244][\128-\191]*"

-- Ends a name's part before its tail in "…" after as many whole characters as the room holds at the string's size, the
-- tail (a random suffix, "of the Owl", the part that tells the rows apart) kept whole after it.
local function clipName(fs, name, room, tail)
  local front = name:sub(1, #name - #tail)
  local count = select(2, front:gsub(UTF8_CHAR, ""))
  while count > 1 and fs:GetUnboundedStringWidth() > room do
    count = count - 1
    fs:SetText(front:match("^" .. UTF8_CHAR:rep(count)) .. "…" .. tail)
  end
end

-- Shrinks a text to its width at most down to T.FIT_FLOOR; returns that width, or nil when it has none.
function AH.ShrinkToRoom(fs)
  local room, full = ns.PlainNumber(fs:GetWidth()), T.FullWidth(fs)
  if not room or room <= 0 then return end
  fs:SetTextScale(full > room and math.max(T.FIT_FLOOR, room / full) or 1)
  return room
end

-- Sets a row's item name and fits it to its room (T.Refit's rule: shrink first), then ends the part before tail (a name's
-- random suffix, when the caller knows it; none otherwise) in "…" when even the smallest size is too long: the game's
-- name is not ours to wrap, and a cut suffix would leave rows of one item that read the same.
function AH.FitName(fs, name, tail)
  fs:SetText(name)
  local room = AH.ShrinkToRoom(fs)
  if room then clipName(fs, name, room, tail or "") end
end

-- Painting -------------------------------------------------------------------------------------

-- The scroll bar: a thumb as tall as the rows' share of the items, down the track as far as the table is scrolled;
-- it, its track and its grip show only while there are more items than rows.
local function paintBar(t)
  local total, n = #t.items, #t.rows
  t.thumb:SetShown(total > n)
  t.track:SetShown(total > n)
  t.grip:SetShown(total > n)
  if total <= n then return end
  local track = n * AH.ROW_H
  local size = math.max(AH.ROW_H, track * n / total)
  t.thumb:SetHeight(size)
  t.thumb:ClearAllPoints()
  t.thumb:SetPoint("TOPRIGHT", t, "TOPRIGHT", 0, -(AH.TABLE_HEAD + t.offset / (total - n) * (track - size)))
end

-- The footer line, when the table has one (opts.footer gives its text from the table).
local function paintFoot(t)
  if t.footer then t.foot:SetText(t.footer(t) or "") end
end

-- The rows from the scroll offset: each one's item (the owner's paintRow fills it), the keyboard's
-- mark (the row's selected look) on the marked one when the table takes the keyboard, and on the one the owner's lit(item)
-- picks; the rows past
-- the last item hidden; then the scroll bar and the footer.
local function paint(t)
  for i, r in ipairs(t.rows) do
    local index = t.offset + i
    local item = t.items[index]
    r.item, r.index = item, index
    r:SetShown(item ~= nil)
    if item then t.paintRow(r, item, index) end
    r:SetSelected(item ~= nil and (t.keys == true and index == t.mark or t.lit ~= nil and t.lit(item) == true))
  end
  paintBar(t)
  paintFoot(t)
end

-- The items shown, from the scroll offset (the one given, else the table's, kept within them), painted.
local function setItems(t, items, offset)
  t.items = items
  t.offset = math.max(0, math.min(offset or t.offset, #items - #t.rows))
  paint(t)
end

-- Whether the rows are near the end of the items (within two), for an owner that pages.
local function nearEnd(t)
  return t.offset + #t.rows >= #t.items - 2
end

-- The wheel scrolls the rows; the owner's onNear may then ask for more.
local function scroll(t, delta)
  setItems(t, t.items, t.offset - delta)
  if t.onNear then t.onNear() end
end

-- The scroll bar's drag ----------------------------------------------------------------------------

-- The cursor's height in the table's units.
local function cursorY(t)
  local _, y = GetCursorPosition()
  return y / t:GetEffectiveScale()
end

-- While the thumb is dragged: the table scrolls as far as the cursor moved, scaled from the thumb's travel to the
-- items' (the owner's onNear may then ask for more).
local function onDrag(t)
  local drag, n = t.drag, #t.rows
  local travel = n * AH.ROW_H - t.thumb:GetHeight()
  if not drag or travel <= 0 then return end
  setItems(t, t.items, drag.offset + math.floor((drag.y - cursorY(t)) / travel * (#t.items - n) + 0.5))
  if t.onNear then t.onNear() end
end

-- A drag with the left button: from where the cursor and the rows are now, the thumb lit.
local function startDrag(t, button)
  if button ~= "LeftButton" then return end
  t.drag = { y = cursorY(t), offset = t.offset }
  t.thumb:SetAlpha(T.SCROLL.lit)
  t.grip:SetScript("OnUpdate", function() onDrag(t) end)
end

-- The drag ends (the button let go, or the grip hidden under it).
local function stopDrag(t)
  t.drag = nil
  t.thumb:SetAlpha(T.SCROLL.rest)
  t.grip:SetScript("OnUpdate", nil)
end

-- The grip's mouse: a press starts a drag, letting go or the grip hiding ends it.
local function wireGrip(t)
  t.grip:EnableMouse(true)
  t.grip:SetScript("OnMouseDown", ns.Guard("press table scroll bar", function(_, button) startDrag(t, button) end))
  t.grip:SetScript("OnMouseUp", ns.Guard("release table scroll bar", function() stopDrag(t) end))
  t.grip:SetScript("OnHide", ns.Guard("hide table scroll bar", function() stopDrag(t) end))
end

-- The scroll bar (T.SCROLL): the track down the rows at the table's right edge, the thumb in it and, over the rows'
-- right edge, the grip that a drag on it moves the table by.
local function scrollBar(t, n)
  t.grip = CreateFrame("Frame", nil, t)
  t.grip:SetPoint("TOPRIGHT", t, "TOPRIGHT", 0, -AH.TABLE_HEAD)
  t.grip:SetSize(AH.TABLE_BAR, n * AH.ROW_H)
  wireGrip(t)
  t.track = T.ScrollTrack(t)
  t.track:SetPoint("TOPRIGHT", t.grip, "TOPRIGHT")
  t.track:SetPoint("BOTTOMRIGHT", t.grip, "BOTTOMRIGHT")
  t.thumb = T.ScrollThumb(t)
end

-- The status line, shown while there is something to say (over the rows' place): a status ("searching...",
-- "none up") in small text2, or with `empty` an empty-state line (what the table is for, how to fill it)
-- in label muted. The text role changes only when the kind does.
local function setStatus(t, text, empty)
  empty = empty == true
  if t.statusEmpty ~= empty then
    t.statusEmpty = empty
    T.Text(t.status, empty and "label" or "small", empty and "muted" or "text2")
  end
  t.status:SetText(text or "")
end

-- Keys -----------------------------------------------------------------------------------------

-- Marks row i (kept within the items, scrolled into view) for the keyboard; the owner's onNear may ask for more.
local function markRow(t, i)
  t.mark = math.max(1, math.min(#t.items, i))
  local offset = t.offset
  if t.mark <= offset then offset = t.mark - 1 end
  if t.mark > offset + #t.rows then offset = t.mark - #t.rows end
  setItems(t, t.items, offset)
  if t.onNear then t.onNear() end
end

-- What a key does: Up and Down move the mark, Enter opens the marked row (the owner's onOpen);
-- true when the key was used.
local function useKey(t, key)
  if key == "UP" or key == "DOWN" then markRow(t, t.mark + (key == "UP" and -1 or 1)) return true end
  if key == "ENTER" and t.items[t.mark] then t.onOpen(t.mark) return true end
  return false
end

-- A key while the table has the keyboard: the ones it uses stop here, every other one goes on to
-- the game; none is used while a box has the typing (the options window's way).
local function onKey(t, key)
  local typing = type(GetCurrentKeyBoardFocus) == "function" and GetCurrentKeyBoardFocus() ~= nil
  local used = not typing and t:IsShown() and useKey(t, key)
  if not ns.InCombat() and ns.Client.Has("keyPropagate") then t:SetPropagateKeyboardInput(not used) end
end

-- A fight starts: the table lets the keyboard go (it keeps no hold into a fight; only EnableKeyboard, as
-- SetPropagateKeyboardInput is restricted in a fight, and with the keyboard off its last setting is inert),
-- and after the fight takes it back if the mouse is still over it.
local function releaseInCombat(t)
  ns.On("PLAYER_REGEN_DISABLED", function()
    t:EnableKeyboard(false)
    ns.AfterCombat(function() focusKeys(t, t:IsShown() and t:IsMouseOver()) end, t)
  end)
end

-- The keys: the table has the keyboard while the mouse is over it, never once hidden.
local function keyInput(t)
  releaseInCombat(t)
  t:SetScript("OnKeyDown", onKey)
  t:SetScript("OnEnter", function(self) focusKeys(self, true) end)
  t:SetScript("OnLeave", function(self) focusKeys(self, self:IsMouseOver()) end)
  t:SetScript("OnHide", function(self) self:EnableKeyboard(false) end)
end

-- The table ------------------------------------------------------------------------------------

-- The table's methods.
local METHODS = { SetColumns = setColumns, SetItems = setItems, Paint = paint, SetSort = setSort,
  SetStatus = setStatus, MarkRow = markRow, NearEnd = nearEnd }

-- The status line under the header, edge to edge so a long line wraps: small text2 (a status) until
-- setStatus gives it an empty-state line.
local function statusLine(t)
  t.status, t.statusEmpty = T.Text(t:CreateFontString(nil, "OVERLAY"), "small", "text2"), false
  t.status:SetPoint("TOPLEFT", T.SPACE.tight, -AH.TABLE_HEAD - T.SPACE.tight)
  t.status:SetPoint("TOPRIGHT", -T.SPACE.tight, -AH.TABLE_HEAD - T.SPACE.tight)
  t.status:SetJustifyH("LEFT")
end

-- The footer line under n rows, on one line in small text2, cut to the table's width (a long translation shrinks,
-- then ends in "..."). Placed after T.FitText, which centres a string on its box's middle: placed before, the line
-- sat across the middle rows (Cliff's Ledger, 0.9.16).
local function footLine(t, n)
  local y = -(AH.TABLE_HEAD + n * AH.ROW_H + 2)
  t.foot = T.Text(t:CreateFontString(nil, "OVERLAY"), "small", "text2")
  T.FitText(ns.SingleLine(t.foot), t, T.SPACE.tight)
  t.foot:ClearAllPoints()
  t.foot:SetPoint("TOPLEFT", T.SPACE.tight, y)
  t.foot:SetPoint("TOPRIGHT", -(AH.TABLE_BAR + T.SPACE.tight), y)
  t.foot:SetJustifyH("LEFT")
end

-- The table's parts: the headings, the sort arrow, the status line and n rows.
local function parts(t, n)
  t.heads, t.rows, t.items, t.offset, t.mark = {}, {}, {}, 0, 1
  for i = 1, AH.TABLE_CELLS do t.heads[i] = head(t) end
  t.nameHead = T.Text(t:CreateFontString(nil, "OVERLAY"), "small", "text2")
  t.nameHead:SetPoint("TOPLEFT", T.SPACE.tight, -2)
  t.arrow = W.IconTexture(t, "Down", AH.TABLE_ARROW, "accent")
  statusLine(t)
  for i = 1, n do t.rows[i] = row(t, i) end
  scrollBar(t, n)
  if t.footer then footLine(t, n) end
end

-- A table of n rows for the columns (setColumns), on a parent; opts: paintRow(r, item, i) fills a
-- row, onClick(r, button) takes a click, onEnter(r) and onLeave(r) the mouse, onSort(key) a heading
-- click, onNear a scroll near the end, keys (true) the keyboard with onOpen(i) for Enter, flag a
-- color for a square before each icon, lit(item) true for a row to show as selected, link(item) an item link for the item tooltip on a row's hover, footer(t)
-- the text of a line under the rows. It sets its height; its owner anchors it.
function AH.Table(parent, columns, n, opts)
  local t = CreateFrame("Frame", nil, parent)
  for k, v in pairs(opts) do t[k] = v end
  for k, v in pairs(METHODS) do t[k] = v end
  t:SetHeight(AH.TABLE_HEAD + n * AH.ROW_H + (t.footer and AH.TABLE_FOOT or 0))
  t:EnableMouse(true)
  t:EnableMouseWheel(true)
  t:SetScript("OnMouseWheel", scroll)
  parts(t, n)
  if t.keys then keyInput(t) end
  return setColumns(t, columns)
end
