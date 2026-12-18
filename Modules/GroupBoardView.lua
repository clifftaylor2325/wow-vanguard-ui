-- The group board's window (Modules/GroupBoard.lua reads the posts): a title
-- with the count, a filter button (all posts, looking for more, looking for a
-- group, needs my role: posts that need your role first, the rest dimmed) and
-- the "only for my level" switch, then a row per post, newest first (the list scrolls past twelve rows), from chat and
-- from the game's own group list (Modules/GroupBoardList.lua):
-- the kind, the dungeon and its level range (in its difficulty color), the roles
-- named, who posted and how long ago. Hover a row for the whole line; click it
-- to open a whisper with a message filled in. Under the rows, Search the list and List my group
-- (Modules/GroupBoardForm.lua). A thin bar over the rows moves while a search of the game's group list runs. The board
-- is dragged by any spot its rows and buttons leave free, and opens where it was dropped. /vg lfg opens and closes it.

local ADDON, ns = ...

local L = ns.L

local T, W = ns.Theme, ns.Widgets
local QP = ns.QuestParts
local GB = ns.GetModule("GroupBoard")
-- The board is WoW Forever only (Modules/GroupBoard.lua): without its module there is no window to make.
if not GB then return end

-- The board's inset from its edges (T.SPACE.pad, a floating window's), how far across a row its cells run (the
-- kind's left edge to the age's right edge) and how far in the first cell sits, which the note lines up with.
local PAD, SPAN, INDENT = T.SPACE.pad, 536, 2
-- Where the filter row starts, down from the top (a column under the title's line), where the rows start (a gap
-- under its buttons), and the room under the rows for the note's two lines of small text and the hint's two
-- (a translation of the hint wraps onto a second line).
local FILTER_TOP = T.CONTROL.inset + T.SPACE.col
local BODY_TOP = FILTER_TOP + T.BUTTON_H + T.SPACE.gap
local NOTE_H, HINT_H = 24, 24
-- The row of the board's two buttons over the hint (Search the list, List my group), and its gap.
local ACTIONS_H = T.BUTTON_H + T.SPACE.gap

-- The board's width and height (the rows are T.ROW.height tall), the rows shown at most and the seconds between age updates.
-- The width leaves the list's scroll thumb its column (T.SPACE.col out of the view), so it ends on the right pad line.
GB.W, GB.ROW_H, GB.ROWS, GB.AGE_EVERY = SPAN + 2 * PAD + T.SPACE.col, T.ROW.height, 12, 10
-- Seconds between looks while the mouse is on a row: the board holds still, then redraws once it leaves.
GB.HOLD = 0.5
GB.H = BODY_TOP + GB.ROWS * GB.ROW_H + T.SPACE.tight + NOTE_H + T.SPACE.gap + ACTIONS_H + HINT_H + PAD
-- The width of each of the two buttons over the hint.
GB.ACTION_W = (SPAN - T.SPACE.gap) / 2
-- The filter button's choices in order, and its caption for each.
GB.FILTERS = {
  all = { "LFM", L["All posts"] }, LFM = { "LFG", L["Looking for more"] }, LFG = { "role", L["Looking for a group"] },
  role = { "all", L["Needs my role"] },
}
-- Where each cell of a row starts and how wide it is (units, across SPAN): the sender cell holds a name with a surname
-- ("Gimli Aleguard"), the dungeon cell the longest dungeon name with its range, and the roles keep their words.
GB.CELLS = { kind = { 2, 34 }, dungeon = { 40, 176 }, roles = { 220, 106 }, sender = { 330, 150 }, age = { 484, 52 } }
-- The row's cells drawn in the text colour (the kind and the dungeon have colours of their own).
GB.PLAIN_CELLS = { "roles", "sender", "age" }
-- How wide the bar along a fitting post's left edge is (units).
GB.FIT_BAR = 2
-- The loading bar in the gap over the rows: how tall it is (units), how much of the track its moving piece covers and
-- how long the piece takes to cross (seconds).
GB.LOADING = { h = 2, piece = 0.3, cross = 1.2 }

-- Building -------------------------------------------------------------------------------------

-- One cell of a row: a font string from `x` across, `w` wide, cut to one line.
local function cell(row, x, w, role)
  local fs = T.Text(row:CreateFontString(nil, "OVERLAY"), role or "label", "text")
  fs:SetPoint("LEFT", row, "LEFT", x, 0)
  fs:SetWidth(w)
  fs:SetJustifyH("LEFT")
  fs:SetWordWrap(false)
  return fs
end

-- A cell whose text shrinks to fit its width (T.FitText over a box of that width): a long name at the largest Text size,
-- or a translation. Returns the font string and its box.
local function fitCell(row, cells, role)
  local box = CreateFrame("Frame", nil, row)
  box:SetSize(cells[2], GB.ROW_H)
  box:SetPoint("LEFT", row, "LEFT", cells[1], 0)
  local fs = T.Text(row:CreateFontString(nil, "OVERLAY"), role or "label", "text")
  return T.FitText(fs, box, 0), box
end

-- The dungeon's level range, at the right end of the dungeon's cell, which its name (shrunk to fit) leaves whole.
local function rangeCell(row)
  local fs = T.Text(row:CreateFontString(nil, "OVERLAY"), "label", "text")
  fs:SetPoint("RIGHT", row, "LEFT", GB.CELLS.dungeon[1] + GB.CELLS.dungeon[2], 0)
  fs:SetJustifyH("RIGHT")
  return fs
end

-- Hides the game's tooltip when the mouse leaves a row.
function GB.HideTip()
  if GameTooltip then GameTooltip:Hide() end
end

-- Hooks a row's hover tooltip through the scope's gates (one pair per row, installed once a session; the board's
-- window is hidden while the module is off, so they are idle then too).
local function hookTip(b)
  GB.scope:Gate("row enter " .. tostring(b), GB.RowTooltip, function(gate) b:HookScript("OnEnter", gate) end)
  GB.scope:Gate("row leave " .. tostring(b), GB.HideTip, function(gate) b:HookScript("OnLeave", gate) end)
end

-- The accent bar along a row's left edge that marks a post that fits you (Modules/GroupFit.lua).
local function fitBar(b)
  local bar = W.Flat(b, "ARTWORK", "accent")
  bar:SetPoint("TOPLEFT")
  bar:SetPoint("BOTTOMLEFT")
  bar:SetWidth(GB.FIT_BAR)
  return bar
end

-- A post's row (W.Row: a faint wash under the mouse): kind, dungeon, roles, sender, age, and the bar along its left
-- edge that marks a post that fits you (Modules/GroupFit.lua).
local function makeRow(parent)
  local b = W.Row(parent, GB.ROW_H, { width = SPAN })
  local c = GB.CELLS
  b.kind, b.range = cell(b, c.kind[1], c.kind[2], "small"), rangeCell(b)
  b.dungeon, b.dungeonBox = fitCell(b, c.dungeon)
  b.roles, b.sender, b.age = fitCell(b, c.roles, "small"), fitCell(b, c.sender), fitCell(b, c.age, "small")
  b.fit = fitBar(b)
  b:SetScript("OnClick", ns.Guard("click group board row", function(self) GB.Whisper(self.entry) end))
  hookTip(b)
  return b
end

-- The title, the count and the close button along the top (ns.WindowTitle: a window's title; Escape closes the board).
local function addTop(f)
  f.count = ns.WindowTitle(f, L["Group board"], { count = "", onClose = function() f:Hide() end, escape = true }).count
end

-- The filter button and the "only for my level" switch under the title.
local function addFilters(f)
  f.filter = W.Button(f, GB.FILTERS.all[2], function() GB.CycleFilter() end, 150)
  f.filter:SetPoint("TOPLEFT", f, "TOPLEFT", PAD, -FILTER_TOP)
  f.mine = W.ShrinkCaption(W.Check(f, L["Only dungeons for my level"], function() return GB.settings.mine end,
    function(v) GB.settings.mine = v GB.Refresh() end, SPAN - 150 - T.SPACE.gap))
  f.mine:SetPoint("LEFT", f.filter, "RIGHT", T.SPACE.gap, 0)
end

-- Where the loading bar's piece is, t seconds into a crossing: its left edge and width on the track, cut to the track
-- at either end (it slides in at the left edge and out past the right).
function GB.PieceSpan(t)
  local w = SPAN * GB.LOADING.piece
  local x = (SPAN + w) * t / GB.LOADING.cross - w
  local left, right = math.max(0, x), math.min(SPAN, x + w)
  return left, math.max(0, right - left)
end

-- Moves the loading bar's piece across the track and round again; with Reduce motion or in a fight it holds still,
-- filling the track (docs/THEME.md, Motion and sound).
function GB.LoadingTick(bar, dt)
  local still = T.Settings().reduceMotion or ns.Fighting()
  bar.t = still and 0 or ((bar.t or 0) + dt) % GB.LOADING.cross
  local left, w = GB.PieceSpan(bar.t)
  if still then left, w = 0, SPAN end
  bar.piece:SetShown(w > 0)
  bar.piece:SetWidth(math.max(w, 1))
  bar.piece:SetPoint("LEFT", bar, "LEFT", left, 0)
end

-- The loading bar, hidden until a search runs: a track (inset) across the rows' width in the gap over them, and a piece
-- of the accent that crosses it.
local function addLoading(f)
  local bar = CreateFrame("Frame", nil, f)
  bar:SetSize(SPAN, GB.LOADING.h)
  bar:SetPoint("BOTTOMLEFT", f.body, "TOPLEFT", 0, (T.SPACE.gap - GB.LOADING.h) / 2)
  W.Flat(bar, "BACKGROUND", "inset"):SetAllPoints()
  bar.piece = W.Flat(bar, "ARTWORK", "accent")
  bar.piece:SetHeight(GB.LOADING.h)
  bar:SetScript("OnUpdate", GB.LoadingTick)
  bar:Hide()
  f.loading = bar
end

-- The rows' area, a scroll view GB.ROWS rows tall (the wheel and its thumb reach the rest), and the line under it
-- (a status: small text2).
local function addBody(f)
  f.body = ns.ScrollView(f, { width = SPAN })
  f.body:SetPoint("TOPLEFT", f, "TOPLEFT", PAD, -BODY_TOP)
  f.body:SetSize(SPAN, GB.ROWS * GB.ROW_H)
  f.rows = QP.Pool(f.body.child, makeRow)
  f.note = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "text2")
  f.note:SetPoint("TOPLEFT", f.body, "BOTTOMLEFT", INDENT, -T.SPACE.tight)
  f.note:SetWidth(SPAN - INDENT)
  addLoading(f)
end

-- Shows the loading bar while a search of the game's group list runs (GB.searching), and the line under the rows.
function GB.ShowSearching()
  local f = GB.frame
  if not f then return end
  f.loading:SetShown(GB.searching == true)
  GB.Refresh()
end

-- The board was dropped (or hid while held): it stops moving, and the spot it is on is saved as its mover's, held to the
-- nearest edge of the screen as unlock mode keeps a spot (ns.Layout.Anchor), so it opens there again.
function GB.Dropped(f)
  if not f.vgHeld then return end
  f.vgHeld = nil
  f:StopMovingOrSizing()
  local rect, screen = ns.Layout.FrameRect(f), ns.Layout.FrameRect(UIParent)
  if not (rect and screen) then return end
  local point, x, y = ns.Layout.Anchor(rect, screen)
  ns.SetMoverPoint("groupboard", point, point, x, y)
end

-- Lets the board be dragged by any spot its rows and buttons leave free (the title's line, the edges, between the
-- buttons); it is kept on the screen. Closed while held (Escape), it is dropped where it is.
local function makeDraggable(f)
  f:EnableMouse(true)
  f:SetMovable(true)
  f:SetClampedToScreen(true)
  f:RegisterForDrag("LeftButton")
  f:SetScript("OnDragStart", ns.Guard("drag group board", function() f.vgHeld = true f:StartMoving() end))
  f:SetScript("OnDragStop", ns.Guard("drop group board", function() GB.Dropped(f) end))
  f:HookScript("OnHide", ns.Guard("hide group board", function() GB.Dropped(f) end))
end

-- The hint along the bottom: a note (small muted), wrapped inside the board's width.
local function addHint(f)
  f.hint = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "muted")
  f.hint:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", PAD, PAD)
  f.hint:SetWidth(SPAN)
  f.hint:SetJustifyH("LEFT")
  f.hint:SetText(L["Click a post to open a whisper with a message filled in. Nothing is sent until you press Enter."])
end

-- The two buttons over the hint: Search the list (the game's group list, Modules/GroupBoardList.lua) and List my group
-- (Modules/GroupBoardForm.lua).
local function addActions(f)
  f.search = W.Button(f, L["Search the list"], function() GB.SearchList() end, GB.ACTION_W)
  f.search:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", PAD, PAD + HINT_H + T.SPACE.gap)
  f.listMine = W.Button(f, L["List my group"], function() GB.OpenForm() end, GB.ACTION_W)
  f.listMine:SetPoint("LEFT", f.search, "RIGHT", T.SPACE.gap, 0)
end

-- The foot of the board: the two buttons, and the hint under them.
local function addFoot(f)
  addActions(f)
  addHint(f)
end

-- Whether the mouse is on one of the posts: the board holds still then, so the tooltip and the click
-- always belong to the post the player read.
function GB.Reading(f)
  for i = 1, f.rows.used do
    if f.rows[i]:IsMouseOver() then return true end
  end
  return false
end

-- Every few seconds while the board shows: the ages move on and old posts go. While the mouse is on a post
-- nothing moves; the next look comes soon, so the board catches up within GB.HOLD of the mouse leaving.
local function ageTick(f, dt)
  f.vgWait = (f.vgWait or 0) - dt
  if f.vgWait > 0 then return end
  local reading = GB.Reading(f)
  f.vgWait = reading and GB.HOLD or GB.AGE_EVERY
  if not reading then GB.Refresh() end
end

-- Builds the board (hidden), dragged and moved in unlock mode, closed by Escape; opaque (T.ALPHA.opaque), so a card
-- under it (Where next, whose Board button opens it) never shows through, and in front of the quest log when it opens
-- or is clicked (ns.KeepInFront), so neither shows through the other.
function GB.Build()
  local f = T.Panel(CreateFrame("Frame", "Vanguard_GroupBoard", UIParent), { alpha = T.ALPHA.opaque, shadow = true })
  f:SetSize(GB.W, GB.H) f:SetFrameStrata("HIGH")
  GB.Adopt(f)
  makeDraggable(f)
  addTop(f)
  addFilters(f)
  addBody(f)
  addFoot(f)
  GB.frame = f
  GB.Finish(f)
end

-- The age tick while it shows; kept in front of the quest log; the board starts hidden.
function GB.Finish(f)
  f:SetScript("OnUpdate", ageTick)
  ns.KeepInFront(f)
  f:Hide()
end

-- Rows -----------------------------------------------------------------------------------------

-- "now" under a minute, else "4m".
function GB.Age(e, now)
  local minutes = math.floor((now - e.time) / 60)
  return minutes < 1 and L["now"] or ns.Format(L["{minutes}m"], { minutes = minutes })
end

-- A post's dungeon as its name and its level range: "Shadowfang Keep" and "22-30", or "Any dungeon" and "" for a post
-- that names none.
local function dungeonParts(e)
  if not e.dungeon then return L["Any dungeon"], "" end
  if e.dungeon.min == e.dungeon.max then return e.dungeon.name, tostring(e.dungeon.min) end
  return e.dungeon.name, string.format("%d-%d", e.dungeon.min, e.dungeon.max)
end

-- Writes the dungeon cell: the range whole at its right end, the name shrinking to the room left of it.
local function paintDungeon(b, e)
  local name, range = dungeonParts(e)
  b.range:SetText(range)
  b.range:SetWidth(math.ceil(T.FullWidth(b.range)))
  b.dungeon:SetText(name)
  b.dungeonBox:SetWidth(GB.CELLS.dungeon[2] - (range == "" and 0 or b.range:GetWidth() + T.SPACE.tight))
end

-- "Tank, Healer", or "" when the post names no role.
local function rolesText(e)
  local names = {}
  for _, role in ipairs(e.roles) do names[#names + 1] = GB.ROLE_NAMES[role] end
  return table.concat(names, ", ")
end

-- The dungeon's difficulty color, or text2 for a post that names none.
local function dungeonColor(e)
  if not e.dungeon then return "text2" end
  return QP.LevelColor(math.floor((e.dungeon.min + e.dungeon.max) / 2))
end

-- A row's colors: the kind in accentText (LFM) or info blue (LFG), the dungeon in its difficulty color, the
-- rest in the text color; every cell muted for a post that Needs my role dims.
local function paintColors(b, e)
  local dim = GB.Dimmed(e)
  T.Color(b.kind, dim and "muted" or (e.kind == "LFM" and "accentText" or "info"))
  for _, key in ipairs({ "dungeon", "range" }) do
    if dim then T.Color(b[key], "muted") else T.Color(b[key], dungeonColor(e)) end
  end
  for _, key in ipairs(GB.PLAIN_CELLS) do T.Color(b[key], dim and "muted" or "text") end
end

-- Fills a row from a post (paintColors colors it).
function GB.PaintRow(b, e, now)
  b.entry = e
  b.kind:SetText(e.kind)
  paintDungeon(b, e)
  paintColors(b, e)
  b.roles:SetText(rolesText(e))
  b.sender:SetText((e.sender:match("^[^%-]+")))
  b.age:SetText(GB.Age(e, now))
  b.fit:SetShown(GB.FitsYou(e, GB.Level()))
  b:Show()
end

-- A row tooltip's lines on why the post fits you (Modules/GroupFit.lua) and where it came from (chat, the game's list).
local function addWhy(tip, e)
  local fit, source = GB.FitLine(e), GB.SourceLine(e)
  if fit then tip:AddLine(T.Paint(fit, "accentText"), nil, nil, nil, true) end
  if source then tip:AddLine(T.Paint(source, "text2"), nil, nil, nil, true) end
end

-- The whole line, who posted it (with the realm or ruleset part) and what a click does.
function GB.RowTooltip(b)
  local tip = GameTooltip
  if not tip or not b.entry then return end
  tip:SetOwner(b, "ANCHOR_RIGHT")
  tip:SetText(b.entry.sender)
  local r, g, bl = T.RGB("text")
  tip:AddLine(b.entry.text, r, g, bl, true)
  addWhy(tip, b.entry)
  tip:AddLine(T.Paint(L["Click: whisper with a message filled in"], "text2"))
  tip:Show()
end

-- Under the rows: why the board is empty (nothing while there are posts; the rest are a scroll away).
local function noteText(shown, total)
  if shown > 0 then return "" end
  if GB.searching then return L["Searching the game's group list…"] end
  if total > 0 then return L["No posts match. Show all posts, or turn off Only dungeons for my level."] end
  return ns.Format(L["No posts yet. {summary} More: /vg lfg probe."], { summary = GB.Summary() })
end

-- Every post as a row, from the top of the scroll view's content; the content is as tall as the rows.
local function paintRows(f, shown, now)
  f.rows.Reset()
  for i, e in ipairs(shown) do
    local b = f.rows.Next()
    b:SetPoint("TOPLEFT", f.body.child, "TOPLEFT", 0, -(i - 1) * GB.ROW_H)
    GB.PaintRow(b, e, now)
  end
  f.body:Fit(#shown * GB.ROW_H)
end

-- Redraws the board, if it is built: old posts go, then a row for each post and the line under them.
function GB.Refresh()
  local f = GB.frame
  if not f then return end
  local now = GetTime()
  GB.Prune(now)
  local shown = GB.Shown()
  f.count:SetText(ns.Format(L["{count} posts"], { count = #shown }))
  paintRows(f, shown, now)
  f.note:SetText(noteText(#shown, #GB.entries))
end

-- A new post came in: redraw on the next frame while the board shows (a burst is one redraw). With the mouse
-- on a post the redraw waits for the next look (within GB.HOLD), so no post slides under the mouse.
function GB.Changed()
  local f = GB.frame
  if not (f and f:IsShown()) then return end
  if GB.Reading(f) then f.vgWait = math.min(f.vgWait or 0, GB.HOLD) return end
  ns.Soon("groupboard", GB.Refresh)
end

-- The filter button: all posts, then looking for more, then looking for a group, then needs my role; on one dungeon
-- (Find a group), back to all posts.
function GB.CycleFilter()
  GB.filter = GB.focus and "all" or GB.FILTERS[GB.filter][1]
  GB.focus = nil
  GB.frame.filter.text:SetText(GB.FILTERS[GB.filter][2])
  GB.Refresh()
end

-- Opens or closes the board (built the first time), opening on every post at its own spot (Find a group may have
-- moved it beside the quest log); says so when the module is off.
function GB.Toggle()
  if not GB.Active() then return ns.Chat(L["The group board is off (/vg > Modules)."]) end
  if not GB.frame then GB.Build() end
  if GB.frame:IsShown() then return GB.frame:Hide() end
  if GB.focus then GB.CycleFilter() end
  ns.ReturnToMover("groupboard")
  GB.frame:Show()
  GB.Refresh()
end
