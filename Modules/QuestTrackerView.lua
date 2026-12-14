-- The quest tracker's look (Modules/QuestTracker.lua gathers the quests): a
-- "Quests" section header (W.SectionHeader) with the count and a fold chevron,
-- and a brass line under it (the tracker has no panel to carry a divider); a block
-- per quest; "+3 more" when they don't all fit; and the quest items as the
-- game's secure item buttons beside their quests (placed out of combat), each with
-- its cooldown, a red tint out of range and the game's tooltip.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets
local QP = ns.QuestParts
local QT = ns.GetModule("QuestTracker")

-- The tracker's measures (units): the header band, a block's title line and each line under it, the gap
-- between blocks, a quest item's button, how many item buttons there are, and how often (seconds) their
-- range is checked.
QT.HEADER, QT.TITLE, QT.LINE, QT.GAP, QT.ITEM, QT.MAX_ITEMS, QT.RANGE_EVERY = 22, 16, 14, 6, 22, 8, 0.25
-- A finished objective's check mark (square), and the followed quest's accent line down its block's left edge:
-- its width and how far left of the block it sits (clear of the quest item button beside the block).
QT.MARK, QT.EDGE, QT.EDGE_X = 10, 2, 1
QT.items, QT.shown = {}, {}

-- Building -------------------------------------------------------------------------------------

-- Folds the tracker away to its header (or opens it again): what the header's chevron does. The once-a-second sort
-- stops while folded and starts again when opened (QT.ApplyOrder redraws).
function QT.Fold(collapsed)
  QT.collapsed = collapsed
  QT.ApplyOrder()
end

-- "QUESTS", the quest count after it and a fold chevron (a W.SectionHeader), and a brass line under them.
local function addHeader(f)
  f.header = W.SectionHeader(f, L["Quests"], { collapsible = true, count = "", width = QT.W, onToggle = QT.Fold })
  f.header:SetPoint("TOPLEFT", f, "TOPLEFT", 0, 0)
  f.count = f.header.count
  f.rule = T.Tint(T.Snap(f:CreateTexture(nil, "ARTWORK"), "divider"), "accent")
  f.rule:SetTexture(T.WHITE)
  T.PixelHeight(f.rule, f)
  f.rule:SetPoint("TOPLEFT", f, "TOPLEFT", 0, -QT.HEADER + T.SPACE.tight)
  f.rule:SetPoint("TOPRIGHT", f, "TOPRIGHT", 0, -QT.HEADER + T.SPACE.tight)
end

-- A line's text, on one line between its left edge (or check) and its count.
local function addLineText(row)
  row.text = T.Text(row:CreateFontString(nil, "OVERLAY"), "small", "text2")
  row.text:SetPoint("RIGHT", row.count, "LEFT", -T.SPACE.tight, 0)
  row.text:SetJustifyH("LEFT")
  row.text:SetWordWrap(false)
  return row
end

-- One line in a block, as the quest log's objective rows: a check (shown when done), its text, and its count
-- ("3/8") at the right edge. The step line, the timer and the XP use the text alone.
local function objectiveLine(block)
  local row = CreateFrame("Frame", nil, block)
  row:SetSize(QT.W - T.SPACE.gap - T.SPACE.tight, QT.LINE)
  row.mark = T.Tint(QP.Square(row:CreateTexture(nil, "ARTWORK"), QT.MARK), "muted")
  row.mark:SetTexture(T.Icon("Check"))
  row.mark:SetPoint("LEFT", row, "LEFT", 0, 0)
  row.count = T.Text(row:CreateFontString(nil, "OVERLAY"), "small", "text2")
  row.count:SetPoint("RIGHT", row, "RIGHT", 0, 0)
  return addLineText(row)
end

-- What a click does on a row of a client's own kind (a Retail block's world quest, say: Modules/RetailQuests.lua),
-- by its kind: fn(id, button, row). A kind left out takes no clicks.
QT.KIND_CLICKS = {}

-- A title click: a client's own kind of row as that kind says, a Legacy challenge untracks on right-click, a recipe
-- opens (or untracks), a quest opens its details.
local function onTitleClick(self, button)
  if self.kind then return ns.CallIf(QT.KIND_CLICKS, self.kind, self.id, button, self.row) end
  if self.achievement then return QT.OnAchievement(self.id, button) end
  if self.recipe then return QT.OnRecipe(self.row, button) end
  if self.id then QT.OnTitle(self.id, button) end
end

-- What a click does on each kind of row, for its tooltip (a quest's Shift-click only while Quest guidance is on; a
-- client's own kind adds its line by its kind, and a kind with none has no clicks line).
QT.CLICKS = {
  quest = L["Click: open · Shift-click: point the arrow · Right-click: stop watching"],
  questNoGuide = L["Click: open · Right-click: stop watching"],
  complete = L["Click: complete · Shift-click: point the arrow · Right-click: stop watching"],
  completeNoGuide = L["Click: complete · Right-click: stop watching"],
  achievement = L["Right-click: stop tracking"],
  recipe = L["Click: open · Right-click: stop tracking"],
  recraft = L["Right-click: stop tracking"],
}

-- The clicks line for a row (nil for a client's own kind that takes no clicks).
local function clicksFor(q)
  if q.kind then return QT.CLICKS[q.kind] end
  if q.achievement then return QT.CLICKS.achievement end
  if q.recipe then return q.recraft and QT.CLICKS.recraft or QT.CLICKS.recipe end
  local guided = ns.QuestGuide.settings ~= nil
  if q.autoComplete and q.ready then return guided and QT.CLICKS.complete or QT.CLICKS.completeNoGuide end
  return guided and QT.CLICKS.quest or QT.CLICKS.questNoGuide
end

-- A row's tooltip: its title, its lines in full (the tracker cuts long ones short) and, muted, what its clicks
-- do, which nothing else on screen says. None in a fight, where it would cover the screen mid-pull.
function QT.TitleTooltip(b)
  local tip, q = GameTooltip, b.row
  if not (tip and q) or q.section or ns.InCombat() then return end
  tip:SetOwner(b, "ANCHOR_LEFT")
  local title = QP.Plain(q.title)
  tip:SetText(title ~= "" and title or L["Quest"], T.RGB("text"))
  for _, line in ipairs(QT.StateLines(q)) do tip:AddLine(T.Paint(line.full or line[1], line[2]), nil, nil, nil, true) end
  local clicks = clicksFor(q)
  if clicks then tip:AddLine(clicks, T.RGB("muted")) end
  tip:Show()
end

-- Hides the tooltip a tracker button showed.
local function hideTooltip()
  if GameTooltip then GameTooltip:Hide() end
end

-- A block's clicks, its tooltip and the list row's hover wash (T.Row).
local function wireBlock(b)
  b:RegisterForClicks("AnyUp")
  b:SetScript("OnClick", ns.Guard("click quest tracker title", onTitleClick))
  b:SetScript("OnEnter", ns.Guard("quest tracker tooltip", QT.TitleTooltip))
  b:SetScript("OnLeave", ns.Guard("quest tracker tooltip", hideTooltip))
  T.Row(b)
end

-- The accent line down a block's left edge, shown on the followed quest's.
local function addEdge(b)
  b.edge = T.Tint(T.Snap(b:CreateTexture(nil, "ARTWORK"), "divider"), "accent")
  b.edge:SetTexture(T.WHITE)
  b.edge:SetWidth(QT.EDGE)
  b.edge:SetPoint("TOPRIGHT", b, "TOPLEFT", -QT.EDGE_X, 0)
  b.edge:SetPoint("BOTTOMRIGHT", b, "BOTTOMLEFT", -QT.EDGE_X, 0)
end

-- A quest's block: its title (clickable) and its objective lines.
local function makeBlock(parent)
  local b = CreateFrame("Button", nil, parent)
  b:SetWidth(QT.W)
  b.title = T.Text(b:CreateFontString(nil, "OVERLAY"), "label", "text")
  b.title:SetPoint("TOPLEFT", b, "TOPLEFT", 0, 0)
  b.title:SetWidth(QT.W)
  ns.SingleLine(b.title)
  b.lines = QP.Pool(b, objectiveLine)
  addEdge(b)
  wireBlock(b)
  return b
end

-- The quests' area under the header, its blocks and the "+3 more" line.
local function addBody(f)
  f.body = CreateFrame("Frame", nil, f)
  f.body:SetPoint("TOPLEFT", f, "TOPLEFT", 0, -QT.HEADER)
  f.body:SetSize(QT.W, QT.H - QT.HEADER)
  f.blocks = QP.Pool(f.body, makeBlock)
  f.moreBtn = CreateFrame("Button", nil, f.body)
  f.moreBtn:SetSize(QT.W, QT.LINE)
  f.moreBtn:RegisterForClicks("AnyUp")
  f.moreBtn:SetScript("OnClick", ns.Guard("expand quest tracker", function() QT.ToggleExpanded() end))
  f.more = T.Text(f.moreBtn:CreateFontString(nil, "OVERLAY"), "small", "text2")
  f.more:SetPoint("TOPLEFT", f.moreBtn, "TOPLEFT", 0, 0)
end

-- The "+N more" line or "Show fewer" toggles between the quests that fit the spot and all of them
-- (the tracker then grows down, up to most of the screen's height); the choice is kept in the profile.
function QT.ToggleExpanded()
  QT.settings.expanded = not QT.settings.expanded
  QT.Refresh()
end

-- A spot of its own, when the menu strip hasn't made one.
local function ownSpot()
  local spot = CreateFrame("Frame", "Vanguard_QuestTracker", UIParent)
  spot:SetSize(QT.W, QT.H)
  ns.Mover(spot, "questtracker", L["Quest tracker"], ns.GetModule("InfoStrip").TrackerPoint())
  return spot
end

-- The tracker's strata, and its item buttons': LOW, the game's own tracker's (ObjectiveTrackerFrame), under
-- the game's windows. On the default MEDIUM its clickable quest titles drew over an open window (the combined
-- bag) and took the mouse from the window's items there, so they couldn't be picked up or dragged.
QT.STRATA = "LOW"

-- Builds the tracker over its spot.
function QT.Build(spot)
  local f = CreateFrame("Frame", "Vanguard_QuestTrackerFrame", spot or ownSpot())
  f:SetFrameStrata(QT.STRATA)
  f:SetAllPoints()
  addHeader(f)
  addBody(f)
  f.levelXp = T.Text(f.body:CreateFontString(nil, "OVERLAY"), "small", "text2")
  ns.SingleLine(f.levelXp):SetWidth(QT.W)
  QT.frame = f
end

-- Blocks ---------------------------------------------------------------------------------------

-- An objective's line: its text and count apart, faded to the muted gray with a check once it is done (the
-- tooltip shows the game's text in full).
local function objectiveSpec(o)
  local text, count = QP.SplitCount(o.text)
  return { text, o.done and "muted" or "text2", count = count, done = o.done == true, full = o.text }
end

-- What a finished row says: "Complete" for an achievement, "Click to complete" for a quest with nobody to hand
-- in to, else "Ready to turn in".
local function readyText(q)
  if q.achievement then return L["Complete"] end
  return q.autoComplete and L["Click to complete"] or L["Ready to turn in"]
end

-- The lines for a quest's state: "Failed" (a timed quest run out, an escort lost), "Ready to turn in" (an
-- achievement: "Complete"; a quest that completes by a click: "Click to complete"), or its objectives.
function QT.StateLines(q)
  if q.failed then return { { L["Failed"], "bad" } } end
  if q.ready then return { { readyText(q), "good" } } end
  local out = {}
  for _, o in ipairs(q.objectives) do out[#out + 1] = objectiveSpec(o) end
  return out
end

-- A quest's lines under its title: the arrow's next step when it follows this quest (Quest
-- guidance), its countdown while it is timed ("Time left 4:32"), then { text, color } for each
-- objective, or "Ready to turn in", then its XP. An achievement, a recipe or a client's own kind of row has no
-- guide step: its criteria, reagents or objectives (and XP, when it has some) only.
function QT.LineSpecs(q)
  local out = (q.achievement or q.recipe or q.kind) and {} or { ns.QuestGuide.StepLine(q.id) }
  if q.timer then out[#out + 1] = { ns.Format(L["Time left {time}"], { time = QT.Clock(q.timer) }), "text2" } end
  for _, line in ipairs(QT.StateLines(q)) do out[#out + 1] = line end
  if (q.xp or 0) > 0 then out[#out + 1] = { QP.XPText(q.xp), "text2" } end
  return out
end

-- A block's height for a quest (a section heading is one title line).
function QT.BlockHeight(q)
  if q.section then return QT.TITLE end
  return QT.TITLE + #QT.LineSpecs(q) * QT.LINE
end

-- Fills one line from its spec: the text after the check when done, and the count (if any) in the same color.
local function paintLine(row, spec)
  row.text:SetPoint("LEFT", row, "LEFT", spec.done and QT.MARK + T.SPACE.tight or 0, 0)
  row.mark:SetShown(spec.done)
  T.Color(row.text, spec[2]):SetText(spec[1])
  T.Color(row.count, spec[2]):SetText(spec.count or "")
  row:Show()
end

-- How many lines fit under a title in a block cut to cap tall (no limit without one).
local function linesFit(cap)
  return math.floor(((cap or math.huge) - QT.TITLE) / QT.LINE)
end

-- A block's lines under its title, as many as fit a block cut to cap tall.
local function paintLines(b, q, cap)
  b.lines.Reset()
  for i, spec in ipairs(QT.LineSpecs(q)) do
    if i > linesFit(cap) then break end
    local row = b.lines.Next()
    row:SetPoint("TOPLEFT", b, "TOPLEFT", T.SPACE.gap, -QT.TITLE - (i - 1) * QT.LINE)
    paintLine(row, spec)
  end
end

-- Fills a section heading: its name in gold, with no lines under it.
local function paintSection(b, q)
  b.title:SetText(q.section)
  T.Color(b.title, "gold")
  b.lines.Reset()
end

-- A quest's title in its difficulty color; a challenge's, a recipe's or a client's own kind's in the text color, by its name.
local function paintTitle(b, q)
  if q.achievement or q.recipe or q.kind then
    b.title:SetText(q.title)
    return T.Color(b.title, "text")
  end
  b.title:SetText(QP.Titled(q.level, q.title, q.id))
  T.Color(b.title, QP.LevelColor(q.level))
end

-- Whether a row is the followed quest: the one you Shift-clicked or the game tracks (Quest guidance, the quest
-- with the step line), else the shown arrow's own pick; a quest, not a heading, a challenge, a recipe or a client's own kind.
function QT.IsFollowed(q)
  if q.section or q.achievement or q.recipe or q.kind or not q.id then return false end
  return q.id == (ns.QuestGuide.Followed() or ns.QuestArrow.Followed())
end

-- A section heading takes no mouse (no clicks, no tooltip, no hover). A block repainted under the mouse keeps
-- its tooltip with the row it now holds, or drops it (and its wash) as a heading or in a fight.
local function followMouse(b, q)
  b:EnableMouse(not q.section)
  if q.section then T.RowState(b, "hover", false) end
  if not b:IsMouseOver() then return end
  if q.section or ns.InCombat() then hideTooltip() else QT.TitleTooltip(b) end
end

-- Fills a block: its title, then its lines (a section heading is its name alone), cut to cap tall when given; the
-- followed quest has the accent line down its left edge.
function QT.PaintBlock(b, q, cap)
  b.id, b.achievement, b.recipe, b.kind, b.row = q.id, q.achievement, q.recipe, q.kind, q
  b.edge:SetShown(QT.IsFollowed(q))
  followMouse(b, q)
  if q.section then paintSection(b, q) else
    paintTitle(b, q)
    paintLines(b, q, cap)
  end
  b:SetHeight(math.min(QT.BlockHeight(q), cap or math.huge))
  b:Show()
end

-- Redraws the tracker soon, if it shows: the guide's steps or the followed quest changed.
function QT.Redraw()
  if QT.frame then ns.Soon("questtracker", QT.Refresh) end
end

-- What the foot of the tracker keeps free under the quests: the "+N more" line, and the level XP line when
-- there is one (levelText, its text, else nil).
local function reserved(levelText)
  return QT.LINE * (levelText and 2 or 1)
end

-- The expanded tracker's share of the screen's height, the height assumed when the client gives none, and what
-- it keeps clear above the screen's bottom edge.
QT.EXPANDED_SHARE, QT.FALLBACK_SCREEN_HEIGHT, QT.FOOT_CLEAR = 0.7, 768, T.SPACE.section

-- The frames that can sit under the tracker's foot: the menu strip (the bags and the micro menu), and the
-- first three bars, which reach the tracker's columns only on the narrowest screens.
QT.FLOOR_FRAMES = { "Vanguard_MenuStrip", "Vanguard_Bar1", "Vanguard_Bar2", "Vanguard_Bar3" }

-- The frames the tracker keeps clear of wherever they sit, shown or not, so its room does not jump as targets
-- change: the target-of-target frame, which at the narrowest canvas reaches the tracker's columns.
QT.SPOT_FRAMES = { "Vanguard_targettarget" }

-- Whether a frame lies under the tracker's top: its columns cross the tracker's and its top is no higher than
-- the body's (a frame above the tracker is no floor for it).
local function underColumns(o, f)
  if not (o and o:GetLeft() and f:GetLeft() and f.body:GetTop()) then return false end
  local k = o:GetEffectiveScale() / f:GetEffectiveScale()
  return o:GetLeft() * k < f:GetRight() and o:GetRight() * k > f:GetLeft() and o:GetTop() * k <= f.body:GetTop()
end

-- The frames that count as a floor: the shown ones of QT.FLOOR_FRAMES and any of QT.SPOT_FRAMES.
local function floorFrames()
  local out = {}
  for _, name in ipairs(QT.FLOOR_FRAMES) do
    if _G[name] and _G[name]:IsShown() then out[#out + 1] = _G[name] end
  end
  for _, name in ipairs(QT.SPOT_FRAMES) do out[#out + 1] = _G[name] end
  return out
end

-- The top of the highest floor frame under the tracker's columns, in the tracker's units; 0 with none.
local function floorUnder(f)
  local floor = 0
  for _, o in ipairs(floorFrames()) do
    if underColumns(o, f) then floor = math.max(floor, o:GetTop() * o:GetEffectiveScale() / f:GetEffectiveScale()) end
  end
  return floor
end

-- The room under the body's top down to the foot's clearance over whatever sits under the tracker (the
-- body's own units, so a mover scale holds).
local function roomBelow(f, levelText)
  local top = f.body:GetTop()
  if not top then return math.huge end
  return top - reserved(levelText) - QT.FOOT_CLEAR - floorUnder(f)
end

-- How tall the quests may stack: the spot's body, or most of the screen when expanded (never past its bottom).
local function roomFor(f, levelText)
  if QT.settings.expanded then
    return math.min((UIParent:GetHeight() or QT.FALLBACK_SCREEN_HEIGHT) * QT.EXPANDED_SHARE, roomBelow(f, levelText))
  end
  return f.body:GetHeight() - reserved(levelText)
end

-- How many of the quests fit in a room.
local function fitCount(quests, room)
  local y, n = 0, 0
  for _, q in ipairs(quests) do
    if y + QT.BlockHeight(q) > room then break end
    n, y = n + 1, y + QT.BlockHeight(q) + QT.GAP
  end
  return n
end

-- The most quests the tracker draws, even with all shown (a long list runs into the bars).
QT.MAX_SHOWN = 10

-- Whether row i fits under y after the shown ones. A heading also needs the row under it, so it never shows alone.
local function fitsAt(quests, i, shown, y, room)
  local q, need, slots = quests[i], 0, 1
  if q.section and quests[i + 1] then need, slots = QT.GAP + QT.BlockHeight(quests[i + 1]), 2 end
  return y + QT.BlockHeight(q) + need <= room and #shown + slots <= QT.MAX_SHOWN
end

-- Whether nothing but section headings (or nothing) has been drawn yet.
local function noQuestDrawn(shown)
  for _, row in ipairs(shown) do
    if not row.quest.section then return false end
  end
  return true
end

-- How tall row i may draw under y: as it is when it fits the room; else, while no quest is drawn yet, what is left
-- of the room (the first quest is drawn cut short rather than leaving the tracker with just "+1 more"); nil when it
-- waits behind the rows drawn.
local function heightAllowed(quests, i, shown, y, room)
  if fitsAt(quests, i, shown, y, room) then return math.huge end
  if noQuestDrawn(shown) then return math.max(QT.TITLE, room - y) end
end

-- Draws row q at y, cut to cap tall; returns its block and where the next row starts.
local function drawRow(f, q, y, cap)
  local b = f.blocks.Next()
  b:SetPoint("TOPLEFT", f.body, "TOPLEFT", 0, -y)
  QT.PaintBlock(b, q, cap)
  return b, y + b:GetHeight() + QT.GAP
end

-- Lays the rows out from the top until the room is full or QT.MAX_SHOWN are drawn; "+N more" for the rest.
local function layout(f, quests, levelText)
  local y, shown, room = 0, {}, roomFor(f, levelText)
  for i, q in ipairs(quests) do
    local cap = heightAllowed(quests, i, shown, y, room)
    if not cap then break end
    local b
    b, y = drawRow(f, q, y, cap)
    shown[#shown + 1] = { block = b, quest = q }
  end
  return shown, y
end

-- How many quests and challenges from index `from` on (a heading is not one).
local function countRows(rows, from)
  local n = 0
  for i = from, #rows do if not rows[i].section then n = n + 1 end end
  return n
end

-- The line under the last block: "+N more" when some quests don't fit; "Show fewer" when expanded
-- (with "· +N more" when even the expanded list stops at QT.MAX_SHOWN).
local function showMore(f, quests, shown, y, levelText)
  local hidden = countRows(quests, #shown + 1)
  local fewer = QT.settings.expanded and #quests > fitCount(quests, f.body:GetHeight() - reserved(levelText))
  local more = hidden > 0 and ns.Format(L["+{count} more"], { count = hidden }) or nil
  f.moreBtn:SetShown(more ~= nil or fewer)
  f.more:SetShown(more ~= nil or fewer)
  f.more:SetText(fewer and (more and ns.Format(L["Show fewer  ·  {more}"], { more = more }) or L["Show fewer"]) or more or "")
  f.moreBtn:SetPoint("TOPLEFT", f.body, "TOPLEFT", 0, -y)
  if more then ns.Witness("8.4", f.more:IsShown(), "the tracker's +N more line did not show") end
end

-- The level XP line under the last block ("Quests: 62% of the XP to level"), when its switch is on and
-- the client has the numbers; returns where the next line starts.
local function paintLevelXP(f, y, levelText)
  f.levelXp:SetShown(levelText ~= nil)
  if not levelText then return y end
  f.levelXp:SetText(levelText)
  f.levelXp:SetPoint("TOPLEFT", f.body, "TOPLEFT", 0, -y)
  return y + QT.LINE
end

-- Lays out the rows (none while collapsed): the blocks, the level XP line, then the "+N more" line.
local function drawRows(f, rows)
  local levelText = QT.settings.levelXp and #rows > 0 and QT.LevelLine() or nil
  local shown, y = layout(f, rows, levelText)
  QT.shown = shown
  showMore(f, rows, shown, paintLevelXP(f, y, levelText), levelText)
end

-- Redraws the tracker from the quests you watch and the challenges and recipes you track (also in combat, so
-- counts keep up with a fight), then places the quest items: those are secure buttons that
-- can't be moved in combat, so they keep their places until combat ends and one
-- keyed placement runs then, however many redraws asked for it.
local function redraw(f)
  local quests, timed = QT.Quests()
  local all = QT.Rows(quests)
  QT.TickTimers(timed and not QT.collapsed)
  f.count:SetText(#quests > 0 and tostring(#quests) or "")
  f.header:SetCollapsed(QT.collapsed)
  f.blocks.Reset()
  f.body:SetShown(not QT.collapsed)
  f:SetShown(#all > 0)
  drawRows(f, QT.collapsed and {} or all)
  ns.OutOfCombat(QT.PlaceItems, "questitems")
end

-- Redraws the tracker, once it is built: it isn't while Vanguard's tracker is switched off or the quest addon's shows
-- instead, and the options' XP switches still call this then (a timed quest would otherwise tick it every second).
function QT.Refresh()
  if QT.frame then redraw(QT.frame) end
end

-- Item buttons ---------------------------------------------------------------------------------

-- A quest item's place in the log, for the button showing it (nil when the log no longer has it, and for a
-- scenario stage's spell, which has none).
local function indexOf(b)
  if b.spellID then return nil end
  return b.questID and QT.LogIndex(b.questID)
end

-- Draws an item's cooldown: the swipe while one runs, nothing otherwise. Hidden (secret) numbers clear it:
-- SetCooldown takes them only from untainted code, so passing them from here would raise an error.
local function paintCooldown(b, start, duration)
  local plainStart, plainDuration = ns.PlainNumber(start), ns.PlainNumber(duration)
  if plainStart and plainDuration and plainDuration > 0 then b.cooldown:SetCooldown(plainStart, plainDuration) else b.cooldown:Clear() end
end

-- Draws a stage spell's cooldown from the client's duration object (global cooldown included, as the game's
-- own scenario spell button draws it), which stays drawable in a fight; false when the client gives none.
local function spellObjectSweep(b)
  local get = C_Spell and C_Spell.GetSpellCooldownDuration
  if type(get) ~= "function" or not ns.Client.Has("cooldownObject") then return false end
  local ok, object = pcall(get, b.spellID)
  if not ok or object == nil then return false end
  b.cooldown:SetCooldownFromDurationObject(object)
  return true
end

-- Draws a stage spell's cooldown: the duration object where the client has one, else the plain numbers of
-- the game's info table, or none while the client hides them.
local function paintSpellCooldown(b)
  if spellObjectSweep(b) then return end
  local info = ns.PlainTable(ns.CallIf(C_Spell, "GetSpellCooldown", b.spellID))
  if info then return paintCooldown(b, info.startTime, info.duration) end
  b.cooldown:Clear()
end

-- Shows the game's cooldown for the button's quest item or stage spell (a child frame: fine in combat).
function QT.UpdateCooldown(b)
  if b.spellID then return paintSpellCooldown(b) end
  local index = indexOf(b)
  if index and type(GetQuestLogSpecialItemCooldown) == "function" then return paintCooldown(b, GetQuestLogSpecialItemCooldown(index)) end
  b.cooldown:Clear()
end

-- Every shown item button's cooldown (the bags' cooldowns changed).
function QT.UpdateCooldowns()
  for _, b in ipairs(QT.items) do
    if b:IsShown() then QT.UpdateCooldown(b) end
  end
end

-- Tints the item's icon red while it is out of range of its target (the game says 0 out of range, 1 in range, nothing when it has no range).
function QT.UpdateRange(b)
  local index = indexOf(b)
  local range = index and type(IsQuestLogSpecialItemInRange) == "function" and IsQuestLogSpecialItemInRange(index)
  T.Tint(b.icon, not ns.IsSecret(range) and range == 0 and "outOfRange" or "white")
end

-- The game's tooltip for a stage spell, as its own tracker shows it.
local function spellTooltip(b)
  local tip = GameTooltip
  if not tip or type(tip.SetSpellByID) ~= "function" then return end
  tip:SetOwner(b, "ANCHOR_RIGHT")
  tip:SetSpellByID(b.spellID)
  tip:Show()
end

-- The game's tooltip for the quest item or stage spell.
function QT.ItemTooltip(b)
  if b.spellID then return spellTooltip(b) end
  local tip, index = GameTooltip, indexOf(b)
  if not index or not tip or type(tip.SetQuestLogSpecialItem) ~= "function" then return end
  tip:SetOwner(b, "ANCHOR_RIGHT")
  tip:SetQuestLogSpecialItem(index)
  tip:Show()
end

-- The button's strata (the tracker's), cooldown swipe over the icon, tooltip and range check (a few times a second while it shows).
local function wireItem(b)
  b:SetFrameStrata(QT.STRATA)
  b.cooldown = CreateFrame("Cooldown", nil, b, "CooldownFrameTemplate")
  b.cooldown:SetAllPoints()
  b:SetScript("OnEnter", QT.ItemTooltip)
  b:SetScript("OnLeave", hideTooltip)
  ns.Every(b, QT.RANGE_EVERY, QT.UpdateRange, b, true)
end

-- Item button i (made the first time): the game's secure button that uses an item. It sits on
-- UIParent, not in the tracker, so the tracker can hide in combat without touching it.
local function itemButton(i)
  if QT.items[i] then return QT.items[i] end
  local b = T.Button(CreateFrame("Button", "Vanguard_QuestItem" .. i, UIParent, "SecureActionButtonTemplate"), "icon")
  b:SetSize(QT.ITEM, QT.ITEM)
  b:RegisterForClicks("AnyUp", "AnyDown")
  b.icon = T.Crop(b:CreateTexture(nil, "ARTWORK"))
  b.icon:SetPoint("TOPLEFT", 2, -2)
  b.icon:SetPoint("BOTTOMRIGHT", -2, 2)
  wireItem(b)
  QT.items[i] = b
  return b
end

-- The button for a quest's item: the one it had before, else a free one, else a new one.
local function buttonFor(id)
  for _, b in ipairs(QT.items) do
    if b.questID == id then return b end
  end
  for _, b in ipairs(QT.items) do
    if b.questID == nil then return b end
  end
  return itemButton(#QT.items + 1)
end

-- The secure action a button takes: a scenario stage's spell cast by its id, else the quest's item by its link.
local function setAction(b, item)
  local kind = item.spell and "spell" or "item"
  b:SetAttribute("type", kind)
  b:SetAttribute(kind, item.spell or item.link)
end

-- Where a block's top left corner sits in UIParent's units (the tracker's mover scales the tracker), or nil
-- while the block has no place on the screen yet (or the client hides its geometry).
local function screenSpot(block)
  local left, top = ns.PlainNumber(block:GetLeft()), ns.PlainNumber(block:GetTop())
  local scale, screen = ns.PlainNumber(block:GetEffectiveScale()), ns.PlainNumber(UIParent:GetEffectiveScale())
  if not (left and top and scale and screen) then return nil end
  return left * scale / screen, top * scale / screen
end

-- Puts a secure button beside its block, anchored to UIParent at the block's spot, never to the block: a frame
-- a protected button is anchored to can't move in combat, and the blocks redraw in a fight. A block not laid
-- out yet leaves the button hidden, and the items are placed once more next frame (once, out of combat). It sits
-- T.SPACE.tight clear of the block's accent edge (which reaches QT.EDGE_X + QT.EDGE out), not touching it.
local function anchorBeside(b, block)
  local left, top = screenSpot(block)
  if left then
    b:ClearAllPoints()
    b:SetPoint("TOPRIGHT", UIParent, "BOTTOMLEFT", left - (QT.EDGE_X + QT.EDGE + T.SPACE.tight), top)
    return b:Show()
  end
  if not QT.retryingItems then ns.Soon("questitems-rect", function() ns.OutOfCombat(QT.RetryItems, "questitems") end) end
end

-- Gives a button a quest's item (or a stage's spell) and puts it beside the row's block.
local function placeItem(b, shown)
  b.questID, b.spellID = shown.quest.id, shown.quest.item.spell
  setAction(b, shown.quest.item)
  b.icon:SetTexture(shown.quest.item.texture)
  anchorBeside(b, shown.block)
  QT.UpdateCooldown(b)
  QT.UpdateRange(b)
end

-- The shown quests that have an item (as many as there are buttons for), and their ids as a set.
local function itemQuests()
  local list, ids = {}, {}
  for _, shown in ipairs(QT.shown) do
    if shown.quest.item and #list < QT.MAX_ITEMS then
      list[#list + 1] = shown
      ids[shown.quest.id] = true
    end
  end
  return list, ids
end

-- Hides every item button, and frees those whose quest no longer has an item showing.
local function release(ids)
  for _, b in ipairs(QT.items) do
    b:Hide()
    if not ids[b.questID] then b.questID = nil end
  end
end

-- Puts each shown quest's item beside it. Each quest keeps its own button while it
-- has an item showing (secure buttons: this runs only out of combat).
function QT.PlaceItems()
  local list, ids = itemQuests()
  release(ids)
  for _, shown in ipairs(list) do placeItem(buttonFor(shown.quest.id), shown) end
end

-- Places the items once more, for a block that had no spot on the screen yet; one still without a spot waits
-- for the next redraw, so this never repeats every frame.
function QT.RetryItems()
  QT.retryingItems = true
  QT.PlaceItems()
  QT.retryingItems = false
end
