-- The "Your keys" card on the Action bars page: a drawn keyboard and mouse where each
-- key shows the icon of the spell, macro or item on it and a short key name, with the
-- None, Shift, Ctrl and Alt tabs over it (and a choice of QWERTY, QWERTZ or AZERTY letters, the client locale's
-- unless picked) and the tab's bound keys listed under it. The picture has the function keys and the number pad. The
-- tabs follow the modifier held. Hover a key for what it does. It only reads: no key is
-- written, so it stays open in combat. On WoW Forever, right-click a key key setup changed to
-- put it back (Modules/KeybindsApply.lua). The drawn keyboard, KV.Keyboard, is shared with key
-- setup (Modules/KeybindsWizard.lua). Data: Modules/KeysView.lua.

local ADDON, ns = ...

local T = ns.Theme
local L = ns.L
local W = ns.Widgets
local O = ns.Options
local KV = ns.KeysView
local AB = ns.GetModule("ActionBars")

-- Sizes (units): a key, the gap between keys, a tab's width, and the list's lines and line height.
local SIZE = { cap = 29, gap = 3, tab = 84, tabRow = 30, lines = 8, line = 16, layout = 150, padGap = 8 }
-- The keyboard picture's height: its rows (the space bar's included), then the mouse row.
KV.KEYBOARD_H = (KV.ROW_COUNT + 1) * (SIZE.cap + SIZE.gap) + T.SPACE.gap
-- The page's current frames, replaced when the page is built again.
local view = {}

-- Puts a key's label where its state wants it: in the corner over an icon, else in the middle.
local function placeLabel(cap, hasIcon)
  cap.label:ClearAllPoints()
  cap.label:SetPoint(hasIcon and "TOPLEFT" or "CENTER", hasIcon and 3 or 0, hasIcon and -2 or 0)
end

-- Shows an icon on a key (nil for none), with its label in the corner over it or in the middle without.
---@param cap table  a key of KV.Keyboard
---@param icon any|nil
function KV.SetCapIcon(cap, icon)
  cap.icon:SetTexture(icon)
  cap.icon:SetShown(icon ~= nil)
  placeLabel(cap, icon ~= nil)
end

-- A key's scripts: its tooltip under the mouse (hooked, so the button look keeps its hover) and, when the
-- keyboard's owner takes clicks, a left or right click.
local function wireCap(cap, opts)
  cap:HookScript("OnEnter", ns.Guard("enter key", function(self) GameTooltip:SetOwner(self, "ANCHOR_RIGHT") opts.tip(self) GameTooltip:Show() end))
  cap:HookScript("OnLeave", ns.Guard("leave key", function() GameTooltip:Hide() end))
  cap:HookScript("OnHide", ns.Guard("hide key", function(self) if GameTooltip:GetOwner() == self then GameTooltip:Hide() end end))
  if not opts.click then return end
  cap:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  cap:SetScript("OnClick", ns.Guard("click key", opts.click))
end

-- A key: a themed button with its icon and short name, wide for the space bar.
local function newCap(r, key, width)
  local cap = T.Button(CreateFrame("Button", nil, r))
  cap:SetSize(width, SIZE.cap)
  cap.key = key
  cap.icon = T.Crop(cap:CreateTexture(nil, "ARTWORK"))
  cap.icon:SetSize(SIZE.cap - 8, SIZE.cap - 8)
  cap.icon:SetPoint("CENTER")
  cap.label = T.Text(cap:CreateFontString(nil, "OVERLAY"), "barSmall")
  cap.label:SetText(AB.ShortKey(key))
  wireCap(cap, r.opts)
  return cap
end

-- One keyboard row's keys, from x across (the row's offset in key widths): the row's first key is wide when the
-- row says so (the space bar, the pad's 0). Each key notes its row and place, which the layout choice moves.
local function buildRow(r, row, x, y)
  x = x + row.offset * (SIZE.cap + SIZE.gap)
  for i, key in ipairs(row.keys) do
    local width = (i == 1 and row.wide) and row.wide * SIZE.cap + (row.wide - 1) * SIZE.gap or SIZE.cap
    local cap = newCap(r, key, width)
    cap:SetPoint("TOPLEFT", x, -y)
    r.caps[#r.caps + 1] = cap
    x = x + width + SIZE.gap
  end
end

-- The main block's rows, the layout's letters in the three middle ones: key slots by row and place.
local function buildMain(r)
  for i, row in ipairs(KV.Rows()) do
    buildRow(r, row, 0, (i - 1) * (SIZE.cap + SIZE.gap))
    for j = 1, #row.keys do r.caps[#r.caps - #row.keys + j].slot = { i, j } end
  end
end

-- The number pad right of the main block, from the number row down.
local function buildPad(r)
  local x = KV.MAIN_COLS * (SIZE.cap + SIZE.gap) + SIZE.padGap
  for i, row in ipairs(KV.PAD) do buildRow(r, row, x, i * (SIZE.cap + SIZE.gap)) end
end

-- The mouse row under the keyboard: the middle and side buttons and the wheel, wider keys.
local function buildMouse(r, y)
  for i, key in ipairs(KV.MOUSE) do
    local cap = newCap(r, key, SIZE.cap * 2)
    cap:SetPoint("TOPLEFT", (i - 1) * (SIZE.cap * 2 + SIZE.gap), -y)
    r.caps[#r.caps + 1] = cap
  end
end

-- Puts each main-block key on the layout's letter for its place (the keys of every other row stay as they are).
local function relayout(r)
  local rows = KV.Rows()
  for _, cap in ipairs(r.caps) do
    local slot = cap.slot
    cap.key = slot and rows[slot[1]].keys[slot[2]] or cap.key
    cap.label:SetText(AB.ShortKey(cap.key))
  end
end

-- Repaints every key with the keyboard's painter, after the layout's letters are on their keys.
local function refreshKeyboard(r)
  relayout(r)
  for _, cap in ipairs(r.caps) do r.opts.paint(cap) end
end

-- The drawn keyboard and mouse, width wide and KV.KEYBOARD_H tall: r.caps holds its keys (each with key, icon and
-- label), r:Refresh() repaints them. opts: paint(cap) paints a key, tip(cap) fills the tooltip GameTooltip shows
-- over it, click(cap, button) (optional) takes a left or right click. Shared by the Your keys card and key setup.
---@param parent table
---@param width number
---@param opts table  paint, tip, click
---@return table r
function KV.Keyboard(parent, width, opts)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, KV.KEYBOARD_H)
  r.caps, r.opts, r.Refresh = {}, opts, refreshKeyboard
  buildMain(r)
  buildPad(r)
  buildMouse(r, KV.ROW_COUNT * (SIZE.cap + SIZE.gap) + T.SPACE.gap)
  return r
end

-- The Your keys card ------------------------------------------------------------------------------

-- Whether Vanguard's key setup changed the key, so it can be put back (WoW Forever only).
local function changedHere(chord)
  return ns.IsForever() and ns.KeybindsApply.Changed(chord)
end

-- The tooltip's lines for a click cast on the key: what it casts over the raid frames and, when the key also does
-- something else, that it has two jobs (the clash the key's mark shows).
local function castTip(cap)
  local action = ns.GetModule("ClickCast").ActionText(cap.cast)
  local clash = cap.entry ~= nil
  GameTooltip:AddLine(ns.Format(L["Over the raid frames: {action} (click casting)"], { action = action }), T.RGB(clash and "warn" or "good"))
  if clash then GameTooltip:AddLine(L["Two jobs on one key: over the raid frames it casts, anywhere else it does the line above."], T.RGB("warn")) end
end

-- What a key does, in the tooltip; a key key setup changed says how to put it back; a click cast on it says what it
-- casts over the raid frames; one of the Posting run's keys says where it works.
local function showTip(cap)
  GameTooltip:SetText(KV.KeyText(cap.chord))
  local entry = cap.entry
  if entry or not cap.cast then GameTooltip:AddLine(entry and entry.place or L["Nothing is bound to this key."], T.RGB("text")) end
  if entry and entry.name then GameTooltip:AddLine(entry.name, T.RGB("text2")) end
  local note = entry and KV.KeyNote(entry.command)
  if note then GameTooltip:AddLine(note, T.RGB("text2")) end
  if cap.cast then castTip(cap) end
  if changedHere(cap.chord) then GameTooltip:AddLine(L["Right-click to put back what this key did before key setup."], T.RGB("accentText")) end
end

-- A key's label colour for what it holds now: text with an icon, accentText for one bound to something without
-- one, muted when free (the Your keys card and key setup's preview share it).
function KV.CapColor(entry)
  return entry and (entry.icon and "text" or "accentText") or "muted"
end

-- The click-cast mark on a key: how far in from its sides, how far up from its foot, and how tall (units).
KV.CAST_MARK = { inset = 3, lift = 2, height = 2 }

-- A key's click-cast mark, made the first time: a short bar along its foot.
local function castMark(cap)
  if cap.castMark then return cap.castMark end
  local mark, size = T.Snap(cap:CreateTexture(nil, "OVERLAY")), KV.CAST_MARK
  mark:SetTexture(T.WHITE)
  mark:SetPoint("BOTTOMLEFT", size.inset, size.lift)
  mark:SetPoint("BOTTOMRIGHT", -size.inset, size.lift)
  mark:SetHeight(size.height)
  cap.castMark = mark
  return mark
end

-- Shows the key's click-cast mark when a click cast is on it: in the good colour, or the warning colour where the
-- key also does something else (two jobs on one key).
local function paintCast(cap)
  if not (cap.cast or cap.castMark) then return end
  local mark = castMark(cap)
  mark:SetShown(cap.cast ~= nil)
  if cap.cast then T.Tint(mark, cap.entry and "warn" or "good") end
end

-- Paints a key for what it holds now: the icon and label of what is on it, or the muted label of a free key; a key
-- that only click casts over the raid frames is labelled as a bound one, and any click cast gets its mark.
local function paintCap(cap)
  cap.chord = KV.Chord(KV.TabById(KV.tab), cap.key)
  cap.entry, cap.cast = KV.Lookup(cap.chord), KV.ClickCast(cap.chord)
  local icon = cap.entry and cap.entry.icon
  KV.SetCapIcon(cap, icon)
  T.Color(cap.label, (cap.entry or not cap.cast) and KV.CapColor(cap.entry) or "accentText")
  paintCast(cap)
end

-- A right-click on a key key setup changed asks, then puts back what it did before. The window is read again
-- after it: putting back the last changed key turns Place new spells off.
local function clickCap(cap, button)
  if button ~= "RightButton" or not changedHere(cap.chord) then return end
  local chord = cap.chord
  ns.Ask(ns.Format(L["Put back what {key} did before key setup changed it?"], { key = KV.KeyText(chord) }), L["Put back"], function()
    ns.KeybindsApply.PutBack(chord)
    ns.Options.Refresh()
  end)
end

-- The tab to show now: the modifier held, else the one picked.
local function wantedTab()
  local held = KV.HeldTab()
  return held ~= "none" and held or KV.picked
end

-- Whether the card is on screen.
local function cardShown()
  return view.keyboard ~= nil and view.keyboard:IsVisible()
end

-- Repaints the card's three rows (not the whole page).
local function refreshCard()
  for _, r in ipairs({ view.tabs, view.keyboard, view.list }) do r:Refresh() end
end

-- The card was opened: shows the tab for the modifier held now (one let go while it was closed), and repaints the
-- rows when that tab differs, since the page was painted for the old one before the card showed.
local function syncTab()
  local tab = wantedTab()
  if tab == KV.tab then return end
  KV.tab = tab
  refreshCard()
end

-- The keyboard row kind: the card's keyboard, painted with what every key does now.
local function keyboardBuilder(parent, _, width)
  local r = KV.Keyboard(parent, width, { paint = paintCap, tip = showTip, click = clickCap })
  r:HookScript("OnShow", ns.Guard("show keys card", syncTab))
  view.keyboard = r
  return r
end

-- Picks a tab, which stays the one shown after a modifier is let go.
local function pickTab(id)
  KV.tab, KV.picked = id, id
  refreshCard()
end

-- A tab: a flat theme tab (T.Tab, as the options window's card tabs) with its caption, T.CONTROL_H tall like the
-- layout dropdown beside it, raised onto the card while it is the tab showing (refreshTabs).
local function newTab(parent, tab)
  local row = CreateFrame("Button", nil, parent)
  row:SetSize(SIZE.tab, T.CONTROL_H)
  T.Tab(row, { flat = true })
  row.label = T.Text(row:CreateFontString(nil, "OVERLAY"), "label")
  row.label:SetPoint("CENTER")
  row.label:SetText(tab.label)
  row:SetScript("OnClick", ns.Guard("click keys tab", function() pickTab(tab.id) end))
  row.tabId = tab.id
  return row
end

-- Marks the tab showing (its look and its caption's colour), and the layout chosen.
local function refreshTabs(r)
  for _, row in ipairs(r.tabs) do
    local showing = row.tabId == KV.tab
    T.SetChecked(row, showing)
    T.Tab(row)
    T.Color(row.label, showing and "text" or "text2")
  end
  r.layout:Refresh()
end

-- The layout dropdown's choices: Automatic (the client locale's), then each layout.
local function layoutChoices()
  local choices = { { "auto", L["Automatic"] } }
  for _, layout in ipairs(KV.LAYOUTS) do choices[#choices + 1] = { layout.id, layout.label } end
  return choices
end

-- The keyboard layout dropdown at the tabs row's right end; a pick redraws the card.
local function addLayoutChoice(r)
  r.layout = W.Dropdown(r, layoutChoices(), KV.LayoutChoice, function(id) KV.SetLayout(id) refreshCard() end, SIZE.layout)
  r.layout:SetPoint("RIGHT", r, "RIGHT", 0, 0)
  view.tabs = r
end

-- The tabs row kind: None, Shift, Ctrl, Alt, and the keyboard layout choice.
local function tabsBuilder(parent, _, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, SIZE.tabRow)
  r.tabs = {}
  for i, tab in ipairs(KV.TABS) do
    r.tabs[i] = newTab(r, tab)
    r.tabs[i]:SetPoint("LEFT", (i - 1) * (SIZE.tab + SIZE.gap), 0)
  end
  r.Refresh = refreshTabs
  addLayoutChoice(r)
  return r
end

-- What a key does off the raid frames, for its list line: "Bar 1 button 3 · Fireball", or nil for a key that only
-- click casts.
local function placeText(entry)
  if not entry.place then return nil end
  return entry.name and ns.Format(L["{place} · {name}"], { place = entry.place, name = entry.name }) or entry.place
end

-- What a key does, for its list line: its place, the click cast on it over the raid frames, or both.
local function whatText(entry)
  local place = placeText(entry)
  if not entry.cast then return place end
  local action = ns.GetModule("ClickCast").ActionText(entry.cast)
  if not place then return ns.Format(L["Over the raid frames: {action}"], { action = action }) end
  return ns.Format(L["{what}; over the raid frames: {action}"], { what = place, action = action })
end

-- One list line for an entry: "Shift-Q: Bar 1 button 3 · Fireball".
local function lineText(entry)
  return ns.Format(L["{key}: {what}"], { key = KV.KeyText(entry.chord), what = whatText(entry) })
end

-- What the list line i says for the entries: the entry, "and N more" on the last line, or nothing.
local function lineFor(entries, i)
  if i == SIZE.lines and #entries > SIZE.lines then
    return ns.Format(L["and {n} more"], { n = #entries - SIZE.lines + 1 })
  end
  return entries[i] and lineText(entries[i]) or ""
end

-- Whether a list holds a click cast (Test mode's witness that the picture shows click casts).
local function anyCast(entries)
  for _, entry in ipairs(entries) do
    if entry.cast then return true end
  end
  return false
end

-- Writes the tab's bound keys into the list's lines; a note when none is bound.
local function refreshList(r)
  local entries = KV.List(KV.TabById(KV.tab))
  for i, fs in ipairs(r.lines) do fs:SetText(lineFor(entries, i)) end
  if #entries == 0 then r.lines[1]:SetText(L["No keys are bound here."]) end
  if anyCast(entries) then ns.Witness("33.1226") end
end

-- One list line, placed under the lines before it.
local function newLine(r, i)
  local fs = W.Label(r, "", "label", "text2")
  fs:SetPoint("TOPLEFT", 0, -(i - 1) * SIZE.line)
  fs:SetPoint("RIGHT", r)
  fs:SetWordWrap(false)
  return fs
end

-- The list row kind: the tab's bound keys, one per line.
local function listBuilder(parent, _, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, SIZE.lines * SIZE.line)
  r.lines = {}
  for i = 1, SIZE.lines do r.lines[i] = newLine(r, i) end
  r.Refresh = refreshList
  view.list = r
  return r
end

O.AddRowKind("keystabs", tabsBuilder, SIZE.tabRow)
O.AddRowKind("keyboard", keyboardBuilder, KV.KEYBOARD_H + T.SPACE.gap)
O.AddRowKind("keylist", listBuilder, SIZE.lines * SIZE.line + T.SPACE.gap)

-- Holding one of Shift, Ctrl or Alt shows that tab and letting go goes back to the one picked, while the
-- card is on screen. The card's rows repaint only when the tab changes.
local function followModifier()
  if not cardShown() or wantedTab() == KV.tab then return end
  KV.tab = wantedTab()
  refreshCard()
end
ns.On("MODIFIER_STATE_CHANGED", followModifier)

-- A key or a slot changed while the card is open: repaint it (once, however many events come in a frame).
local function keysChanged()
  if cardShown() then ns.Soon("keys view", refreshCard) end
end
ns.On("UPDATE_BINDINGS", keysChanged)
ns.On("ACTIONBAR_SLOT_CHANGED", keysChanged)
