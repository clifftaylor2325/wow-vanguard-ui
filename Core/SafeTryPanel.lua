-- Safe try's panel (Core/SafeTry.lua): a pasted string (/vg import, Import on the Profiles page) or a preset opens it
-- before anything changes. It lists every setting the string would change in the profile in use, a switch each, all
-- on. Try puts the ticked ones in for a few minutes, Import all imports the whole string as before (a backup first,
-- then a whole profile becomes a profile of its own, a partial one merges in), and Cancel changes nothing.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets
local ST = ns.SafeTry

local WIDTH, HEIGHT = 560, 460
-- The width of a switch row, which is the list's: the panel less its insets and the thumb's gutter.
local ROW_WIDTH = WIDTH - 2 * T.SPACE.pad - T.SPACE.col
-- The least width of All and None (Cancel, Import all and Try take the standard width).
local SMALL_BUTTON = 60
local panel

-- Switches the i-th line, and drops the line above the buttons, which no longer holds.
local function setLine(i, on)
  panel.lines[i].on = on
  panel.problem:SetText("")
end

-- The switch for the i-th line, made once and reused.
local function lineRow(i)
  if panel.rows[i] then return panel.rows[i] end
  local r = W.Check(panel.list, "", function() return panel.lines[i].on end, function(on) setLine(i, on) end, ROW_WIDTH)
  panel.rows[i] = r
  return r
end

-- Sets up the i-th switch under the one above it, with its line's words; returns its height.
local function placeRow(i, line)
  local r = lineRow(i)
  r.label:SetText(line.text)
  r:ClearAllPoints()
  if i == 1 then r:SetPoint("TOPLEFT", 0, 0) else r:SetPoint("TOPLEFT", panel.rows[i - 1], "BOTTOMLEFT", 0, 0) end
  r:Show()
  r:Refresh()
  return W.GrowRow(r)
end

-- The i-th refused line's words, made once and reused: a muted warning across the list.
local function refusedText(i)
  if panel.refused[i] then return panel.refused[i] end
  local fs = T.Text(panel.list:CreateFontString(nil, "OVERLAY"), "small", "warn")
  fs:SetJustifyH("LEFT")
  fs:SetWidth(ROW_WIDTH)
  panel.refused[i] = fs
  return fs
end

-- Shows refused line i (pasted plain lines Vanguard could not read, Core/PlainSettings.lua) y units down the list;
-- returns the height it takes.
local function placeRefused(i, words, y)
  local fs = refusedText(i)
  fs:SetText(words)
  fs:ClearAllPoints()
  fs:SetPoint("TOPLEFT", 0, -y)
  fs:Show()
  return math.ceil(fs:GetStringHeight()) + T.SPACE.tight
end

-- Lists the refused lines under the switches, from y down; returns the height they take.
local function fillRefused(y)
  local refused, total = panel.read.refused or {}, 0
  for i, words in ipairs(refused) do total = total + placeRefused(i, words, y + total) end
  for i = #refused + 1, #panel.refused do panel.refused[i]:Hide() end
  return total
end

-- Fills the list with a switch for each line, stacked by their heights, then the refused lines.
local function fill()
  local total = 0
  for i, line in ipairs(panel.lines) do total = total + placeRow(i, line) end
  for i = #panel.lines + 1, #panel.rows do panel.rows[i]:Hide() end
  panel.view:Fit(total + fillRefused(total))
end

-- Turns every switch on or off.
local function setAll(on)
  for _, line in ipairs(panel.lines) do line.on = on end
  panel.problem:SetText("")
  for i = 1, #panel.lines do panel.rows[i]:Refresh() end
end

-- The lines switched on, in the panel's order.
local function ticked()
  local out = {}
  for _, line in ipairs(panel.lines) do
    if line.on then out[#out + 1] = line end
  end
  return out
end

-- Try: the ticked lines go in for a few minutes and the panel closes; with none ticked, or when a try can't start,
-- the line above the buttons says why.
local function try()
  local lines = ticked()
  if #lines == 0 then return panel.problem:SetText(L["Switch on at least one line to try."]) end
  local ok, why = ST.Try(lines, panel.source)
  if not ok then return panel.problem:SetText(why) end
  panel:Hide()
end

-- Import all: the panel closes and the string goes in whole, as an import always did.
local function importAll()
  panel:Hide()
  panel.importAll()
end

-- The scrolling list the switches sit in, under the note and over the buttons.
local function addList(f)
  f.view = ns.ScrollView(f, { width = ROW_WIDTH })
  f.view:SetPoint("TOPLEFT", f.note, "BOTTOMLEFT", 0, -T.SPACE.gap)
  f.view:SetPoint("BOTTOMRIGHT", -(T.SPACE.pad + T.SPACE.col), ns.DIALOG.foot + T.RoleSize("label") + T.SPACE.gap)
  f.list = f.view.child
end

-- The line above the buttons that says why Try did nothing (empty until it is needed).
local function addProblem(f)
  f.problem = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "warn")
  f.problem:SetJustifyH("LEFT")
  f.problem:SetPoint("BOTTOMLEFT", T.SPACE.pad, ns.DIALOG.foot)
  f.problem:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, ns.DIALOG.foot)
end

-- The buttons along the foot: All and None on the left; Cancel, Import all and the Try primary on the right.
local function addButtons(f)
  f.try = W.Primary(f, ns.Format(L["Try for {minutes} min"], { minutes = ST.MINUTES }), try)
  f.try:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, T.SPACE.pad)
  f.import = W.Button(f, L["Import all"], importAll)
  f.import:SetPoint("RIGHT", f.try, "LEFT", -T.SPACE.gap, 0)
  f.cancel = W.Button(f, L["Cancel"], function() f:Hide() end)
  f.cancel:SetPoint("RIGHT", f.import, "LEFT", -T.SPACE.gap, 0)
  f.all = ns.WidenToLabel(W.Button(f, L["All"], function() setAll(true) end, SMALL_BUTTON))
  f.all:SetPoint("BOTTOMLEFT", T.SPACE.pad, T.SPACE.pad)
  f.none = ns.WidenToLabel(W.Button(f, L["None"], function() setAll(false) end, SMALL_BUTTON))
  f.none:SetPoint("LEFT", f.all, "RIGHT", T.SPACE.gap, 0)
end

-- Builds the panel once: its title, the note, the list and the buttons.
local function build()
  panel = ns.Dialog("Vanguard_SafeTryDialog", WIDTH, HEIGHT)
  panel.rows, panel.refused = {}, {}
  panel.note = T.Text(W.Text(panel, ""), "small", "muted")
  panel.note:SetPoint("TOPLEFT", T.SPACE.pad, -ns.DIALOG.head)
  panel.note:SetWidth(WIDTH - 2 * T.SPACE.pad)
  addList(panel)
  addProblem(panel)
  addButtons(panel)
end

-- The note over pasted plain lines: how many were read, understood and refused, and how many change a setting.
local function plainNote(read, values)
  values.said, values.understood, values.refused = read.said, read.understood, #read.refused
  local text = L["{said} lines read: {understood} understood, {refused} refused. {count} would change profile {profile}: tick what you want, then try it."]
  return ns.Format(text, values)
end

-- The note over the list: what the lines are, and what Import all does with a whole profile.
local function noteText(read)
  local values = { profile = ns.ProfileName(), count = #read.lines }
  if read.kind == "plain" then return plainNote(read, values) end
  if #read.lines == 0 then return ns.Format(L["This changes nothing in profile {profile}. Import all still imports it."], values) end
  local text = L["{count} settings would change in profile {profile}. Tick what you want, then try it, or import all of it."]
  if read.kind == "profile" then
    text = L["{count} settings differ from profile {profile}. Try puts the ticked ones into it; Import all makes the string a profile of its own."]
  end
  return ns.Format(text, values)
end

-- Opens the panel on a read string: its lines, all ticked; whole() is the whole import.
function ST.Show(read, source, whole)
  if not panel then build() end
  panel.read, panel.lines, panel.source, panel.importAll = read, read.lines, source, whole
  panel.title:SetText(ns.Format(L["Safe try: {source}"], { source = ns.Literal(source) }))
  panel.note:SetText(noteText(read))
  panel.problem:SetText("")
  fill()
  panel:Show()
end

-- What happens once a string is read: the copy box goes (when it is open) and the panel opens on its lines, or
-- opts.failed(why) when it can't be read.
local function whenRead(source, opts)
  -- The read's end, handed the read string or nil and why not.
  return function(read, why)
    if not read then return opts.failed(why) end
    ns.HideText()
    ST.Show(read, source, opts.importAll)
  end
end

-- Reads a string (a frame's work at a time, as an import is read) and opens the panel on it. opts: progress(percent)
-- while it reads, failed(why) when it can't be read, importAll() for the panel's Import all. Returns the read's job
-- (for ns.CancelImport), or false while another import is still running.
function ST.Open(text, source, opts)
  return ns.StartImport(text, opts.progress, whenRead(source, opts), ST.Read)
end
