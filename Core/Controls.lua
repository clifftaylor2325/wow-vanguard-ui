-- Settings rows for the options window, one per kind of setting: a switch,
-- a choice (segments, or a dropdown when the choices don't fit), a slider
-- and a search box. Each row is a full-width button with the caption on
-- the left (row.label) and the control on the right; clicking the caption
-- does the obvious thing (flip the switch, step to the next choice). The
-- mouse wheel never changes a value: over a row it scrolls the page (the
-- rows don't take it, so it goes on to the page's scroll view). Every row
-- has :Refresh() to re-read its value.

local ADDON, ns = ...

local T, W = ns.Theme, ns.Widgets

local ROW_HEIGHT = 28
W.ROW_HEIGHT = ROW_HEIGHT
-- The control column of a row (a dropdown's width, a slider's track, gap and value together) and the slot a slider's value takes
-- inside it; the column sits 8 in from the row's right edge, and the caption 8 in from its left (W.CAPTION_INSET).
W.COLUMN, W.VALUE_SLOT, W.COLUMN_INSET, W.CAPTION_INSET = 200, 60, 8, 8
local COLUMN_INSET = W.COLUMN_INSET
-- A slider's track: the column less the value slot and a gap.
local TRACK_WIDTH = W.COLUMN - W.VALUE_SLOT - COLUMN_INSET

-- Limits a caption to the room left of the control column (a dropdown's width, else W.COLUMN), less a gap (it wraps
-- there), left-aligned. A row so narrow that the gap would leave the caption under a value slot's width keeps all
-- its room.
-- row.fixedLabel says its width was set (the options window narrows it to make room for a tag).
local function fitCaption(r, width)
  local room = (width or 400) - (r.dropdown and r.dropdown:GetWidth() or W.COLUMN) - 2 * COLUMN_INSET
  if room - T.SPACE.gap >= W.VALUE_SLOT then room = room - T.SPACE.gap end
  r.label:SetWidth(room)
  r.label:SetJustifyH("LEFT")
  r.fixedLabel = true
end
-- The switch track's size (a pill, twice as wide as it is tall) and its round knob's diameter; a caption stops short of the track.
local SWITCH_WIDTH, SWITCH_HEIGHT, KNOB_SIZE = 36, 18, 14
-- The slider track's height (a pill) and its round thumb's diameter.
local SLIDER_HEIGHT, SLIDER_THUMB = T.SLIDER.height, T.SLIDER.thumb

-- Shared parts -------------------------------------------------------------------------------

-- A full-width row button with a hover wash and the caption on the left.
local function row(parent, caption, width)
  local r = CreateFrame("Button", nil, parent)
  r:SetSize(width or 400, ROW_HEIGHT)
  r.hover = r:CreateTexture(nil, "HIGHLIGHT")
  r.hover:SetTexture(T.WHITE)
  r.hover:SetAllPoints()
  T.Tint(r.hover, "hover")
  r.label = T.Text(r:CreateFontString(nil, "OVERLAY"), "label")
  r.label:SetPoint("LEFT", W.CAPTION_INSET, 0)
  r.label:SetText(caption)
  return r
end

-- A texture in one flat theme color.
local function flat(parent, layer, color)
  local t = parent:CreateTexture(nil, layer)
  t:SetTexture(T.WHITE)
  return T.Tint(t, color)
end
W.Flat = flat

-- A primary push button (the kind of T.Button with an accent fill and a dark SemiBold label),
-- T.BUTTON_H tall and 120 wide unless told otherwise. For the one action a view is about.
function W.Primary(parent, text, onClick, width)
  local b = ns.DialogButton(parent, text, width, "primary")
  -- Puts the fill back in the current accent (the options window refreshes its widgets after a change).
  b.Refresh = function(self) T.TintFill(self.fill, "accent") end
  b:SetScript("OnClick", ns.Guard(W.ClickLabel(text), onClick))
  return b
end

-- An icon from Media/Icons, size x size, tinted.
local function icon(parent, name, size, color)
  local t = parent:CreateTexture(nil, "OVERLAY")
  t:SetTexture(T.Icon(name))
  t:SetSize(size, size)
  return T.Tint(t, color)
end
W.IconTexture = icon

-- Switch --------------------------------------------------------------------------------------

-- Tints a track's pill and outline again in the track and line tokens: a theme variant recolours the tokens, and
-- the options window refreshes every row after a theme change, so the tracks follow it like the panels around them.
local function tintTrack(r, track, line)
  for _, part in ipairs(r.trackArt) do T.Tint(part, track) end
  for _, part in ipairs(r.outline) do T.Tint(part, line) end
end

-- Puts the knob and its shade x units in from the track's left end, a pixel lower (T.PRESS.drop) while pressed.
local function placeKnob(r, x)
  local drop = r.pressed and -T.PRESS.drop * T.Pixel(r.track) or 0
  for _, part in ipairs({ r.knob, r.shade }) do
    part:ClearAllPoints()
    part:SetPoint("LEFT", r.track, "LEFT", x, drop)
  end
end

-- Shows the switch: on (accent fill, bright knob right) or off (dark track, dim knob left); the knob glides between
-- them (T.Glide), is bright under the mouse and drops a pixel while pressed; the track never changes colour for a press.
local function refreshSwitch(r)
  local on = r.get() == true
  tintTrack(r, "inset", "borderHi")
  r.fill:SetShown(on)
  T.Tint(r.fill, "accent")
  T.Glide(r, on and SWITCH_WIDTH - KNOB_SIZE - 2 or 2, function(x) placeKnob(r, x) end)
  T.Tint(r.knob, (on or (r.hot and r:IsEnabled())) and "white" or "muted")
end

-- Keeps r.hot (mouse over) and r.pressed (button down) up to date, redrawing the switch on each change.
local function trackMouse(r)
  for event, field, value in ([[OnEnter hot true OnLeave hot false OnMouseDown pressed true OnMouseUp pressed false]]):gmatch("(%w+) (%w+) (%w+)") do
    r:HookScript(event, function(self) self[field] = value == "true"; if self.get then self:Refresh() end end)
  end
end

-- A texture of Media/Textures in one theme color (the art is white or grayscale, so the color tints it), at a
-- sublevel of its layer when parts of one layer must stack in a set order.
local function art(parent, layer, name, color, sublevel)
  local t = parent:CreateTexture(nil, layer, nil, sublevel)
  t:SetTexture(T.Texture(name))
  return T.Tint(t, color)
end

-- The switch's round knob, and the shade under its lit edge (refreshSwitch places both): the knob above the
-- track's outline, the shade above the knob.
local function addKnob(r)
  r.knob = art(r.track, "OVERLAY", "Knob", "muted", 1)
  r.knob:SetSize(KNOB_SIZE, KNOB_SIZE)
  r.shade = art(r.track, "OVERLAY", "KnobShade", "shade", 2)
  r.shade:SetSize(KNOB_SIZE, KNOB_SIZE)
end

-- The switch track's art: the pill in the inset color, the accent fill inside its outline (shown when on) and the outline.
local function addSwitchArt(r)
  local capsule = T.Capsule(r.track, SWITCH_HEIGHT, "inset")
  r.trackArt, r.outline = capsule.fill, capsule.line
  r.fill = art(r.track, "ARTWORK", "Pill", "accent")
  r.fill:SetPoint("TOPLEFT", 1, -1)
  r.fill:SetPoint("BOTTOMRIGHT", -1, 1)
end

-- The switch itself: a pill track in the inset color with its outline, an accent fill when on, and a round knob with its shade.
local function addSwitch(r)
  r.track = CreateFrame("Frame", nil, r)
  r.track:SetSize(SWITCH_WIDTH, SWITCH_HEIGHT)
  r.track:SetPoint("RIGHT", -8, 0)
  addSwitchArt(r)
  addKnob(r)
end

-- Keeps a row's caption on one line in the room it has, its text shrinking to fit (T.FitText over a box of the caption's
-- width), for a caption a translation or the largest Text size would wrap over the row under it.
---@param r table  a slider or switch row
---@return table r
function W.ShrinkCaption(r)
  local room = CreateFrame("Frame", nil, r)
  room:SetSize(r.label:GetWidth(), r:GetHeight())
  room:SetPoint("LEFT", r, "LEFT", W.CAPTION_INSET, 0)
  T.FitText(r.label, room, 0)
  return r
end

-- A switch row: set(on) runs on click, then the row re-reads get(). A long caption wraps left of the switch.
function W.Check(parent, text, get, set, width)
  local r = row(parent, text, width)
  r.label:SetWidth((width or 400) - SWITCH_WIDTH - 24)
  r.label:SetJustifyH("LEFT")
  r.fixedLabel = true
  r.get, r.Refresh = get, refreshSwitch
  addSwitch(r)
  trackMouse(r)
  r:SetScript("OnClick", ns.Guard("click switch", function(self) set(not self.get()); T.Sound(self.get() and "on" or "off"); self:Refresh() end))
  r:Refresh()
  return r
end

-- A switch row grown to its wrapped caption (a little air), for lists that stack rows by their height; returns the height.
---@param r table  a row from W.Check
---@return number height
function W.GrowRow(r)
  local h = math.max(ROW_HEIGHT, r.label:GetStringHeight() + T.SPACE.col)
  r:SetHeight(h)
  return h
end

-- Choices ------------------------------------------------------------------------------------

-- The position of the first choice (from a list of { value, text }) whose value is `value`; nil when none is.
local function indexOf(choices, value)
  for i, c in ipairs(choices) do
    if c[1] == value then return i end
  end
end

-- The choice after the current one (wrapping), from a list of { value, text }.
function W.NextChoice(choices, current)
  local i = indexOf(choices, current)
  if i then return choices[i % #choices + 1] end
  return choices[1]
end

-- The text of the current choice (or the first).
local function currentText(choices, current)
  local i = indexOf(choices, current)
  if i then return choices[i][2] end
  return choices[1] and choices[1][2] or ""
end

-- The choices a player can pick: a choice marked `spare` only holds its place among the segments, so a row with
-- fewer choices lines its segments up with the rows that have the full set.
local function withoutSpare(choices)
  local out = {}
  for _, c in ipairs(choices) do
    if not c.spare then out[#out + 1] = c end
  end
  return out
end

-- Whether choices fit as segments: four or fewer, with short labels.
local function fitsSegments(choices)
  local chars = 0
  for _, c in ipairs(choices) do chars = chars + #c[2] end
  return #choices <= 4 and chars <= 32
end

-- The control column's width in a row: W.COLUMN, or half the row in a row narrower than twice that (the caption
-- keeps the other half).
local function columnWidth(r)
  return math.min(W.COLUMN, math.floor(r:GetWidth() / 2))
end

-- A segment's cell: the control column split into equal cells, T.SPACE.tight apart (style guide A1), a spare choice
-- keeping its cell so a row with fewer choices lines up with the rows that have the full set.
local function cellWidth(r)
  local n = #r.segments
  return math.floor((columnWidth(r) - (n - 1) * T.SPACE.tight) / n)
end

-- The least air a segment's label keeps each side of it in its cell (units).
local SEGMENT_AIR = 4

-- Whether every segment's label, as drawn (it follows the font and the text size), fits its cell with
-- SEGMENT_AIR each side; one that does not makes the row a dropdown.
local function labelsFit(r)
  local cell = cellWidth(r)
  for _, s in ipairs(r.segments) do
    if math.ceil(s.text:GetStringWidth()) + 2 * SEGMENT_AIR > cell then return false end
  end
  return true
end

-- A packed segment's width for its label as drawn: 8 of air each side and at least 44 wide, or, in a row too narrow
-- for its caption and the segments at that size, 4 of air each side and no minimum.
local function segmentWidth(s, tight)
  local text = math.ceil(s.text:GetStringWidth())
  return tight and text + 8 or math.max(44, text + 16)
end

-- Whether the row's packed segments at their usual widths (or packed tight) would run under its caption (8 of air
-- before the caption, a gap after).
local function crampedAt(r, tight)
  local need = 0
  for _, s in ipairs(r.segments) do need = need + segmentWidth(s, tight) + T.SPACE.tight end
  return need + r.label:GetStringWidth() + 16 + T.SPACE.gap > r:GetWidth()
end

-- A segment's width: its equal cell of the control column, or, in a row whose cells are too small for its labels (a
-- narrow row in a tool window), its label's own width (packed).
local function widthOf(r, s)
  return r.packed and segmentWidth(s, r.packed == "tight") or cellWidth(r)
end

-- Lays a leading choice's segments (W.LeadChoice) left to right from the row's left edge, packed to their labels,
-- T.SPACE.tight apart.
local function leadSegments(r)
  local x = 0
  for _, s in ipairs(r.segments) do
    s:SetWidth(segmentWidth(s, false))
    s:ClearAllPoints()
    s:SetPoint("LEFT", x, 0)
    x = x + s:GetWidth() + T.SPACE.tight
  end
end

-- Lays the segments right to left from the control column's right edge, where a dropdown's ends (COLUMN_INSET in),
-- T.SPACE.tight apart: in equal cells, so every choice row in a card starts and ends on the same two lines, else packed.
-- A leading choice lays them from its left edge instead.
local function layoutSegments(r)
  if r.lead then return leadSegments(r) end
  local x = -COLUMN_INSET
  for i = #r.segments, 1, -1 do
    local s = r.segments[i]
    s:SetWidth(widthOf(r, s))
    s:ClearAllPoints()
    s:SetPoint("RIGHT", x, 0)
    x = x - s:GetWidth() - T.SPACE.tight
  end
end

-- How a row that has segments lays them: true when its labels fit equal cells (the caption then keeps the room left of
-- the column); else, for a choice that keeps to the column (W.ColumnChoice, an options card's), false, so a dropdown
-- keeps the column's left edge level with the card's other controls; else packed to their labels ("tight" when the
-- usual air would run under the caption), or false when even packed tight they would.
local function segmentPlan(r, width)
  if labelsFit(r) then fitCaption(r, width) return true end
  if r.cellsOnly then return false end
  if not crampedAt(r, false) then r.packed = "usual" return true end
  r.packed = "tight"
  return not crampedAt(r, true)
end

-- Marks the chosen segment with the "what you chose" look (style guide H2): the selected grey fill (T.SELECT.fill)
-- under a label in accentText; the others' labels in text2 on nothing. The accent fill is kept for a window's main action.
local function refreshSegments(r)
  layoutSegments(r)
  local current = r.get()
  for _, s in ipairs(r.segments) do
    local on = s.value == current
    T.ShowFill(s.fill, on)
    T.TintFill(s.fill, T.SELECT.fill)
    T.Color(s.text, on and "accentText" or "text2")
  end
end

-- One segment button, T.CONTROL_H tall: its label, the selected grey fill when chosen (T.FillParts, so it follows
-- rounded corners), set(value) on click.
local function segment(r, choice, set)
  local s = T.Button(CreateFrame("Button", nil, r))
  s:SetSize(44, T.CONTROL_H)
  s.value = choice[1]
  s.fill = T.FillParts(s, "ARTWORK", nil, T.SELECT.fill)
  s.text = T.Text(s:CreateFontString(nil, "OVERLAY"), "label")
  s.text:SetPoint("CENTER")
  s.text:SetText(choice[2])
  s:SetShown(not choice.spare)
  s:SetScript("OnClick", ns.Guard("click segment", function() set(choice[1]); r:Refresh() end))
  return s
end

-- One segment per choice, in equal cells across the control column.
local function addSegments(r, choices, set)
  r.segments = {}
  for i, choice in ipairs(choices) do r.segments[i] = segment(r, choice, set) end
  layoutSegments(r)
end

-- A dropdown's text inset from its left, its arrow's size and inset from its right, and the gap between them (units).
local DROPDOWN_TEXT = { left = 8, arrow = 12, edge = 8, gap = 4 }
W.DROPDOWN_TEXT = DROPDOWN_TEXT
-- What the text's room each side adds up to: everything in the box but the text.
DROPDOWN_TEXT.room = DROPDOWN_TEXT.left + DROPDOWN_TEXT.gap + DROPDOWN_TEXT.arrow + DROPDOWN_TEXT.edge

-- A dropdown on the right of a choice row, W.COLUMN wide or half the row in a row narrower than twice that (the
-- caption keeps the other half); its Refresh is the row's.
local function addDropdown(r, choices, get, set)
  local width = math.min(W.COLUMN, math.floor(r:GetWidth() / 2))
  r.dropdown = W.Dropdown(r, choices, get, function(v) set(v); r:Refresh() end, width)
  r.dropdown:SetPoint("RIGHT", -COLUMN_INSET, 0)
  -- The row shows its value through the dropdown.
  r.Refresh = function(self) self.dropdown:Refresh() end
end

-- Sets a choice row to the choice after its current one (an empty list has none to step to).
local function stepChoice(r, set)
  local nextChoice = W.NextChoice(r.choices, r.get())
  if nextChoice then set(nextChoice[1]) end
  r:Refresh()
end

-- A choice row's control: segments when the choices are few and short and they fit (segmentPlan: in equal cells of the
-- control column, else packed clear of the caption; a translation often runs longer than the English); else a dropdown,
-- the caption kept left of it.
local function addControl(r, choices, get, set, width)
  if fitsSegments(choices) then addSegments(r, choices, set) end
  if r.segments and segmentPlan(r, width) then layoutSegments(r) return end
  for _, s in ipairs(r.segments or {}) do s:Hide() end
  r.segments = nil
  addDropdown(r, withoutSpare(choices), get, set)
  fitCaption(r, width)
end

-- The width the longest of a dropdown's choices takes at full size (each is set on its text in turn, then the
-- current one put back).
local function longestChoice(d)
  local choices = type(d.choices) == "function" and d.choices() or d.choices
  local widest = 0
  for _, c in ipairs(choices) do
    d.text:SetText(c[2])
    widest = math.max(widest, T.FullWidth(d.text))
  end
  d:Refresh()
  return math.ceil(widest)
end

-- Widens a choice row's dropdown past the control column only to hold its longest choice at full size (the text-fit
-- rule wins over style guide A1's one column), as far as the room its caption leaves spare (the caption keeps the
-- width it draws at on one line; a caption that wraps already leaves none). A row with segments is left alone.
---@param r table  a row from W.Choice
---@return table r
function W.WidenDropdown(r)
  if not r.dropdown then return r end
  local spare = r.label:GetWidth() - math.ceil(T.FullWidth(r.label))
  local more = math.min(spare, longestChoice(r.dropdown) + DROPDOWN_TEXT.room - r.dropdown:GetWidth())
  if more <= 0 then return r end
  r.dropdown:SetWidth(r.dropdown:GetWidth() + more)
  r.label:SetWidth(r.label:GetWidth() - more)
  return r
end

-- Makes row r a choice row: its control (addControl), its refresh, and a click on the caption that steps to the next
-- choice.
local function buildChoice(r, choices, get, set, width)
  r.choices, r.get = withoutSpare(choices), get
  addControl(r, choices, get, set, width)
  r.Refresh = r.Refresh or refreshSegments
  r:SetScript("OnClick", ns.Guard("click choice", function(self) stepChoice(self, set) end))
  r:Refresh()
  return r
end

-- A choice row: segments when they fit, else a dropdown. Clicking the caption steps to the next choice.
function W.Choice(parent, caption, choices, get, set, width)
  local r = row(parent, caption, width)
  r.caption = caption
  return buildChoice(r, choices, get, set, width)
end

-- A choice row that keeps to the control column (an options card's): segments only in its equal cells, else a
-- dropdown, never packed segments reaching left of the column, so every control in a card starts on one left edge.
---@return table r  the row, as W.Choice makes it
function W.ColumnChoice(parent, caption, choices, get, set, width)
  local r = row(parent, caption, width)
  r.caption, r.cellsOnly = caption, true
  return buildChoice(r, choices, get, set, width)
end

-- A choice with no caption that leads its line (a toolbar's view switch): its segments start on the row's left edge, on
-- the text edge of what holds it, rather than ending on a control column. One whose labels don't fit is a dropdown.
---@return table r  the row from W.Choice
function W.LeadChoice(parent, choices, get, set, width)
  local r = W.Choice(parent, "", choices, get, set, width)
  r.lead = r.segments ~= nil
  r:Refresh()
  return r
end

-- Dropdown -----------------------------------------------------------------------------------

local menu
-- The most items a dropdown menu shows at once; the mouse wheel scrolls a
-- longer list (every bar texture other addons share, say).
local MENU_ROWS = 16
-- How tall a menu item is: an inline control's height.
local MENU_ROW = T.CONTROL_H
-- A menu item's text inset from its left, the check mark's size and inset from its right, the gap kept between a
-- label and the check, and the menu's padding round its rows (the style guide's 4, which keeps a row's hover wash
-- inside the menu's rounded corners) (units).
local MENU_ITEM = { text = 8, check = 12, edge = 8, gap = 4, pad = T.SPACE.tight }
W.MENU_ITEM = MENU_ITEM

-- Hides the open dropdown menu.
function W.CloseMenu()
  if menu then menu:Hide() end
end

-- True while a dropdown menu is open.
function W.MenuOpen()
  return menu ~= nil and menu:IsShown()
end

-- One item in the menu: its text, a check on the current choice.
local function menuItem(i)
  local b = CreateFrame("Button", nil, menu)
  b:SetHeight(MENU_ROW)
  b:SetPoint("TOPLEFT", MENU_ITEM.pad, -MENU_ITEM.pad - (i - 1) * MENU_ROW)
  b:SetPoint("TOPRIGHT", -MENU_ITEM.pad, -MENU_ITEM.pad - (i - 1) * MENU_ROW)
  flat(b, "HIGHLIGHT", "hover"):SetAllPoints()
  b.text = T.Text(b:CreateFontString(nil, "OVERLAY"), "label")
  b.text:SetPoint("LEFT", MENU_ITEM.text, 0)
  b.check = icon(b, "Check", MENU_ITEM.check, "accent")
  b.check:SetPoint("RIGHT", -MENU_ITEM.edge, 0)
  return b
end

-- Fills menu item i with a choice; picking it runs pick(value) and closes the menu.
local function fillItem(i, choice, current, pick)
  menu.items[i] = menu.items[i] or menuItem(i)
  local b = menu.items[i]
  b.text:SetText(choice[2])
  T.Color(b.text, choice[1] == current and "accentText" or "text")
  b.check:SetShown(choice[1] == current)
  b:SetScript("OnClick", ns.Guard("click menu item", function() W.CloseMenu(); pick(choice[1]) end))
  b:Show()
end

-- Sizes and places the menu's scroll thumb (T.SCROLL): shown with its track only when the list is longer than the
-- menu, as tall as the menu's share of it, down its travel as far as the list is scrolled.
local function placeMenuThumb(shown)
  local total, h = #menu.choices, shown * MENU_ROW
  menu.thumb:SetShown(total > MENU_ROWS)
  menu.track:SetShown(total > MENU_ROWS)
  if total <= MENU_ROWS then return end
  local size = math.max(MENU_ROW, h * shown / total)
  menu.thumb:SetHeight(size)
  menu.thumb:ClearAllPoints()
  menu.thumb:SetPoint("TOPRIGHT", menu, "TOPRIGHT", -2, -MENU_ITEM.pad - menu.offset / (total - MENU_ROWS) * (h - size))
end

-- Fills the menu's items from its choices, from the one after menu.offset.
local function fillMenu()
  local d, shown = menu.owner, math.min(#menu.choices, MENU_ROWS)
  for i = 1, shown do fillItem(i, menu.choices[menu.offset + i], d.get(), d.set) end
  for i = shown + 1, #menu.items do menu.items[i]:Hide() end
  menu:SetSize(menu.width, shown * MENU_ROW + 2 * MENU_ITEM.pad)
  placeMenuThumb(shown)
end

-- The menu's width for a dropdown: the dropdown's (or the width it asks for), wider when a choice's label as drawn
-- needs more (the menu's padding, its inset, then the gap and the check mark), so no label runs past the edge or under
-- the check.
local function menuWidth(d)
  local room, width = 2 * MENU_ITEM.pad + MENU_ITEM.text + MENU_ITEM.gap + MENU_ITEM.check + MENU_ITEM.edge, d.menuWidth or d:GetWidth()
  for _, choice in ipairs(menu.choices) do
    menu.measure:SetText(choice[2])
    width = math.max(width, math.ceil(menu.measure:GetUnboundedStringWidth()) + room)
  end
  return width
end

-- Scrolls a long menu one item per wheel step, within its list.
local function scrollMenu(_, delta)
  menu.offset = math.max(0, math.min(#menu.choices - MENU_ROWS, menu.offset - delta))
  fillMenu()
end

-- The invisible full-screen catcher under the open menu: a click anywhere else closes the menu (and goes no further).
local function addCatcher()
  menu.catcher = CreateFrame("Button", nil, UIParent)
  menu.catcher:SetAllPoints(UIParent)
  menu.catcher:SetFrameStrata("FULLSCREEN_DIALOG")
  menu.catcher:SetScript("OnMouseDown", ns.Guard("menu outside click", W.CloseMenu))
  menu.catcher:Hide()
end

-- Each frame while the menu is open: it closes once the window its dropdown sits in stops showing (a bag
-- closed, the auction house left), so its catcher never eats the next click. It asks the dropdown's parent,
-- since a dropdown can be hidden itself (the auction shop's row menu).
local function closeWhenOwnerGone(m)
  local owner = m.owner
  local host = owner and (owner:GetParent() or owner)
  if host and not host:IsVisible() then W.CloseMenu() end
end

-- Escape closes the menu first, over a dialog or window under it that would otherwise take the key (the game's
-- Escape path closes the windows in its list in one go). The menu holds the keyboard while shown out of combat
-- and passes every other key on; the game's own Escape handler list is never touched (an addon's insert there
-- would taint it). In a fight no key is held, and ns.CloseOnEscape stays the way in.
local function holdMenuKeys()
  menu:HookScript("OnShow", ns.Guard("menu keys show", ns.HoldKeyboard))
  menu:HookScript("OnHide", ns.Guard("menu keys hide", ns.HoldKeyboard))
  ns.ReleaseKeyboardInCombat(menu)
  menu:HookScript("OnKeyDown", ns.Guard("menu key", function(m, key)
    if ns.InCombat() or not ns.Client.Has("keyPropagate") then return end
    if key == "ESCAPE" then W.CloseMenu() end
    m:SetPropagateKeyboardInput(key ~= "ESCAPE")
  end))
end

-- Escape and a fight close the menu (a fight, so its click catcher is never up over the action bars; a menu opened in a
-- fight gets no catcher at all, so the next click on a bar is not swallowed). The menu
-- showed or hid: its catcher follows (just under it), and the dropdown that opened it keeps its hover
-- look (T.HoldHover) only while it is open; while open it watches that its dropdown's window still shows.
local function wireMenuState()
  ns.CloseOnEscape(menu)
  ns.On("PLAYER_REGEN_DISABLED", W.CloseMenu)
  menu:SetScript("OnUpdate", closeWhenOwnerGone)
  menu:SetScript("OnShow", ns.Guard("menu show", function(m) m.catcher:SetShown(not ns.InCombat()) end))
  menu:SetScript("OnHide", ns.Guard("menu hide", function(m)
    m.catcher:Hide()
    if m.owner then T.HoldHover(m.owner, false) end
  end))
end

-- The menu's item list and its scroll bar (T.SCROLL): the track down the items' height at the menu's right edge and
-- the thumb in it (placed by fillMenu), on a frame over the items so a hovered row never covers them.
local function addMenuThumb()
  menu.items = {}
  menu.thumbHost = CreateFrame("Frame", nil, menu)
  menu.thumbHost:SetAllPoints(menu)
  menu.thumbHost:SetFrameLevel(menu:GetFrameLevel() + MENU_ROWS + 2)
  menu.track = T.ScrollTrack(menu.thumbHost)
  menu.track:SetPoint("TOPRIGHT", menu, "TOPRIGHT", -2, -MENU_ITEM.pad)
  menu.track:SetPoint("BOTTOMRIGHT", menu, "BOTTOMRIGHT", -2, MENU_ITEM.pad)
  menu.thumb = T.ScrollThumb(menu.thumbHost)
end

-- A hidden label on the menu that measures each choice as an item would draw it (menuWidth).
local function addMeasure()
  menu.measure = T.Text(menu:CreateFontString(nil, "OVERLAY"), "label")
  menu.measure:Hide()
end

-- The shared menu frame, built once: a raised panel above everything, closed by Escape, a click outside or a pick.
local function menuFrame()
  if menu then return menu end
  menu = T.Panel(CreateFrame("Frame", "Vanguard_Menu", UIParent), { raised = true, shadow = true, size = "card", border = "softEdge" })
  menu:SetFrameStrata("FULLSCREEN_DIALOG")
  menu:EnableMouse(true)
  menu:SetClampedToScreen(true)
  menu:EnableMouseWheel(true)
  menu:SetScript("OnMouseWheel", scrollMenu)
  for _, add in ipairs({ addMenuThumb, addMeasure, addCatcher, wireMenuState, holdMenuKeys }) do add() end
  menu:Hide()
  return menu
end

-- How far a menu starts scrolled: enough to show the current choice.
local function startOffset(choices, current)
  local i = indexOf(choices, current)
  if i then return math.max(0, i - MENU_ROWS) end
  return 0
end

-- The highest frame level in a frame's tree: the frame and every frame under it.
local function deepestLevel(f)
  local top = f:GetFrameLevel()
  for _, child in ipairs({ f:GetChildren() }) do top = math.max(top, deepestLevel(child)) end
  return top
end

-- The window a dropdown sits in: its ancestor just under UIParent.
local function windowOf(d)
  local f = d
  while f:GetParent() and f:GetParent() ~= UIParent do f = f:GetParent() end
  return f
end

-- Lifts the menu over every frame of the window its dropdown sits in when that window shares the menu's strata (the
-- position popover): the client's Raise can leave it between the window and the window's own rows, so its backdrop
-- hides under the window, its labels mix with the rows' and the clicks go to the boxes under it.
local function liftOverOwner()
  local win = menu.owner and windowOf(menu.owner)
  if not (win and win ~= menu.owner and win:GetFrameStrata() == menu:GetFrameStrata()) then return end
  local floor = deepestLevel(win) + 1
  if menu:GetFrameLevel() < floor then menu:SetFrameLevel(floor) end
end

-- Raises the menu over a dialog in the same strata (ns.Dialog's), whichever was made first, and over its own
-- dropdown's window, with its scroll thumb over its items and its catcher just under it.
local function raiseMenu()
  menu:Raise()
  liftOverOwner()
  menu.thumbHost:SetFrameLevel(menu:GetFrameLevel() + MENU_ROWS + 2)
  menu.catcher:SetFrameLevel(math.max(0, menu:GetFrameLevel() - 1))
end

-- How many units of the menu's scale lie between a dropdown's bottom edge and the screen's (nil when it has no spot yet).
local function roomBelow(d)
  local bottom = d:GetBottom()
  return bottom and bottom * d:GetEffectiveScale() / menu:GetEffectiveScale()
end

-- Puts the menu under a dropdown and shows it, over everything; above the dropdown instead when the screen's
-- bottom edge is nearer than the menu is tall (the clamp would otherwise slide it up over the dropdown).
local function showMenuUnder(d)
  local room = roomBelow(d)
  menu:ClearAllPoints()
  if room and room < menu:GetHeight() + 2 then menu:SetPoint("BOTTOMLEFT", d, "TOPLEFT", 0, 2)
  else menu:SetPoint("TOPLEFT", d, "BOTTOMLEFT", 0, -2) end
  menu:Show()
  raiseMenu()
end

-- Opens the menu under a dropdown with its choices (scrolled to the current one).
local function openMenu(d)
  menuFrame()
  if menu.owner and menu.owner ~= d then T.HoldHover(menu.owner, false) end
  menu.owner = d
  T.HoldHover(d, true)
  menu.choices = type(d.choices) == "function" and d.choices() or d.choices
  menu.offset = startOffset(menu.choices, d.get())
  menu.width = menuWidth(d)
  fillMenu()
  showMenuUnder(d)
end

-- Opens the menu under a button that carries choices, get and set as a dropdown does (a dropdown, the options window's
-- More tab), or closes it when it is that button's menu that is open.
---@param owner table  the button the menu opens under
function W.ToggleMenu(owner)
  if menu and menu:IsShown() and menu.owner == owner then W.CloseMenu() else openMenu(owner) end
end

-- Shows the current choice's text.
local function refreshDropdown(d)
  local choices = type(d.choices) == "function" and d.choices() or d.choices
  d.text:SetText(currentText(choices, d.get()))
end

-- The dropdown's arrow at its right edge, and the current choice on one line
-- between the left edge and the arrow; a choice too long for the box shrinks a little, then ends in "...".
local function addDropdownText(d)
  d.arrow = icon(d, "Down", DROPDOWN_TEXT.arrow, "text2")
  d.arrow:SetPoint("RIGHT", -DROPDOWN_TEXT.edge, 0)
  -- T.FitText shrinks the text to the box less an equal inset each side; the text's own room (DROPDOWN_TEXT.left
  -- in, and the arrow's room at the right) adds up to the same, so it is anchored there after.
  d.text = T.FitText(T.Text(d:CreateFontString(nil, "OVERLAY"), "label"), d, DROPDOWN_TEXT.room / 2)
  d.text:ClearAllPoints()
  d.text:SetPoint("LEFT", DROPDOWN_TEXT.left, 0)
  d.text:SetPoint("RIGHT", d.arrow, "LEFT", -DROPDOWN_TEXT.gap, 0)
  d.text:SetJustifyH("LEFT")
end

-- A dropdown, T.CONTROL_H tall: shows the current choice; click to pick from a menu. choices
-- is a list of { value, text } or a function returning one.
function W.Dropdown(parent, choices, get, set, width)
  local d = T.Button(CreateFrame("Button", nil, parent))
  d:SetSize(width or W.COLUMN, T.CONTROL_H)
  d.choices, d.get, d.Refresh = choices, get, refreshDropdown
  -- The caller's setter, then a redraw so the box shows what was picked.
  d.set = function(value) set(value) d:Refresh() end
  addDropdownText(d)
  d:SetScript("OnClick", ns.Guard("click dropdown", W.ToggleMenu))
  d:Refresh()
  return d
end

-- Slider -------------------------------------------------------------------------------------

-- Runs the fill to w units from the track's left end: its right end moves and the middle stretches between
-- the two round ends, which narrow when there is no room for both. Under one unit it hides (the thumb sits there).
local function placeFill(r, w)
  local p, cap = r.fillParts, math.min(SLIDER_HEIGHT / 2, math.max(w, 1) / 2)
  for _, part in ipairs(p) do part:SetShown(w >= 1) end
  p[1]:SetWidth(cap)
  p[3]:SetWidth(cap)
  p[3]:SetPoint("TOPLEFT", r.track, "TOPLEFT", w - cap, 0)
  p[3]:SetPoint("BOTTOMLEFT", r.track, "BOTTOMLEFT", w - cap, 0)
end

-- Centres the thumb, its shade and its outline x units along the track.
local function placeThumb(r, x)
  for _, part in ipairs({ r.thumb, r.thumbShade, r.thumbLine }) do
    part:ClearAllPoints()
    part:SetPoint("CENTER", r.track, "LEFT", x, 0)
  end
end

-- Places the fill and thumb for the current value, and shows it as text; a locked slider's
-- thumb dims (T.SLIDER.thumbOff) and its caption is muted.
local function refreshSlider(r)
  local v, locked = r.get(), r.locked and r.locked()
  local share = math.max(0, math.min(1, (v - r.min) / (r.max - r.min)))
  tintTrack(r, T.SLIDER.track, T.SLIDER.line)
  for _, part in ipairs(r.fillParts) do T.Tint(part, T.SLIDER.fill) end
  T.Tint(r.thumb, locked and T.SLIDER.thumbOff or T.SLIDER.thumbColor)
  T.Color(r.label, locked and "muted" or "text")
  T.Glide(r, r.track:GetWidth() * share, function(x) placeFill(r, x) placeThumb(r, x) end, r.dragging)
  r.value:SetText(r.format(v))
end

-- A value snapped to the slider's step and range.
local function snap(r, v)
  local stepped = r.min + math.floor((v - r.min) / r.step + 0.5) * r.step
  return math.max(r.min, math.min(r.max, stepped))
end

-- Sets the value from where the cursor is along the track (while dragging).
local function dragTo(r)
  local x = type(GetCursorPosition) == "function" and GetCursorPosition()
  local left = r.track:GetLeft()
  if not x or not left then return end
  local share = (x / r.track:GetEffectiveScale() - left) / r.track:GetWidth()
  local v = snap(r, r.min + share * (r.max - r.min))
  if v == r.dragged then return end
  r.dragged = v
  r.set(v)
  r:Refresh()
end

-- Moves the value by n steps (clamped).
local function stepBy(r, n)
  r.set(snap(r, r.get() + n * r.step))
  r:Refresh()
end

-- Ends a drag along the track: the cursor is no longer followed.
local function endDrag(r)
  r.dragging, r.dragged = false, nil
  r.track:SetScript("OnUpdate", nil)
end

-- Dragging along the track: follow the cursor from mouse down to mouse up, or until the slider hides (its window
-- closed mid-drag, so no mouse up comes); a failing step is caught once under its name, not raised every frame.
local function wireDrag(r)
  local follow = ns.Guard("slider drag", function() dragTo(r) end)
  r.track:SetScript("OnMouseDown", function() r.dragging = true r.track:SetScript("OnUpdate", follow) end)
  r.track:SetScript("OnMouseUp", function() endDrag(r) end)
  r.track:HookScript("OnHide", function() endDrag(r) end)
end

-- The fill (T.SLIDER.fill): a pill on the track itself (its ARTWORK, under the thumb and the outline) from the track's
-- left end, its left end fixed, its middle between the ends; placeFill runs its right end to the thumb.
local function addFill(r)
  r.fillParts = T.CapsuleArt(r.track, "ARTWORK", "Pill", T.SLIDER.fill)
  local p = r.fillParts
  p[1]:SetPoint("TOPLEFT")
  p[1]:SetPoint("BOTTOMLEFT")
  p[2]:SetPoint("TOPLEFT", p[1], "TOPRIGHT")
  p[2]:SetPoint("BOTTOMRIGHT", p[3], "BOTTOMLEFT")
  placeFill(r, 0)
end

-- The round thumb, its shade and its dark outline (refreshSlider places them), stacked in that order above the
-- track's outline, so the thumb reads as a solid disc with a defined edge over the fill.
local function addThumb(r)
  r.thumb = art(r.track, "OVERLAY", "Knob", T.SLIDER.thumbColor, 1)
  r.thumbShade = art(r.track, "OVERLAY", "KnobShade", T.SLIDER.shade, 2)
  r.thumbLine = art(r.track, "OVERLAY", "KnobLine", "edge", 3)
  for _, part in ipairs({ r.thumb, r.thumbShade, r.thumbLine }) do part:SetSize(SLIDER_THUMB, SLIDER_THUMB) end
end

-- The track: an inset pill with its outline (SliderLine, one pixel at the track's height). The fill and thumb
-- go on it, and dragging sets the value.
local function addTrack(r)
  r.track = CreateFrame("Button", nil, r)
  r.track:SetSize(TRACK_WIDTH, SLIDER_HEIGHT)
  r.track:SetPoint("RIGHT", -(COLUMN_INSET + W.VALUE_SLOT + COLUMN_INSET), 0)
  local capsule = T.Capsule(r.track, SLIDER_HEIGHT, T.SLIDER.track, { line = T.SLIDER.line, edge = "SliderLine" })
  r.trackArt, r.outline = capsule.fill, capsule.line
  addFill(r)
  addThumb(r)
  wireDrag(r)
end

-- Clicking the caption steps up, wrapping to the minimum after the maximum: the slider's, or the setting's
-- own where it keeps to a narrower range (a frame's size), so a step up there changes nothing. A value past the
-- slider's end steps to the end.
local function stepOrWrap(r)
  local before = r.get()
  if before > r.max then r.set(r.max) r:Refresh() return end
  if before < r.max then stepBy(r, 1) end
  if r.get() ~= before then return end
  r.set(r.min)
  r:Refresh()
end

-- A locked slider's tooltip: why it's locked, and how to unlock it.
local function lockTip(f)
  local why = f.slider.locked()
  if not why or not GameTooltip then return end
  GameTooltip:SetOwner(f, "ANCHOR_RIGHT")
  GameTooltip:SetText(why, nil, nil, nil, nil, true)
  GameTooltip:Show()
end

-- A slider that can lock (opts.locked() gives why, or nil): while it does, its value can't be
-- changed, and hovering it (the row or its track) shows why.
local function addLock(r, locked)
  local set = r.set
  r.locked = locked
  -- A value is set only while the slider isn't locked.
  r.set = function(v) if not locked() then set(v) end end
  for _, f in ipairs({ r, r.track }) do
    f.slider = r
    f:SetScript("OnEnter", lockTip)
    f:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  end
end

-- The default slider text: v rounded to the step's decimals (whole numbers for whole steps), so float noise never shows.
local function roundedText(step)
  local places = 0
  while places < 4 and math.abs(step * 10 ^ places - math.floor(step * 10 ^ places + 0.5)) > 1e-6 do places = places + 1 end
  return function(v) return string.format("%." .. places .. "f", v) end
end

-- The value text, right-aligned in a fixed slot so a long number can't run over the track.
local function addValueText(r)
  r.value = T.Text(r:CreateFontString(nil, "OVERLAY"), "number", "text2")
  r.value:SetPoint("RIGHT", -COLUMN_INSET, 0)
  r.value:SetWidth(W.VALUE_SLOT)
  r.value:SetJustifyH("RIGHT")
  W.AddTypedValue(r)
end

-- A typed value (style guide C1): a click on a slider's value opens a small box over it; Enter takes the step whose
-- shown number is nearest what was typed (so "50" on a slider shown in percent means 50%), Escape or a click away
-- leaves the value as it was. A locked or greyed slider opens none.
do
  -- The number a slider's text shows for v (the first number in its format), or nil.
  local function shownNumber(r, v)
    return tonumber((r.format(v) or ""):match("%-?%d+%.?%d*"))
  end

  -- The step on the slider whose shown number is nearest n.
  local function nearestStep(r, n)
    local best, gap = r.min, math.huge
    for i = 0, math.floor((r.max - r.min) / r.step + 0.5) do
      local v = math.min(r.min + i * r.step, r.max)
      local off = math.abs((shownNumber(r, v) or math.huge) - n)
      if off < gap then best, gap = v, off end
    end
    return best
  end

  -- Enter in the box: the nearest step to a number typed, then the box closes; text with no number, or the text the
  -- box opened with, changes nothing (a value off the steps, like the weights wizard's, stays as it is).
  local function applyTyped(box)
    local r, n = box.slider, ns.TypedNumber((box:GetText() or ""):match("%-?%d*[%.,]?%d+"))
    if box:GetText() == box.opened then n = nil end
    if n and not (r.locked and r.locked()) then r.set(nearestStep(r, n)) r:Refresh() end
    box:ClearFocus()
  end

  -- Opens the box over the value with the number it shows, all of it selected, for typing over.
  local function openBox(hit)
    local r = hit.slider
    if (r.locked and r.locked()) or not r:IsEnabled() then return end
    r.typed.opened = tostring(shownNumber(r, r.get()) or "")
    r.typed:SetText(r.typed.opened)
    r.typed:Show()
    r.typed:SetFocus()
    r.typed:HighlightText()
  end

  -- The box over a slider's value (shown only while typing; it hides when it loses the typing) and the click target
  -- over the value that opens it.
  function W.AddTypedValue(r)
    r.typed = W.CentreNumber(W.Input(r, W.VALUE_SLOT))
    r.typed:SetPoint("RIGHT", -COLUMN_INSET + T.SPACE.tight, 0)
    r.typed.slider = r
    r.typed:SetScript("OnEnterPressed", ns.Guard("type a slider value", applyTyped))
    r.typed:HookScript("OnEditFocusLost", ns.Guard("close a slider value", function(box) box:Hide() end))
    r.typed:Hide()
    r.valueHit = CreateFrame("Button", nil, r)
    r.valueHit:SetAllPoints(r.value)
    r.valueHit.slider = r
    r.valueHit:SetScript("OnClick", ns.Guard("open a slider value", openBox))
  end
end

-- A faint tick on a slider's track where its default sits (style guide C1), so a value can be put back by eye.
---@param r table  a row from W.Slider
---@param v number  the default
function W.DefaultTick(r, v)
  local share = math.max(0, math.min(1, (v - r.min) / (r.max - r.min)))
  r.defaultTick = T.Tint(r.track:CreateTexture(nil, "ARTWORK", nil, 7), T.SLIDER.tick)
  r.defaultTick:SetTexture(T.WHITE)
  T.PixelWidth(r.defaultTick, r.track)
  r.defaultTick:SetHeight(SLIDER_HEIGHT + T.SPACE.tight)
  r.defaultTick:SetPoint("CENTER", r.track, "LEFT", r.track:GetWidth() * share, 0)
end

-- A slider row for a number from min to max in steps; format(v) is its
-- text. Clicking the caption steps up (wrapping to min); dragging along the
-- track sets it; a click on the value lets it be typed (W.AddTypedValue). The wheel over it scrolls the page, as over
-- any row. With opts.locked, it locks while that says why (see addLock).
function W.Slider(parent, caption, opts, get, set, width)
  local r = row(parent, caption, width)
  r.min, r.max, r.step, r.format = opts.min, opts.max, opts.step, opts.format or roundedText(opts.step)
  r.get, r.set, r.Refresh, r.Step = get, set, refreshSlider, stepBy
  fitCaption(r, width)
  addTrack(r)
  if opts.locked then addLock(r, opts.locked) end
  addValueText(r)
  r:SetScript("OnClick", ns.Guard("click slider", stepOrWrap))
  r:Refresh()
  return r
end

-- Search -------------------------------------------------------------------------------------

-- Shows the hint only while the box is empty.
local function refreshHint(e)
  local empty = (e:GetText() or "") == ""
  e.hint:SetShown(empty)
  if e.clear then e.clear:SetShown(not empty) end
end

-- The clear glyph at a search box's right end: a small Close button, shown only while the box has text; a click
-- empties the box (which runs onChange through OnTextChanged) and hands the typing back to it.
local function addClear(e)
  e.clear = CreateFrame("Button", nil, e)
  e.clear:SetSize(T.CONTROL_H, T.CONTROL_H)
  e.clear:SetPoint("RIGHT")
  e.clear.glyph = W.IconTexture(e.clear, "Close", 10, "text2")
  e.clear.glyph:SetPoint("CENTER")
  e.clear:SetScript("OnClick", ns.Guard("clear search", function() e:SetText("") e:ClearFocus() end))
  e.clear:SetScript("OnEnter", ns.Guard("hover clear", function(b) T.Tint(b.glyph, "text") end))
  e.clear:SetScript("OnLeave", ns.Guard("hover clear", function(b) T.Tint(b.glyph, "text2") end))
  e.clear:Hide()
end

-- A search box's hint: one line between the magnifier and the clear glyph's room, cut at the right
-- (a longer translation or a larger text size must not run past the box).
local function addHint(e, hint)
  e.hint = T.Text(e:CreateFontString(nil, "OVERLAY"), "label", "disabled")
  e.hint:SetPoint("LEFT", T.SEARCH_INSET, 0)
  e.hint:SetPoint("RIGHT", -T.CONTROL_H, 0)
  e.hint:SetJustifyH("LEFT")
  e.hint:SetWordWrap(false)
  e.hint:SetText(hint)
end

-- A search box with a magnifier and a hint; onChange(text) runs as you type.
function W.Search(parent, width, hint, onChange)
  local e = W.Input(parent, width)
  e:SetTextInsets(T.SEARCH_INSET, T.CONTROL_H, 0, 0)
  e.glass = icon(e, "Search", T.SEARCH_ICON, "text2")
  e.glass:SetPoint("LEFT", T.SPACE.gap, 0)
  addHint(e, hint)
  addClear(e)
  e:SetScript("OnTextChanged", function(self) refreshHint(self); onChange(self:GetText() or "") end)
  return e
end
