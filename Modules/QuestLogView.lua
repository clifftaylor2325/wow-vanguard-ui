-- The quest log window (Modules/QuestLog.lua gathers the quests): the list
-- on the left (zone headers you can fold, then the quests), the chosen
-- quest on the right (title, text, objectives, reward cards, money and XP),
-- and its buttons along the bottom. Both columns scroll in the one scroll view
-- (ns.ScrollView), and the chosen quest's line shows the one selected look (W.Row).

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets
local QP = ns.QuestParts
local QL = ns.GetModule("QuestLog")

QL.H, QL.LIST_W, QL.PER_ROW = 440, 230, 2
-- What the list says when you have no quests, pointing to where they come from.
QL.EMPTY = L["No quests yet. Quest givers show a ! over their heads."]

-- The gaps on the details side: under the title, under the text, above the reward cards, around the money line.
local TITLE_GAP, TEXT_GAP, REWARDS_GAP, MONEY_GAP = T.SPACE.gap, T.SPACE.col, T.SPACE.col, T.SPACE.gap

-- Layout --------------------------------------------------------------------------------------------

-- Where the columns start, down from the window's top: the title line and a pad under it.
local TOP = T.CONTROL.inset + T.SPACE.pad
-- The room the details buttons take along the bottom: a pad, the buttons and a gap over them.
local FOOT = T.SPACE.pad + T.BUTTON_H + T.SPACE.gap
-- The list, from the window's left pad to its bottom pad; the details, down to the buttons.
local LIST_X, LIST_H, DETAIL_H = T.SPACE.pad, QL.H - TOP - T.SPACE.pad, QL.H - TOP - FOOT
-- The details column: right of the list, the list's scroll thumb and a gutter; two reward cards wide.
local DETAIL_X = LIST_X + QL.LIST_W + 2 * T.SPACE.col
local DETAIL_W = QL.PER_ROW * (QP.CARD_W + QP.GAP) - QP.GAP
-- The window: the details' scroll thumb (T.SPACE.col out of the column) ends on the right pad line.
QL.W = DETAIL_X + DETAIL_W + T.SPACE.col + T.SPACE.pad
-- A zone header sits ZONE_X in from the list's edge (over the quests' icons) and ZONE_GAP under the quests above it.
local ZONE_X, ZONE_GAP = T.SPACE.gap, T.SPACE.gap
-- An objective row's check mark (square) and progress bar (height), in units.
local OBJECTIVE_MARK, OBJECTIVE_BAR = 14, 3

-- Building ----------------------------------------------------------------------------------------

-- A scrolling column on the window, w wide and h tall under the title line: its scroll view and the child its contents sit on.
local function scrollArea(f, x, w, h)
  local view = ns.ScrollView(f, { width = w })
  view:SetPoint("TOPLEFT", f, "TOPLEFT", x, -TOP)
  view:SetSize(w, h)
  return view, view.child
end

-- The Where next button left of the close button (as tall as it, centred on it, as wide as its label needs): Path's
-- card (Modules/Path.lua), shown by QL.Refresh only while that module runs.
local function addWhereNext(f)
  f.whereNext = ns.WidenToLabel(W.Button(f, L["Where next"], function() ns.Path.Toggle() end, 64))
  f.whereNext:SetHeight(T.CONTROL_H)
  f.whereNext:SetPoint("RIGHT", f.close, "LEFT", -T.SPACE.tight, 0)
end

-- The title with the quest count and the close button along the top (Escape closes the window too; the title also
-- brings the corner brackets), and the crest behind the top-right corner.
local function addTop(f)
  f.count = ns.WindowTitle(f, L["Quest log"], { count = "", onClose = function() f:Hide() end, escape = true }).count
  QP.Watermark(f)
  addWhereNext(f)
end

-- A text on the details side, wrapping to its width.
local function detailText(child, role, color)
  local fs = T.Text(child:CreateFontString(nil, "OVERLAY"), role, color)
  fs:SetWidth(DETAIL_W)
  fs:SetJustifyH("LEFT")
  return fs
end

-- One objective row's label (between the mark and the count, on one line) and its thin progress meter along the bottom.
local function addObjectiveLabel(row)
  row.label = T.Text(row:CreateFontString(nil, "OVERLAY"), "label", "text")
  row.label:SetPoint("LEFT", row.mark, "RIGHT", T.SPACE.gap, 0)
  row.label:SetPoint("RIGHT", row.count, "LEFT", -T.SPACE.gap, 0)
  row.label:SetJustifyH("LEFT")
  row.label:SetWordWrap(false)
  row.bar = T.BarColor(T.Meter(CreateFrame("StatusBar", nil, row)), "accent")
  row.bar:SetPoint("BOTTOMLEFT", row, "BOTTOMLEFT", 0, 0)
  row.bar:SetSize(DETAIL_W, OBJECTIVE_BAR)
  return row
end

-- An objective's tooltip: the objective in full, which the row cuts short. None in a fight, where it would cover
-- the screen mid-pull (as the quest titles').
local function showObjectiveTip(row)
  if not GameTooltip or ns.InCombat() or not row.full then return end
  local r, g, b = T.RGB("text")
  GameTooltip:SetOwner(row, "ANCHOR_RIGHT")
  GameTooltip:SetText(row.full, r, g, b, 1, true)
  GameTooltip:Show()
end

-- Hides the tooltip an objective row showed.
local function hideObjectiveTip()
  if GameTooltip then GameTooltip:Hide() end
end

-- Makes an objective row show its whole objective on hover.
local function watchObjective(row)
  row:EnableMouse(true)
  row:SetScript("OnEnter", ns.Guard("quest log objective tooltip", showObjectiveTip))
  row:SetScript("OnLeave", ns.Guard("quest log objective tooltip", hideObjectiveTip))
  return row
end

-- An objective row made on demand: a check when done, the objective, its count at the right edge and a progress bar.
local function makeObjective(parent)
  local row = CreateFrame("Frame", nil, parent)
  row:SetSize(DETAIL_W, QP.LINE_H)
  row.mark = T.Tint(QP.Square(row:CreateTexture(nil, "ARTWORK"), OBJECTIVE_MARK), "muted")
  row.mark:SetTexture(T.Icon("Check"))
  row.mark:SetPoint("LEFT", row, "LEFT", 0, 0)
  row.count = T.Text(row:CreateFontString(nil, "OVERLAY"), "label", "text2")
  row.count:SetPoint("RIGHT", row, "RIGHT", 0, 0)
  return addObjectiveLabel(watchObjective(row))
end

-- Find a group, under the history line for a dungeon quest (WoW Forever's group board, Modules/GroupBoardWay.lua):
-- it opens the board on the quest's dungeon.
local function addFindGroup(f)
  f.findGroup = ns.WidenToLabel(ns.DialogButton(f.detail, L["Find a group"], 0))
  f.findGroup:SetPoint("TOPLEFT", f.history, "BOTTOMLEFT", 0, -TITLE_GAP)
  f.findGroup:SetScript("OnClick", ns.Guard("click find a group", function(b) ns.GetModule("GroupBoard").FindFor(b.dungeon, f) end))
  f.findGroup:Hide()
end

-- The objectives under their header: a box the rows stack in, the quest history line under it, and Find a group.
local function addObjectives(f)
  f.objectives, f.history = detailText(f.detail, "label", "text2"), detailText(f.detail, "label", "muted")
  f.needs = detailText(f.detail, "label", "text2")
  f.objectives:SetPoint("TOPLEFT", f.text, "BOTTOMLEFT", 0, -TEXT_GAP)
  f.objectiveBox = CreateFrame("Frame", nil, f.detail)
  f.objectiveBox:SetSize(DETAIL_W, 1)
  f.objectiveRows = QP.Pool(f.objectiveBox, makeObjective)
  addFindGroup(f)
end

-- The details side: the quest's title, text and objectives, then its reward cards.
local function addDetails(f)
  f.detailScroll, f.detail = scrollArea(f, DETAIL_X, DETAIL_W, DETAIL_H)
  f.questTitle, f.text = detailText(f.detail, "heading", "gold"), detailText(f.detail, "label", "text")
  f.money = detailText(f.detail, "label", "gold")
  f.questTitle:SetPoint("TOPLEFT", f.detail, "TOPLEFT", 0, 0)
  f.text:SetPoint("TOPLEFT", f.questTitle, "BOTTOMLEFT", 0, -TITLE_GAP)
  addObjectives(f)
  f.rewards = CreateFrame("Frame", nil, f.detail)
  f.rewards:SetSize(DETAIL_W, 1)
  f.cards, f.captions = QP.Pool(f.rewards, QP.Card), QP.Pool(f.rewards, QP.Caption)
  f.lay = { holder = f.rewards, cards = f.cards, captions = f.captions, perRow = QL.PER_ROW }
end

-- The buttons along the bottom of the details side.
QL.BUTTONS = { { "track", L["Track"], QL.ToggleTrack }, { "share", L["Share"], QL.Share }, { "abandon", L["Abandon"], QL.Abandon }, { "map", L["Map"], QL.ShowOnMap } }

-- The details buttons' gap and width: all of them span the details column exactly.
QL.BUTTON_GAP = T.SPACE.gap
QL.BUTTON_W = (DETAIL_W - (#QL.BUTTONS - 1) * QL.BUTTON_GAP) / #QL.BUTTONS

-- One details button: it runs its action on the chosen quest. Abandon is the danger kind.
local function addButton(f, spec, x)
  local b = ns.DialogButton(f, spec[2], QL.BUTTON_W, spec[1] == "abandon" and "danger" or nil)
  b:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", DETAIL_X + x, T.SPACE.pad)
  b:SetScript("OnClick", ns.Guard("click quest log button", function() if QL.details then spec[3](QL.details) end end))
  f.buttons[spec[1]] = b
end

-- A zone header made on demand: a collapsible section header (capitals and a chevron); a click folds the
-- zone it shows or opens it.
local function makeZone(parent)
  local zone
  zone = W.SectionHeader(parent, "", { collapsible = true, width = QL.LIST_W - ZONE_X, onToggle = function(folded) QL.Fold(zone.zone, folded) end })
  return zone
end

-- A quest line's tooltip: its title in full, which the line cuts short beside the XP. None in a fight, where it would
-- cover the screen mid-pull (as the tracker's).
local function showTitleTip(b)
  if not GameTooltip or ns.InCombat() then return end
  local r, g, bl = T.RGB("text")
  GameTooltip:SetOwner(b, "ANCHOR_RIGHT")
  GameTooltip:SetText(b.text:GetText(), r, g, bl, 1, true)
  GameTooltip:Show()
end

-- A quest line made on demand: a QP.Line that shows its title in full on hover.
local function makeLine(parent)
  local b = QP.Line(parent)
  QP.OnHover(b, ns.Guard("quest log title tooltip", showTitleTip), ns.Guard("quest log title tooltip", function() if GameTooltip then GameTooltip:Hide() end end))
  return b
end

-- The quest list's scroll area, its line and zone pools, and the line an empty log shows instead.
local function addList(f)
  f.listScroll, f.list = scrollArea(f, LIST_X, QL.LIST_W, LIST_H)
  f.lines, f.zones, f.buttons = QP.Pool(f.list, makeLine), QP.Pool(f.list, makeZone), {}
  f.empty = T.Text(f.list:CreateFontString(nil, "OVERLAY"), "label", "muted")
  f.empty:SetPoint("TOPLEFT", f.list, "TOPLEFT", 0, 0)
  f.empty:SetWidth(QL.LIST_W)
  f.empty:SetJustifyH("LEFT")
  f.empty:SetText(QL.EMPTY)
end

-- Builds the window (hidden, opaque), closed by Escape. Once a session: the module's Enable makes it movable
-- through its scope.
function QL.Build()
  local f = T.Panel(CreateFrame("Frame", "Vanguard_QuestLog", UIParent), { alpha = T.ALPHA.opaque, shadow = true })
  f:EnableMouse(true)
  f:SetSize(QL.W, QL.H)
  f:SetFrameStrata("HIGH")
  f:SetClampedToScreen(true)
  addTop(f)
  addList(f)
  addDetails(f)
  QL.frame = f
  QL.Finish(f)
end

-- Where the details buttons that are not Abandon start (units from the column's left): they end at its right edge.
local RIGHT_X = DETAIL_W - (#QL.BUTTONS - 1) * QL.BUTTON_W - (#QL.BUTTONS - 2) * QL.BUTTON_GAP

-- The details buttons: Abandon alone at the far left of the details column, the others in a row ending at its
-- right edge (the footer rule of docs/THEME.md); the window is kept in front of the group board (ns.KeepInFront)
-- and starts hidden.
function QL.Finish(f)
  local i = 0
  for _, spec in ipairs(QL.BUTTONS) do
    local far = spec[1] == "abandon"
    addButton(f, spec, far and 0 or RIGHT_X + i * (QL.BUTTON_W + QL.BUTTON_GAP))
    if not far then i = i + 1 end
  end
  ns.KeepInFront(f)
  f:Hide()
end

-- The list ----------------------------------------------------------------------------------------

-- A quest line was clicked: with a chat box open, Shift-click puts its link there and nothing else; else Ctrl-click marks or
-- unmarks it for Abandon (not one the game won't let you abandon); else show the quest, and Shift-click also tracks or untracks it.
local function pickQuest(id)
  if QP.TryQuestLink(id) then return end
  if IsControlKeyDown() then
    QL.marked[id] = QL.CanAbandon(id) and not QL.marked[id] or nil
    return QL.Select(QL.selected)
  end
  QL.Select(id)
  if IsShiftKeyDown() and QL.details then QL.ToggleTrack(QL.details) end
end

-- Folds a zone's quests away (or opens them again) and redraws the list.
function QL.Fold(zone, folded)
  QL.collapsed[zone] = folded or nil
  QL.Refresh()
end

-- A quest's line: its title in the level's color (a check in the good color when ready to turn in); a click shows it.
local function questSpec(e)
  return { id = e.id, text = QP.Titled(e.level, e.title, e.id), icon = e.ready and T.Icon("Check") or nil, tint = "good", color = { QP.LevelColor(e.level) }, select = function() pickQuest(e.id) end }
end

-- A zone header at y (ZONE_GAP lower unless it is the first): its name in capitals, its chevron folded or open;
-- returns where the next entry starts.
local function paintZone(f, e, y)
  y = y > 0 and y + ZONE_GAP or y
  local zone = f.zones.Next()
  zone.zone = e.title
  zone:SetText(QP.Plain(e.title))
  zone:SetCollapsed(QL.collapsed[e.title] == true)
  zone:SetPoint("TOPLEFT", f.list, "TOPLEFT", ZONE_X, -y)
  zone:Show()
  return y + zone:GetHeight()
end

-- A quest line at y, the list's width (no numbers in the log); returns where the next entry starts.
local function paintQuest(f, e, y, i)
  local b, spec = f.lines.Next(), questSpec(e)
  b:SetPoint("TOPLEFT", f.list, "TOPLEFT", 0, -y)
  b:SetWidth(QL.LIST_W)
  QP.PaintLine(b, i, spec)
  b.text:SetText(spec.text)
  local xp = QL.XP(e.id)
  b.xp:SetText(xp > 0 and QP.XPText(xp) or "")
  b:SetScript("OnClick", ns.Guard("click quest log line", function(self) self.spec.select() end))
  return y + QP.LINE_H
end

-- Lays the entries out from the top, a zone header or a quest line each; returns how tall the list is.
local function paintList(f, entries)
  local y = 0
  for i, e in ipairs(entries) do y = (e.header and paintZone or paintQuest)(f, e, y, i) end
  return y
end

-- The id of the first quest among the entries (nil when there is none).
local function firstQuest(entries)
  for _, e in ipairs(entries) do
    if e.id then return e.id end
  end
end

-- The quest to show: the chosen one while the log still has it (a quest under a folded zone is not among the
-- entries and stays chosen), else the first one listed.
local function chosen(entries)
  local kept = QL.selected and ns.GetModule("QuestTracker").LogIndex(QL.selected)
  return kept and QL.selected or firstQuest(entries)
end

-- Redraws the list, and shows the chosen quest (the first one when none is chosen yet, or the chosen one has left).
function QL.Refresh()
  local f, entries = QL.frame, QL.Entries()
  QL.ForgetGoneMarks()
  local count = QL.Count()
  f.count:SetText(ns.Format(count == 1 and L["{count} quest"] or L["{count} quests"], { count = count }))
  f.empty:SetShown(#entries == 0)
  f.whereNext:SetShown(ns.ModuleLive("Path"))
  f.lines.Reset()
  f.zones.Reset()
  f.listScroll:Fit(paintList(f, entries))
  QL.Select(chosen(entries))
end

-- Details -----------------------------------------------------------------------------------------

-- A quest's reward items split into its choices and what it gives anyway, in their order.
local function splitRewards(rewards)
  local choices, fixed = {}, {}
  for _, item in ipairs(rewards) do table.insert(item.kind == "choice" and choices or fixed, item) end
  return choices, fixed
end

-- The reward sections under the objectives, each caption over its cards two to a row, then the money line.
-- Returns the height of the reward rows.
local function renderRewards(f, d)
  f.rewards:SetPoint("TOPLEFT", f.findGroup:IsShown() and f.findGroup or f.history, "BOTTOMLEFT", 0, -REWARDS_GAP)
  local choices, fixed = splitRewards(d.rewards)
  local rewardsH = QP.LayoutRewards(f.lay, QP.ReceiveSections(choices, fixed))
  f.money:SetPoint("TOPLEFT", f.rewards, "TOPLEFT", 0, -rewardsH - (rewardsH > 0 and QP.GAP or 0) - MONEY_GAP)
  f.money:SetText(d.money)
  return rewardsH
end

-- Fills a row's progress bar from its count ("3/8"): shown while the objective is not done.
local function paintProgress(row, count, done)
  local have, need = (count or ""):match("^(%d+)/(%d+)$")
  row.bar:SetMinMaxValues(0, math.max(tonumber(need) or 1, 1))
  row.bar:SetValue(tonumber(have) or 0)
  row.bar:SetShown(have ~= nil and not done)
end

-- Fills an objective row from { text, done }: a check and muted text when done, else the text, its count and a bar.
local function paintObjective(row, o)
  local label, count = QP.SplitCount(o.text)
  row.full = o.text
  row.label:SetText(label)
  row.count:SetText(count or "")
  T.Color(row.label, o.done and "muted" or "text")
  T.Color(row.count, o.done and "muted" or "text2")
  row.mark:SetShown(o.done == true)
  paintProgress(row, count, o.done)
  row:Show()
end

-- Places the objectives box under its header, the needs line under the box and the history line under that,
-- each with its gap only when there is something to separate; returns the gaps added.
local function placeObjectives(f, rows, needs, history)
  local boxGap = rows > 0 and T.SPACE.tight or 0
  local needsGap, historyGap = needs ~= "" and TITLE_GAP or 0, history ~= "" and TITLE_GAP or 0
  f.objectiveBox:SetPoint("TOPLEFT", f.objectives, "BOTTOMLEFT", 0, -boxGap)
  f.needs:SetPoint("TOPLEFT", f.objectiveBox, "BOTTOMLEFT", 0, -needsGap)
  f.history:SetPoint("TOPLEFT", f.needs, "BOTTOMLEFT", 0, -historyGap)
  return boxGap + needsGap + historyGap
end

-- The objectives' header: "Objectives" over their rows, "Failed" in the danger colour for a quest that failed
-- (its rows left out), nothing for a quest without objectives.
local function objectivesHeader(f, d, rows)
  f.objectives:SetText(d.failed and L["Failed"] or rows > 0 and L["Objectives"] or "")
  T.Color(f.objectives, d.failed and "bad" or "text2")
end

-- One row per objective in the objectives box, which takes their height.
local function renderObjectiveRows(f, shown)
  f.objectiveRows.Reset()
  for i, o in ipairs(shown) do
    local row = f.objectiveRows.Next()
    row:SetPoint("TOPLEFT", f.objectiveBox, "TOPLEFT", 0, -(i - 1) * QP.LINE_H)
    paintObjective(row, o)
  end
  f.objectiveBox:SetHeight(#shown * QP.LINE_H)
end

-- The objectives as rows under their header, then the needs line and the quest history line under them.
-- Returns the gaps placeObjectives leaves between them.
local function renderObjectives(f, d)
  local shown = d.failed and {} or d.objectives
  renderObjectiveRows(f, shown)
  objectivesHeader(f, d, #shown)
  QP.PaintNeeds(f.needs, d.needs or "", d.short)
  f.history:SetText(d.done or "")
  return placeObjectives(f, #shown, d.needs or "", d.done or "")
end

-- The details buttons: Track or Untrack, Share and Abandon only when you can (Abandon also while quests are
-- marked, since it then abandons those, not the chosen one).
local function renderButtons(f, d)
  for _, b in pairs(f.buttons) do b:SetShown(d ~= nil) end
  if not d then return end
  f.buttons.track.text:SetText(d.watched and L["Untrack"] or L["Track"])
  local marked = QL.MarkedCount()
  f.buttons.abandon.text:SetText(marked > 0 and ns.Format(L["Abandon {count}"], { count = marked }) or L["Abandon"])
  if d.shareable then f.buttons.share:Enable() else f.buttons.share:Disable() end
  if d.abandonable or marked > 0 then f.buttons.abandon:Enable() else f.buttons.abandon:Disable() end
end

-- Marks the chosen quest's line in the list.
local function markChosen(f)
  for i = 1, f.lines.used do
    local b = f.lines[i]
    QP.Mark(b, b.spec.id ~= nil and (b.spec.id == QL.selected or QL.marked[b.spec.id] == true))
  end
end

-- How tall the details side's contents are: title, text, objectives, reward rows and the money line, with their gaps.
-- objectiveGaps and rewardsH are what renderObjectives and renderRewards return.
local function detailHeight(f, objectiveGaps, rewardsH)
  local h = f.questTitle:GetStringHeight() + TITLE_GAP + f.text:GetStringHeight() + TEXT_GAP + f.objectives:GetStringHeight() + f.objectiveBox:GetHeight() + objectiveGaps + f.needs:GetStringHeight() + f.history:GetStringHeight() + REWARDS_GAP
  return h + rewardsH + (rewardsH > 0 and QP.GAP or 0) + MONEY_GAP + f.money:GetStringHeight() + MONEY_GAP
end

-- Shows Find a group for a quest the group board knows the dungeon of (while the board runs); the height it adds.
local function renderFindGroup(f, d)
  local GB = ns.ModuleLive("GroupBoard") and ns.GetModule("GroupBoard")
  f.findGroup.dungeon = GB and GB.QuestDungeon(d.id) or nil
  f.findGroup:SetShown(f.findGroup.dungeon ~= nil)
  return f.findGroup.dungeon and TITLE_GAP + f.findGroup:GetHeight() or 0
end

-- Fills the details side with a quest and sizes its scroll to fit.
local function renderDetails(f, d)
  f.questTitle:SetText(QP.Titled(d.level, d.title, d.id))
  f.text:SetText(QP.Plain(d.text))
  local objectiveGaps = renderObjectives(f, d) + renderFindGroup(f, d)
  local rewardsH = renderRewards(f, d)
  f.detailScroll:Fit(detailHeight(f, objectiveGaps, rewardsH))
end

-- Shows a quest on the details side (or nothing, when it's gone from the log).
-- Another quest starts at the top; the same one, redrawn, keeps its scroll.
function QL.Select(id)
  local f, d = QL.frame, id and QL.Details(id)
  local changed = id ~= QL.selected
  QL.selected, QL.details = d and id or nil, d
  if changed then f.detailScroll:ScrollTo(0) end
  markChosen(f)
  f.detail:SetShown(d ~= nil)
  renderButtons(f, d)
  if d then renderDetails(f, d) end
end
