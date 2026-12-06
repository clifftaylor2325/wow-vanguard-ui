-- Vanguard's own damage and healing meter (off until you turn it on): a small movable flat
-- panel with the top lines of the game's damage meter for the current fight, each a theme bar
-- with a rank, a name and a per-second figure, in class colors. The numbers come from the
-- game's meter (C_DamageMeter) and are never counted, compared or sorted here: in a fight they
-- may be hidden, so each one goes straight into a bar or a text, and a line the client refuses
-- is left empty. Click the title (or /vg meter dps|hps) to switch between damage and healing.
-- The game's own meter stays as it is: turn it off in the game's settings to see only this one.

local ADDON, ns = ...

local L = ns.L

local T, V, W = ns.Theme, ns.Visibility, ns.Widgets

local MT = ns.Module("Meter", { defaults = { on = false, kind = "Dps", session = "Current", reportTo = "chat", percent = true, rows = 8, visibility = "always", showWhen = {} }, live = true })

-- The panel's width, a row's height (a bar, not a list row) and the title's (a card's heading line: T.SPACE.gap
-- down and a control's height), the gap between rows (UI units) and the seconds between reads.
MT.WIDTH, MT.ROW, MT.HEAD, MT.GAP, MT.EVERY = 300, 18, T.SPACE.gap + T.CONTROL_H, 1, 0.5
-- The kinds of meter shown: the Enum.DamageMeterType key and the title, in the order a click on the title steps through them.
MT.KINDS = {
  Dps = L["Damage per second"], Hps = L["Healing per second"], DamageDone = L["Damage done"], HealingDone = L["Healing done"],
  DamageTaken = L["Damage taken"], Interrupts = L["Interrupts"], Dispels = L["Dispels"], Deaths = L["Deaths"],
}
MT.KIND_ORDER = { "Dps", "Hps", "DamageDone", "HealingDone", "DamageTaken", "Interrupts", "Dispels", "Deaths" }
-- The kinds whose lines show a per-second figure (the rest show the total).
MT.RATE = { Dps = true, Hps = true }
-- The segments (Enum.DamageMeterSessionType keys) in the order a right click steps through them, with their words.
MT.SESSION_ORDER = { "Current", "Overall", "Expired" }
MT.SESSIONS = { Current = L["This fight"], Overall = L["Overall"], Expired = L["Previous fight"] }
-- The empty-state line by kind: what would fill the panel.
MT.EMPTY = { Dps = L["No damage yet this fight"], Hps = L["No healing yet this fight"] }
-- The fewest and most rows the setting allows.
MT.MINROWS = 3
MT.MAXROWS = 10
-- The widths the panel may be set to (General → Layout → Its width, or the unlock popover).
MT.WIDTHS = { 200, 600 }
-- A header button's width.
MT.BUTTON_W = 52
-- The short-number units, each a thousand times the last.
MT.SUFFIXES = { "", "K", "M" }

-- Reading ------------------------------------------------------------------------------------

-- An Enum value from the client, or nil when it has none.
local function enum(kind, key)
  local t = Enum and Enum[kind]
  return t and t[key] or nil
end

-- The current fight's lines for the chosen kind, top first; nil where the client has no meter,
-- no such kind, or keeps the list hidden.
function MT.Sources()
  local get = C_DamageMeter and C_DamageMeter.GetCombatSessionFromType
  local session, which = enum("DamageMeterSessionType", MT.settings.session or "Current"), enum("DamageMeterType", MT.settings.kind)
  if type(get) ~= "function" or session == nil or which == nil then return nil end
  local ok, result = pcall(get, session, which)
  if not ok or ns.IsSecret(result) or type(result) ~= "table" then return nil end
  if ns.IsSecret(result.combatSources) or type(result.combatSources) ~= "table" then return nil end
  MT.total = ns.PlainNumber(result.totalAmount)
  return result.combatSources
end

MT.Enum = enum

-- Drawing ------------------------------------------------------------------------------------

-- A figure for a bar or a text: a hidden one as it is (the widget takes it), else the plain number or 0.
local function figure(v)
  if ns.IsSecret(v) then return v end
  return ns.PlainNumber(v) or 0
end

-- The field a line's figure is read from: the per-second one for damage and healing per second, else the total.
function MT.Field()
  return MT.RATE[MT.settings.kind] and "amountPerSecond" or "totalAmount"
end

-- The bars' full scale: the top line's figure (hidden or plain), so the top bar is full; 1 when it is not above 0.
local function scale(top)
  local v = figure(top and top[MT.Field()])
  if ns.IsSecret(v) then return v end
  return v > 0 and v or 1
end

-- Calls a widget method that may be handed a hidden value; a refusal leaves the widget as it was.
local function give(widget, method, ...)
  return (pcall(widget[method], widget, ...))
end

-- A line's color: its class color when the class is plain and known, else the accent.
local function lineColor(src)
  local class = src.classFilename
  local c = not ns.IsSecret(class) and type(RAID_CLASS_COLORS) == "table" and RAID_CLASS_COLORS[class]
  if c then return c.r, c.g, c.b end
  return T.RGB("accent")
end

-- A number rounded to two decimals with the trailing zeros dropped ("2.53", "12.3", "400").
local function trim(n)
  return (string.format("%.2f", n):gsub("%.?0+$", ""))
end

-- A plain number as short text: "12.3K", "1.5M", or the number itself below a thousand. It is
-- rounded first, so one that rounds up to a thousand reads in the next unit ("1M", not "1000K").
local function plainShort(n)
  local step, text = 1, trim(n)
  while step < #MT.SUFFIXES and tonumber(text) >= 1000 do
    step = step + 1
    text = trim(n / 1000 ^ (step - 1))
  end
  return text .. MT.SUFFIXES[step]
end

-- A figure as short text ("12.3K"): a plain one formatted here, a hidden one by the game; "" where the client refuses.
-- The game's text for a hidden figure is hidden too, so it is handed back untested (a truth test on it raises).
local function short(v)
  local n = figure(v)
  if not ns.IsSecret(n) then return plainShort(n) end
  local ok, text = pcall(AbbreviateNumbers, n)
  if ok then return text end
  return ""
end

-- A part's share of a total as "45%": only for plain figures, with the Share switch on and a total above 0.
function MT.Percent(part, total)
  local n, t = ns.PlainNumber(part), ns.PlainNumber(total)
  if not (MT.settings.percent and n and t and t > 0) then return nil end
  return string.format("%d%%", math.floor(n / t * 100 + 0.5))
end

-- Text with a plain suffix after it: joined here when the text is plain, else by the client's own string call,
-- which takes a hidden text and gives one back (Lua's join raises on it); the text alone where the client refuses.
local function withSuffix(text, suffix)
  if not ns.IsSecret(text) then return text .. suffix end
  local wrap = type(C_StringUtil) == "table" and C_StringUtil.WrapString
  local ok, joined = pcall(wrap, text, "", suffix)
  if ok then return joined end
  return text
end

-- A figure as short text, with its part's share of the total after it ("12.3K  45%") when the share is known.
function MT.WithShare(amount, part, total)
  local pct = MT.Percent(part, total)
  if not pct then return short(amount) end
  return withSuffix(short(amount), "  " .. pct)
end

-- True when a line is yours (a hidden answer counts as no).
local function mine(src)
  return not ns.IsSecret(src.isLocalPlayer) and src.isLocalPlayer == true
end

-- Fills a row's bar and figure from a line, on the bars' full scale `full` (scale of the top line).
local function fillFigure(row, src, full)
  local amount = src[MT.Field()]
  give(row, "SetMinMaxValues", 0, full)
  give(row, "SetValue", figure(amount))
  give(row.value, "SetText", MT.WithShare(amount, src.totalAmount, MT.total))
end

-- A death's time as the game's meter shows it ("3m 22s"), or "" for the overall session or a hidden time.
function MT.DeathTime(src)
  local at = ns.PlainNumber(src.deathTimeSeconds)
  return at and at >= 0 and ns.GetModule("InfoStrip").FightLength(at) or ""
end

-- Fills a Deaths line as the game's meter does: a full bar and the time of death (none for the overall session).
local function fillDeath(row, src)
  give(row, "SetMinMaxValues", 0, 1)
  give(row, "SetValue", 1)
  give(row.value, "SetText", MT.DeathTime(src))
end

-- Fills one row's bar and texts from one line, on the bars' full scale `full`.
local function fill(row, src, full)
  row:SetStatusBarColor(lineColor(src))
  give(row.name, "SetText", src.name)
  T.Color(row.name, mine(src) and "accentText" or "text")
  if MT.settings.kind == "Deaths" then fillDeath(row, src) else fillFigure(row, src, full) end
  row.src = src
end

-- A list's line i, or nil when it is missing, hidden or not a table.
local function lineAt(list, i)
  local src = list and list[i]
  if ns.IsSecret(src) or type(src) ~= "table" then return nil end
  return src
end

MT.LineAt, MT.Short, MT.Give, MT.Figure, MT.Mine = lineAt, short, give, figure, mine

-- The rows to show: the setting kept within MT.MINROWS to MT.MAXROWS (an imported or edited profile may hold any
-- number, and the panel is sized by it), the default when it is not a number.
function MT.Rows()
  local rows = tonumber(MT.settings.rows) or MT.defaults.rows
  return math.min(MT.MAXROWS, math.max(MT.MINROWS, rows))
end

-- Paints one row from the list's line i on the bars' full scale `full` (worked out once a paint),
-- hidden when it has none or the row is past the setting.
local function paintRow(i, list, full)
  local row = MT.frame.rows[i]
  local src = i <= MT.Rows() and lineAt(list, i) or nil
  row:SetShown(src ~= nil)
  row.src = nil
  if src then fill(row, src, full) end
end

-- Paints every row, on the full scale of the list's top line (worked out once, not per row).
local function paintRows(f, list)
  local full = scale(lineAt(list, 1))
  for i = 1, #f.rows do paintRow(i, list, full) end
end

-- The title: the kind's words, with the segment's after a dot when it is not this fight's.
function MT.TitleText()
  local text = MT.KINDS[MT.settings.kind] or MT.KINDS.Dps
  local session = MT.settings.session or "Current"
  if session == "Current" or not MT.SESSIONS[session] then return text end
  return text .. " · " .. MT.SESSIONS[session]
end

-- The empty-state line: what would fill the panel (kinds without their own say "Nothing yet").
function MT.EmptyText()
  return MT.EMPTY[MT.settings.kind] or L["Nothing yet"]
end

-- Whether the module runs now: a stopped meter paints, reads and answers nothing (its scope is closed).
function MT.Running()
  return MT.scope ~= nil and MT.scope:Running()
end

-- Shows the panel while it's on and its visibility shows it, sized to its rows, and paints each row.
function MT.Paint()
  local f = MT.frame
  if not (f and MT.Running()) then return end
  f:SetShown(MT.settings.on == true and V.Shows(f))
  f:SetHeight(MT.HEAD + MT.Rows() * (MT.ROW + MT.GAP) + MT.GAP)
  if not f:IsShown() then return end
  local list = MT.Sources()
  f.title:SetText(MT.TitleText())
  f.empty:SetText(MT.EmptyText())
  f.empty:SetShown(lineAt(list, 1) == nil)
  paintRows(f, list)
end

-- Built the first time the panel is wanted (defined under "Building").
local build

-- Switching and commands -------------------------------------------------------------------------

-- Shows one kind of meter (an MT.KINDS key).
function MT.SetKind(kind)
  MT.settings.kind = kind
  MT.Paint()
end

-- Shows one segment (an MT.SESSIONS key).
function MT.SetSession(session)
  MT.settings.session = session
  MT.Paint()
end

-- The entry after current in a list, wrapping round (the first when current is not in it).
local function after(list, current)
  for i, v in ipairs(list) do
    if v == current then return list[i % #list + 1] end
  end
  return list[1]
end

-- The next kind of meter in MT.KIND_ORDER.
function MT.ToggleKind()
  MT.SetKind(after(MT.KIND_ORDER, MT.settings.kind))
end

-- The next segment in MT.SESSION_ORDER.
function MT.ToggleSession()
  MT.SetSession(after(MT.SESSION_ORDER, MT.settings.session))
end

-- The canvas width from which the meter, while it is on, sits at its wide spot (0 while it is off), for
-- target of target to keep its narrow spot up to there (Modules/UnitFrames.lua).
---@return number
function ns.MeterWideFrom()
  return MT.Running() and not MT.stopping and MT.settings.on and MT.WIDE_FROM or 0
end

-- The panel in the scope's hands for this run: its mover, its visibility and its read every MT.EVERY seconds (the
-- scope's ticker, which stops with the module). Once a run: the frame and its hooks are made once a session.
local function attach()
  if MT.attached then return end
  MT.attached = true
  MT.scope:Mover(MT.frame, "meter", L["Vanguard meter"], MT.SPOT)
  ns.MoverSizable("meter", { width = MT.WIDTHS }, MT.Resized)
  MT.WatchVisibility(MT.frame)
  MT.scope:Every("meter", MT.EVERY, MT.Paint, MT.frame, true)
end

-- Builds the panel the first time it is wanted in a session, and puts it in the scope's hands the first time in a run.
local function ensure()
  if not MT.frame then build() end
  attach()
end

-- Builds the panel when it is switched on and not yet built, then draws it.
function MT.Refresh()
  if MT.settings.on then ensure() end
  ns.PlaceMover("uf_targettarget")
  MT.Paint()
end

-- Turns the panel on or off (kept in the profile).
function MT.SetOn(on)
  MT.settings.on = on
  MT.Refresh()
end

-- Says how the meter stands and what to type.
local function status()
  local state = MT.settings.on and ns.Format(L["Vanguard's meter is on, showing {meter}."], { meter = MT.TitleText() }) or L["Vanguard's meter is off."]
  ns.Chat(state .. " " .. ns.Literal(L["/vg meter on|off|dps|hps|damage|healing|taken|interrupts|dispels|deaths|this|overall|previous|reset|report. Click the title for the next kind, right-click it for the next segment. The game's own meter stays until you turn it off in the game's settings."]))
end

-- The words that pick a kind and a segment.
MT.WORDS = { dps = "Dps", hps = "Hps", damage = "DamageDone", healing = "HealingDone", taken = "DamageTaken", interrupts = "Interrupts", dispels = "Dispels", deaths = "Deaths" }
MT.SEGMENT_WORDS = { this = "Current", current = "Current", overall = "Overall", previous = "Expired" }

-- Applies a word that switches the meter on or off or picks a kind or segment; false for any other word.
local function change(word)
  if word == "on" or word == "off" then MT.SetOn(word == "on")
  elseif MT.WORDS[word] then MT.SetKind(MT.WORDS[word])
  elseif MT.SEGMENT_WORDS[word] then MT.SetSession(MT.SEGMENT_WORDS[word])
  else return false end
  return true
end

-- Clears the game's segments (what its own meter shows too); not in combat.
function MT.Reset()
  local reset = C_DamageMeter and C_DamageMeter.ResetAllCombatSessions
  if ns.InCombat() or type(reset) ~= "function" then return ns.Chat(L["The game's damage meter can't be reset now."]) end
  ns.Chat(pcall(reset) and L["The game's damage meter was reset."] or L["The game's damage meter can't be reset now."])
end

-- Why /vg meter can't answer before the module has started: it is switched off under Modules, it was switched on in a
-- fight and starts when the fight ends, or its start failed (switching it off and on tries again).
function MT.SayNotStarted()
  if not ns.ModuleEnabled("Meter") then return ns.Chat(L["Vanguard's meter is switched off under Modules (/vg > Modules)."]) end
  if ns.ModuleAwaitsFight("Meter") then return ns.Chat(L["Vanguard's meter starts when the fight ends."]) end
  ns.Chat(L["Vanguard's meter couldn't start: switch it off and on under Modules (/vg errors says why)."])
end

-- /vg meter [on|off|<kind>|<segment>|reset|report ...]: switch it, or say how it stands.
function MT.Command(rest)
  if not MT.Running() then return MT.SayNotStarted() end
  local word, arg = (rest or ""):lower():match("^%s*(%S*)%s*(.-)%s*$")
  if word == "reset" then return MT.Reset() end
  if word == "report" then return MT.Report(arg) end
  change(word)
  status()
end

-- Building -----------------------------------------------------------------------------------

-- One text on a row: the outlined small bar text (barSmall), placed by `place`.
local function rowText(row, place)
  local fs = T.Text(row:CreateFontString(nil, "OVERLAY"), "barSmall")
  place(fs)
  return fs
end

-- Row i: a theme bar with its rank, name and per-second figure on it, on the panel with no border of its own (the
-- rows stand a gap apart, so no bordered box sits a unit inside the panel's edge and a unit from the next).
local function addRow(f, i)
  local row = T.StyleBar(CreateFrame("StatusBar", nil, f))
  row.index = i
  row:SetSize(MT.WIDTH - 2 * MT.GAP, MT.ROW)
  row:SetPoint("TOPLEFT", f, "TOPLEFT", MT.GAP, -(MT.HEAD + (i - 1) * (MT.ROW + MT.GAP)))
  T.HudPanel(row, { inset = true, noBorder = true })
  rowText(row, function(fs) fs:SetPoint("LEFT", row, "LEFT", 3, 0) fs:SetText(tostring(i)) end)
  row.name = rowText(row, function(fs) fs:SetPoint("LEFT", row, "LEFT", 18, 0) fs:SetPoint("RIGHT", row, "RIGHT", -52, 0) fs:SetJustifyH("LEFT") end)
  row.value = rowText(row, function(fs) fs:SetPoint("RIGHT", row, "RIGHT", -3, 0) end)
  row:Hide()
  return row
end

-- A click on a row opens the spell breakdown of its line (MeterDetail.lua).
local function clickRow(row)
  if MT.OpenDetail and row.src then MT.OpenDetail(row.src, row.index) end
end

-- Makes a meter row answer a click.
local function clickable(row)
  row:EnableMouse(true)
  row:SetScript("OnMouseUp", ns.Guard("click meter row", clickRow))
  return row
end
MT.AddRow = addRow

-- A click on the title: left steps through the kinds, right through the segments.
function MT.TitleClick(_, button)
  if button == "RightButton" then MT.ToggleSession() else MT.ToggleKind() end
  ns.Options.RefreshShown()
end

-- The title: a button across the panel's top, up to the header buttons, that switches damage and healing. Its
-- text is a card's heading (ns.WindowTitle on the button) that ends in "..." before them, so a click anywhere
-- along the title switches.
local function addTitle(f)
  local title = CreateFrame("Button", nil, f)
  title:SetPoint("TOPLEFT", f, "TOPLEFT", 0, 0)
  title:SetPoint("TOPRIGHT", f, "TOPRIGHT", -(2 * (MT.BUTTON_W + MT.GAP) + T.SPACE.gap), 0)
  f.titleBar = title
  title:SetHeight(MT.HEAD)
  title:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  title:SetScript("OnClick", ns.Guard("click meter title", MT.TitleClick))
  f.title = ns.WindowTitle(title, MT.KINDS[MT.settings.kind] or MT.KINDS.Dps, { kind = "card" }).title
  f.title:SetPoint("TOPRIGHT", title, "TOPRIGHT", 0, -T.SPACE.gap)
  ns.SingleLine(f.title)
end

-- The note shown while the meter has nothing to list: an empty-state line (label muted) that says what fills it.
local function addEmpty(f)
  f.empty = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "muted")
  f.empty:SetPoint("CENTER", f, "CENTER", 0, -MT.HEAD / 2)
  f.empty:SetText(MT.EMPTY.Dps)
end

-- A small button in the panel's title row, T.SPACE.tight left of `anchor` (the panel's right edge, and down from its
-- top by as much, when nil), an inline control tall (the head leaves it T.SPACE.tight above and below). It is
-- MT.BUTTON_W wide, or wider when its label (a translation runs longer) needs the room.
local function headerButton(f, text, anchor, onClick)
  local b = ns.WidenToLabel(W.Button(f, text, onClick, MT.BUTTON_W))
  b:SetHeight(T.CONTROL_H)
  if anchor then b:SetPoint("TOPRIGHT", anchor, "TOPLEFT", -T.SPACE.tight, 0)
  else b:SetPoint("TOPRIGHT", f, "TOPRIGHT", -T.SPACE.tight, -T.SPACE.tight) end
  return b
end

-- The title row's buttons: Report (to chat, or the channel picked in the options) and Reset (the game's meter).
-- The title ends a gap short of the left one, wherever the labels put it.
local function addHeaderButtons(f)
  f.reset = headerButton(f, L["Reset"], nil, MT.Reset)
  f.report = headerButton(f, L["Report"], f.reset, MT.ReportClick)
  f.titleBar:ClearAllPoints()
  f.titleBar:SetPoint("TOPLEFT", f, "TOPLEFT", 0, 0)
  f.titleBar:SetPoint("TOPRIGHT", f.report, "TOPLEFT", -T.SPACE.gap, T.SPACE.tight)
end

-- Applies the panel's visibility setting: now, or when combat ends. Nothing to do while the panel is not built (the
-- meter is off): the saved setting is applied when the panel is.
function MT.ApplyVisibility()
  if not (MT.frame and MT.Running()) then return end
  ns.OutOfCombat(function() V.ApplyNow(MT.frame, MT.settings.visibility, MT.settings.showWhen) end, MT.frame)
end

-- Follows the panel's visibility: tracked for zone changes and applied now. Each run does it again (the stop released
-- the driver and the tracking); the hover hooks and the repaint on a state change are on the frame once (build).
function MT.WatchVisibility(f)
  V.Track(f, MT.ApplyVisibility)
  MT.ApplyVisibility()
end

-- The panel was sized: each row takes the new width less the gaps.
function MT.Resized(f)
  for _, row in ipairs(f.rows or {}) do row:SetWidth(f:GetWidth() - 2 * MT.GAP) end
end

-- The panel's title, header buttons and empty-state note.
local function addChrome(f)
  addTitle(f)
  addHeaderButtons(f)
  addEmpty(f)
end

-- Where the panel starts: just left of the bags and menu bar, when the canvas is wide enough for that to clear the
-- three action bars (half their width, 239, past the screen's middle, and a gap); on a narrower canvas it takes
-- the game meter's spot instead (16 in from the right edge, above the bags and menu bar), which this panel replaces in practice.
MT.SPOT, MT.SPOT_NARROW, MT.BARS_HALF = { "BOTTOMRIGHT", "BOTTOMRIGHT", -372, 14 }, { "BOTTOMRIGHT", "BOTTOMRIGHT", -16, 118 }, 239
-- The canvas width from which the wide spot clears the bars: its left edge, a screen's width less the spot's
-- offset and the panel, is the bars' half width and a gap right of the middle (Core/Movers.lua applies it).
MT.WIDE_FROM = 2 * (MT.BARS_HALF + T.SPACE.gap + MT.WIDTH - MT.SPOT[3])
MT.SPOT.narrow = { w = MT.WIDE_FROM, spot = MT.SPOT_NARROW }

-- The panel, made the first time it is wanted in a session (an unused meter has no frame, no mover and no ticker):
-- placed by MT.SPOT when attach gives it its mover.
function build()
  local f = T.HudPanel(CreateFrame("Frame", "Vanguard_Meter", UIParent), { surface = true })
  MT.frame = f
  f:SetSize(MT.WIDTH, MT.HEAD)
  addChrome(f)
  f.rows = {}
  for i = 1, MT.MAXROWS do f.rows[i] = clickable(addRow(f, i)) end
  f.vgOnState, f.vgCalm = MT.Paint, "meter"
  V.WatchHover(f)
end

-- Module entry point (Core/Modules.lua): the panel is built when it is switched on (at login if it already is),
-- and read twice a second while it shows. Everything goes through the scope; Disable (MeterDetail.lua) closes the
-- spell breakdown, a second frame made only when a line is clicked.
function MT.Enable(settings, scope)
  MT.settings, MT.attached, MT.stopping = settings, false, false
  scope:Gate("theme", function() MT.Paint() end, T.OnChanged)
  MT.Refresh()
end

-- The module is stopping (before its scope closes): target of target gets its spot back without the meter's width.
function MT.Disable()
  MT.stopping = true
  ns.PlaceMover("uf_targettarget")
  MT.CloseDetail()
end
