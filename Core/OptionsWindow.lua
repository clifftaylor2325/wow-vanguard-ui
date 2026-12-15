-- The options window: a header bar (logo, search, profile, close), icon
-- navigation on the left (pages in groups: COMBAT, WORLD), the
-- current page as cards of setting rows (it scrolls when long), and a footer
-- that says when a reload is needed. Up and Down walk the pages, Tab and
-- Shift-Tab the rows, Enter or Space presses the row. Pages and their rows
-- come from Core/Options.lua, its area files and modules' own pages.

local ADDON, ns = ...

local L = ns.L

local T, W, O = ns.Theme, ns.Widgets, ns.Options

local WIDTH, HEIGHT, NAV_WIDTH = 780, 600, 176

-- How tall the window opens on a big screen: this share of the screen's height (never under HEIGHT), and at least
-- this much of the screen left free.
local FIT = { share = 0.75, margin = 50 }
-- The header bar is centred on the title line (T.CONTROL.inset down, where every window's title and close button sit);
-- the footer bar holds a standalone button (T.BUTTON_H) with air above and below.
local HEAD, FOOT = 2 * T.CONTROL.inset, T.BUTTON_H + 14
-- The crest beside the wordmark (T.LOGO.header), a nav icon, and the dot that marks a page or a row with a changed
-- setting (units); and how far the nav dims a page the search misses.
local LOGO, NAV_ICON, DOT, DIM = T.LOGO.header, 16, 6, 0.35
-- Right of a page: its scroll thumb sits T.SPACE.col out from the view (ns.ScrollView) and T.SPACE.col in from the window's edge.
-- It is the window's right margin too (style guide A3): the cards, the page bar and the footer's buttons end on it.
local VIEW_RIGHT = 2 * T.SPACE.col
-- A card's width (the page is T.SPACE.col in from the nav), its inset (T.SPACE.col: a card inside a window) and its
-- inside width (what a card title or a note spans, the inset kept on both sides).
local CARD_WIDTH, PAD = WIDTH - NAV_WIDTH - T.SPACE.col - VIEW_RIGHT, T.SPACE.col
local INNER = CARD_WIDTH - 2 * PAD
-- The air above and below a wrapped caption or note; a text line's height; how far above a found row a jump scrolls
-- (the card's title and a little air).
local AIR, LINE, JUMP_ABOVE = 6, 20, 40
-- Height of each row kind (Core/OptionsPreview.lua and modules add theirs with O.AddRowKind): a check, cycle or
-- slider row is a list row (T.ROW.height); a button row has a standalone button (T.BUTTON_H) with 3 units of air
-- each side; a module row two lines, or taller when its name or description wraps further (see rowHeight); a group
-- label (subhead) its small line with SUBHEAD.above over it and SUBHEAD.below under it (style guide A7: closer to its
-- own rows than to the group above; SUBHEAD.first over one that opens its card, under the card's title).
local SUBHEAD = { above = 20, first = T.SPACE.tight, line = 12, below = AIR }
local ROW_HEIGHT = { check = T.ROW.height, cycle = T.ROW.height, slider = T.ROW.height, button = T.BUTTON_H + 6, text = LINE,
  module = 54, subhead = SUBHEAD.first + SUBHEAD.line + SUBHEAD.below }
-- Row kinds laid out edge to edge in a card (the rest are indented).
local FULL_WIDTH = { check = true, cycle = true, slider = true, swatches = true, module = true, profile = true, newprofile = true }
-- Row kinds that take the height of their wrapped caption (a module row, its description too).
local GROWS = { check = true, cycle = true, slider = true, module = true }
-- Where a row kind keeps its setter; the setting's default, if the row has one, comes right after it.
local SETTER_AT = { check = 4, cycle = 5, slider = 5 }

local window
local pages, widgets = {}, {}
-- Each page's rows as the search reads them, kept while the window is open (O.RebuildPage drops a page's).
local rowCache = {}
local needsReload = false
-- What the footer's notice says while a change waits for the reload (O.ProfileReplaced words it more strongly).
local reloadNotice = L["Some changes need a reload"]
-- True while every row is being refreshed at once (the nav's dots are marked once after).
local quiet = false

-- Rows ---------------------------------------------------------------------------------------

-- Under a module's name, what the module does: a sentence, so body size in the muted tier, never the small labels'
-- size (style guide H5).
local function addDescription(r, text, width)
  r.desc = T.Text(r:CreateFontString(nil, "OVERLAY"), "label", "muted")
  r.desc:SetPoint("TOPLEFT", r.label, "BOTTOMLEFT", 0, -T.SPACE.tight)
  r.desc:SetJustifyH("LEFT")
  r.desc:SetWidth(width - 62)
  r.desc:SetText(text)
end

-- Places the own-switch note's box on the name's line, from just after the name as it measures now (a font change moves
-- it) to a gap before the row's reload tag in the tag column (dressRow adds it once the row is built), else to the
-- caption's end, so the note (T.FitText) shrinks, then ends in "..." there (the row's tooltip says it in full).
local function placeOwnSwitch(r)
  r.ownSwitchBox:ClearAllPoints()
  r.ownSwitchBox:SetPoint("LEFT", r.label, "LEFT", math.min(r.label:GetStringWidth(), r.label:GetWidth()) + T.SPACE.gap, 0)
  if r.tag then r.ownSwitchBox:SetPoint("RIGHT", r.tag, "LEFT", -T.SPACE.gap, 0) else r.ownSwitchBox:SetPoint("RIGHT", r.label, "RIGHT") end
end

-- The own-switch note: quiet small text on one line in a box that placeOwnSwitch keeps clear of the switch.
local function makeOwnSwitch(r)
  r.ownSwitchBox = CreateFrame("Frame", nil, r)
  r.ownSwitchBox:SetHeight(1)
  r.ownSwitch = T.FitText(T.Text(r:CreateFontString(nil, "OVERLAY"), "small", "muted"), r.ownSwitchBox, 0)
  r.ownSwitch:SetJustifyH("LEFT")
end

-- Greys a module's row while a module it requires is off: its name in the disabled tier, its switch faded (a click
-- jumps to that module's row instead, moduleSetter).
local function greyIfWaiting(r, name)
  local waiting = ns.ModuleMissingParent(name) ~= nil
  T.Color(r.label, waiting and "disabled" or "text")
  r.track:SetAlpha(waiting and T.ALPHA.unavailable or T.ALPHA.opaque)
end

-- Beside a module's name, a quiet note (O.ModuleNote): the module is on but its own switch inside is off, its switch
-- waits for the fight to end, or it needs a module that is off (the row greyed).
local function addOwnSwitchNote(r, name)
  if not O.HasModuleNote(name) then return end
  makeOwnSwitch(r)
  local refresh = r.Refresh
  -- The switch's own refresh, then the note, read again each time (the own switch is on another page), placed after
  -- the name and its tag (before the text, which is fitted to the box as it is placed).
  r.Refresh = function(self)
    refresh(self)
    placeOwnSwitch(self)
    self.ownSwitch:SetText(O.ModuleNote(name) or "")
    greyIfWaiting(self, name)
  end
  r:Refresh()
end

-- A module row's setter: while a module it requires is off, a click jumps to that module's row instead of switching.
local function moduleSetter(row)
  return function(v)
    local parent = ns.ModuleMissingParent(row[7])
    if parent then return O.JumpToModule(parent) end
    row[4](v)
    O.MarkChanged(O.current)
  end
end

-- How wide a row's control reaches in from the control column's right end: the column (W.COLUMN), or more where a
-- dropdown widened to hold its longest choice or segments packed to their labels run past it.
function O.ControlSpan(w)
  local span, segments = W.COLUMN, -T.SPACE.tight
  if w.dropdown then span = math.max(span, w.dropdown:GetWidth()) end
  for _, s in ipairs(w.segments or {}) do segments = segments + s:GetWidth() + T.SPACE.tight end
  return math.max(span, segments)
end

-- How far down a module row its name's first line is centred: the row's air, then half the name's line (style guide
-- A6: the switch and the reload tag centre on it, not on the two-line row).
function O.TitleLine(r)
  return AIR + math.ceil(select(2, r.label:GetFont()) / 2) + 1
end

-- A module's switch: its name (and the own-switch note), and under it what the module does; the switch on the name's
-- line.
local function moduleRow(parent, row, width)
  local r = W.Check(parent, row[2], row[3], moduleSetter(row), width)
  r:SetHeight(ROW_HEIGHT.module)
  r.label:ClearAllPoints()
  r.label:SetPoint("TOPLEFT", T.SPACE.gap, -AIR)
  r.track:ClearAllPoints()
  r.track:SetPoint("RIGHT", r, "TOPRIGHT", -W.COLUMN_INSET, -O.TitleLine(r))
  addDescription(r, row[6], width)
  addOwnSwitchNote(r, row[7])
  return r
end

-- Disables a button row (the themed button's disabled look) while its enabled() says false.
local function followEnabled(b)
  if b.enabled() == true then b:Enable() else b:Disable() end
end

-- A button's least width (units; style guide W2: as wide as its label and its air, at least this) and the air a label
-- keeps each side.
local BUTTON = { min = 96, air = 12 }

-- The width a button's label takes as drawn (it follows the font and the text size), with its air each side.
local function labelNeed(b)
  return math.ceil(T.FullWidth(b.text)) + 2 * BUTTON.air
end

-- The width a line of buttons shares (style guide W2), with the lines it runs on from (line.run, when a run of buttons
-- takes more than one line, so their edges stack in columns): the widest label's need, at least BUTTON.min. W2 keeps a
-- button inside the control column, but the text-fit rule wins: a label that needs more takes it, up to the card's
-- inside.
local function lineWidth(line)
  local width = BUTTON.min
  for _, l in ipairs(line.run or { line }) do
    for _, b in ipairs(l) do width = math.max(width, labelNeed(b)) end
  end
  return math.min(width, INNER)
end

-- A run of button lines: lines of buttons one under another, sharing one width (kept on a table: this file is at the
-- top-level locals limit).
O.ButtonRun = {}

-- Whether every line of a run of buttons still fits inside the card at the run's shared width.
function O.ButtonRun.Fits(run)
  local width = lineWidth(run[1])
  for _, l in ipairs(run) do
    if #l * width + (#l - 1) * T.SPACE.gap > INNER then return false end
  end
  return true
end

-- Lays a line of buttons (O.PlaceButton) on its card at its y, at the shared width, each label fitted to its button
-- (T.FitText: one too long shrinks, then is cut short): right to left from the card's inside right edge, where the
-- control column ends, so the last (the main action) sits at the edge; a danger line's one button at the card's left
-- instead (style guide A2, G7).
function O.LayoutLine(line)
  local width, inset = lineWidth(line), line.card.buttonInset or PAD
  for i, b in ipairs(line) do
    b:SetWidth(width)
    T.Refit(b.text)
    b:ClearAllPoints()
    local x = (#line - i) * (width + T.SPACE.gap)
    if line.danger then b:SetPoint("TOPLEFT", line.card, "TOPLEFT", inset, -line.y) else b:SetPoint("TOPRIGHT", line.card, "TOPRIGHT", -inset - x, -line.y) end
  end
end

-- A button row's refresh: its line fits its labels again, then the row follows its enabled() (if any), read again
-- each time.
local function refitButton(b)
  if b.line then O.LayoutLine(b.line) end
  if b.enabled then followEnabled(b) end
end

-- A button row: { "button", label, onClick, enabled, danger = true }; enabled (optional) disables it while it says
-- false; a danger row's button (one that throws work away, and asks first itself) wears the danger label, a
-- secondary's look with its label in bad. Placed on a line of buttons (O.PlaceButton), whose buttons share one width
-- that fits their labels.
local function buttonRow(c, r)
  local b = W.Button(c, r[2], r[3], BUTTON.min)
  if r.danger then T.Color(b.text, "bad") end
  T.FitText(b.text, b, BUTTON.air)
  b.card, b.enabled, b.danger, b.Refresh = c, r[4], r.danger, refitButton
  c.buttons = c.buttons or {}
  c.buttons[#c.buttons + 1] = b
  b:Refresh()
  return b
end

-- A text row { "text", words, tier }: a line in label text2 (a status line), or with tier "note" (a note under the row
-- it explains) or "empty" (an empty-state line: what would fill the list) in label muted, a sentence never being set
-- in the small labels' size (style guide H5); it wraps to the card's inside width, as far from the right edge as it
-- starts from the left (its row grows to fit; see rowHeight).
local function textRow(c, r)
  local fs = W.Text(c, r[2])
  if r[3] == "note" or r[3] == "empty" then T.Text(fs, "label", "muted") end
  fs:SetWidth(INNER - O.Indent(r))
  return fs
end

-- Row kind -> builder(parent, row, width) returning the widget.
local BUILDERS = {
  -- One builder per row kind; each returns the widget it made.
  -- Header rows are card titles (groupRows), not widgets.
  text = textRow,
  check = function(c, r, w) return W.Check(c, r[2], r[3], r[4], w) end,
  button = buttonRow,
  cycle = function(c, r, w) return W.ColumnChoice(c, r[2], r[3], r[4], r[5], w) end,
  slider = function(c, r, w) return W.Slider(c, r[2], r[3], r[4], r[5], w) end,
  module = moduleRow,
}

do
  -- A soft line one screen pixel thick along a group label's top, parting its group from the one above.
  local function subheadRule(h)
    h.rule = T.Tint(h:CreateTexture(nil, "ARTWORK"), "softEdge")
    h.rule:SetTexture(T.WHITE)
    h.rule:SetPoint("TOPLEFT")
    h.rule:SetPoint("TOPRIGHT")
    h.rule:SetHeight(T.Pixel(h))
  end

  -- A group label inside a card { "subhead", words }: small muted capitals (W.SectionHeader) at the foot of its row,
  -- SUBHEAD.below over the first row of its group, with a soft line at the row's top unless it opens the card (that one
  -- has only SUBHEAD.first over it). It does nothing when pressed, so the keyboard skips it.
  function BUILDERS.subhead(c, r)
    local h = W.SectionHeader(c, r[2], { width = INNER })
    local opens = not (c.rows and c.rows[1] ~= r)
    h.grownHeight = (opens and SUBHEAD.first or SUBHEAD.above) + SUBHEAD.line + SUBHEAD.below
    h:SetHeight(h.grownHeight)
    h.text:ClearAllPoints()
    h.text:SetPoint("BOTTOMLEFT", 0, SUBHEAD.below)
    h:Disable()
    if not opens then subheadRule(h) end
    return h
  end
end

-- Adds a row kind: builder(parent, row, width) returns the widget; height is its row height; full (optional) lays it
-- edge to edge in its card, as a switch is, instead of indented (a kind re-added without it keeps what it had).
function O.AddRowKind(kind, builder, height, full)
  BUILDERS[kind] = builder
  ROW_HEIGHT[kind] = height
  if full then FULL_WIDTH[kind] = true end
end

-- Changed from the default ------------------------------------------------------------------

-- A page's or a tab's changed-setting mark: a small round dot in the accent.
local function changedDot(parent)
  local t = T.Tint(parent:CreateTexture(nil, "OVERLAY"), "accent")
  t:SetTexture(T.Texture("Dot"))
  t:SetSize(DOT, DOT)
  return t
end

-- The reset dot's tooltip, where the client has one: what a click does, then the default in the row's words.
local function dotTooltip(d)
  if not GameTooltip then return end
  GameTooltip:SetOwner(d, "ANCHOR_RIGHT")
  GameTooltip:SetText(L["Changed from the default. Click to put it back."])
  GameTooltip:AddLine(ns.Format(L["Default: {value}"], { value = d.defaultText }), T.RGB("text2"))
  GameTooltip:Show()
end

-- The label of the choice holding this value, if one does.
local function choiceLabel(choices, value)
  for _, choice in ipairs(choices) do
    if choice[1] == value then return choice[2] end
  end
end

-- A row's default as the row shows values: On or Off, the slider's text, or the choice's label.
local function defaultText(w, kind, initial)
  if kind == "check" then return initial and L["On"] or L["Off"] end
  if kind == "slider" then return w.format(initial) end
  return choiceLabel(w.choices, initial) or tostring(initial)
end

-- The reset arrow's side, and its button's size: the arrow sits in the card's margin, left of the row's caption (units,
-- on the spacing scale: style guide A7). The arrow is 8 so it stands clear of the card's edge and of the caption,
-- centred in the 12 units between them (at 10 it touched the card's edge: Cliff's Town and gear, 0.9.16).
O.RESET = { icon = 8, width = 12, height = 16, x = -4 }

-- The reset arrow itself, centered on its button, in the accent.
local function resetMark(d)
  local mark = T.Tint(d:CreateTexture(nil, "OVERLAY"), "accent")
  mark:SetTexture(T.Icon("Reset"))
  mark:SetSize(O.RESET.icon, O.RESET.icon)
  mark:SetPoint("CENTER")
  return mark
end

-- A small accent reset arrow left of a row's caption; clicking it puts the default back.
local function resetDot(w, set, initial)
  local d = CreateFrame("Button", nil, w)
  d:SetSize(O.RESET.width, O.RESET.height)
  d:SetPoint("LEFT", O.RESET.x, 0)
  d.mark = resetMark(d)
  d:SetScript("OnClick", ns.Guard("click reset setting", function() set(initial); T.Sound("off"); w:Refresh() end))
  d:SetScript("OnEnter", ns.Guard("reset dot tip", dotTooltip))
  d:SetScript("OnLeave", ns.Guard("reset dot tip", function() if GameTooltip then GameTooltip:Hide() end end))
  return d
end

-- A row's setter, getter and default: nil where its kind has none. The kind's SETTER_AT index holds the setter,
-- the getter sits just before it and the default just after.
local function setterOf(row)
  local at = SETTER_AT[row[1]]
  return at and row[at]
end

-- The function that reads a row's setting (see setterOf), or nil.
local function getterOf(row)
  local at = SETTER_AT[row[1]]
  return at and row[at - 1]
end

-- A row's default (see setterOf), which may be false; nil where the row has none.
local function defaultOf(row)
  local at = SETTER_AT[row[1]]
  return at and row[at + 1]
end

-- Whether a row with a default holds another value now. A row whose getter fails counts as unchanged (kept in
-- /vg errors), so one broken row costs its own card and dot, never the window.
local function rowChanged(row)
  local initial = defaultOf(row)
  if initial == nil then return false end
  local ok, now = ns.Try("read options row", getterOf(row))
  return ok and now ~= initial
end

-- Whether any of the rows differs from its default.
local function anyChanged(rows)
  for _, row in ipairs(rows) do
    if rowChanged(row) then return true end
  end
  return false
end

-- A row changed or was reset: its page's tab and fold dots and its reset button follow (unless every row is being
-- refreshed).
local function rowRefreshed(w)
  if quiet or not w.card then return end
  O.MarkChanged(w.card.child.pageKey)
  if w.card.child.resetButton then w.card.child.resetButton:Refresh() end
end

-- Gives a row with a default its reset dot, shown while the setting differs from the default, and a slider its default
-- tick.
local function markChanges(w, row)
  local initial = defaultOf(row)
  if initial == nil then return end
  w.reset = resetDot(w, setterOf(row), initial)
  w.reset.defaultText = defaultText(w, row[1], initial)
  if row[1] == "slider" then W.DefaultTick(w, initial) end
  local refresh = w.Refresh
  -- The row's own refresh, then the dot: shown while changed, in the current accent; then the page's dot.
  w.Refresh = function(self) refresh(self) self.reset:SetShown(rowChanged(row)) T.Tint(self.reset.mark, "accent") rowRefreshed(self) end
  w:Refresh()
end

-- Notes on settings -------------------------------------------------------------------------

-- The note on a row's setting now (O.SettingNote, from Modules/SituationsBanner.lua: a setting
-- a recording can't hold), or nil. The setting is the one its getter is tagged with (O.Tag).
local function noteOf(row)
  local module, key = O.SettingOf(getterOf(row))
  return module and O.SettingNote and O.SettingNote(module, key) or nil
end

-- Shows a row's note while it has one: as a further line under the row's own tip (a hint or the reload line, which
-- showRowTip has shown first and which still holds, since the setting still changes the base profile), else as its
-- tooltip.
local function noteTooltip(w)
  local note = noteOf(w.row)
  if not note or not GameTooltip then return end
  if w.row.tip then
    GameTooltip:AddLine(note, T.RGB("warn"))
  else
    GameTooltip:SetOwner(w, "ANCHOR_RIGHT")
    GameTooltip:SetText(note)
  end
  GameTooltip:Show()
end

-- Hides the note's tooltip.
local function hideNote()
  if GameTooltip then GameTooltip:Hide() end
end

-- Gives a tagged setting's row its note: the tooltip on hover, and a muted caption while it has one.
local function addNote(w, row)
  local getter = getterOf(row)
  if not (getter and O.SettingOf(getter) and w.label) then return end
  w.row = row
  w:HookScript("OnEnter", ns.Guard("row note", noteTooltip))
  w:HookScript("OnLeave", ns.Guard("row note", hideNote))
  local refresh = w.Refresh
  -- The row's own refresh, then its caption: muted while the setting has a note.
  w.Refresh = function(self) refresh(self) T.Color(self.label, noteOf(row) and "muted" or "text") end
  w:Refresh()
end

-- Shows a row's tip, then its own-switch note (while it has one) as a second line: the note on the row may be cut
-- short beside a long name, and here it reads in full.
-- A row that keeps a hint (row.hint) shows its caption first, then the tip, as the note under it once read.
local function showRowTip(w, row)
  local note, why = w.ownSwitch and w.ownSwitch:GetText() or "", O.WhyGreyed(w)
  if not GameTooltip or not (row.tip or note ~= "" or why) then return end
  GameTooltip:SetOwner(w, "ANCHOR_RIGHT")
  GameTooltip:SetText((row.hint or not row.tip) and row[2] or row.tip, nil, nil, nil, nil, true)
  if row.hint then GameTooltip:AddLine(row.tip, T.RGB("text2")) end
  if note ~= "" then GameTooltip:AddLine(note, T.RGB("text2")) end
  if why then GameTooltip:AddLine(why, T.RGB("text2"), true) end
  GameTooltip:Show()
end

-- Gives a row that carries a tip (row.tip) that tip as its tooltip on hover, a module row with a note beside its name
-- (a live module's has no reload tip) its name and the note in full, and a dependent row (O.Under) or a button that
-- can be disabled (row.why) its caption and, while greyed, why (O.WhyGreyed). The row is kept on the widget (w.tipRow) so keyboard focus shows the same
-- tooltip (style guide review, finding 5: hints moved into tooltips).
local function addTip(w, row)
  if not (row.tip or w.ownSwitch or row.why or (row.under and w.label)) then return end
  w.tipRow = row
  if w.SetMotionScriptsWhileDisabled then w:SetMotionScriptsWhileDisabled(true) end
  w:HookScript("OnEnter", ns.Guard("show row tip", function() showRowTip(w, row) end))
  w:HookScript("OnLeave", ns.Guard("hide row tip", hideNote))
end

-- The tag a row whose setting applies on reload wears after its caption, by row kind (a module's switch, which never
-- builds or unbuilds a module until the reload, has room to say so in full), and the line its tip gains.
local RELOAD_TAG, RELOAD_TIP = { module = L["Reload to apply"], setting = L["reload"] }, L["Takes effect after /reload."]

local addMarks
do
  -- The marks of a row's caption: the hint mark's size and the air before each mark. A reload tag ends a gap left of the
  -- control column (style guide A6), so a card's tags stand in one column, right-aligned, and a caption keeps the room
  -- up to them; a control wider than the column (O.ControlSpan) moves it left to clear it.
  local MARK = { hint = 10, gap = T.SPACE.gap }

  -- A small ? after the caption of a row that keeps a hint in its tooltip (the note that stood under it).
  local function hintMark(w)
    w.hintMark = T.Tint(w:CreateTexture(nil, "OVERLAY"), "text2")
    w.hintMark:SetTexture(T.Icon("Help", MARK.hint))
    w.hintMark:SetSize(MARK.hint, MARK.hint)
    return w.hintMark
  end

  -- A small muted tag after the caption of a row whose setting applies on reload, and a line in its tip.
  local function reloadTag(w, row)
    w.tag = T.Text(w:CreateFontString(nil, "OVERLAY"), "small", "muted")
    w.tag:SetText(RELOAD_TAG[row[1]] or RELOAD_TAG.setting)
    row.tip = row.tip and (row.tip .. "\n" .. RELOAD_TIP) or RELOAD_TIP
    return w.tag
  end

  -- How wide a mark is: a tag's text as measured, the hint's texture as sized.
  local function markWidth(mark)
    return mark.GetStringWidth and mark:GetStringWidth() or mark:GetWidth()
  end

  -- Lines the marks up just after the caption, left to right. A caption of fixed width gives up their room first.
  local function placeMarks(w, marks)
    local room = 0
    for _, mark in ipairs(marks) do room = room + markWidth(mark) + MARK.gap end
    if w.fixedLabel then w.label:SetWidth(w.label:GetWidth() - room) end
    local x = math.min(w.label:GetStringWidth(), w.label:GetWidth()) + MARK.gap
    for _, mark in ipairs(marks) do
      mark:SetPoint("LEFT", w.label, "LEFT", x, 0)
      x = x + markWidth(mark) + MARK.gap
    end
  end

  -- Puts a row's reload tag in the tag column, on its caption's first line (O.TitleLine for a module row's name at its
  -- top; any other caption is centred on its row), and ends a caption of fixed width a gap before it.
  local function placeTag(w)
    local x = W.COLUMN_INSET + O.ControlSpan(w) + MARK.gap
    if w.desc then w.tag:SetPoint("RIGHT", w, "TOPRIGHT", -x, -O.TitleLine(w)) else w.tag:SetPoint("RIGHT", w, "RIGHT", -x, 0) end
    local _, _, _, left = w.label:GetPoint(1)
    local room = w:GetWidth() - (left or 0) - x - markWidth(w.tag) - MARK.gap
    if w.fixedLabel then w.label:SetWidth(math.min(w.label:GetWidth(), room)) end
  end

  -- Gives a row's caption its marks: the tag of a setting that applies on reload, in the tag column, then the ? of a
  -- row with a hint, just after the caption.
  function addMarks(w, row)
    if not w.label then return end
    if row.reload then reloadTag(w, row) placeTag(w) end
    if row.hint then placeMarks(w, { hintMark(w) }) end
  end
end

-- Tells O.ROW_HOVER's functions when the mouse enters or leaves a row, and when the row hides under it (the window
-- closing), as leaving. Moving onto the row's own control (a slider, a dropdown) is not leaving: the row's OnLeave fires
-- then, so a leave counts only once the mouse is off the row, and the controls' OnLeave asks the same; a part that took
-- no mouse (a switch's track) keeps taking none, so its clicks still reach the row. A row drawn as plain text (a font
-- string) has no hover: the client gives font strings and textures OnEnter too, but no children, so only a frame counts.
function O.WatchHover(w, row)
  if not w:IsObjectType("Frame") then return end
  -- Tells each function whether the mouse is over the row now.
  local function tell(over)
    for _, fn in ipairs(O.ROW_HOVER) do fn(row, over) end
  end
  -- A leave of the row or one of its controls: still over the row is still there.
  local function left() tell(ns.IsTrue(w:IsMouseOver())) end
  w:HookScript("OnEnter", ns.Guard("row hover", function() tell(true) end))
  w:HookScript("OnLeave", ns.Guard("row hover", left))
  for _, child in ipairs({ w:GetChildren() }) do ns.HookKeepingMouse(child, "OnLeave", ns.Guard("row hover", left)) end
  w:HookScript("OnHide", ns.Guard("row hover", function() tell(false) end))
end

-- Gives a row its reset dot (a setting with a default), its caption's marks (hint and reload tag), its tip and its note
-- (a tagged setting; last, so the note shows under the tip), then its hover told to other files (O.ROW_HOVER). A choice row's
-- dropdown keeps the control column's width (style guide A1) unless its longest choice would be cut there: then it
-- widens into the caption's spare room first, and the marks take theirs from what is left.
local function dressRow(w, row)
  if row.isReset then w.card.child.resetButton = w end
  markChanges(w, row)
  W.WidenDropdown(w)
  addMarks(w, row)
  addTip(w, row)
  addNote(w, row)
  O.Lead(w, row)
  O.WatchHover(w, row)
end

-- Dependent rows (style guide G3) -----------------------------------------------------------

-- A row that only matters while a switch above it is on (O.Under) sits one indent step further in per step of depth,
-- and greys while that switch is off: its caption in the disabled tier, its control faded and deaf to clicks and keys.
O.INDENT = T.SPACE.pad

-- How far in a row sits for its depth under switches above it.
function O.Indent(row)
  return (row and row.under or 0) * O.INDENT
end

-- Why a row is greyed, for its tooltip (style guide C2: anything greyed says why, and what would free it): a dependent
-- row names the switch that frees it, a disabled button row says its row.why (words, or a function giving them); nil
-- while it is free.
function O.WhyGreyed(w)
  if w.greyed then return ns.Format(L["Turn on {name} to change this."], { name = w.parent.caption }) end
  local why = w.enabled and not w:IsEnabled() and w.source.why
  if type(why) == "function" then return why() end
  return why or nil
end

-- The parts of a row that take the mouse (a slider's track, a dropdown, segments, Show when chips) and those that
-- only show its value; both fade while it is greyed.
function O.RowParts(w)
  local parts = {}
  for _, key in ipairs({ "track", "dropdown", "value" }) do parts[#parts + 1] = w[key] end
  for _, s in ipairs(w.segments or w.chips or {}) do parts[#parts + 1] = s end
  return parts
end

-- Greys a dependent row while its switch is off (or itself greyed), frees it while on; its caption goes back to the
-- text tier, or the muted one of a locked slider or a setting with a note (a recording can't hold it).
function O.ShowUnder(w)
  local parent = w.parent
  w.greyed = not (parent.get() and not parent.greyed)
  if w.SetEnabled then w:SetEnabled(not w.greyed) end
  for _, part in ipairs(O.RowParts(w)) do
    part:SetAlpha(w.greyed and T.ALPHA.unavailable or T.ALPHA.opaque)
    if part.SetEnabled then part:SetEnabled(not w.greyed) part:EnableMouse(not w.greyed) end
  end
  local hushed = (w.locked and w.locked()) or (w.row and noteOf(w.row))
  T.Color(w.label, w.greyed and "disabled" or (hushed and "muted") or "text")
end

-- Lists a dependent row on its switch, whose refresh then refreshes it too (a click on the switch greys or frees it).
function O.AddDependent(parent, w)
  if not parent.dependents then
    local refresh = parent.Refresh
    parent.dependents = {}
    -- The switch's own refresh, then its dependent rows'.
    parent.Refresh = function(self) refresh(self) for _, d in ipairs(self.dependents) do d:Refresh() end end
  end
  table.insert(parent.dependents, w)
end

-- Hangs a dependent row on its switch: greyed or freed now and after each refresh of its own.
function O.Hang(w, parent)
  local refresh = w.Refresh
  w.parent = parent
  -- The row's own refresh, then its greyed or free look.
  w.Refresh = function(self) refresh(self) O.ShowUnder(self) end
  O.AddDependent(parent, w)
  O.ShowUnder(w)
end

-- Notes a built row as the card's lead at its depth (a switch the rows under it may hang on), and hangs a dependent
-- control row on the switch one step up. A note under a switch is only set in.
function O.Lead(w, row)
  local depth = row.under or 0
  w.card.leads = w.card.leads or {}
  w.card.leads[depth] = w
  local parent = depth > 0 and w.card.leads[depth - 1]
  if parent and parent.get and w.label and w.Refresh then O.Hang(w, parent) end
end

-- Cards --------------------------------------------------------------------------------------

-- A new card for a header row (its title, its English, which O.TAB_GROUPS names, and its pick: one of a set of cards
-- shown one at a time, Core/OptionsTabs.lua) or for the rows before the first header (untitled).
local function newCard(row)
  local header = row[1] == "header"
  return { title = header and row[2] or nil, english = header and row.english or nil, pick = header and row.pick or nil,
    count = header and row.count or nil, rows = {} }
end

-- Adds a row to its card, listing the card with its first row (so a header with no rows under it, a heading over
-- the cards after it, makes no card).
local function addRow(cards, card, row)
  if #card.rows == 0 then cards[#cards + 1] = card end
  table.insert(card.rows, row)
end

-- Splits rows into cards: each header starts one; rows before the first header make an untitled card. The page's
-- reset row goes in cards.reset (the footer holds it), a row marked bar (the Modules page's Show choice) in cards.bar
-- (the page bar holds it). A card with essential rows also gets them as card.shown and the rest as card.folded
-- (Core/OptionsFold.lua); card.rows stays whole, for the dots.
local function groupRows(rows)
  local cards, card = {}, nil
  for _, row in ipairs(rows) do
    if row.isReset then cards.reset = row
    elseif row.bar then cards.bar = row
    elseif row[1] == "header" then card = newCard(row)
    else card = card or newCard(row) addRow(cards, card, row) end
  end
  O.Fold.Partition(cards)
  return cards
end

-- The card's title along its top, in the type scale's card title step (T.ROLES.cardTitle, above the body text and the
-- small capitals of its group labels), with a count after it when the card has one (count(), read again on each
-- refresh: the Modules page's "10 of 11 on"); returns where rows start.
local function addCardTitle(card, title, count)
  card.header = W.SectionHeader(card, title, { width = INNER, count = count and count() or nil })
  T.Text(card.header.text, "cardTitle", "text")
  card.header:SetText(title)
  card.header:SetPoint("TOPLEFT", PAD, -PAD)
  card.title, card.count = card.header.text, count
  return PAD + card.header:GetHeight()
end

-- A row's height: its kind's, except a note or a switch with a long caption, which take the height of their wrapped text
-- (with a little air), a module row also its description, and a row that grew to fit its parts (w.grownHeight: the
-- visibility chips in lines).
local function rowHeight(w, kind)
  if w.grownHeight then return math.max(ROW_HEIGHT[kind] or T.ROW.height, w.grownHeight) end
  if kind == "text" then return math.max(ROW_HEIGHT.text, w:GetStringHeight() + AIR) end
  if kind == "module" then return math.max(ROW_HEIGHT.module, 2 * AIR + w.label:GetStringHeight() + T.SPACE.tight + w.desc:GetStringHeight()) end
  if GROWS[kind] and w.label then return math.max(ROW_HEIGHT[kind], w.label:GetStringHeight() + 2 * AIR) end
  return ROW_HEIGHT[kind] or T.ROW.height
end

-- A row's height, also given to a row that grows with its caption, so the caption and its control centre in the room
-- the row takes.
local function placeHeight(w, kind)
  local h = rowHeight(w, kind)
  if GROWS[kind] then w:SetHeight(h) end
  return h
end

-- Lays every line of a run of buttons at the run's shared width.
function O.ButtonRun.Layout(run)
  for _, l in ipairs(run) do O.LayoutLine(l) end
end

-- Starts a line of buttons at y with b on it, carrying on the run of the line before (follows, when not a danger line)
-- while every line of it still fits at the shared width, else starting a run of its own.
function O.ButtonRun.Start(card, b, y, follows)
  local line = { card = card, y = y, danger = b.danger, b }
  line.run = follows and follows.run or {}
  line.run[#line.run + 1] = line
  if not O.ButtonRun.Fits(line.run) then
    line.run[#line.run] = nil
    line.run = { line }
  end
  card.line, b.line = line, line
  O.ButtonRun.Layout(line.run)
end

-- Puts a button on the line of buttons its card is filling (it then sits on that line's y; the line keeps its width
-- shared) while the run still fits inside the card, else starts a line at y. A danger button starts a line of its own,
-- which nothing joins. Returns the y below.
function O.PlaceButton(card, b, y)
  local line = card.line
  local joins = line and not (b.danger or line.danger)
  if joins then
    line[#line + 1] = b
    if O.ButtonRun.Fits(line.run) then b.line, b.pageY = line, line.y O.ButtonRun.Layout(line.run) return y end
    line[#line] = nil
  end
  O.ButtonRun.Start(card, b, y, joins and line or nil)
  return y + placeHeight(b, "button")
end

-- Places one built row at y in its card (a full-width row at the card's tight inset, another at its pad, a dependent
-- row an indent further in; a button on a line of buttons, O.PlaceButton); returns the y below it.
function O.PlaceRow(card, w, kind, y)
  if kind == "button" then return O.PlaceButton(card, w, y) end
  card.line = nil
  w:SetPoint("TOPLEFT", card, "TOPLEFT", (FULL_WIDTH[kind] and T.SPACE.tight or PAD) + O.Indent(w.source), -y)
  return y + placeHeight(w, kind)
end

-- Builds a card's rows top to bottom from y; returns the y below them. Each
-- row keeps its card, its caption and where it sits in the card (for search and the keyboard).
local function placeRows(card, rows, y)
  for _, row in ipairs(rows) do
    local w = BUILDERS[row[1]](card, row, (row.width or CARD_WIDTH - 2 * T.SPACE.tight) - O.Indent(row))
    w.card, w.caption, w.pageY, w.source = card, row[2], y, row
    dressRow(w, row)
    widgets[#widgets + 1] = w
    y = O.PlaceRow(card, w, row[1], y)
  end
  return y
end

-- Stacks a sheet's cards top to bottom, T.SPACE.gap apart (each card keeps where it starts, card.top, for scrolling to
-- its rows), and sizes the sheet to them. A card of a pick shows only while it is the one picked.
function O.LayoutSheet(sheet)
  local y = 0
  for _, card in ipairs(sheet.cards) do
    card:SetShown(O.Picked(card.pick))
    card:SetPoint("TOPLEFT", sheet, "TOPLEFT", 0, -y)
    card.top = y
    if card:IsShown() then y = y + card.height + T.SPACE.gap end
  end
  sheet.height = math.max(y - T.SPACE.gap, 1)
  sheet:SetHeight(sheet.height)
end

-- Lays a card's sheet out again after its fold opened or closed, and fits the view to it when it is the one shown.
local function refitCard(card)
  local view, sheet = pages[card.child.pageKey], card.sheet
  card:SetHeight(card.height)
  O.LayoutSheet(sheet)
  if view and view.sheets[view.tab] == sheet then view:Fit(sheet.height) end
end

-- Builds a card's folded rows under their "More settings" line (hidden unless the fold is open); returns the y below
-- the card's rows as the fold leaves them now.
local function placeFold(card, spec, y)
  local line, below = O.Fold.Line(card, spec, y)
  widgets[#widgets + 1] = line
  line.card, line.pageY, card.refit = card, y, refitCard
  local first = #widgets + 1
  local bottom = placeRows(card, spec.folded, below)
  O.Fold.Adopt(card, line, { unpack(widgets, first) }, { closed = below, open = bottom })
  return card.height - T.SPACE.gap
end

-- One card (a raised panel), its rows under its title (none on the untitled card that leads a page). Keeps its rows
-- and height. Its essential rows come first, then the fold line over the rest.
local function fillCard(card, spec)
  local top = spec.title and addCardTitle(card, spec.title, spec.count) or PAD
  local bottom = placeRows(card, spec.shown, top)
  card.height = (spec.folded and placeFold(card, spec, bottom) or bottom) + T.SPACE.gap
  card:SetHeight(card.height)
end

-- A card on its sheet for the page whose scroll child is `child`, built to its place, or, when a row fails to build,
-- left as far as it got (its failure is kept in /vg errors) with no rows to read.
local function buildCard(sheet, child, spec)
  local card = T.Panel(CreateFrame("Frame", nil, sheet), { raised = true })
  card:SetPoint("TOPLEFT")
  card:SetWidth(CARD_WIDTH)
  card.child, card.rows, card.height, card.pick, card.name = child, spec.rows, PAD, spec.pick, spec.title
  card:SetHeight(PAD)
  if not ns.Try("build options card", fillCard, card, spec) then card.rows = {} end
  return card
end

-- Builds one card on a sheet, and lists it with the sheet and the page (view.cards), its rows with the sheet's
-- (sheet.rows, for its tab's changed dot).
function O.SheetCard(view, sheet, spec)
  local card = buildCard(sheet, view.child, spec)
  card.sheet, sheet.cards[#sheet.cards + 1], view.cards[#view.cards + 1] = sheet, card, card
  for _, row in ipairs(card.rows) do sheet.rows[#sheet.rows + 1] = row end
end

-- One sheet: what a tab shows (or the whole page, on a page without tabs), its cards stacked in the scroll child.
function O.BuildSheet(view, spec)
  local sheet = CreateFrame("Frame", nil, view.child)
  sheet:SetPoint("TOPLEFT")
  sheet:SetWidth(CARD_WIDTH)
  sheet.child, sheet.cards, sheet.rows, sheet.tabName = view.child, {}, {}, spec.name
  for _, cardSpec in ipairs(spec.specs) do O.SheetCard(view, sheet, cardSpec) end
  O.LayoutSheet(sheet)
  return sheet
end

-- Tabs ---------------------------------------------------------------------------------------

-- A page's tab strip (one tab per sheet, on one row in a well, the rest under More): a tab's height, the air either side
-- of its name, the room between tabs, where the tab's changed dot sits in from its right edge, the well's inset round
-- the tabs, and the More tab's arrow.
local TAB = { height = T.CONTROL_H + 4, pad = 12, gap = 2, dot = 4, inset = 2, arrow = 10 }
-- The strip's More tab and its layout (a table, not locals: this file is close to its limit on top-level locals), and
-- the tab each page showed last (its name), kept while the game runs, so a page opens again on it.
local strip = { last = {} }

-- Shows on the More tab the name of the shown tab while that tab is one of those under More (the More tab then the
-- selected one), else "More".
function strip.refreshMore(view)
  local more = view.more
  if not more then return end
  local under = view.tab ~= nil and view.tab > view.fit
  more.text:SetText(under and view.sheets[view.tab].tabName or L["More"])
  T.Refit(more.text)
  T.SetChecked(more, under)
  T.Tab(more)
  T.Color(more.text, under and "text" or "text2")
end

-- Shows one sheet of a page (its tab marked, the others plain) at the top of the view, scrolled to the top.
local function showSheet(view, index)
  view.tab = index
  for i, sheet in ipairs(view.sheets) do
    sheet:SetShown(i == index)
    if sheet.tab then T.SetChecked(sheet.tab, i == index) T.Tab(sheet.tab) T.Color(sheet.tab.text, i == index and "text" or "text2") end
  end
  if view.more then strip.place(view) end
  strip.last[view.child.pageKey] = view.sheets[index].tabName
  view:Fit(view.sheets[index].height)
  view:ScrollTo(0)
end

-- Shows the sheet holding row w on its page (nothing changes when it shows already, or when w sits in the page bar),
-- its fold opened first when w is folded away and its card picked when it is one of a pick.
local function showCardOf(view, w)
  O.Fold.Reveal(w)
  if w.card and not O.Picked(w.card.pick) then O.Pick(w.card.pick, view) end
  local index = w.card and w.card.sheet and w.card.sheet.index
  if index and index ~= view.tab then showSheet(view, index) end
end

-- Shows the card `pick` names in its set, in place of the one shown (every card of the set stays built): the sheets of
-- the page that holds it (view, else the one shown) lay out again, the view fits the shown sheet, and the picker reads
-- the new pick.
function O.Pick(pick, view)
  O.PICKED[pick.set] = pick.index
  view = view or pages[O.current]
  if not (view and view.sheets) then return end
  for _, sheet in ipairs(view.sheets) do O.LayoutSheet(sheet) end
  view:Fit(view.sheets[view.tab].height)
  O.Refresh()
end

-- Where a row's widget sits in its page's scroll (its card's place in the sheet, then its own in the card), in units.
function O.RowTop(w)
  return (w.card.top or 0) + w.pageY
end

-- Sizes a tab to its name at the font and Text size now, with its air each side, never wider than the strip.
local function sizeTab(tab)
  tab:SetWidth(math.min(CARD_WIDTH, math.ceil(T.FullWidth(tab.text)) + 2 * TAB.pad))
end

-- A tab's name, in text2 until it is the shown tab, kept `inset` in from each side (the changed dot's room unless
-- given), so a name a little wider than measured still shows whole; one wider than its tab shrinks, then is cut
-- (T.FitText).
local function tabLabel(tab, name, inset)
  tab.text = T.Text(tab:CreateFontString(nil, "OVERLAY"), "label", "text2")
  tab.text:SetText(name)
  sizeTab(tab)
  T.FitText(tab.text, tab, inset or TAB.dot + DOT)
end

-- One tab: the sheet's name (shrunk, then cut short, when it is wider than the strip), the flat tab look (T.Tab: the
-- shown one lifted in the well on controlHover, the style guide's page tabs), and a changed dot while a setting on its
-- sheet differs from its default.
local function addTab(view, sheet)
  local tab = CreateFrame("Button", nil, view.strip)
  tab:SetHeight(TAB.height)
  tabLabel(tab, sheet.tabName)
  tab.changed = changedDot(tab)
  tab.changed:SetPoint("RIGHT", -TAB.dot, 0)
  tab:SetScript("OnClick", ns.Guard("click options tab", function() T.Sound("page") showSheet(view, sheet.index) end))
  sheet.tab = T.Tab(tab, { flat = true, fill = "controlHover" })
end

-- The room the More tab's name keeps each side: its arrow, the changed dot, the gap between them and their air.
strip.MORE_INSET = TAB.dot + DOT + TAB.gap + TAB.arrow

-- The More tab after the last tab on the strip's row, for the tabs that don't fit on it: a click opens their menu
-- (W.ToggleMenu, its choices the tabs' places and names), a pick shows that tab. Its arrow at its right, the changed
-- dot before it.
function strip.addMore(view)
  local more = CreateFrame("Button", nil, view.strip)
  more:SetHeight(TAB.height)
  tabLabel(more, L["More"], strip.MORE_INSET)
  more.arrow = T.Tint(more:CreateTexture(nil, "OVERLAY"), "text2")
  more.arrow:SetTexture(T.Icon("Down"))
  more.arrow:SetSize(TAB.arrow, TAB.arrow)
  more.arrow:SetPoint("RIGHT", -TAB.dot, 0)
  more.changed = changedDot(more)
  more.changed:SetPoint("RIGHT", more.arrow, "LEFT", -TAB.gap, 0)
  strip.wireMore(view, more)
end

-- The More tab's menu: its choices (filled by strip.placeMore), the shown tab as the current one, a pick showing it.
function strip.wireMore(view, more)
  more.choices, more.get = {}, function() return view.tab end
  -- A pick from the menu shows that tab.
  more.set = function(index) T.Sound("page") showSheet(view, index) end
  more:SetScript("OnClick", ns.Guard("click options more", W.ToggleMenu))
  view.more = T.Tab(more, { flat = true, fill = "controlHover" })
end

-- How many tabs, in order, fit on the strip's row within `room` units, each after the one before and its gap.
function strip.within(view, room)
  local x = 0
  for i, sheet in ipairs(view.sheets) do
    x = x + sheet.tab:GetWidth()
    if x > room then return i - 1 end
    x = x + TAB.gap
  end
  return #view.sheets
end

-- The More tab's width: the name it wears now ("More", or the hidden tab it shows) and its arrow, with its inset each
-- side, never wider than the well (style guide A5: it keeps no room for a name it does not wear).
function strip.moreWidth(view)
  return math.min(math.ceil(T.FullWidth(view.more.text)) + 2 * strip.MORE_INSET, CARD_WIDTH - 2 * TAB.inset)
end

-- How many tabs show on the strip's row, and the More tab's width (0 with none): all of them when they fit, else as
-- many as leave room for More after them.
function strip.fit(view, room)
  local count = #view.sheets
  if strip.within(view, room) == count then return count, 0 end
  local width = strip.moreWidth(view)
  return strip.within(view, room - width - TAB.gap), width
end

-- Lays the first `count` tabs left to right in the well and hides the rest; returns where the next would start.
function strip.placeRow(view, count)
  local x, after = TAB.inset, TAB.inset
  for i, sheet in ipairs(view.sheets) do
    sheet.tab:SetShown(i <= count)
    sheet.tab:SetPoint("TOPLEFT", view.strip, "TOPLEFT", x, -TAB.inset)
    x = x + sheet.tab:GetWidth() + TAB.gap
    if i <= count then after = x end
  end
  return after
end

-- Sizes the More tab and puts it straight after the last tab on the row, at x (hidden at width 0), and fills its menu
-- with the tabs it holds.
function strip.placeMore(view, width, x)
  local more = view.more
  more:SetShown(width > 0)
  more:SetWidth(math.max(width, 1))
  more:ClearAllPoints()
  more:SetPoint("TOPLEFT", view.strip, "TOPLEFT", x, -TAB.inset)
  more.choices = {}
  for i = view.fit + 1, #view.sheets do more.choices[#more.choices + 1] = { i, view.sheets[i].tabName } end
  strip.refreshMore(view)
end

-- Sizes the tabs to their names and lays them out on the strip's one row; those that don't fit go under More, which,
-- while it shows one of them, is as wide as that tab's name (fewer tabs may then fit beside it).
function strip.place(view)
  for _, sheet in ipairs(view.sheets) do sizeTab(sheet.tab) end
  view.more.text:SetText(L["More"])
  local count, width = strip.fit(view, CARD_WIDTH - 2 * TAB.inset)
  local shown = view.tab or 1
  if width > 0 and shown > count then view.more.text:SetText(view.sheets[shown].tabName) count, width = strip.fit(view, CARD_WIDTH - 2 * TAB.inset) end
  view.fit = count
  strip.placeMore(view, width, strip.placeRow(view, count))
end

-- Shows each tab's changed dot while a setting on its sheet differs from its default, in the current accent, and the
-- More tab's while one of the tabs it holds shows one; and each fold's dot.
local function markTabs(view)
  local under = false
  for i, sheet in ipairs(view.sheets) do
    if sheet.tab then sheet.tab.changed:SetShown(anyChanged(sheet.rows)) T.Tint(sheet.tab.changed, "accent") end
    under = under or (view.fit ~= nil and i > view.fit and sheet.tab.changed:IsShown())
  end
  for _, card in ipairs(view.cards) do
    if card.fold then O.Fold.Refresh(card) end
    if card.count then card.header.count:SetText(card.count()) end
  end
  if view.more then view.more.changed:SetShown(under) T.Tint(view.more.changed, "accent") end
end

-- The sheet a page opens on: the one with the name it showed last, else the first.
local function openingSheet(view)
  for i, sheet in ipairs(view.sheets) do
    if sheet.tabName ~= nil and sheet.tabName == strip.last[view.child.pageKey] then return i end
  end
  return 1
end

-- A caption whose English ends in " (reload)": the window shows that as a tag beside the caption instead.
local RELOAD_SUFFIX = " (reload)"
-- What a reload caption keeps before its last bracket, half-width or full-width (Chinese, Korean): a translation
-- keeps the reload words in a bracket at its end.
local LAST_BRACKET = { "^(.*)%(.-%)$", "^(.*)（.-）$" }

-- The caption without its last bracket (the reload words, in any language), or as it is when no bracket ends it.
local function withoutReload(caption)
  for _, pattern in ipairs(LAST_BRACKET) do
    local kept = caption:match(pattern)
    if kept then return (kept:gsub("%s+$", "")) end
  end
  return caption
end
O.WithoutReload = withoutReload

-- Notes a row's English caption (row.english, for the search), moves a setting row's reload bracket from its
-- caption to row.reload (the tag), and names the row (O.NameRow: a renamed row's old caption is its tip, without the
-- bracket). The English says whether it has one, so a translated caption loses its bracket too.
local function moveReload(row)
  if type(row[2]) ~= "string" then return end
  row.english = row.english or ns.English(row[2])
  if setterOf(row) and row.english:sub(-#RELOAD_SUFFIX) == RELOAD_SUFFIX then
    row[2], row.english, row.reload = withoutReload(row[2]), row.english:sub(1, -#RELOAD_SUFFIX - 1), not O.AppliesLive(setterOf(row))
  end
  O.NameRow(row)
  if row.tip and ns.English(row.tip):sub(-#RELOAD_SUFFIX) == RELOAD_SUFFIX then row.tip = withoutReload(row.tip) end
end

-- Whether a row has a default to go back to.
local function hasDefault(row)
  return defaultOf(row) ~= nil
end

-- Puts back the default of every changed row in the list, then refreshes the window.
local function resetRows(rows)
  for _, row in ipairs(rows) do
    if hasDefault(row) and rowChanged(row) then setterOf(row)(defaultOf(row)) end
  end
  O.Refresh()
end

-- The "Reset this page" button row: after asking, every changed setting on the page goes back to its default.
local function resetPageRow(page, rows)
  local ask = ns.Format(L["Put the settings on the {page} page back to their defaults?"], { page = page.title })
  return { "button", L["Reset this page"], function()
    O.AskForProfile(ask, L["Reset"], function() resetRows(rows) end)
  end, function() return anyChanged(rows) end, isReset = true, why = L["Nothing to reset: no setting on this page is changed."] }
end

-- Whether a row is a hint: a note ({ "text", words, "note" }) under a setting (or under a hint folded into one), which
-- the setting's tooltip carries instead, a ? after its caption saying so. A note marked intro leads into the rows
-- under it, so it stays a line.
function O.IsHint(row, above)
  return row[1] == "text" and row[3] == "note" and not row.intro and above ~= nil and setterOf(above) ~= nil
end

-- Adds a note's words to the tip of the setting it stood under; several notes join, one per line.
function O.FoldHint(above, words)
  above.tip = above.tip and (above.tip .. "\n" .. words) or words
  above.hint = true
end

-- A copy of a page's row list, each row copied too, "(reload)" moved off each caption, each hint folded into the
-- setting above it (O.IsHint): a page may hand back the same tables at every opening (Click casting's), and the
-- window's own marks (the reload tag, the tip) must not pile up in them.
local function copiedRows(page)
  local rows = {}
  for _, source in ipairs(page.rows()) do
    local row, above = {}, rows[#rows]
    for key, value in pairs(source) do row[key] = value end
    moveReload(row)
    if O.IsHint(row, above) then O.FoldHint(above, row[2]) else rows[#rows + 1] = row end
  end
  return rows
end

-- A page's rows as the window uses them (copiedRows), and a reset button for a page that has settings with defaults
-- (it sits in the page's bar, beside its title).
local function preparedRows(page)
  local rows, defaults = copiedRows(page), false
  for _, row in ipairs(rows) do defaults = defaults or hasDefault(row) end
  if defaults then rows[#rows + 1] = resetPageRow(page, rows) end
  return rows
end

-- A page's rows, read once per opening of the window (for its nav dot, the
-- search and building it) rather than per search keystroke.
local function rowsOf(page)
  rowCache[page.key] = rowCache[page.key] or preparedRows(page)
  return rowCache[page.key]
end

-- A page's rows for the search (Core/OptionsSearch.lua), and whether one differs from its default.
O.RowsOf, O.RowChanged, O.ChangedDot = rowsOf, rowChanged, changedDot
-- The function that reads a row's setting, or nil (Core/OptionsSearch.lua finds a module's settings by it).
O.GetterOf = getterOf
-- The function that writes a row's setting, or nil (Modules/ChangeHistory.lua undoes a change through it).
O.SetterOf = setterOf

-- Pages --------------------------------------------------------------------------------------

-- The bar along the top of a page, with the page's title along it (cut short at the bar's end).
local function addPageBar(view, page)
  local bar = CreateFrame("Frame", nil, window)
  bar:SetPoint("TOPLEFT", NAV_WIDTH + T.SPACE.col, -(HEAD + T.SPACE.col))
  bar:SetSize(CARD_WIDTH, T.BUTTON_H)
  bar.child, view.bar = view.child, bar
  bar.title = T.Text(bar:CreateFontString(nil, "OVERLAY"), "display", "text")
  bar.title:SetPoint("LEFT")
  bar.title:SetPoint("RIGHT")
  bar.title:SetJustifyH("LEFT")
  bar.title:SetWordWrap(false)
  bar.title:SetText(page.title)
end

-- A page-wide control at the right of the page's bar (the Modules page's Show choice), the title then cut short a gap
-- before it.
local function addBarRow(bar, row)
  if not row then return end
  row.width = math.floor(CARD_WIDTH / 2)
  placeRows(bar, { row }, 0)
  local w = widgets[#widgets]
  w:ClearAllPoints()
  w:SetPoint("RIGHT", bar, "RIGHT")
  bar.title:SetPoint("RIGHT", w, "LEFT", -T.SPACE.gap, 0)
end

-- The page's Reset this page button: a quiet button sized to its label in the window's footer, at the right, left of
-- where the Reload now button shows (style guide H4: rare and it throws work away, so not beside the page's name). Its
-- frame (view.foot) shows with the page. Built after the cards, so it is the last row the keyboard's Tab reaches.
local function addReset(view, reset)
  view.foot = CreateFrame("Frame", nil, window.footer)
  view.foot.child, view.foot.buttonInset = view.child, 0
  view.foot:SetSize(1, T.BUTTON_H)
  if not reset then return end
  placeRows(view.foot, { reset }, 0)
  view.foot.button = view.foot.buttons[1]
  view.foot:SetWidth(view.foot.button:GetWidth())
  O.PlaceFoot(view)
end

-- The tab strip under the page bar: a well (a control's inset, rounded, with the soft edge) holding a
-- tab per sheet and the More tab; empty (and a unit tall) on a page without tabs.
local function addTabStrip(view)
  view.strip = CreateFrame("Frame", nil, window)
  view.strip:SetPoint("TOPLEFT", view.bar, "BOTTOMLEFT", 0, -T.SPACE.gap)
  view.strip:SetSize(CARD_WIDTH, 1)
  if #view.sheets < 2 then return end
  T.Panel(view.strip, { inset = true, control = true, noSheen = true }):SetHeight(TAB.height + 2 * TAB.inset)
  for _, sheet in ipairs(view.sheets) do addTab(view, sheet) end
  strip.addMore(view)
  strip.place(view)
end

-- A page's bar, sheets (O.Sheets: one per tab, each card guarded), reset button and tab strip, its tabs' and
-- folds' changed dots marked.
local function placePage(view, page, specs)
  addPageBar(view, page)
  addBarRow(view.bar, specs.bar)
  local sheets = O.Sheets(page.key, specs)
  for i, spec in ipairs(sheets) do view.sheets[i] = O.BuildSheet(view, spec) view.sheets[i].index = i end
  addReset(view, specs.reset)
  addTabStrip(view)
  markTabs(view)
end

-- Builds a page's sheets in its view, one shown at a time under its tab (the one it showed last), with its bar and
-- strip. A failure is kept in /vg errors and never leaves the quiet flag set.
local function placeCards(view, page)
  local specs = groupRows(rowsOf(page))
  quiet = true
  view.cards, view.sheets = {}, {}
  ns.Try("build options page", placePage, view, page, specs)
  quiet = false
  if #view.sheets > 0 then showSheet(view, openingSheet(view)) end
end

-- Shows or hides a built page: its view, its bar and its tab strip.
local function showView(view, shown)
  view:SetShown(shown)
  view.bar:SetShown(shown)
  view.strip:SetShown(shown)
  view.foot:SetShown(shown)
end

-- A page: the shared scroll view (ns.ScrollView: the T.SCROLL thumb, soft edges, the wheel) right of the nav, under
-- the page's bar and tab strip, holding the card its tab shows.
local function buildPage(page)
  local view = ns.ScrollView(window, { width = CARD_WIDTH })
  view.child.pageKey, view.textScale, view.font = page.key, T.Settings().textScale, (T.Font())
  placeCards(view, page)
  view:SetPoint("TOPLEFT", view.strip, "BOTTOMLEFT", 0, view.strip:GetHeight() > 1 and -T.SPACE.gap or 1 - T.SPACE.gap)
  view:SetPoint("BOTTOMRIGHT", -VIEW_RIGHT, FOOT + T.SPACE.col)
  return view
end

-- Header, nav and footer ---------------------------------------------------------------------

-- A full-width raised bar, `height` tall, along the top or bottom edge; its corners on the inner side (under the header,
-- over the footer) are square, so a rounded look does not notch where it meets the window's straight sides.
local function bar(f, edge, height)
  local inner = edge == "TOP" and { BOTTOMLEFT = true, BOTTOMRIGHT = true } or { TOPLEFT = true, TOPRIGHT = true }
  local b = T.Panel(CreateFrame("Frame", nil, f), { raised = true, square = inner })
  b:SetHeight(height)
  b:SetPoint(edge .. "LEFT")
  b:SetPoint(edge .. "RIGHT")
  return b
end

-- The width of the header's profile picker (units).
local PROFILE_WIDTH = 150

-- Every profile as a dropdown choice.
local function profileChoices()
  local out = {}
  for _, n in ipairs(ns.ProfileNames()) do out[#out + 1] = { n, ns.Format(L["Profile: {profile}"], { profile = n }) } end
  return out
end

local profileDropdown

do
  -- The picker's box shows the bare profile name, so a long one keeps the whole box (its menu rows say "Profile: ").
  local function showProfileName(d)
    d.text:SetText(ns.SelectedProfileName())
  end

  -- The picker's tooltip: the full profile name, for one the box still cuts.
  local function profileTip(d)
    if not GameTooltip then return end
    GameTooltip:SetOwner(d, "ANCHOR_BOTTOM")
    GameTooltip:SetText(ns.Format(L["Profile: {profile}"], { profile = ns.SelectedProfileName() }))
    GameTooltip:Show()
  end

  -- The profile picker: picking one switches on reload (the Profiles page follows through ns.OnProfileStaged).
  function profileDropdown(parent)
    local d = W.Dropdown(parent, profileChoices, ns.SelectedProfileName, function(v) ns.PickProfile(v) end, PROFILE_WIDTH)
    d.Refresh = showProfileName
    d:HookScript("OnEnter", ns.Guard("profile picker tip", profileTip))
    d:HookScript("OnLeave", ns.Guard("profile picker tip", function() if GameTooltip then GameTooltip:Hide() end end))
    d:Refresh()
    return d
  end
end

-- Enter in the search box: opens the first page that matches and jumps to the row.
local function searchEnter(self)
  self:ClearFocus()
  if O.hits and O.hits[1] then O.HideHits() O.OpenHit(O.hits[1]) return end
  if not (O.matches and O.matches[1]) then return end
  O.Show(O.matches[1])
  O.JumpTo(self:GetText())
end

-- The title: the wordmark, the addon's name in the brand's serif face and gold (the wordmark role), right of the crest.
local function addTitle(f)
  f.title = T.Text(f.header:CreateFontString(nil, "OVERLAY"), "wordmark", "brandGold")
  f.title:SetPoint("LEFT", f.logo, "RIGHT", T.SPACE.gap, 0)
  f.title:SetText(L["Vanguard"])
end

-- The header: the crest and the wordmark, search, profile, and the close button where every window has it (T.PlaceClose).
local function addHeader(f)
  f.header = bar(f, "TOP", HEAD)
  f.logo = T.PaintedLogo(f.header, LOGO)
  f.logo:SetPoint("LEFT", T.SPACE.pad, 0)
  addTitle(f)
  f.close = T.PlaceClose(T.CloseButton(CreateFrame("Button", nil, f.header)), f)
  f.close:SetScript("OnClick", ns.Guard("click close options", function() O.Hide() end))
end

-- The width of the header's search box (units).
local SEARCH_WIDTH = 190

-- The word that says the header's picker is the profile (style guide H4), in small muted capitals before its box, so
-- the box keeps its whole width for the name.
function O.AddProfileLabel(f)
  f.profileLabel = T.Text(f.header:CreateFontString(nil, "OVERLAY"), "section", "muted")
  f.profileLabel:SetPoint("RIGHT", f.profile, "LEFT", -T.SPACE.gap, 0)
  T.SetText(f.profileLabel, L["Profile"])
end

-- Search and profile (its label before it), right of the title.
local function addHeaderControls(f)
  f.profile = profileDropdown(f.header)
  f.profile:SetPoint("RIGHT", f.close, "LEFT", -T.SPACE.gap, 0)
  O.AddProfileLabel(f)
  f.search = W.Search(f.header, SEARCH_WIDTH, L["Search settings"], function(text) O.Search(text) end)
  f.search:SetPoint("RIGHT", f.profileLabel, "LEFT", -T.SPACE.col, 0)
  f.search:SetScript("OnEnterPressed", ns.Guard("search enter", searchEnter))
  f.search:HookScript("OnEscapePressed", ns.Guard("search escape", O.HideHits))
  T.Ornament(f, "rule", f.header)
end

-- The addon's version from its TOC, or nil.
local function version()
  local get = (C_AddOns and C_AddOns.GetAddOnMetadata) or GetAddOnMetadata
  return type(get) == "function" and get(ADDON, "Version") or nil
end

-- Starts the footer's version line right of your faction's crest, or at the footer's own inset while no crest shows
-- (the faction look off, or a character with no faction yet).
local function placeVersion(f)
  local past = f.crest:IsShown() and T.CREST.footer + T.SPACE.gap or 0
  f.version:SetPoint("LEFT", f.footer, "LEFT", T.SPACE.pad + past, 0)
end

-- Puts a page's Reset this page button (view.foot) at the footer's right, left of the Reload now button while that
-- shows (it is secure, so it never moves), and ends the notice a column left of whichever of the two comes first.
function O.PlaceFoot(view)
  local f, foot = window, view and view.foot
  local reloading = f.reload:IsShown()
  if foot then
    foot:ClearAllPoints()
    foot:SetPoint("RIGHT", reloading and f.reload or f.footer, reloading and "LEFT" or "RIGHT", reloading and -T.SPACE.gap or -VIEW_RIGHT, 0)
  end
  f.noticeEdge = foot and foot.button or f.reload
  f.notice:ClearAllPoints()
  f.notice:SetPoint("RIGHT", f.noticeEdge, "LEFT", -T.SPACE.col, 0)
end

-- The notice keeps its own width (0, the text's) while it fits with a column free on each side, between the version
-- line and the page's Reset this page button (or the Reload now button); a longer one shrinks to T.FIT_FLOOR and only then ends in "...", so a cut notice
-- never starts against the version's last letter. The errors line keeps the room its count needs. Waits while either
-- edge is unknown.
function O.FitNotice(f)
  local from, to = f.version:GetRight(), (f.noticeEdge or f.reload):GetLeft()
  local room = from and to and math.floor(to - from - 2 * T.SPACE.col - ns.ErrorBadge.FooterRoom())
  local full = T.FullWidth(f.notice)
  local over = room and full > room
  f.notice:SetTextScale(over and math.max(T.FIT_FLOOR, room / full) or 1)
  f.notice:SetWidth(over and math.max(1, room) or 0)
  ns.ErrorBadge.FitFooter()
end

-- Fits the notice again (the errors line came or went), once the window is built.
function O.RefitNotice()
  if window then O.FitNotice(window) end
end

-- The footer: your faction's crest (T.CREST.footer, while the faction look is on) and the version on the left; a
-- reload notice and button on the right when needed.
local function addFooter(f)
  f.footer = bar(f, "BOTTOM", FOOT)
  f.crest = T.Crest(f.footer, T.CREST.footer, "OVERLAY")
  f.crest:SetPoint("LEFT", T.SPACE.pad, 0)
  f.version = T.Text(f.footer:CreateFontString(nil, "OVERLAY"), "small", "muted")
  placeVersion(f)
  f.version:SetText(version() and ("Vanguard " .. version() .. "  ·  /vg") or "Vanguard  ·  /vg")
  f.reload = ns.WidenToLabel(ns.ReloadButton(W.Primary(f.footer, L["Reload now"])))
  f.reload:SetPoint("RIGHT", -VIEW_RIGHT, 0)
  f.notice = ns.SingleLine(T.Text(f.footer:CreateFontString(nil, "OVERLAY"), "label", "warn"))
  f.notice:SetPoint("RIGHT", f.reload, "LEFT", -T.SPACE.col, 0)
end

-- One nav entry (h tall): a list row (W.Row), one pixel in from the nav's edge; the current page wears its selected look.
local function navItem(nav, y, h)
  local b = W.Row(nav, h, { width = NAV_WIDTH - 2 })
  b:SetPoint("TOPLEFT", 1, -y)
  return b
end

-- The room a nav entry's title has: from its icon to the entry's inset at the right. The page list carries no changed
-- dot (style guide G6: setup itself changes most pages, so a dot on each said little); rows and tabs keep theirs.
local function navTitleBox(b)
  local box = CreateFrame("Frame", nil, b)
  box:SetHeight(1)
  box:SetPoint("LEFT", b.icon, "RIGHT", T.SPACE.gap, 0)
  box:SetPoint("RIGHT", b, "RIGHT", -T.SPACE.col, 0)
  return box
end

-- A nav entry's title in the room beside its icon, shrunk to fit a long translation.
local function navTitle(b, title)
  b.text = T.FitText(T.Text(b:CreateFontString(nil, "OVERLAY"), "label", "text2"), navTitleBox(b), 0)
  b.text:SetJustifyH("LEFT")
  b.text:SetText(title)
end

-- Fills a nav entry with the page's icon and title; clicking opens the page.
local function fillNavItem(b, page)
  b.icon = W.IconTexture(b, page.icon or "NavGeneral", NAV_ICON, "text2")
  b.icon:SetPoint("LEFT", T.SPACE.pad, 0)
  navTitle(b, page.title)
  b:SetScript("OnClick", ns.Guard("click options page", function() O.HideHits() O.Show(page.key) end))
end

-- Pages in nav order.
local function navOrder()
  local list = {}
  for _, page in ipairs(O.PAGES) do list[#list + 1] = page end
  table.sort(list, function(a, b) return (a.order or 70) < (b.order or 70) end)
  return list
end
O.NavOrder = navOrder

-- A thin divider across the nav at y.
local function divider(nav, y)
  local d = W.Flat(nav, "ARTWORK", "divider")
  T.PixelHeight(d, nav)
  d:SetPoint("TOPLEFT", T.SPACE.col, -y)
  d:SetPoint("TOPRIGHT", -T.SPACE.col, -y)
end

-- A page's nav group by its order: the start (under 30), COMBAT (under 60), WORLD (under 90) and the rest. A group with
-- a name wears it as a small label over its pages (style guide G6); the others are set apart by a divider.
O.NAV_GROUPS = { { below = 30 }, { below = 60, label = L["Combat"] }, { below = 90, label = L["World"] }, { below = math.huge } }

-- A page's nav group's place in O.NAV_GROUPS.
local function navGroup(page)
  local order = page.order or 70
  for i, group in ipairs(O.NAV_GROUPS) do if order < group.below then return i end end
end

-- The nav's air above its first entry and below its last, what a divider between groups takes (the divider, with 3
-- units of air above it and 3 below), and what a group's label takes.
local NAV_TOP, NAV_FOOT, GROUP_GAP = T.SPACE.gap, T.SPACE.tight, T.SPACE.gap
O.NAV_LABEL = T.SPACE.pad

-- The room one group's start takes in the nav: its label's, or a divider's.
function O.NavGap(group)
  return O.NAV_GROUPS[group].label and O.NAV_LABEL or GROUP_GAP
end

-- How tall one nav entry is: a list row (T.ROW.height), or less when that many pages, dividers and labels would run past the nav's foot.
local function navStep(list)
  local gaps = 0
  for i, page in ipairs(list) do
    if i > 1 and navGroup(page) ~= navGroup(list[i - 1]) then gaps = gaps + O.NavGap(navGroup(page)) end
  end
  return math.min(T.ROW.height, math.floor((HEIGHT - HEAD - FOOT - NAV_TOP - NAV_FOOT - gaps) / #list))
end

-- Starts a nav group at y: its label in small muted capitals (its foot half a tight step over its first page, which
-- leaves the label's line clear of the page above), or a divider; returns the y below it.
function O.StartNavGroup(f, group, y)
  local label = O.NAV_GROUPS[group].label
  if not label then divider(f.navPanel, y + 3) return y + GROUP_GAP end
  local fs = T.Text(f.navPanel:CreateFontString(nil, "OVERLAY"), "section", "muted")
  fs:SetPoint("BOTTOMLEFT", f.navPanel, "TOPLEFT", T.SPACE.pad, -(y + O.NAV_LABEL - T.SPACE.tight / 2))
  T.SetText(fs, label)
  f.navLabels[#f.navLabels + 1] = fs
  return y + O.NAV_LABEL
end

-- One entry per page down the nav, each group started by its label or a divider.
local function addNavItems(f)
  local y, group, list = NAV_TOP, nil, navOrder()
  local step = navStep(list)
  f.navLabels = {}
  for _, page in ipairs(list) do
    if group and navGroup(page) ~= group then y = O.StartNavGroup(f, navGroup(page), y) end
    group = navGroup(page)
    f.nav[page.key] = navItem(f.navPanel, y, step)
    fillNavItem(f.nav[page.key], page)
    y = y + step
  end
end

-- Pins the nav's shade one screen pixel in from the window's left edge, so the window's own edge (bronze in the Classic,
-- Obsidian and Ash and ember looks) is not shaded down the whole nav.
function O.PlaceShade(shade, nav)
  shade:ClearAllPoints()
  shade:SetPoint("TOPLEFT", nav, "TOPLEFT", T.Pixel(nav), 0)
  shade:SetPoint("BOTTOMRIGHT", nav, "BOTTOMRIGHT")
end

-- The nav: a shaded strip down the left under the header.
local function addNav(f)
  f.nav, f.navPanel = {}, CreateFrame("Frame", nil, f)
  f.navPanel:SetPoint("TOPLEFT", 0, -HEAD)
  f.navPanel:SetPoint("BOTTOMLEFT", 0, FOOT)
  f.navPanel:SetWidth(NAV_WIDTH)
  local shade = W.Flat(f.navPanel, "BACKGROUND", "shade")
  O.PlaceShade(shade, f.navPanel)
  T.OnScale(function() O.PlaceShade(shade, f.navPanel) end)
  addNavItems(f)
end

-- Keys -----------------------------------------------------------------------------------------

-- Opens the page before (dir -1) or after (dir 1) the current one in the nav, wrapping.
local function stepPage(dir)
  local list, at = navOrder(), 1
  for i, page in ipairs(list) do
    if page.key == O.current then at = i end
  end
  O.Show(list[(at - 1 + dir) % #list + 1].key)
end

-- The current page's rows that do something when pressed (switches, choices, sliders, buttons), top to bottom.
-- A greyed-out button does nothing (useKey refuses it), but one with a reason still takes the keyboard, so its tooltip
-- says what frees it (style guide C2); one with no reason is skipped.
local function pressableRows()
  local view, out = pages[O.current], {}
  for _, w in ipairs(widgets) do
    local button = w.GetObjectType and w:GetObjectType() == "Button"
    if view and button and w.card.child == view.child and w:IsVisible() and (w:IsEnabled() or O.WhyGreyed(w)) then out[#out + 1] = w end
  end
  return out
end

-- Scrolls the current page just enough to show a row. The page bar's Reset this page sits outside the scrolling.
local function scrollToRow(view, w)
  if w.card == view.bar or w.card == view.foot then return end
  local top, h = view:GetVerticalScroll() or 0, view:GetHeight()
  if O.RowTop(w) < top then view:ScrollTo(O.RowTop(w) - T.SPACE.gap) end
  if O.RowTop(w) + w:GetHeight() > top + h then view:ScrollTo(O.RowTop(w) + w:GetHeight() - h + T.SPACE.gap) end
end

-- Moves the keyboard's row to w (or to none), its focus ring and its tooltip with it: whatever hover shows, keyboard
-- focus shows.
local function setFocus(w)
  local old = window.focusRow
  if old then T.FocusRing(old, false) end
  if old and GameTooltip and GameTooltip:GetOwner() == old then hideNote() end
  window.focusRow = w
  if w then T.FocusRing(w, true) end
  if w and w.tipRow then showRowTip(w, w.tipRow) end
  if w and w.row then noteTooltip(w) end
end

-- The keyboard's row while it is in sight; one a fold, a tab click or a rebuild hid is let go, so no key acts on a
-- setting the player can't see.
local function shownFocus()
  if window.focusRow and not window.focusRow:IsVisible() then setFocus(nil) end
  return window.focusRow
end

-- Moves the keyboard's row to the next (dir 1) or previous (dir -1) one, wrapping, marked and in view.
local function stepRow(dir)
  local rows, at = pressableRows(), 0
  if #rows == 0 then return end
  for i, w in ipairs(rows) do
    if w == window.focusRow then at = i end
  end
  if at == 0 and dir < 0 then at = 1 end
  setFocus(rows[(at - 1 + dir) % #rows + 1])
  O.MarkRow(window.focusRow)
  scrollToRow(pages[O.current], window.focusRow)
end

-- Shows the current page's tab before (dir -1) or after (dir 1) the shown one, wrapping, with no keyboard row; false on
-- a page without tabs.
local function stepTab(dir)
  local view = pages[O.current]
  if not (view and #view.sheets > 1) then return false end
  setFocus(nil)
  showSheet(view, (view.tab - 1 + dir) % #view.sheets + 1)
  return true
end

-- What a key does in the window; true when it used it. Left and Right step the keyboard's row (a slider or a
-- choice) while it has one that steps, else the page's tabs.
local function useKey(key)
  if key == "UP" or key == "DOWN" then stepPage(key == "UP" and -1 or 1) return true end
  if key == "TAB" then stepRow(IsShiftKeyDown and IsShiftKeyDown() and -1 or 1) return true end
  local w, dir = shownFocus(), key == "RIGHT" and 1 or -1
  if (key == "LEFT" or key == "RIGHT") and w and w.Step then if w:IsEnabled() then w:Step(dir) end return true end
  if key == "LEFT" or key == "RIGHT" then return stepTab(dir) end
  if not ((key == "ENTER" or key == "SPACE") and w) then return false end
  if not w:IsEnabled() then return true end
  w:GetScript("OnClick")(w, "LeftButton")
  return true
end

-- A key while the window is open: the ones it uses stop here, every other one
-- goes on to the game; none is used while a box (search, a value) has the typing.
-- Escape closes the window itself, with the close sound and fade (the keyboard it holds would otherwise swallow it); a box with the typing clears first.
local function onKey(f, key)
  local typing = type(GetCurrentKeyBoardFocus) == "function" and GetCurrentKeyBoardFocus() ~= nil
  if key == "ESCAPE" and not typing then
    if ns.Widgets.MenuOpen() then ns.Widgets.CloseMenu() else O.Hide() end
    if not ns.InCombat() and ns.Client.Has("keyPropagate") then f:SetPropagateKeyboardInput(false) end
    return
  end
  local used = not typing and useKey(key)
  if not ns.InCombat() and ns.Client.Has("keyPropagate") then f:SetPropagateKeyboardInput(not used) end
end

-- The window closed: it lets the keyboard go and clears the keyboard row and the search hits. A hide that
-- comes down from UIParent (Alt-Z) leaves the window shown and is no close.
local function closed(self)
  if self:IsShown() then return end
  self:EnableKeyboard(false)
  setFocus(nil)
  O.HideHits()
end

-- Takes the keyboard while shown and out of combat (it can't pass keys on in a fight), never while hidden;
-- a fight lets it go, and the combat queue takes it back when the fight ends.
local function wireKeys(f)
  f:SetScript("OnKeyDown", ns.Guard("key options", onKey))
  f:SetScript("OnHide", ns.Guard("hide options", closed))
  ns.On("PLAYER_REGEN_DISABLED", function()
    f:EnableKeyboard(false)
    ns.AfterCombat(function() f:EnableKeyboard(f:IsShown()) end, "options keyboard")
  end)
end

-- Building and showing -----------------------------------------------------------------------

-- The window's place is kept with the game windows' (the Windows module's settings, Modules/WindowsMove.lua) under this name.
local PLACE_KEY = "Vanguard_Options"

-- The window dropped: it stops and its place is saved.
local function dropped(f)
  f:StopMovingOrSizing()
  ns.GetModule("Windows").SavePlace(PLACE_KEY, f)
end

-- Lets the window be dragged around by its header, kept on the screen; where it is dropped is remembered.
local function makeMovable(f)
  f:SetMovable(true)
  f:SetClampedToScreen(true)
  f.header:EnableMouse(true)
  f.header:RegisterForDrag("LeftButton")
  f.header:SetScript("OnDragStart", ns.Guard("drag options", function() f:StartMoving() end))
  f.header:SetScript("OnDragStop", ns.Guard("drop options", function() dropped(f) end))
  f.header:HookScript("OnHide", ns.Guard("hide options header", function() f:StopMovingOrSizing() end))
end

-- Puts the window where it was last dropped, or in the middle of the screen (after Reset window positions too).
function O.PlaceWindow()
  if not window then return end
  window:ClearAllPoints()
  window:SetPoint("CENTER")
  ns.GetModule("Windows").PutBack(PLACE_KEY, window)
end

-- The window's height for the screen now: FIT.share of it, no more than the screen less FIT.margin, and never
-- under HEIGHT (the nav's entries are sized for HEIGHT).
local function fitHeight()
  local screen = UIParent:GetHeight()
  return math.max(HEIGHT, math.min(math.floor(screen * FIT.share), screen - FIT.margin))
end

-- After a UI scale or screen change, a window whose fitting height changed takes it; a closed one is placed again
-- too (an open one stays under the mouse, e.g. after the Pixel-perfect scale switch in it).
T.OnScale(function()
  if not window or fitHeight() == window.fitted then return end
  window.fitted = fitHeight()
  T.PixelSize(window, WIDTH, window.fitted, true)
  if not window:IsShown() then O.PlaceWindow() end
end)

-- The window frame: opaque (T.ALPHA.opaque: no world shows through, under short pages either), above other windows,
-- closes with Escape (O.PlaceWindow places it).
local function windowFrame()
  local f = T.Panel(CreateFrame("Frame", "Vanguard_Options", UIParent), { alpha = T.ALPHA.opaque, shadow = true })
  f.fitted = fitHeight()
  T.PixelSize(f, WIDTH, f.fitted, true)
  f:SetFrameStrata("DIALOG")
  f:EnableMouse(true)
  if type(UISpecialFrames) == "table" then table.insert(UISpecialFrames, "Vanguard_Options") end
  return f
end

-- The window, built on first use: header, footer and nav (each page brings its own scroll view).
local function build()
  window = windowFrame()
  addHeader(window)
  addHeaderControls(window)
  addFooter(window)
  ns.ErrorBadge.Footer(window)
  addNav(window)
  makeMovable(window)
  O.PlaceWindow()
  wireKeys(window)
end

-- Marks a change that applies on reload, and shows the reload notice (it stays for the session).
function O.NeedReload()
  needsReload = true
  O.ShowReloadNotice()
end

-- The profile in use had its settings replaced (Copy here, Reset profile): the running modules keep the
-- tables they read at login until the reload, so a setting changed before it does nothing yet, and the notice says so.
function O.ProfileReplaced()
  reloadNotice = L["Profile replaced: reload before you change more"]
  O.NeedReload()
end

-- After ns.CopyProfile copied into `into`: the profile in use replaced (O.ProfileReplaced), or a staged one (O.NeedReload).
function O.ProfileCopied(into)
  if into == ns.ProfileName() then return O.ProfileReplaced() end
  O.NeedReload()
end

-- Re-reads every widget's value (after a change elsewhere, e.g. a profile switch), then marks the nav's dots.
-- A row whose refresh fails is kept in /vg errors and the rest still refresh.
function O.Refresh()
  quiet = true
  for _, w in ipairs(widgets) do
    if w.Refresh then ns.Try("refresh options row", w.Refresh, w) end
  end
  quiet = false
  if window then window.profile:Refresh() window.reload:Refresh() placeVersion(window) O.FitNotice(window) O.MarkChanged() end
end

-- Re-reads every row when the window is open, for a change made outside it (a /vg command, the meter's title, the
-- raid preview ending). It only re-reads built rows and draws nothing new, so it is safe in a fight.
function O.RefreshShown()
  if window and window:IsShown() then O.Refresh() end
end

-- Marks the current page's nav entry (the row's selected look, and its text and icon) and dims pages the search misses.
local function markNav(key)
  for k, b in pairs(window.nav) do
    local on, hit = k == key, not O.matches or O.matched[k]
    b:SetSelected(on)
    T.Color(b.text, on and "text" or "text2")
    T.Tint(b.icon, on and "accent" or "text2")
    b:SetAlpha(hit and 1 or DIM)
  end
end

-- Drops a thrown-away page's rows from the widget list (so they're no longer refreshed or searched).
local function forgetRows(view)
  for i = #widgets, 1, -1 do
    if widgets[i].card.child == view.child then table.remove(widgets, i) end
  end
end

-- Hides a page thrown away and takes its frames out of the theme's walks (T.Forget), so a rebuilt page costs
-- nothing on later theme changes.
local function dropView(view)
  showView(view, false)
  for _, part in ipairs({ view, view.bar, view.strip, view.foot }) do T.Forget(part) end
end

-- True when a built page was laid out at the current Text size and font.
local function laidOutNow(view)
  return view.textScale == T.Settings().textScale and view.font == (T.Font())
end

-- Throws a page built at another Text size or font away (its rows and reload tags were laid out for those), so it is
-- built again when next shown; the page being dragged on is never rebuilt mid-drag.
local function dropStale(key)
  local view = pages[key]
  if not view or laidOutNow(view) then return end
  rowCache[key] = nil
  forgetRows(view)
  dropView(view)
  pages[key] = nil
end

-- Builds the current page on first view and shows only it.
local function showPage()
  dropStale(O.current)
  for _, page in ipairs(O.PAGES) do
    if page.key == O.current and not pages[page.key] then pages[page.key] = buildPage(page) end
    if pages[page.key] then showView(pages[page.key], page.key == O.current) end
  end
end

-- Brings the window up (fading in as it rises into place, with a sound) or, when it was already
-- open, plays the page sound for a new page and fades that page's card in (T.FadeIn: at once with Reduce motion,
-- never over T.COMBAT_FADE in a fight).
local function appear(previous)
  if not previous then T.Sound("open") elseif previous ~= O.current then T.Sound("page") end
  if previous then T.StopFade(window) else T.OpenWindow(window) end
  if previous and previous ~= O.current and pages[O.current] then T.FadeIn(pages[O.current]) end
  if pages[O.current] then pages[O.current]:ScrollTo(pages[O.current]:GetVerticalScroll() or 0) end
end

-- The fight is over: a window opened during it, still up, reads keys again.
local function regainKeys()
  window:EnableKeyboard(window:IsShown())
end

-- The window takes the keyboard (out of combat; a window opened in a fight takes it when the fight ends);
-- a new page starts without a keyboard row.
local function takeKeys(previous)
  if previous ~= O.current then setFocus(nil) end
  local fight = ns.InCombat()
  window:EnableKeyboard(not fight)
  if fight then ns.OutOfCombat(regainKeys, "options keyboard") end
end

-- Shows the reload notice and button while a change needs a reload: a change marked with O.NeedReload (the notice
-- stays for the session) or a profile switch that waits for it (ns.ProfileAfterReload), else the modules whose
-- switch or reload settings wait (O.ReloadWaiting, gone again once
-- they are switched back). Nothing before the window is first opened.
function O.ShowReloadNotice()
  if not window then return end
  local text = (needsReload or ns.ProfileAfterReload() ~= nil) and reloadNotice or O.WaitingText(O.ReloadWaiting())
  ns.WidenToLabel(window.reload)
  window.reload:SetShown(text ~= nil)
  window.notice:SetShown(text ~= nil)
  window.notice:SetText(text or "")
  O.PlaceFoot(pages[O.current])
  O.FitNotice(window)
end

-- Forgets the rows of the pages not built yet, so a new opening reads them afresh. A built page keeps
-- the rows it shows: its widgets point at them, and a search hit finds its widget by them.
local function forgetUnbuiltRows()
  for key in pairs(rowCache) do
    if not pages[key] then rowCache[key] = nil end
  end
end

-- Opens the window on a page (default: the last one shown, or General).
function O.Show(key)
  if not window then build() end
  local previous = window:IsShown() and O.current
  if not previous then forgetUnbuiltRows() end
  O.current = key or O.current or "general"
  takeKeys(previous)
  showPage()
  markNav(O.current)
  O.ShowReloadNotice()
  O.Refresh()
  appear(previous)
end

-- Whether any of a page's settings differs from its default (the search's "changed").
local function pageChanged(page)
  return anyChanged(rowsOf(page))
end

-- Whether the page with this key has a setting off its default.
function O.PageChanged(key)
  for _, page in ipairs(O.PAGES) do if page.key == key then return pageChanged(page) end end
  return false
end

-- Marks the changed dots of the built page with this key (every built page without one): its tabs' and its folds'.
-- The page list carries none (style guide G6).
function O.MarkChanged(key)
  for _, page in ipairs(O.PAGES) do
    if pages[page.key] and (key == nil or key == page.key) then markTabs(pages[page.key]) end
  end
end

-- Whether a row's caption, as shown, in English (row.english) or as it read before a rename (row.was, O.Renamed),
-- contains the (lower-case) text.
local function captionHas(row, text)
  return type(row[2]) == "string" and ns.Lower(row[2] .. " " .. (row.english or "") .. " " .. (row.was or "")):find(text, 1, true) ~= nil
end

-- Whether a page's title (or its English) or any row's caption (a card title is no row's) contains the (lower-case)
-- text, or the search lists one of its rows (O.RowMatches: keywords, choice names, a note), so the nav never dims a
-- hit's page. The word "changed" lists the changed settings, so it lights the pages that hold one (and no other).
local function pageMatches(page, text)
  if O.WantsChanged(text) then return pageChanged(page) end
  if ns.Lower(O.BothTongues(page.title)):find(text, 1, true) then return true end
  local rows = rowsOf(page)
  for i, row in ipairs(rows) do
    if row[1] ~= "header" and not row.isReset and captionHas(row, text) then return true end
    if O.RowMatches(rows, i, text) then return true end
  end
  return false
end

-- The window's frame (Vanguard_Options), or nil until it is first opened.
function O.Frame()
  return window
end

-- Throws a built page and its rows away, to be built again when shown.
function O.DropPage(key)
  rowCache[key] = nil
  local old = pages[key]
  if old then forgetRows(old) dropView(old) pages[key] = nil end
end

do
  -- Drops pages with drop(), then, when the window shows the page key, builds it again with rebuild(key) and scrolls it
  -- back where it was.
  local function rebuildKeepingScroll(key, drop, rebuild)
    local old = pages[key]
    local scroll = old and old:GetVerticalScroll() or 0
    drop()
    if not (window and window:IsShown() and key and O.current == key) then return end
    rebuild(key)
    if pages[key] then pages[key]:ScrollTo(scroll) end
  end

  -- Throws a built page away so it's built again from its rows (its list
  -- changed), showing it again if it's the current one, scrolled where it was.
  function O.RebuildPage(key)
    rebuildKeepingScroll(key, function() O.DropPage(key) end, O.Show)
  end

  -- Throws every built page away, and the rows read for pages not built yet.
  local function dropAllPages()
    for key in pairs(pages) do O.DropPage(key) end
    forgetUnbuiltRows()
  end

  -- A profile's settings changed (a live switch, Copy here, a reset or an import): every built page is thrown away, since
  -- a row may hold the old profile's table. Only the shown page is built again now, and by showPage alone: O.Show would
  -- read every page's rows, which fills tables into the profile just set (a reset one would not stay reset). It comes
  -- back scrolled where it was, as O.RebuildPage leaves a page.
  ns.OnProfileChanged(ns.Guard("options pages after a profile change", function()
    rebuildKeepingScroll(O.current, dropAllPages, showPage)
  end))
end

-- The first row on a page whose caption, as shown or in English, has the (lower-case) text.
local function firstRow(view, text)
  for _, w in ipairs(widgets) do
    if w.source and w.card.child == view.child and captionHas(w.source, text) then return w end
  end
end

-- Marks a row (found by search, or the keyboard's) with an accent wash (the last one marked loses its mark).
-- A text row is a font string, which can't hold a texture: its card holds the wash, laid over the text.
function O.MarkRow(w)
  if window.found then window.found:Hide() end
  w.found = w.found or (w.CreateTexture and W.Flat(w, "BACKGROUND", "accent") or W.Flat(w.card, "BORDER", "accent"))
  w.found:SetAllPoints(w)
  w.found:SetAlpha(T.ALPHA.found)
  w.found:Show()
  window.found = w.found
end

-- Scrolls the current page to the first row with the text in its caption (a trailing " (reload)" is ignored), and marks it.
function O.JumpTo(text)
  local view = pages[O.current]
  local w = view and firstRow(view, ns.Lower(((text or ""):gsub(" %(reload%)$", ""))))
  if not w then return end
  showCardOf(view, w)
  view:ScrollTo(O.RowTop(w) - JUMP_ABOVE)
  O.MarkRow(w)
end

-- The widget of a module's switch on the current page, when its row shows (the Modules page's Show choice may leave it out).
function O.ModuleWidget(name)
  for _, w in ipairs(widgets) do
    local row = w.source
    if pages[O.current] and row and row[1] == "module" and row[7] == name and O.RevealRow(w) then return w end
  end
end

-- Scrolls the current page to a module's switch (the Modules page) and marks it. A row the Show choice hides (a module
-- that is off, under Show: On) is found again after the choice goes back to All; nothing when there is no such row.
function O.JumpToModule(name)
  local w = O.ModuleWidget(name)
  if not w and O.current == "modules" and O.moduleFilter ~= "all" then
    O.moduleFilter = "all"
    O.RebuildPage("modules")
    w = O.ModuleWidget(name)
  end
  if not w then return end
  pages[O.current]:ScrollTo(O.RowTop(w) - JUMP_ABOVE)
  return O.MarkRow(w)
end

-- Shows the tab holding row w (a row's widget on a built page) and says whether the row shows now (a row the page
-- hides, such as a module the Modules page's Show choice leaves out, doesn't).
function O.RevealRow(w)
  local view = w.card and w.card.child and pages[w.card.child.pageKey]
  if view then showCardOf(view, w) end
  return w:IsVisible()
end

-- Shows a tab of the current page, by its place (1 for the first) or its name, or the tab holding the card of that
-- title, scrolled to the card; true when the page has that tab or card.
function O.ShowTab(which)
  local view = pages[O.current]
  for i, sheet in ipairs(view and view.sheets or {}) do
    if sheet.tab and (which == i or which == sheet.tabName) then showSheet(view, i) return true end
  end
  for _, card in ipairs(view and view.cards or {}) do
    if card.sheet and which == card.name then showSheet(view, card.sheet.index) view:ScrollTo(card.top) return true end
  end
  return false
end

-- The hit's row as its page holds it now: the page may have been built again since the search listed it (a Text size
-- or Font change), so the row is looked up again by its place, and trusted only when it still carries the hit's caption.
local function hitRow(hit)
  for _, page in ipairs(navOrder()) do
    local row = page.key == hit.page and rowsOf(page)[hit.index]
    if row and row[2] == hit.caption then return row end
  end
  return hit.row
end

-- Opens a search hit: its page and tab, scrolled to its row, which is marked; a remembered item or quest
-- (Core/OptionsMemory.lua) says its lines in chat instead.
function O.OpenHit(hit)
  if hit.memory then return hit.memory() end
  O.Show(hit.page)
  local row, view = hitRow(hit), pages[O.current]
  for _, w in ipairs(widgets) do
    if view and w.source == row and O.RevealRow(w) then view:ScrollTo(O.RowTop(w) - JUMP_ABOVE) O.MarkRow(w) return end
  end
end

-- The pages (and which) that match the (lower-case) text, for the nav to dim the others.
local function matchPages(text)
  O.matches, O.matched = nil, nil
  if text == "" then return end
  O.matches, O.matched = {}, {}
  for _, page in ipairs(navOrder()) do
    if pageMatches(page, text) then table.insert(O.matches, page.key) O.matched[page.key] = true end
  end
end

-- Filters the nav by search text: pages that don't match fade; the settings that match are listed under the box
-- (Core/OptionsSearch.lua); Enter opens the first.
function O.Search(text)
  text = ns.Lower(text or ""):match("^%s*(.-)%s*$")
  if window and window.found then window.found:Hide() end
  matchPages(text)
  O.ShowHits(text)
  if window then markNav(O.current) end
end

-- Closes the window (and any open dropdown).
function O.Hide()
  W.CloseMenu()
  if not window or not window:IsShown() or T.FadingOut(window) then return end
  T.Sound("close")
  T.CloseWindow(window)
end

-- Opens or closes the window.
function O.Toggle()
  if window and window:IsShown() then O.Hide() else O.Show() end
end

-- Lays out again the tabs of every built page that has them (a font or Text size change makes their names wider or
-- narrower): more or fewer may fit on the strip's row, and the More tab holds the rest.
local function replaceTabs()
  for _, view in pairs(pages) do
    if view.more then strip.place(view) markTabs(view) end
  end
end

-- A settle of the module switches (Core/Modules.lua) started or stopped modules, or a switch made in a fight applied:
-- the shown window reads every row again (the notes beside module names, the rows that check a module runs) and
-- says again what waits for a reload.
ns.OnModulesChanged(function()
  if not (window and window:IsShown()) then return end
  O.Refresh()
  O.ShowReloadNotice()
end)

-- Accent changes recolor the window's switches, segments and nav at once; font and Text size changes re-lay the tabs.
T.OnChanged(function()
  if window and window:IsShown() then
    O.Refresh()
    markNav(O.current)
    replaceTabs()
  end
end)
