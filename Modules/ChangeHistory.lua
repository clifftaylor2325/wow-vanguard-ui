-- Change history: every setting you change in the profile in use, wherever you change it (the options window, a /vg
-- command, setup, an import), goes on a list with the value before and after and when, newest first: the Recent
-- changes card on the Profiles page shows the latest, and /vg changes lists them in chat. Each line has Undo, which
-- puts the old value back through the setting's own options row (so a setting that waits for a reload says so, as it
-- does when you change it), and Back to here, which undoes that line and every change after it, after a question.
-- A setting is anything an options row reads (Core/Options.lua O.Tag) and each module's switch. The profile is looked
-- over once a second out of combat, so a slider dragged for a while makes one line. Up to CH.MAX lines are kept per
-- profile, account-wide in VanguardDB.changes, never in the profile itself, so an export never carries them.

local ADDON, ns = ...

local L = ns.L
local T, W, O = ns.Theme, ns.Widgets, ns.Options

-- It sleeps in a fight (Core/ModuleScope.lua, "Asleep in a fight"): CH.Woke catches up when the fight ends.
local CH = ns.Module("ChangeHistory", { defaults = {}, live = true, fight = "asleep" })

O.MODULE_INFO.ChangeHistory = { L["Change history"], L["Every setting you change, with Undo, on the Profiles page."] }

-- How often the profile is looked over (seconds), how many lines a profile keeps, how soon a second change to the same
-- setting joins its line instead of starting one (seconds), and how many lines the Profiles page shows.
CH.EVERY, CH.MAX, CH.JOIN, CH.SHOWN = 1, 200, 5, 8

-- The settings the history follows, by id ("<table>\0<key>"): { read, write, label, row }; the value each had when
-- last looked at; and the profile they were read from.
local index, seen, profile, situation = {}, {}, nil, nil

-- The clock in seconds, or 0 when the client hides it.
function CH.Now()
  return type(time) == "function" and ns.PlainNumber(time()) or 0
end

-- The account-wide store of every profile's lines (made on first use, from what was saved when it is a table).
local function store()
  if type(VanguardDB.changes) ~= "table" then VanguardDB.changes = {} end
  return VanguardDB.changes
end

-- The profile in use's lines, newest first.
function CH.Lines()
  local all, name = store(), ns.ProfileName()
  if type(all[name]) ~= "table" then all[name] = {} end
  return all[name]
end

-- The settings one options row reads (its getter tagged with a table and a key), added to the index unless an earlier
-- row already reads it.
local function indexRow(row)
  local get, set = O.GetterOf(row), O.SetterOf(row)
  local tbl, key = O.SettingOf(get or false)
  if not (tbl and set) then return end
  local id = tbl .. "\0" .. key
  index[id] = index[id] or { read = get, write = set, label = row[2], row = row }
end

-- A module's switch, as the Modules page's row reads and writes it.
local function switchOf(name)
  local spec = { label = O.ModuleTitle(name) }
  -- Whether the module is on in the profile in use.
  function spec.read() return ns.ModuleEnabled(name) end
  -- Turns the module on or off (live modules at once, the rest at the reload).
  function spec.write(on) ns.SetModuleEnabled(name, on) end
  return spec
end

-- Each module's switch.
local function indexModules()
  for _, name in ipairs(ns.ModuleNames()) do index["modules\0" .. name] = switchOf(name) end
end

-- A page's own rows, as its builder hands them back: not the window's prepared copy (O.RowsOf), which it keeps for
-- the opening and reads translations into. A page whose builder fails here (one that reads the game, at a moment
-- the game can't say) is left out until the next look; the window reports its error when that page opens.
local function pageRows(page)
  local ok, rows = pcall(page.rows)
  if ok and type(rows) == "table" then return rows end
  return {}
end

-- Builds the index from every page's rows, in the nav's order.
local function buildIndex()
  index = {}
  for _, page in ipairs(O.NavOrder()) do
    for _, row in ipairs(pageRows(page)) do indexRow(row) end
  end
  indexModules()
end

-- A setting's value now, or nil when its getter fails (kept in /vg errors) or gives a table.
local function valueOf(spec)
  local ok, v = ns.Try("read change history", spec.read)
  if ok and type(v) ~= "table" and type(v) ~= "function" then return v end
end

-- Which situation override is on screen or being recorded (Modules/Situations.lua): its writes over the profile, on
-- and off, are the situation's, not the player's, so a change of it starts a fresh look.
local function situationNow()
  local si = ns.GetModule("Situations")
  return si and tostring(si.applied or nil) .. "|" .. tostring(si.recording or nil) or ""
end

-- Reads every followed setting again, recording nothing: after an undo (what its row's setter changed beside it is
-- no new line), and when a situation's override goes on or off.
local function resync()
  situation = situationNow()
  for id, spec in pairs(index) do seen[id] = valueOf(spec) end
end

-- Reads which settings there are and each one as it is now, recording nothing: at the start, and when another
-- profile is in use.
local function baseline()
  buildIndex()
  seen, profile = {}, ns.ProfileName()
  resync()
end

-- Drops the lines past CH.MAX, the oldest first.
local function trim(lines)
  while #lines > CH.MAX do table.remove(lines) end
end

-- Puts a change on the list: on the newest line when that line is the same setting changed moments ago (and that
-- line goes when the setting is back where it started), else on a new line at the top.
function CH.Note(id, old, new)
  local lines, now = CH.Lines(), CH.Now()
  local last = lines[1]
  if last and last.id == id and now - last.t <= CH.JOIN then
    last.new, last.t = new, now
    if last.new == last.old then table.remove(lines, 1) end
    return
  end
  table.insert(lines, 1, { id = id, old = old, new = new, t = now })
  trim(lines)
end

-- The Profiles page shows the list as it is now, when the window is open on it.
local function shown()
  local window = O.Frame()
  if window and window:IsShown() and O.current == "profiles" then O.RebuildPage("profiles") end
end

-- Looks the profile over (CH.EVERY, out of combat): every setting whose value changed since the last look is noted.
function CH.Check()
  if ns.InCombat() then return end
  if profile ~= ns.ProfileName() then return baseline() end
  if situation ~= situationNow() then return resync() end
  local changed = false
  for id, spec in pairs(index) do
    local v = valueOf(spec)
    if v ~= seen[id] then CH.Note(id, seen[id], v) changed = true end
    seen[id] = v
  end
  if changed then shown() end
end

-- A value as the list writes it: on or off, a choice's own name, a number without needless decimals, or the text.
function CH.ValueText(id, v)
  if v == nil then return L["none"] end
  if type(v) == "boolean" then return v and L["on"] or L["off"] end
  local row = index[id] and index[id].row
  for _, choice in ipairs(row and row[1] == "cycle" and row[3] or {}) do
    if choice[1] == v then return tostring(choice[2]) end
  end
  return type(v) == "number" and string.format("%g", v) or tostring(v)
end

-- A followed setting's caption by its id ("<table>\0<key>"), or nil for one no row reads.
function CH.Label(id)
  return index[id] and index[id].label
end

-- A line's words: "Bar size: 36 → 32".
function CH.LineText(line)
  local spec = index[line.id]
  local label = spec and spec.label or line.id:gsub("%z", ": ")
  return ns.Format(L["{setting}: {old} → {new}"], { setting = label, old = CH.ValueText(line.id, line.old), new = CH.ValueText(line.id, line.new) })
end

-- How long ago a line was made, in words.
function CH.Ago(t)
  local seconds = math.max(0, CH.Now() - t)
  if seconds < 60 then return L["just now"] end
  if seconds < 3600 then return ns.Format(L["{count} min ago"], { count = math.floor(seconds / 60) }) end
  if seconds < 86400 then return ns.Format(L["{count} h ago"], { count = math.floor(seconds / 3600) }) end
  return ns.Format(L["{count} days ago"], { count = math.floor(seconds / 86400) })
end

-- Undoes line i: its setting goes back to the old value through its own row (or module switch), and the line goes.
-- Refused in a fight (a row's change may rebuild frames); a line whose setting no row reads any more, or whose old
-- value could not be read, only goes.
function CH.Undo(i)
  if ns.InCombat() then return ns.Chat(L["Undo waits until the fight is over."]) end
  local lines = CH.Lines()
  local line, spec = lines[i], lines[i] and index[lines[i].id]
  if not line then return end
  table.remove(lines, i)
  if spec and line.old ~= nil then spec.write(line.old) resync() end
  if O.Frame() then O.Refresh() end
  shown()
end

-- Undoes line i and every line newer than it, the newest first, so each setting ends at its value before line i.
function CH.BackTo(i)
  for _ = 1, math.min(i, #CH.Lines()) do CH.Undo(1) end
end

-- /vg changes: every line of the profile in use, newest first, numbered as Undo counts them; /vg changes undo [n]
-- undoes line n (the newest when no number).
function CH.Command(rest)
  if not ns.ModuleLive("ChangeHistory") then return ns.Chat(L["Change history is off (Modules page)."]) end
  local n = rest:match("^undo%s*(%d*)%s*$")
  if n then return CH.Undo(tonumber(n) or 1) end
  local lines = CH.Lines()
  if #lines == 0 then return ns.Chat(L["No changes in this profile yet."]) end
  for i, line in ipairs(lines) do ns.Chat(ns.Format(L["{n}. {change} · {ago}"], { n = i, change = CH.LineText(line), ago = CH.Ago(line.t) })) end
end

-- The Profiles page's rows ---------------------------------------------------------------------------------------

-- A change line's height: its words over when it was made.
local ROW, SMALL = 2 * T.ROW.height, 96

-- A change line's two buttons, right to left: Back to here (asks first) and Undo.
local function lineButtons(r, i)
  local warn = L["Puts back this change and every change after it. They leave the list."]
  r.back = ns.WidenToLabel(W.Danger(r, L["Back to here"], function() CH.BackTo(i) end, SMALL, warn))
  r.back:SetPoint("RIGHT", -T.SPACE.gap, 0)
  r.undo = ns.WidenToLabel(W.Button(r, L["Undo"], function() CH.Undo(i) end, SMALL))
  r.undo:SetPoint("RIGHT", r.back, "LEFT", -T.SPACE.gap, 0)
end

-- A change line's words (what changed, from what to what) over when it was made, stopping short of Undo.
local function lineWords(r, line)
  r.label = T.Text(r:CreateFontString(nil, "OVERLAY"), "label", "text")
  r.label:SetPoint("TOPLEFT", T.SPACE.gap, -T.SPACE.tight)
  r.label:SetPoint("RIGHT", r.undo, "LEFT", -T.SPACE.gap, 0)
  r.label:SetWordWrap(false)
  r.label:SetText(CH.LineText(line))
  r.when = T.Text(r:CreateFontString(nil, "OVERLAY"), "small", "muted")
  r.when:SetPoint("TOPLEFT", r.label, "BOTTOMLEFT", 0, -T.SPACE.tight)
  r.when:SetText(CH.Ago(line.t))
end

-- One change line: its words and its buttons.
local function changeRow(parent, row, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, ROW)
  lineButtons(r, row[2])
  lineWords(r, CH.Lines()[row[2]])
  return r
end

-- The Recent changes card: what it is, then the newest CH.SHOWN lines, or a note while there are none (and a note
-- while the module is off).
function O.ChangeRows()
  local about = L["Settings you changed in this profile, newest first. Undo puts one back; Back to here undoes it and all after it."]
  local rows = { { "header", L["Recent changes"] }, { "text", about } }
  if not ns.ModuleLive("ChangeHistory") then rows[#rows + 1] = { "text", O.NeedsModule("ChangeHistory")() } return rows end
  local lines = CH.Lines()
  if #lines == 0 then rows[#rows + 1] = { "text", L["No changes in this profile yet."] } end
  for i = 1, math.min(#lines, CH.SHOWN) do rows[#rows + 1] = { "change", i } end
  return rows
end

O.AddRowKind("change", changeRow, ROW)

-- After a fight the module slept through: a setting changed in the fight is noted now.
function CH.Woke()
  CH.Check()
end

-- Module entry point (Core/Modules.lua): what the profile holds now is the starting point; from then on each look
-- notes what changed.
function CH.Enable(_, scope)
  baseline()
  scope:Every("change history", CH.EVERY, CH.Check)
end
