-- The "Click casting" options page, built so a healer never types a spell:
--   * a starter layout for the class, one pick (on WoW Forever, Modules/ClickCastPresets.lua: a healer's two
--     styles or damage and tanking, with Undo, and the better spells offered as they are learned);
--   * a grid of mouse buttons by modifier, each cell the spell's icon: click a
--     cell to pick from the spellbook, right-click to clear, drop a spell on it;
--   * hover keys: press a key, pick a spell; a note when the key is also an
--     action-bar binding;
--   * a test tile: hover it and press to see what would happen, without casting;
--   * export, import and copy to another spec.
-- The spell picker is a popup listing the character's own spells in groups
-- (Heals, Protect & cleanse, Buffs, Other) with their ranks under a chevron,
-- then the plain actions (Target, Unit menu, Focus, Assist, a macro, a typed name).

local ADDON, ns = ...

local T, W = ns.Theme, ns.Widgets
local L = ns.L
local CC, CS, CP = ns.GetModule("ClickCast"), ns.ClickCastSpells, ns.ClickCastPresets
local O = ns.Options

local PAGE = "clickcast"
local MOUSE = { L["Left click"], L["Right click"], L["Middle click"], L["Button 4 click"], L["Button 5 click"] }
local MODS = { { "", L["No modifier"] }, { "shift-", L["Shift"] }, { "ctrl-", L["Ctrl"] }, { "alt-", L["Alt"] } }
local MORE_MODS = { { "ctrl-shift-", L["Ctrl + Shift"] }, { "alt-shift-", L["Alt + Shift"] }, { "alt-ctrl-", L["Alt + Ctrl"] } }
local CELL_H, LABEL_W, MAX_KEYS, PICKER_ROWS, ICON_SIZE = 40, 92, 8, 12, 24
-- The grid's band of column headers: two lines tall, since seven columns leave a long modifier name little room.
local GRID = { head = 28 }
-- The picker's and the hover-key list's rows are list rows.
local ROW_H = T.ROW.height
-- The hover-key list's top line (Add key, a standalone button, with a tight gap over and under it): its height
-- above the rows; and the whole list's height (MAX_KEYS rows in view, the rest scroll, and a gap under them).
local KEYS_TOP = T.BUTTON_H + 2 * T.SPACE.tight
local KEYS_HEIGHT = KEYS_TOP + MAX_KEYS * ROW_H + T.SPACE.gap
-- The spell picker's width, where its rows start (the search box, T.CONTROL_H, with a gap over and under it) and the
-- width of a row's Ranks button (room for its longest label in the languages the addon ships).
local PICKER_W, PICKER_TOP, CHEVRON_W = 280, T.CONTROL_H + 2 * T.SPACE.gap, 76
local PLAIN_ACTIONS = { { "target", L["Target"] }, { "menu", L["Unit menu"] }, { "focus", L["Focus"] }, { "assist", L["Assist"] } }

-- Page state: whether the extra modifier columns show (nil: while a binding uses them, see moreShown), the key the
-- picker is for, and the page's signature (see pageSignature) its rows were read with (nil until they are read).
local state = { more = nil, pickKey = nil, built = nil }

-- Shared pieces -----------------------------------------------------------------------------

-- A spell's icon from a binding, or nil for actions and spells the client doesn't know.
local function iconOf(b)
  if not b or b.action ~= "spell" then return nil end
  local s = CS.Spell(b.value)
  if s then return s.icon end
  return C_Spell and type(C_Spell.GetSpellTexture) == "function" and C_Spell.GetSpellTexture(b.spellID or b.value) or nil
end

-- A cropped icon texture in a thin border, size x size; square, as an icon's edge is (the guide's radius 0 for icons).
local function iconFrame(parent, size)
  local f = T.Panel(CreateFrame("Frame", nil, parent), { inset = true, noSheen = true, size = "square" })
  f:SetSize(size, size)
  f.icon = f:CreateTexture(nil, "ARTWORK")
  T.PixelInset(f.icon, f)
  T.Crop(f.icon)
  return f
end

-- Shows a binding on an icon frame: the spell's icon, or a letter for an action, or nothing.
local function setIcon(f, b)
  local icon = iconOf(b)
  f.icon:SetTexture(icon)
  f.icon:SetShown(icon ~= nil)
  f.letter:SetText(b and not icon and ns.TextPrefix(CC.ActionText(b), 1) or "")
  f:SetShown(b ~= nil)
end

-- An icon frame with a letter for actions that have no icon; :Set(binding) fills it.
local function bindingIcon(parent, size)
  local f = iconFrame(parent, size)
  f.letter = T.Text(f:CreateFontString(nil, "OVERLAY"), "name", "accentText")
  f.letter:SetPoint("CENTER")
  f.Set = setIcon
  return f
end

-- The rank a dropped spell id is, when it is a lower rank than the highest one known (nil for the top rank or an unranked spell).
local function droppedRank(name, id)
  local spell = CS.Spell(name)
  for _, r in ipairs(spell and spell.ranks or {}) do
    if r.spellID == id and r.rank < spell.maxRank then return r.rank end
  end
end

-- Binds the spell on the cursor (dragged from the spellbook or a bar) to a key; true when it did.
local function dropSpell(key)
  local kind, _, _, id = GetCursorInfo()
  if kind ~= "spell" then return false end
  local name = ns.SpellName(id)
  if not name then return false end
  CC.Add(key, "spell", name, id, droppedRank(name, id))
  ClearCursor()
  return true
end

-- The spell tooltip for a spell id over a frame, where the client has one.
local function spellTooltip(f, id)
  if not GameTooltip or not id or type(GameTooltip.SetSpellByID) ~= "function" then return end
  GameTooltip:SetOwner(f, "ANCHOR_RIGHT")
  GameTooltip:SetSpellByID(id)
  GameTooltip:Show()
end

-- Hides the game tooltip.
local function hideTooltip()
  if GameTooltip then GameTooltip:Hide() end
end

-- What the menu-click notice says now, as a short text that changes when its words would: the list it is for and the
-- lists the swap changes (the saved list has the old layouts' shape, a spell or macro on Right click and the Unit menu
-- on Middle, where the game won't run it); "" when there is no notice (none applies, or it was dismissed).
local function noticeSignature()
  if CC.Stamped("menuNotice") then return "" end
  local keys = CC.MenuFixKeys()
  return #keys > 0 and (CC.CurrentKey() .. ":" .. table.concat(keys, ",")) or ""
end

-- Whether the page offers to fix the menu click.
local function noticeNeeded()
  return noticeSignature() ~= ""
end

-- Whether a mouse binding of the list shown sits in one of the extra modifier columns (a preset's emergency row).
local function usesMoreMods()
  for _, b in ipairs(CC.Bindings()) do
    local prefix = CC.MouseParts(b.key)
    for _, m in ipairs(prefix and MORE_MODS or {}) do
      if m[1] == prefix then return true end
    end
  end
  return false
end

-- Whether the grid shows the extra modifier columns: as last asked (More or Fewer modifiers), else while a binding uses them.
local function moreShown()
  if state.more ~= nil then return state.more end
  return usesMoreMods()
end

-- What the page's built rows depend on, as a short text that changes when they would: the list shown (a talent group
-- or spec switch), the notice, the modifier columns, and the starter layout's rows (CP.Signature).
local function pageSignature()
  return table.concat({ tostring(CC.CurrentKey()), noticeSignature(), tostring(moreShown()), CP.Signature() }, "|")
end

-- Re-reads every row on the page after a binding changed; a page whose rows were read with another signature than the
-- one that applies now (a talent group switch, a notice begun or ended, the columns, the starter layout's rows) is built
-- again first, the rows the window keeps for it too; a page whose rows were never read has nothing to rebuild (and the
-- event can come before the saved variables load). The other pages' rows are
-- re-read too, while the window is up: a fight's end or a talent group or spec switch with it closed costs no walk.
local function changed()
  if state.built ~= nil and state.built ~= pageSignature() then O.RebuildPage(PAGE) end
  O.RefreshShown()
end

-- The player changed a binding on the page: an offer that appears from it (a spell freed by a clear) is shown on the
-- page, so it is marked told and not news for chat later; then the page is re-read. Events, Clear all, Import, Copy to,
-- the swap and the game switch use changed() alone.
local function edited()
  CP.MarkShown()
  changed()
end

-- A hover wash over a button.
local function wash(b)
  W.Flat(b, "HIGHLIGHT", "hover"):SetAllPoints()
end

-- Spell picker --------------------------------------------------------------------------------

local picker

-- The spells of one group that match the search text.
local function matching(spells, q)
  local out = {}
  for _, s in ipairs(spells) do
    if q == "" or ns.Lower(s.name):find(q, 1, true) then out[#out + 1] = s end
  end
  return out
end

-- Appends a group's header, its spells and the ranks of the open ones to the items.
local function spellItems(items, g, spells)
  if #spells == 0 then return end
  items[#items + 1] = { header = CS.GROUP_NAMES[g] }
  for _, s in ipairs(spells) do
    items[#items + 1] = { spell = s }
    for _, r in ipairs(picker.open[s.name] and s.ranks or {}) do items[#items + 1] = { spell = s, rank = r } end
  end
end

-- Appends the plain actions, the macro and the typed-name entries.
local function actionItems(items)
  items[#items + 1] = { header = L["Actions"] }
  for _, a in ipairs(PLAIN_ACTIONS) do items[#items + 1] = { action = a[1], text = a[2] } end
  items[#items + 1] = { action = "macro", text = L["Macro..."] }
  items[#items + 1] = { action = "typed", text = L["Type a spell name..."] }
end

-- The picker's items: headers, spells (with their ranks when open) and actions, filtered by the search text.
local function pickerItems()
  local items, groups, q = {}, CS.Groups(), ns.Lower(picker.search:GetText() or "")
  for _, g in ipairs(CS.GROUPS) do spellItems(items, g, matching(groups[g], q)) end
  actionItems(items)
  return items
end

-- Closes the picker.
local function closePicker()
  if picker then picker:Hide() end
  state.pickKey = nil
end

-- Binds the picked spell (a rank's id when a rank was picked, else the name) to the picker's key.
local function pickSpell(s, r)
  CC.Add(state.pickKey, "spell", s.name, r and r.spellID or s.spellID, r and r.rank or nil)
  closePicker()
  edited()
end

-- Text without the spaces around it.
local function trim(text)
  return (text:gsub("^%s+", ""):gsub("%s+$", ""))
end

-- Binds typed text to a key and closes the text dialog, or says in chat why it can't (the dialog stays for another try).
local function bindTyped(key, action, text)
  local ok, why = CC.Add(key, action, trim(text))
  if not ok then return ns.Chat(ns.Format(L["Can't bind: {why}."], { why = why })) end
  ns.HideText()
  edited()
end

-- Asks for a macro's text or a spell's name in the text dialog; Bind adds it to the key. A Bind that CC.ForThisList
-- refuses (the list changed) puts the dialog away, as the other questions do; the typed text is lost with it.
local function askText(key, action)
  local what = action == "macro" and L["Macro for {key}"] or L["Spell for {key}"]
  local bind = CC.ForThisList(function(text) bindTyped(key, action, text) return true end)
  ns.AskText(ns.Format(what, { key = CC.KeyText(key) }), function(text) if not bind(text) then ns.HideText() end end, L["Bind"])
end

-- Binds a plain action to the picker's key, or asks for the macro text or spell name.
local function pickAction(action)
  local key = state.pickKey
  closePicker()
  if action == "macro" then return askText(key, "macro") end
  if action == "typed" then return askText(key, "spell") end
  CC.Add(key, action, nil)
  edited()
end

-- What clicking a picker row does: a header nothing, a spell or rank binds, an action binds or asks.
local function pickItem(item)
  if item.header then return end
  if item.spell then return pickSpell(item.spell, item.rank) end
  pickAction(item.action)
end

-- Opens or closes a spell's ranks under it.
local function toggleRanks(item)
  picker.open[item.spell.name] = not picker.open[item.spell.name] or nil
  picker:Refresh()
end

-- A picker row's parts: an icon, text, the section header a group's name shows in, and a rank chevron.
local function rowParts(b)
  b.icon = iconFrame(b, ROW_H - T.SPACE.tight)
  b.icon:SetPoint("LEFT", 2, 0)
  b.text = T.Text(b:CreateFontString(nil, "OVERLAY"), "label")
  b.section = W.SectionHeader(b, "")
  b.section:SetPoint("LEFT", 2, 0)
  b.section:SetPoint("RIGHT", -2, 0)
  b.chevron = W.Button(b, "", nil, CHEVRON_W)
  b.chevron:SetPoint("RIGHT", -2, 0)
end

-- One picker row's frame, at slot i: a list row (W.Row) across the picker.
local function pickerRow(i)
  local top = -(PICKER_TOP + (i - 1) * ROW_H)
  local b = W.Row(picker, ROW_H)
  b:SetPoint("TOPLEFT", T.SPACE.gap, top)
  b:SetPoint("TOPRIGHT", -T.SPACE.gap, top)
  rowParts(b)
  return b
end

-- A row's text: nothing for a header (its section header shows the name), "Rank n" for a rank, else the action or spell name.
local function rowText(item)
  if item.header then return "" end
  if item.rank then return ns.Format(L["Rank {rank}"], { rank = item.rank.rank }) end
  return item.text or item.spell.name
end

-- Whether a row shows the Ranks button: a spell (not one of its rank lines) with more than one rank.
local function hasRanks(item)
  return item.spell ~= nil and not item.rank and #item.spell.ranks > 1
end

-- Puts a row's text where its kind has it: a rank line indented under its spell, the rest after the icon. Beside the
-- Ranks button it ends short of it, on one line (a long translated name ends in "…" instead of running under it).
local function placeRowText(b, item)
  b.text:ClearAllPoints()
  b.text:SetPoint("LEFT", item.rank and ROW_H + 20 or ROW_H + 6, 0)
  if hasRanks(item) then b.text:SetPoint("RIGHT", b.chevron, "LEFT", -T.SPACE.tight, 0) end
  b.text:SetWordWrap(not hasRanks(item))
  b.text:SetText(rowText(item))
end

-- Lays a row out as a group's section header (no icon), a spell, a rank line or an action.
local function fillRow(b, item)
  b.item = item
  b.section:SetShown(item.header ~= nil)
  b.section:SetText(item.header or "")
  b.icon:SetShown(item.spell ~= nil and not item.rank)
  b.icon.icon:SetTexture(item.spell and item.spell.icon or nil)
  placeRowText(b, item)
  b.chevron:SetShown(hasRanks(item))
  b.chevron.text:SetText(item.spell and picker.open[item.spell.name] and L["Ranks ^"] or L["Ranks v"])
end

-- Fills the visible rows from the scroll offset; hides the rest.
local function refreshPicker()
  picker.items = pickerItems()
  picker.offset = math.max(0, math.min(picker.offset, #picker.items - PICKER_ROWS))
  for i = 1, PICKER_ROWS do
    local item = picker.items[picker.offset + i]
    picker.rows[i]:SetShown(item ~= nil)
    if item then fillRow(picker.rows[i], item) end
  end
  picker.more:SetText(#picker.items > picker.offset + PICKER_ROWS and L["scroll for more"] or "")
end

-- The spell a row's tooltip shows: the rank picked, else the spell's highest rank.
local function rowTooltip(b)
  local s = b.item and b.item.spell
  if s then spellTooltip(b, b.item.rank and b.item.rank.spellID or s.spellID) end
end

-- A row's scripts: click picks, the chevron opens ranks, hovering shows the spell's tooltip.
local function wireRow(b)
  b:SetScript("OnClick", ns.Guard("click spell picker item", function(self) pickItem(self.item) end))
  b.chevron:SetScript("OnClick", ns.Guard("click spell picker ranks", function() toggleRanks(b.item) end))
  b:HookScript("OnEnter", rowTooltip)
  b:HookScript("OnLeave", hideTooltip)
end

-- The picker's search box and the "more" line under the rows.
local function pickerParts()
  picker.search = W.Search(picker, PICKER_W - 2 * T.SPACE.gap, L["Search your spells"], function() picker.offset = 0 picker:Refresh() end)
  picker.search:SetPoint("TOPLEFT", T.SPACE.gap, -T.SPACE.gap)
  picker.more = T.Text(picker:CreateFontString(nil, "OVERLAY"), "small", "muted")
  picker.more:SetPoint("BOTTOMLEFT", T.SPACE.gap, T.SPACE.tight)
  picker:EnableMouseWheel(true)
  picker:SetScript("OnMouseWheel", function(self, delta) self.offset = self.offset - delta * 3 self:Refresh() end)
end

-- How the picker closes besides picking: Escape (only the picker, not the window), a click
-- anywhere outside it, or its parent hiding.
local function pickerDismissals()
  picker:EnableKeyboard(true)
  picker:SetScript("OnKeyDown", function(self, k)
    if not ns.InCombat() and ns.Client.Has("keyPropagate") then self:SetPropagateKeyboardInput(k ~= "ESCAPE") end
    if k == "ESCAPE" then closePicker() end
  end)
  picker.catcher = CreateFrame("Button", nil, UIParent)
  picker.catcher:SetAllPoints(UIParent)
  picker.catcher:SetFrameStrata("FULLSCREEN_DIALOG")
  picker.catcher:SetScript("OnClick", ns.Guard("click close spell picker", closePicker))
  picker:SetScript("OnHide", function(self) self.catcher:Hide() state.pickKey = nil end)
end

-- A fight closes the picker: it can't pass keys on in combat, so open it would swallow every key until Escape.
local function closeOnCombat()
  ns.On("PLAYER_REGEN_DISABLED", function() if picker:IsShown() then closePicker() end end)
end

-- The picker's frame settings: above every window, kept on screen, takes the mouse.
local function pickerSettings()
  picker:SetFrameStrata("FULLSCREEN_DIALOG")
  picker:SetClampedToScreen(true)
  picker:EnableMouse(true)
end

-- Builds the picker once: a raised panel with the search, the rows and the more line.
local function pickerFrame()
  if picker then return picker end
  picker = T.Panel(CreateFrame("Frame", "Vanguard_SpellPicker", UIParent), { raised = true, shadow = true })
  picker:SetSize(PICKER_W, PICKER_TOP + PICKER_ROWS * ROW_H + T.SPACE.section)
  pickerSettings()
  pickerDismissals()
  closeOnCombat()
  picker.open, picker.offset, picker.rows, picker.Refresh = {}, 0, {}, refreshPicker
  pickerParts()
  for i = 1, PICKER_ROWS do picker.rows[i] = pickerRow(i) wireRow(picker.rows[i]) end
  return picker
end

-- Shows the catcher just under the picker, so a click anywhere else closes it.
local function showCatcher()
  picker.catcher:SetFrameLevel(math.max(0, picker:GetFrameLevel() - 1))
  picker.catcher:Show()
end

-- Closes the picker when its anchor hides (the page or window closed). The picker stays a child
-- of UIParent: reparenting it under the anchor let the game move it below the click catcher.
local function followAnchor(anchor)
  picker.anchor = anchor
  if anchor.vgPickerHook then return end
  anchor.vgPickerHook = true
  anchor:HookScript("OnHide", ns.Guard("hide spell picker anchor", function() if picker.anchor == anchor then closePicker() end end))
end

-- The fight is over: a picker opened during it, still up, reads keys again.
local function regainPickerKeys()
  if picker:IsShown() then picker:EnableKeyboard(true) end
end

-- Readies the picker for a key: back at the top with an empty search. It reads keys only out of a fight,
-- where it can't pass them on and would swallow movement and keybinds (closeOnCombat covers one open at the start;
-- one opened in a fight gets its keyboard back when the fight ends).
local function readyPicker(key)
  local fight = ns.InCombat()
  picker:EnableKeyboard(not fight)
  if fight then ns.AfterCombat(regainPickerKeys, "clickcast spell picker keys") end
  state.pickKey = key
  picker.offset = 0
  picker.search:SetText("")
end

-- Opens the picker beside an anchor frame, for a key.
local function openPicker(anchor, key)
  pickerFrame()
  readyPicker(key)
  followAnchor(anchor)
  picker:ClearAllPoints()
  picker:SetPoint("TOPLEFT", anchor, "TOPRIGHT", T.SPACE.gap, 0)
  picker:Refresh()
  picker:Show()
  showCatcher()
end

-- Grid ------------------------------------------------------------------------------------------

-- The modifier columns shown: the plain four, plus the combinations when asked for.
local function columns()
  local cols = {}
  for _, m in ipairs(MODS) do cols[#cols + 1] = m end
  for _, m in ipairs(moreShown() and MORE_MODS or {}) do cols[#cols + 1] = m end
  return cols
end

-- Re-reads a cell: the binding's icon and name (in the warning colour when the game won't run it), or an empty mark.
local function refreshCell(c)
  local b = CC.Binding(c.key)
  c.iconFrame:Set(b)
  c.name:SetText(b and CC.ActionText(b) or "")
  T.Color(c.name, b and CC.WontRun(b) and "warn" or "text")
  c.empty:SetShown(b == nil)
end

-- Keeps the extra modifier columns shown once the player works in one of them, so clearing its last binding doesn't
-- fold them away under the pointer.
local function pinMore(key)
  local prefix = CC.MouseParts(key)
  for _, m in ipairs(MORE_MODS) do
    if m[1] == prefix and state.more == nil then state.more = true end
  end
end

-- A click on a cell: a dropped spell binds, right-click clears, left opens the picker.
local function cellClick(c, button)
  pinMore(c.key)
  if dropSpell(c.key) then return edited() end
  if button == "RightButton" then
    CC.Remove(c.key)
    return edited()
  end
  openPicker(c, c.key)
end

-- The tooltip for a binding the game won't run: what it is, and why it does nothing (in the warning colour).
local function wontRunTooltip(f, b, why)
  if not GameTooltip then return end
  GameTooltip:SetOwner(f, "ANCHOR_RIGHT")
  GameTooltip:SetText(CC.ActionText(b), T.RGB("text"))
  local r, g, bl = T.RGB("warn")
  GameTooltip:AddLine(ns.Format(L["Does nothing: {why}."], { why = why }), r, g, bl, true)
  GameTooltip:Show()
end

-- The spell id a binding's tooltip shows: the saved one for a picked rank; else, for a spell bound by name (it casts
-- the highest rank, ClickCast.lua spellValue), the catalog's top rank, which moves on as ranks are learned; a name the
-- catalog doesn't hold (another client language, a spell not learned) keeps the saved id.
local function tooltipSpellID(b)
  local spell = b.action == "spell" and not b.rank and CS.Spell(b.value)
  return spell and spell.spellID or b.spellID
end

-- A cell's tooltip: why its binding does nothing when the game won't run it, else its spell's.
local function cellTooltip(c)
  local b = CC.Binding(c.key)
  local why = b and CC.WontRun(b)
  if why then return wontRunTooltip(c, b, why) end
  spellTooltip(c, b and tooltipSpellID(b))
end

-- A cell's scripts: clicks, drops and the tooltip.
local function wireCell(c)
  c:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  c:SetScript("OnClick", ns.Guard("click click-cast cell", cellClick))
  c:SetScript("OnReceiveDrag", function(self) pinMore(self.key) if dropSpell(self.key) then edited() end end)
  c:SetScript("OnEnter", cellTooltip)
  c:SetScript("OnLeave", hideTooltip)
end

-- A cell's texts: the binding's name beside the icon and an empty mark in the middle, a quiet dot (style guide A8: an
-- empty cell is blank or a quiet dot, not a dash in every cell).
local function cellTexts(c)
  c.name = T.Text(c:CreateFontString(nil, "OVERLAY"), "small")
  c.name:SetPoint("LEFT", c.iconFrame, "RIGHT", 5, 0)
  c.name:SetPoint("RIGHT", -2, 0)
  c.name:SetMaxLines(2)
  c.empty = T.Text(c:CreateFontString(nil, "OVERLAY"), "label", "disabled")
  c.empty:SetPoint("CENTER")
  c.empty:SetText("·")
end

-- One grid cell: a button with a hover wash, the binding's icon, its name and an empty mark.
local function cell(grid, key, width)
  local c = CreateFrame("Button", nil, grid)
  c:SetSize(width - 4, CELL_H - 4)
  c.key = key
  wash(c)
  c.iconFrame = bindingIcon(c, ICON_SIZE)
  c.iconFrame:SetPoint("LEFT", 4, 0)
  cellTexts(c)
  wireCell(c)
  return c
end

-- A column header's text: centred over the column's full width (No modifier is one long word), on the band's bottom line,
-- and wrapping upward onto a second line when it runs longer than the column.
local function wrapHeader(h)
  h.text:ClearAllPoints()
  h.text:SetPoint("BOTTOMLEFT", 0, 0)
  h.text:SetPoint("BOTTOMRIGHT", 0, 0)
  h.text:SetWordWrap(true)
  h.text:SetJustifyH("CENTER")
end

-- The column headers (modifier names) across the top of the grid: section headers, one over each column.
local function gridHeaders(grid, cols, cellW)
  for i, col in ipairs(cols) do
    local h = W.SectionHeader(grid, col[2], { width = cellW })
    h:SetHeight(GRID.head)
    h:SetPoint("TOPLEFT", LABEL_W + (i - 1) * cellW, 0)
    wrapHeader(h)
  end
end

-- A grid row's mouse button name, y down the grid: centred down its row and wrapping inside the label column (a
-- translation often runs longer than the English).
local function gridLabel(grid, row, y)
  local l = T.Text(grid:CreateFontString(nil, "OVERLAY"), "label")
  l:SetPoint("LEFT", grid, "TOPLEFT", T.SPACE.gap, y - CELL_H / 2)
  l:SetWidth(LABEL_W - T.SPACE.gap - T.SPACE.tight)
  l:SetJustifyH("LEFT")
  l:SetText(MOUSE[row])
end

-- One grid row: the mouse button's name and a cell per column.
local function gridRow(grid, row, cols, cellW)
  local y = -(GRID.head + (row - 1) * CELL_H)
  gridLabel(grid, row, y)
  for i, col in ipairs(cols) do
    local c = cell(grid, col[1] .. "BUTTON" .. row, cellW)
    c:SetPoint("TOPLEFT", LABEL_W + (i - 1) * cellW + 2, y - 2)
    grid.cells[#grid.cells + 1] = c
  end
end

-- Builds the page again on the next frame when its rows were read with another signature than the one that applies now:
-- the window shows a page it built earlier and only re-reads it, so a notice that began or ended since (a stamp
-- cleared, the game's bindings edited in its own window, a spell learned) would otherwise wait for a /reload. Not at
-- once: this runs inside the window's refresh of its rows.
local function rebuildForNotice()
  if state.built ~= pageSignature() then ns.Soon("clickcast notice", function() O.RebuildPage(PAGE) end) end
end

-- Re-reads every cell.
local function refreshGrid(grid)
  for _, c in ipairs(grid.cells) do refreshCell(c) end
  rebuildForNotice()
end

-- The grid row kind: headers, five mouse rows, cells for the current columns.
local function gridBuilder(parent, _, width)
  local grid = CreateFrame("Frame", nil, parent)
  local cols = columns()
  local cellW = math.floor((width - LABEL_W - 4) / #cols)
  grid:SetSize(width, GRID.head + #MOUSE * CELL_H + 4)
  grid.cells, grid.Refresh = {}, refreshGrid
  gridHeaders(grid, cols, cellW)
  for row = 1, #MOUSE do gridRow(grid, row, cols, cellW) end
  grid:Refresh()
  return grid
end

-- Hover keys ------------------------------------------------------------------------------------

-- The current spec's bindings the grid has no cell for, in order: the hover keys, and a mouse binding saved before
-- Import's key check on modifiers the grid has no column for (Alt + Ctrl + Shift), so it too has its row and Remove.
local function hoverBindings()
  local out = {}
  for _, b in ipairs(CC.Bindings()) do
    local prefix = CC.MouseParts(b.key)
    if not (prefix and CC.MOUSE_PREFIXES[prefix]) then out[#out + 1] = b end
  end
  return out
end

-- A hover-key row's key name, from the row's start to a gap before the icon, wrapping onto a second line when it is
-- wider (a mouse key on three modifiers, "Alt + Ctrl + Shift + Button 4", runs long).
local function keyName(row)
  row.keyText = T.Text(row:CreateFontString(nil, "OVERLAY"), "label")
  row.keyText:SetPoint("LEFT", T.SPACE.tight, 0)
  row.keyText:SetPoint("RIGHT", row.iconFrame, "LEFT", -T.SPACE.tight, 0)
  row.keyText:SetJustifyH("LEFT")
  row.keyText:SetMaxLines(2)
end

-- A hover-key row's texts: the key, the binding beside its icon, the collision note.
local function keyRowTexts(row)
  row.iconFrame = bindingIcon(row, 20)
  row.iconFrame:SetPoint("LEFT", 150, 0)
  keyName(row)
  row.text = T.Text(row:CreateFontString(nil, "OVERLAY"), "label")
  row.text:SetPoint("LEFT", 176, 0)
  row.note = T.Text(row:CreateFontString(nil, "OVERLAY"), "small", "muted")
  row.note:SetPoint("RIGHT", -90, 0)
  row.text:SetPoint("RIGHT", row.note, "LEFT", -T.SPACE.gap, 0)
  row.text:SetMaxLines(1)
end

-- One hover-key row (in the list's scroll view): a list row (W.Row) with the key, the spell's icon and name, the
-- collision note, Remove.
local function keyRow(list, i)
  local child = list.view.child
  local row = W.Row(child, ROW_H, { width = child:GetWidth() })
  row:SetPoint("TOPLEFT", 0, -(i - 1) * ROW_H)
  keyRowTexts(row)
  row.remove = W.Button(row, L["Remove"], function() CC.Remove(row.key) edited() end, 80)
  row.remove:SetPoint("RIGHT")
  return row
end

-- A hover-key row's note: why the binding does nothing (in the warning colour) when the game won't run it,
-- else what the key also does off the frames, else nothing.
local function keyNote(row, b)
  local why, hit = CC.WontRun(b), CC.Collision(b.key)
  row.note:SetText(why and ns.Format(L["does nothing: {why}"], { why = why }) or hit and ns.Format(L["also {action}"], { action = hit }) or "")
  T.Color(row.note, why and "warn" or "muted")
end

-- Fills a hover-key row from its binding.
local function fillKeyRow(row, b)
  row.key = b.key
  row.keyText:SetText(CC.KeyName(b.key))
  row.iconFrame:Set(b)
  row.text:SetText(CC.ActionText(b))
  keyNote(row, b)
end

-- The top line's texts: the empty-state line while there are no keys (and keys can be made); the line after it
-- (a captured mouse button's note) is cleared.
local function refreshHead(list, count)
  local on = CC.SnippetsOn()
  list.empty:SetShown(count == 0 and on)
  list.more:SetText("")
  list.add:SetShown(on)
  list.off:SetShown(not on)
end

-- Sizes the scroll view's content to a number of rows; the wheel scrolls it only while they don't all fit, so
-- over a short list it still scrolls the page. The view's wheel script goes too, since a frame with one takes the
-- wheel (the view is Vanguard's own frame, so its script may change).
local function fitKeys(view, count)
  local overflows = count > MAX_KEYS
  view:Fit(count * ROW_H)
  view:SetScript("OnMouseWheel", overflows and view.wheel or nil)
  view:EnableMouseWheel(overflows)
end

-- Re-reads the hover-key rows (one per key, made as keys come) and the line over them.
local function refreshKeys(list)
  local bindings = hoverBindings()
  for i = #list.rows + 1, #bindings do list.rows[i] = keyRow(list, i) end
  for i, row in ipairs(list.rows) do
    row:SetShown(bindings[i] ~= nil)
    if bindings[i] then fillKeyRow(row, bindings[i]) end
  end
  fitKeys(list.view, #bindings)
  refreshHead(list, #bindings)
end

-- A captured key: a mouse click belongs in the grid; a key opens the picker.
local function keyCaptured(list, key)
  if CC.MouseParts(key) then
    list.empty:Hide()
    list.more:SetText(L["That's a mouse button: it lives in the Click casting grid."])
    return
  end
  openPicker(list.add, key)
end

-- A line of text beside the Add key button (wrapping inside the card), in a role and the text2 colour.
local function headLine(list, role)
  local fs = T.Text(list:CreateFontString(nil, "OVERLAY"), role, "text2")
  fs:SetPoint("LEFT", list.add, "RIGHT", T.SPACE.gap, 0)
  fs:SetPoint("RIGHT", list, "RIGHT", -T.SPACE.gap, 0)
  fs:SetJustifyH("LEFT")
  return fs
end

-- The list's top line, right under the card's title (so it shows before any row, and before the
-- page is scrolled): the Add key capture with, beside it, the empty-state line (label text2) while there are no
-- keys, or the count (small text2); or the no-snippets note (small muted) in their place. The capture's box starts on
-- the card's text edge, as the buttons over the grid do.
local function keysHead(list)
  list.add = W.KeyCapture(list, L["Add key"], function(key) keyCaptured(list, key) end)
  list.add:SetPoint("TOPLEFT", T.SPACE.gap, -T.SPACE.tight)
  list.empty = headLine(list, "label")
  list.empty:SetText(L["No hover keys yet. Add one, press the key, pick the spell."])
  list.more = headLine(list, "small")
  list.off = T.Text(list:CreateFontString(nil, "OVERLAY"), "small", "muted")
  list.off:SetPoint("TOPLEFT", T.SPACE.gap, -T.SPACE.gap)
  list.off:SetPoint("RIGHT", list, "RIGHT", -T.SPACE.gap, 0)
  list.off:SetText(L["This client can't compile the secure code hover keys need; mouse bindings still work."])
end

-- The scroll view the hover-key rows sit in, under the top line: MAX_KEYS rows tall, its thumb in the gap at the
-- list's right edge, so every key has its row and Remove however many there are. Its rows start on the card's text
-- edge, under the Add key box and the card's title.
local function keysView(list)
  local width = list:GetWidth() - T.SPACE.gap - T.SPACE.tight - T.SPACE.col
  list.view = ns.ScrollView(list, { width = width })
  list.view.wheel = list.view:GetScript("OnMouseWheel")
  list.view:SetPoint("TOPLEFT", T.SPACE.gap, -KEYS_TOP)
  list.view:SetSize(width, MAX_KEYS * ROW_H)
end

-- The hover-key list row kind: the Add key capture and its line on top, then the rows in their scroll view.
local function keysBuilder(parent, _, width)
  local list = CreateFrame("Frame", nil, parent)
  list:SetSize(width, KEYS_HEIGHT)
  list.rows, list.Refresh = {}, refreshKeys
  keysView(list)
  keysHead(list)
  list:Refresh()
  return list
end

-- Test tile ------------------------------------------------------------------------------------

-- The player's name, or "you" where the client can't say.
local function playerName()
  local name = type(UnitName) == "function" and UnitName("player")
  return type(name) == "string" and name or L["you"]
end

-- What a frame's own plain Left and Right click do where the list binds neither: Vanguard's tiles set *type1 target and
-- *type2 togglemenu (Modules/RaidFrames.lua RF.INIT), which the game falls back to with no type1 or type2
-- (Blizzard_FrameXML/SecureTemplates.lua SecureButton_GetModifiedAttribute).
local FRAME_CLICKS = { BUTTON1 = "target", BUTTON2 = "menu" }

-- The binding a key or click would run on a frame: the list's, else the frame's own click (the tiles' *type1 and
-- *type2 apply under every modifier, so it is looked up by the button part of the key), else nil.
local function tileBinding(key)
  local b = CC.Binding(key)
  local own = FRAME_CLICKS[key:match("[^%-]+$")]
  if b or not own then return b end
  return { key = key, action = own }
end

-- Shared with the drill (Modules/ClickCastDrill.lua), whose tiles answer a click as the Try it tile does.
CC.TileBinding = tileBinding

-- The note after a line whose binding Vanguard knows does nothing (as /vg binds says it), else "".
local function wontRunNote(b)
  local why = CC.WontRun(b)
  return why and ("  " .. T.Paint(ns.Format(L["(does nothing: {why})"], { why = why }), "warn")) or ""
end

-- The line for a key or click with nothing bound on it, under its name for people.
local function nothingBound(name)
  return ns.Format(L["{key} -> nothing bound"], { key = name })
end

-- The note after "nothing bound" where the game's own click bindings still act on the click (a spell it binds there,
-- or Target or the menu it moved there: CC.WontRun's sentences, asked about the bare click), else "".
local function unboundNote(key)
  local why = CC.WontRun({ key = key })
  return why and ("  " .. T.Paint(ns.Format(L["({why})"], { why = why }), "warn")) or ""
end

-- What a key or click would do on the tile: "Shift + Right click -> Renew on Tester", with a note when it does
-- nothing, or that nothing is bound; while the game's click bindings are in use, that Vanguard's rest (the frames
-- carry none of them then: CC.ApplyFrame).
local function describe(key)
  if CC.UsesGame() then return L["The game's click bindings are in use: these are kept for when you switch back."] end
  local b = tileBinding(key)
  if not b then return nothingBound(CC.KeyName(key)) .. unboundNote(key) end
  local line = ns.Format(L["{key} -> {action} on {name}"], { key = CC.KeyName(b.key), action = CC.ActionText(b), name = playerName() })
  return line .. wontRunNote(b)
end

-- A key on the tile (W.HoverKeys keeps it from the game, so testing 1 casts nothing), as the binding it would be.
local function tileKey(tile, chord)
  tile.result:SetText(describe(chord))
end

-- A mouse button the bindings don't take (Button6 and up: W.MOUSE_BUTTONS stops at 5), named for people: "Button 9",
-- or the client's own name when it has no number.
local function otherButtonName(button)
  local n = button:match("^Button(%d+)$")
  return n and ns.Format(L["Button {n}"], { n = n }) or button
end

-- A click on the tile, as the mouse binding it would be; a button no binding can take has nothing bound.
local function tileClick(tile, button)
  local n = W.MOUSE_BUTTONS[button]
  if not n then return tile.result:SetText(nothingBound(CC.KeyName(W.Modifiers() .. otherButtonName(button)))) end
  tile.result:SetText(describe(W.Modifiers():lower() .. "BUTTON" .. n))
end

-- The pointer is over the tile: it asks for a press (W.HoverKeys reads keys until the pointer leaves).
local function tileEnter(tile)
  tile.result:SetText(L["Press a key or click..."])
end

-- The wheel over the tile, as the wheel binding it would be.
local function tileWheel(tile, delta)
  tile.result:SetText(describe(W.Modifiers() .. (delta > 0 and "MOUSEWHEELUP" or "MOUSEWHEELDOWN")))
end

-- The tile's scripts: keys while hovered (W.HoverKeys); keys, clicks and the wheel resolve against the bindings.
local function wireTile(tile)
  tile:RegisterForClicks("AnyUp")
  tile:EnableMouseWheel(true)
  tile:SetScript("OnEnter", ns.Guard("enter click-cast test tile", tileEnter))
  tile:SetScript("OnClick", ns.Guard("click click-cast test tile", tileClick))
  tile:SetScript("OnMouseWheel", ns.Guard("wheel click-cast test tile", tileWheel))
  W.HoverKeys(tile, tileKey)
end

-- The tile's health bar, mostly full, with the name over it.
local function tileBar(tile)
  tile.bar = CreateFrame("StatusBar", nil, tile)
  tile.bar:SetPoint("TOPLEFT", 2, -2)
  tile.bar:SetPoint("BOTTOMRIGHT", -2, 2)
  T.StyleBar(tile.bar)
  tile.bar:SetMinMaxValues(0, 100)
  tile.bar:SetValue(78)
  tile.name = T.Text(tile.bar:CreateFontString(nil, "OVERLAY"), "name")
  tile.name:SetPoint("TOP", 0, -4)
end

-- A sample raid tile with a health bar and the player's name; insecure, so nothing is ever cast. Painted square as
-- Modules/RaidFrames.lua paints a tile (no role: one would enter the sample in the HUD look's walks).
local function sampleTile(parent)
  local tile = T.HudPanel(CreateFrame("Button", nil, parent), { size = "square" })
  tile:SetSize(100, 48)
  tileBar(tile)
  return tile
end

-- Re-reads the tile: its colors and the player's name follow the theme and character.
local function refreshTile(r)
  T.BarColor(r.tile.bar, "friendly")
  r.tile.name:SetText(playerName())
end

-- The line right of the tile saying what the last press would do; it wraps short of the row's right edge.
local function addResultLine(r)
  r.tile.result = T.Text(r:CreateFontString(nil, "OVERLAY"), "label", "text2")
  r.tile.result:SetPoint("LEFT", r.tile, "RIGHT", T.SPACE.col, 0)
  r.tile.result:SetPoint("RIGHT", r, "RIGHT", -T.SPACE.gap, 0)
  r.tile.result:SetJustifyH("LEFT")
  r.tile.result:SetText(L["Hover the tile, then press a key or click: it says what would happen. Nothing is cast."])
end

-- The test row kind: the tile, and the line saying what the last press would do.
local function testBuilder(parent, _, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, 60)
  r.tile = sampleTile(r)
  r.tile:SetPoint("LEFT", T.SPACE.gap, 0)
  addResultLine(r)
  wireTile(r.tile)
  r.Refresh = refreshTile
  return r
end

-- Layout, sharing and page -------------------------------------------------------------------------

-- Fills the grid with the class's starter layout (a client other than WoW Forever).
local function applyLayout()
  CC.ApplyLayout(CS.Layout())
  T.Sound("on")
  changed()
end

-- The starter layout dropdown's caption (the layouts are its choices), shown while the presets are offered.
local function refreshPresets(d)
  d.text:SetText(L["Starter layout..."])
  d:SetShown(#CP.Choices() > 0)
end

-- A starter layout was put on: the extra modifier columns follow its bindings again, whatever was last asked.
CP.OnApplied = function() state.more = nil end

-- Shows or hides the extra modifier columns (the page is built again for the new width).
local function toggleMore()
  state.more = not moreShown()
  O.RebuildPage(PAGE)
end

-- The Clear all question: it names the talent group where the lists are kept per group.
local function clearQuestion()
  return CC.ListSentence({
    spec = L["Clear every click-casting binding for this spec? This can't be undone."],
    talents = L["Clear every click-casting binding for {talents}? This can't be undone."],
  }, CC.CurrentKey())
end

-- Clear all asks first: it empties this spec's bindings for good.
local function askClear()
  ns.Ask(clearQuestion(), L["Clear"], CC.ForThisList(function()
    CC.Clear()
    changed()
  end), nil, "danger")
end

-- The layout row's starter layout control, in one spot: the presets dropdown on WoW Forever (Modules/ClickCastPresets.lua;
-- not where another addon does the raid frames' job), else the class layout button (when the class has one).
local function layoutControl(r)
  r.presets = W.Dropdown(r, CP.Choices, function() return nil end, function(id) CP.Pick(id) end, 200)
  r.presets:SetPoint("LEFT", T.SPACE.gap, 0)
  r.presets.Refresh = refreshPresets
  r.presets:Refresh()
  r.layout = W.Button(r, ns.Format(L["{class} healing layout"], { class = CS.ClassName() }), applyLayout, 200)
  r.layout:SetPoint("LEFT", T.SPACE.gap, 0)
  r.layout:SetShown(CS.HasLayout() and not ns.IsForever())
end

-- Clear all, after the starter layout control, or at the row's start when there is none.
local function clearButton(r)
  r.clear = W.Button(r, L["Clear all"], askClear)
  r.clear:SetHeight(T.CONTROL_H)
  local lead = (r.presets:IsShown() and r.presets) or (r.layout:IsShown() and r.layout)
  if lead then r.clear:SetPoint("LEFT", lead, "RIGHT", T.SPACE.gap, 0)
  else r.clear:SetPoint("LEFT", T.SPACE.gap, 0) end
end

-- The layout row kind: the starter layout control, Clear all, and the modifier columns switch.
local function layoutBuilder(parent, _, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, 32)
  layoutControl(r)
  clearButton(r)
  r.more = W.Button(r, moreShown() and L["Fewer modifiers"] or L["More modifiers"], toggleMore, 140)
  r.more:SetHeight(T.CONTROL_H)
  r.more:SetPoint("RIGHT", -T.SPACE.gap, 0)
  -- The row re-reads through its dropdown (the buttons never change).
  r.Refresh = function(self) self.presets:Refresh() end
  return r
end

-- The menu-click notice -------------------------------------------------------------------

do
  local BUTTON_W = 130

  -- Says in chat that a list's menu and Right click binding were swapped, naming the list where there are several
  -- (the swap may have changed the other talent group's too).
  local function sayMoved(key)
    ns.Chat(CC.ListSentence({
      spec = L["Unit menu moved to Right click, and what was on Right click to Middle click."],
      talents = L["Unit menu moved to Right click, and what was on Right click to Middle click ({talents})."],
    }, key))
  end

  -- Swaps the menu and the Right click binding to where the game runs them (when the fight ends, in one), says which
  -- lists it changed (or that it changed none, the notice being out of date), then re-reads the page.
  local function fixMenuClick()
    local keys = CC.FixMenuClick()
    for _, key in ipairs(keys) do sayMoved(key) end
    if #keys == 0 then ns.Chat(L["Nothing was swapped: your bindings or the game's click bindings changed since this notice."]) end
    changed()
  end

  -- Puts the notice away for good (stamped for this character), then re-reads the page.
  local function dismissNotice()
    CC.Stamp("menuNotice")
    changed()
  end

  -- The notice's words: the question, with a second sentence when the other talent group's list would be swapped too.
  local function noticeWords()
    local words = L["Middle click can't open the unit menu on your raid frames: the game only runs it on a click its own Click Casting window binds. Put the menu on Right click and what is on Right click now on Middle click?"]
    for _, key in ipairs(CC.MenuFixKeys()) do
      if key ~= CC.CurrentKey() then return words .. " " .. ns.Format(L["This also fixes {talents}, which have the same bindings."], { talents = ns.TalentsName(key) }) end
    end
    return words
  end

  -- The notice's text, wrapped across the row.
  local function noticeText(r, width)
    r.text = T.Text(r:CreateFontString(nil, "OVERLAY"), "label", "warn")
    r.text:SetPoint("TOPLEFT", T.SPACE.gap, -T.SPACE.tight)
    r.text:SetWidth(width - 2 * T.SPACE.gap)
    r.text:SetJustifyH("LEFT")
    r.text:SetText(noticeWords())
  end

  -- The notice's buttons under its text: Swap them (the fix, in the accent) and Dismiss.
  local function noticeButtons(r)
    r.fix = W.Primary(r, L["Swap them"], fixMenuClick, BUTTON_W)
    r.fix:SetPoint("TOPLEFT", r.text, "BOTTOMLEFT", 0, -T.SPACE.gap)
    r.dismiss = W.Button(r, L["Dismiss"], dismissNotice, BUTTON_W)
    r.dismiss:SetPoint("LEFT", r.fix, "RIGHT", T.SPACE.gap, 0)
  end

  -- Puts the fix button's fill in the current accent again (the options window refreshes its rows after a theme change).
  local function refreshNotice(r)
    r.fix:Refresh()
  end

  -- The notice row kind: its text with the buttons under it; the row is as tall as they need.
  local function noticeBuilder(parent, _, width)
    local r = CreateFrame("Frame", nil, parent)
    r:SetWidth(width)
    noticeText(r, width)
    noticeButtons(r)
    r.grownHeight = r.text:GetStringHeight() + T.BUTTON_H + 2 * T.SPACE.gap
    r:SetHeight(r.grownHeight)
    r.Refresh = refreshNotice
    return r
  end

  O.AddRowKind("bindnotice", noticeBuilder, 2 * T.BUTTON_H, true)
end

-- Imports a bindings string from the text dialog, saying how it went in chat.
local function doImport(text)
  local n, err = CC.Import(text)
  ns.Chat(n and ns.Format(L["Imported {count} click-casting bindings."], { count = n }) or ns.Format(L["Can't import: {why}."], { why = err }))
  if n then ns.HideText() changed() end
end

-- How many bindings a checked list puts in place: one per key, since Import keeps the last of two for one key.
local function keyCount(list)
  local seen, n = {}, 0
  for _, b in ipairs(list) do
    if not seen[b.key] then seen[b.key], n = true, n + 1 end
  end
  return n
end

-- Imports the string, asking first when it would replace bindings you have (as Clear all and Copy to do);
-- a string that can't be imported says why at once, the text dialog still open.
local function importText(text)
  local list, had = CC.ReadImport(text), #CC.Bindings()
  if not list or had == 0 then return doImport(text) end
  ns.HideText()
  local question = ns.Format(L["Replace your {old} click-casting bindings with the {new} from this string?"], { old = had, new = keyCount(list) })
  ns.Ask(question, L["Replace"], CC.ForThisList(function() doImport(text) end), nil, "danger")
end
CC.ImportText = importText

-- The keys bindings are kept under on this client: the talent groups where the lists are kept per group, else the
-- specializations (none where the client has none).
local function specKeys()
  if CC.PerGroup() then return CC.TALENT_GROUPS end
  local out, n = {}, type(GetNumSpecializations) == "function" and GetNumSpecializations() or 0
  for i = 1, n do out[i] = i end
  return out
end

-- "Copy to Secondary talents" for a talent group, "Copy to spec 2" for a specialization.
local function copyLabel(key)
  return CC.ListSentence({ spec = L["Copy to spec {spec}"], talents = L["Copy to {talents}"] }, key)
end

-- The other talent groups or specs (as { key, "Copy to ..." } choices), where the client has them: never the list the
-- page shows, whatever the client answers.
local function otherSpecs()
  local out = {}
  for _, key in ipairs(specKeys()) do
    if key ~= CC.CurrentKey() then out[#out + 1] = { key, copyLabel(key) } end
  end
  return out
end

-- Copies the bindings to another talent group or spec and says so.
local function doCopy(key)
  CC.CopyToSpec(key)
  ns.Chat(CC.ListSentence({
    spec = L["Click-casting bindings copied to spec {spec}."],
    talents = L["Click-casting bindings copied to {talents}."],
  }, key))
end

-- The question before a copy replaces a list that has bindings.
local function replaceQuestion(key)
  return CC.ListSentence({
    spec = L["Replace the bindings of spec {spec} with these?"],
    talents = L["Replace the bindings of {talents} with these?"],
  }, key)
end

-- Copies, then re-reads the page (the copy may bring the old shape to the other list, and the notice with it).
local function copyAndShow(key)
  doCopy(key)
  changed()
end

-- Copies the bindings to another talent group or spec, asking first when that one has bindings of its own.
local function copyToSpec(key)
  if #CC.Bindings(key) == 0 then return copyAndShow(key) end
  ns.Ask(replaceQuestion(key), L["Replace"], CC.ForThisList(function() copyAndShow(key) end), nil, "danger")
end

-- Shows the copy dropdown's caption (the group or spec it copies to is in the choices), and the dropdown only while
-- there is another one.
local function refreshCopy(d)
  d.text:SetText(CC.ListSentence({ spec = L["Copy to spec..."], talents = L["Copy to..."] }))
  d:SetShown(#otherSpecs() > 0)
end

-- The copy-to-spec dropdown, beside the Import button.
local function copyDropdown(r)
  r.copy = W.Dropdown(r, otherSpecs, function() return nil end, copyToSpec, 160)
  r.copy:SetPoint("LEFT", r.import, "RIGHT", T.SPACE.gap, 0)
  r.copy.Refresh = refreshCopy
end

-- A button on the sharing row, as tall as the dropdown beside it.
local function shareButton(r, label, onClick)
  local button = W.Button(r, label, onClick)
  button:SetHeight(T.CONTROL_H)
  return button
end

-- The sharing row kind: Export, Import, and a copy-to-spec dropdown where there are specs.
local function shareBuilder(parent, _, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, 32)
  r.export = shareButton(r, L["Export"], function() ns.ShowText(L["Click-casting bindings"], CC.Export()) end)
  r.export:SetPoint("LEFT", T.SPACE.gap, 0)
  r.import = shareButton(r, L["Import"], function() ns.AskText(L["Paste a click-casting string"], importText) end)
  r.import:SetPoint("LEFT", r.export, "RIGHT", T.SPACE.gap, 0)
  copyDropdown(r)
  -- The row re-reads through its dropdown (the buttons never change).
  r.Refresh = function(self) self.copy:Refresh() end
  r:Refresh()
  return r
end

-- The line over the grid, for whose bindings these are: this character's, the talent group's or the spec's.
local function scopeLine(key)
  if key == 0 then return L["Bindings for this character. Click a cell to pick a spell, right-click to clear, or drop a spell on it."] end
  return CC.ListSentence({
    spec = L["Bindings for spec {spec} on this character. Click a cell to pick a spell, right-click to clear, or drop a spell on it."],
    talents = L["Bindings for {talents} on this character. Click a cell to pick a spell, right-click to clear, or drop a spell on it."],
  }, key)
end

-- The line over the grid: whose bindings, or the combat notice while a fight is on (ns.Fighting, which is
-- true from the fight's first event, a moment before the client's lockdown).
local function title()
  if ns.Fighting() then return L["In a fight: changes are kept and apply after it."] end
  if CC.UsesGame() then return L["The game's click bindings are in use: these are kept for when you switch back."] end
  return scopeLine(CC.CurrentKey())
end

O.AddRowKind("bindlayout", layoutBuilder, 36, true)
O.AddRowKind("bindgrid", gridBuilder, GRID.head + #MOUSE * CELL_H + 8, true)
O.AddRowKind("bindkeys", keysBuilder, KEYS_HEIGHT + T.SPACE.tight, true)
O.AddRowKind("bindtest", testBuilder, 64, true)
O.AddRowKind("bindshare", shareBuilder, 36, true)

-- Opens the Action bars page on its Your keys tab: what every key does now, hover keys aside.
local function openYourKeys()
  O.Show("actionbars")
  O.ShowTab(L["Your keys"])
end

-- Starts the click-cast drill on the raid preview (Modules/ClickCastDrill.lua, which loads after this file).
local function startDrill()
  ns.ClickCastDrill.Start()
end

-- The page's rows: the grid and its tools, the hover keys (and the way to all your keys), the test tile and the drill,
-- sharing, the unit-frame switch.
local ROWS = {
  { "header", L["Click casting"] },
  { "text", title },
  { "bindlayout" },
  { "bindgrid" },
  { "header", L["Keys while hovering a frame"] },
  { "bindkeys" },
  { "button", L["See all your keys"], openYourKeys },
  { "header", L["Try it"] },
  { "bindtest" },
  { "button", L["Drill on the raid preview"], startDrill },
  { "header", L["Share"] },
  { "bindshare" },
  { "check", L["Also on player, target and focus (reload)"], O.ReloadSetting("ClickCast", "unitFrames") },
}

-- Whether the game's click bindings are switched on.
local function useGameOn()
  return ns.Settings("ClickCast", CC.defaults).useGame
end

-- Switches to the game's click bindings or back (out of combat), then re-reads the page.
local function setUseGame(on)
  if CC.settings then CC.SetUseGame(on) else ns.Settings("ClickCast", CC.defaults).useGame = on end
  changed()
end

-- The page's rows on a client with the game's click bindings: Vanguard's, then the switch to the game's.
local WITH_GAME = {}
for _, row in ipairs(ROWS) do WITH_GAME[#WITH_GAME + 1] = row end
for _, row in ipairs({
  { "header", L["The game's click bindings"] },
  { "text", L["The game has click casting of its own (its Click Casting window). Switched on, it works on the raid and unit frames and Vanguard's bindings and hover keys rest."], "note" },
  { "check", L["Use the game's click bindings instead"], useGameOn, setUseGame, false },
  { "button", L["Open the game's click bindings"], CC.OpenGameWindow },
}) do WITH_GAME[#WITH_GAME + 1] = row end

-- The rows over the layout row while they apply: the menu-click notice, then the starter layouts' own
-- (CP.PageRows: the Click to heal guide, the other addon's line, Undo and the better spells to use).
local function leadRows()
  local out = noticeNeeded() and { { "bindnotice" } } or {}
  for _, row in ipairs(CP.PageRows()) do out[#out + 1] = row end
  return out
end

-- Whether a row applies on this client: See all your keys leads to the Your keys tab, which only WoW Forever has.
local function showsRow(row)
  return row[3] ~= openYourKeys or ns.IsForever()
end

-- The page's rows (built again when its signature changes, see pageSignature), with the signature they are read with:
-- the window keeps them, so that is what a change compares against. The game's click bindings are offered where the
-- client has them.
local function rows()
  local base, out = type(C_ClickBindings) == "table" and WITH_GAME or ROWS, {}
  state.built = pageSignature()
  for _, row in ipairs(base) do
    if row[1] == "bindlayout" then
      for _, lead in ipairs(leadRows()) do out[#out + 1] = lead end
    end
    if showsRow(row) then out[#out + 1] = row end
  end
  return out
end

O.AddPage({ key = PAGE, title = L["Click casting"], icon = "NavClickCasting", order = 46, rows = rows })

-- An open picker follows the bindings once they apply.
local function pickerFollows()
  if picker and picker:IsShown() then picker:Refresh() end
end

-- A fight's start re-reads the open options window for the combat notice (only Vanguard's own widgets, so
-- nothing protected runs); a closed window re-reads as it opens, so a pull costs it nothing.
local function fightStarts()
  O.RefreshShown()
end

-- When a fight ends the queued changes apply: re-read the page; the picker follows the bindings too. So does
-- a change of talent group or spec, whose list may or may not need the notice.
ns.On("PLAYER_REGEN_DISABLED", fightStarts)
ns.On("PLAYER_REGEN_ENABLED", changed)
ns.On("ACTIVE_TALENT_GROUP_CHANGED", changed)
ns.On("PLAYER_SPECIALIZATION_CHANGED", changed)
CC.OnApplied = pickerFollows
