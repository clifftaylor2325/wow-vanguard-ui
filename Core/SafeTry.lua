-- Safe try: before a pasted string or a preset changes anything, Safe try lists what it would change in the profile in
-- use, one line per setting ("Nameplates · Debuffs: 2 → 6"), each ticked. Try puts the ticked lines in for
-- SafeTry.MINUTES minutes: a bar at the top of the screen counts down with Keep and Put back, and when the time is up
-- the old values come back by themselves (after a fight, if one is on). Import all is the import as it always was
-- (Core/Profiles.lua ns.ApplyImport: a backup, then the whole string). The try is kept in the account file
-- (VanguardDB.safeTry), so the count carries on after the reload many settings need; it belongs to the profile it
-- was tried on and waits while another profile is in use. The panel is Core/SafeTryPanel.lua.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets

local ST = {}
ns.SafeTry = ST

-- How long a try lasts (minutes), and how often the bar counts it (seconds).
ST.MINUTES, ST.EVERY = 10, 1

-- Theme settings that belong to the screen a string was made on, never to the string (Core/Profiles.lua ownPixelScale).
local OWN = { theme = { pixelScale = true, pixelMultiple = true } }

-- The clock in seconds, or 0 when the client hides it (a try then never ends by itself).
function ST.Now()
  return type(time) == "function" and ns.PlainNumber(time()) or 0
end

-- Reading a string ------------------------------------------------------------------------------

-- A copy of a path with one more key on it.
local function extended(path, key)
  local out = { unpack(path) }
  out[#out + 1] = key
  return out
end

-- True when a payload value is one line: anything but a table that merges key by key (a list, an empty table, or a
-- table at the depth where the string's replaces the profile's whole).
local function isLeaf(v, depth)
  return type(v) ~= "table" or depth <= 1 or v[1] ~= nil or next(v) == nil
end

-- Adds each line under t (its path so far, merge levels left) to out.
local function collect(t, path, depth, out)
  for k, v in pairs(t) do
    local p = extended(path, k)
    if isLeaf(v, depth) then out[#out + 1] = { path = p, new = v } else collect(v, p, depth - 1, out) end
  end
end

-- The value at path in t, or nil.
local function valueAt(t, path)
  for _, k in ipairs(path) do
    if type(t) ~= "table" then return nil end
    t = t[k]
  end
  return t
end

-- The default of the setting at path when the profile holds none: its module's, or the theme's.
local function defaultAt(path)
  local def = ns.GetModule(path[1])
  local defaults = path[1] == "theme" and T.DEFAULTS or (def and def.defaults)
  return defaults and valueAt(defaults, { select(2, unpack(path)) }) or nil
end

-- What the profile in use holds at path now (its default when it holds nothing).
local function nowAt(path)
  local v = valueAt(ns.Profile(), path)
  if v == nil then return defaultAt(path) end
  return v
end

-- True when a and b hold the same values, all the way down.
local function same(a, b)
  if type(a) ~= "table" or type(b) ~= "table" then return a == b end
  for k, v in pairs(a) do
    if not same(v, b[k]) then return false end
  end
  for k in pairs(b) do
    if a[k] == nil then return false end
  end
  return true
end

-- True when a line is a setting the string never brings (the screen's own scale).
local function ownSetting(path)
  return #path == 2 and (OWN[path[1]] or {})[path[2]] == true
end

-- Every setting a payload's tables carry, the payload's own keys left out.
local function payloadLines(payload)
  local out = {}
  for key, v in pairs(ns.StripPayload(ns.Copy(payload))) do
    if type(v) == "table" then collect(v, { key }, ns.MergeDepth(key), out) else out[#out + 1] = { path = { key }, new = v } end
  end
  return out
end

-- The lines a payload would change in the profile in use: each with what it holds now, ticked, in order of their
-- words.
function ST.Lines(payload)
  local out = {}
  for _, line in ipairs(payloadLines(payload)) do
    line.now, line.on = nowAt(line.path), true
    if not (ownSetting(line.path) or same(line.now, line.new)) then out[#out + 1] = line end
  end
  for _, line in ipairs(out) do line.text = ST.LineText(line) end
  table.sort(out, function(a, b) return a.text < b.text end)
  return out
end

-- Reads a decoded string (scope and settings, or nil and why not; Core/Serialize.lua) as ns.ApplyImport does, without
-- saving anything: { kind, lines }, or nil and why not.
function ST.Read(scope, data)
  local kind, payload = ns.ReadPayload(scope, data)
  if not kind then return nil, payload end
  ns.WithoutOtherClientDefaults(ns.WithoutClientState(payload), kind)
  return { kind = kind, lines = ST.Lines(payload) }
end

-- A line's words ---------------------------------------------------------------------------------

-- What a line calls its setting's part: a group part's label, the module's name, or the table's own name.
local function partName(key)
  return ns.PART_LABELS[key] or (ns.Options.MODULE_INFO[key] or {})[1] or tostring(key)
end

-- The change history's index of settings (Modules/ChangeHistory.lua), for a setting's caption and a value's words;
-- nil while that module is off.
local function history()
  return ns.ModuleLive("ChangeHistory") and ns.GetModule("ChangeHistory") or nil
end

-- A setting's caption: the options row's for a module setting the change history follows, else the rest of its path.
local function settingName(path)
  local CH, rest = history(), { select(2, unpack(path)) }
  local label = CH and #path == 2 and CH.Label(path[1] .. "\0" .. tostring(path[2]))
  if label then return label end
  for i, k in ipairs(rest) do rest[i] = tostring(k) end
  return table.concat(rest, " › ")
end

-- A value's words: the change history's (on or off, a choice by its name, a number), "changed" for a table.
local function valueText(path, v)
  if type(v) == "table" then return L["a list"] end
  local CH = history()
  if CH then return CH.ValueText(path[1] .. "\0" .. tostring(path[2]), v) end
  if v == nil then return L["none"] end
  if type(v) == "boolean" then return v and L["on"] or L["off"] end
  return tostring(v)
end

-- A line's words: "Nameplates · Debuffs: 2 → 6"; a top-level value names only its part. A name read from the string
-- has its | doubled, so it can't print codes.
function ST.LineText(line)
  local path = line.path
  local name = #path == 1 and partName(path[1]) or partName(path[1]) .. " · " .. settingName(path)
  return ns.Literal(ns.Format(L["{setting}: {old} → {new}"], { setting = name, old = valueText(path, line.now), new = valueText(path, line.new) }))
end

-- Trying, keeping and putting back -----------------------------------------------------------------------

-- The try under way (VanguardDB.safeTry), or nil.
function ST.Current()
  return type(VanguardDB.safeTry) == "table" and VanguardDB.safeTry or nil
end

-- Sets t's value at path (making the tables on the way, unless v is nil and one is missing).
local function setAt(t, path, v)
  for i = 1, #path - 1 do
    if type(t[path[i]]) ~= "table" then
      if v == nil then return end
      t[path[i]] = {}
    end
    t = t[path[i]]
  end
  t[path[#path]] = v
end

-- The ticked lines as a partial payload, for ns.MergeParts: each line's new value at its path.
local function payloadOf(lines)
  local payload = {}
  for _, line in ipairs(lines) do setAt(payload, line.path, ns.Copy({ v = line.new }).v) end
  return payload
end

-- What the try keeps of a line: its path, and what the profile held there (nil when it held nothing).
local function kept(line)
  return { path = line.path, old = ns.Copy({ v = valueAt(ns.Profile(), line.path) }).v }
end

-- Whether a try can go into the profile in use: no fight, no other try, and no profile switch waiting for the reload
-- (an import goes into that one).
function ST.CanTry()
  if ns.InCombat() then return false, L["Safe try waits until the fight is over."] end
  if ST.Current() then return false, L["Another try is under way: keep it or put it back first."] end
  if ns.LoadingProfileName() ~= ns.ProfileName() then return false, L["A profile switch waits for a reload, so only Import all can go in."] end
  return true
end

-- Tries the ticked lines from `source`: the profile is backed up, their old values are kept, the new ones go in, the
-- count starts and the reload is offered (many settings show only after it). Returns false and why when it can't.
function ST.Try(lines, source)
  local ok, why = ST.CanTry()
  if not ok then return false, why end
  local name, old = ns.ProfileName(), {}
  ns.BackupProfile(name)
  for i, line in ipairs(lines) do old[i] = kept(line) end
  VanguardDB.safeTry = { profile = name, source = source, ends = ST.Now() + ST.MINUTES * 60, lines = old }
  ns.MergeParts(ns.Profile(), payloadOf(lines))
  ST.Refresh()
  ns.OfferReload(ns.Format(L["Trying {count} settings for {minutes} min. Some show only after a reload."], { count = #lines, minutes = ST.MINUTES }))
  return true
end

-- Ends the try with nothing put back: what it tried stays.
function ST.Keep()
  local try = ST.Current()
  if not try then return end
  VanguardDB.safeTry = nil
  ST.Refresh()
  ns.Chat(ns.Format(L["Kept the {count} settings you tried."], { count = #try.lines }))
end

-- Writes back every value the try kept into its profile, telling the listeners before and after as an import does.
local function writeBack(try)
  local profile = VanguardDB.profiles[try.profile]
  if type(profile) ~= "table" then return end
  ns.ProfileChanged()
  for _, line in ipairs(try.lines) do setAt(profile, line.path, line.old) end
  ns.ProfileChanged()
end

-- Puts back what the try changed (after the fight when one is on) and ends it; `ended` says the time ran out.
function ST.PutBack(ended)
  ns.OutOfCombat(function()
    local try = ST.Current()
    if not try then return end
    VanguardDB.safeTry = nil
    writeBack(try)
    ST.Refresh()
    local words = ended and L["Safe try is over: put back {count} settings."] or L["Put back {count} settings."]
    ns.OfferReload(ns.Format(words, { count = #try.lines }))
  end, "safe try put back")
end

-- The bar ---------------------------------------------------------------------------------------------------

-- The least width of the bar's two buttons.
local BUTTON = 90

-- The bar's words: what is being tried and how long is left.
local function barText(try)
  local left = math.max(0, try.ends - ST.Now())
  local clock = string.format("%d:%02d", math.floor(left / 60), left % 60)
  return ns.Format(L["Trying {count} settings from {source} · {clock} left"], { count = #try.lines, source = ns.Literal(try.source or "?"), clock = clock })
end

-- The bar's buttons, right to left: Put back, then Keep.
local function addButtons(bar)
  bar.back = ns.WidenToLabel(W.Button(bar, L["Put back"], function() ST.PutBack() end, BUTTON))
  bar.back:SetPoint("RIGHT", -T.SPACE.gap, 0)
  bar.keep = ns.WidenToLabel(W.Primary(bar, L["Keep"], function() ST.Keep() end, BUTTON))
  bar.keep:SetPoint("RIGHT", bar.back, "LEFT", -T.SPACE.gap, 0)
end

-- The bar at the top of the screen, made once.
local function build()
  local bar = T.Panel(CreateFrame("Frame", "Vanguard_SafeTry", UIParent), { raised = true })
  bar:SetFrameStrata("DIALOG")
  bar:SetPoint("TOP", 0, -T.SPACE.section * 2)
  bar.text = T.Text(bar:CreateFontString(nil, "OVERLAY"), "label", "text")
  bar.text:SetPoint("LEFT", T.SPACE.pad, 0)
  addButtons(bar)
  bar:Hide()
  return bar
end

-- Sizes the bar to its words and buttons.
local function fit(bar)
  local buttons = bar.keep:GetWidth() + bar.back:GetWidth() + 2 * T.SPACE.gap
  bar:SetSize(bar.text:GetStringWidth() + buttons + T.SPACE.pad + T.SPACE.gap, T.ROW.height + 2 * T.SPACE.gap)
end

-- Shows the bar while a try of the profile in use runs, with its words now; hides it otherwise.
function ST.Refresh()
  local try = ST.Current()
  local shown = try ~= nil and try.profile == ns.ProfileName()
  if not (shown or ST.bar) then return end
  ST.bar = ST.bar or build()
  ST.bar:SetShown(shown)
  if not shown then return end
  ST.bar.text:SetText(barText(try))
  fit(ST.bar)
end

-- The count's work each second: the bar's words, and the old values back once the time is up.
function ST.Tick()
  local try = ST.Current()
  if try and try.profile == ns.ProfileName() and ST.Now() >= try.ends then return ST.PutBack(true) end
  ST.Refresh()
end

-- At login the count starts, and a try kept from before the reload shows its bar again.
ns.On("PLAYER_LOGIN", function()
  ns.Every("safe try", ST.EVERY, ST.Tick)
  ST.Refresh()
end)
