-- Settings you can say: every setting the options window has (a switch, a choice or a slider that has a default, and
-- each module's own switch) as a plain line a person or an assistant can read and write:
--   Raid frames > Size > Width = 120
-- A line's name is the setting's page, card and caption, in English or the client's language, in any case; a shorter
-- name (its page and caption, or the caption alone) does too while it fits one setting only, and ">", ":" and "›"
-- all separate. Its value is on or off, one of the choice's names, or a number in the slider's range and steps
-- ("50%" for a slider shown as a percent). A line that names no setting, names several, or holds a value the setting
-- can't take is refused with the reason: nothing is guessed. Lines hold names and values, never code.
-- The import box (Core/PasteAnything.lua) sends pasted lines here; the lines understood open Safe try
-- (Core/SafeTryPanel.lua), and go in through each row's own setter, as a click in the options window would. Copy
-- settings as text on the Profiles page writes every setting this way, each with its range (Core/PlainExport.lua).

local ADDON, ns = ...
local L = ns.L

local O = ns.Options

local PS = {}
ns.PlainSettings = PS

-- Where each kind of options row keeps its setter (its getter is just before it, its default just after).
PS.SETTER_AT = { check = 4, cycle = 5, slider = 5 }
-- The separator a written name puts between its parts, and the characters a read name may separate them with.
PS.SEP, PS.SEPARATORS = " > ", "[>:]+"
-- How close a number must be to a slider's step to sit on it.
PS.EPSILON = 1e-6

-- Names -----------------------------------------------------------------------------------------------------

-- A name or a part of one as it is matched: lower case, separators made one ("›" is three bytes, so it is swapped
-- whole first), spaces squeezed and trimmed.
function PS.Key(text)
  local s = tostring(text or ""):lower():gsub("›", ">"):gsub(PS.SEPARATORS, ">")
  s = s:gsub("%s*>%s*", ">"):gsub("%s+", " ")
  return (s:gsub("^[%s>]+", ""):gsub("[%s>]+$", ""))
end

-- A caption in English and as shown, each without the reload words at its end (the window moves them to a tag).
local function captions(text)
  local english = ns.English(text)
  if english:sub(-#" (reload)") ~= " (reload)" then return english, text end
  return english:sub(1, -#" (reload)" - 1), O.WithoutReload(text)
end

-- The words a page, header or row shows (a function's answer, or nothing), in English and as shown.
local function shown(text)
  if type(text) ~= "string" then return "", "" end
  return captions(text)
end

-- A setting's record: its name in English (what an export writes), the keys it is found by, its row and kind.
local function record(parts, row)
  local english, asShown = {}, {}
  for i, part in ipairs(parts) do english[i], asShown[i] = part[1], part[2] end
  return { name = table.concat(english, PS.SEP), english = english, shown = asShown, row = row, kind = row[1] }
end

-- Every short name a setting is found by: its caption alone, with its card, with its page, and with both.
local function shortNames(parts)
  local page, card, caption = parts[1], parts[2], parts[#parts]
  local out = { { caption }, { page, caption }, { page, card, caption } }
  if #parts == 3 then out[#out + 1] = { card, caption } end
  return out
end

-- The settings index -----------------------------------------------------------------------------------------

-- Adds a setting under every key it is found by (English and as shown); a key two settings share lists both.
local function file(index, setting)
  for _, words in ipairs({ setting.english, setting.shown }) do
    for _, parts in ipairs(shortNames(words)) do
      local k = PS.Key(table.concat(parts, ">"))
      index.byKey[k] = index.byKey[k] or {}
      if index.byKey[k][#index.byKey[k]] ~= setting then table.insert(index.byKey[k], setting) end
    end
  end
end

-- Adds one setting row of a page (one with a getter, a setter and a default) under its page and card.
local function addRow(index, page, card, row)
  local at = PS.SETTER_AT[row[1]]
  if not (at and type(row[at]) == "function" and row[at + 1] ~= nil) then return end
  local parts = { { shown(page.title) } }
  if card[1] ~= "" then parts[2] = card end
  parts[#parts + 1] = { shown(row[2]) }
  local setting = record(parts, row)
  index.list[#index.list + 1], index.byName[setting.name] = setting, setting
  file(index, setting)
end

-- A page's own rows, as its builder hands them back; a page whose builder fails here is left out.
local function pageRows(page)
  local ok, rows = pcall(page.rows)
  if ok and type(rows) == "table" then return rows end
  return {}
end

-- A card header's words in English and as shown; none when it only says the page's title again.
local function cardOf(page, row)
  local english, asShown = shown(row[2])
  if english == shown(page.title) then return { "", "" } end
  return { english, asShown }
end

-- Adds every setting row of a page, each under the card header above it.
local function addPage(index, page)
  local card = { "", "" }
  for _, row in ipairs(pageRows(page)) do
    if row[1] == "header" then card = cardOf(page, row) else addRow(index, page, card, row) end
  end
end

-- A module's switch as a check row: whether it is on in the profile in use, and turning it on or off.
local function switchRow(name)
  local title = O.ModuleTitle(name)
  return { "check", title, function() return ns.ModuleEnabled(name) end, function(on) ns.SetModuleEnabled(name, on) end, true }
end

-- Adds each module's switch (one the Modules page names) under Modules.
local function addModules(index)
  local page = { title = L["Modules"] }
  for _, name in ipairs(ns.ModuleNames()) do
    if O.MODULE_INFO[name] then addRow(index, page, { "", "" }, switchRow(name)) end
  end
end

-- Every setting the options window has now, in the nav's order: { list, byName, byKey }.
function PS.Index()
  local index = { list = {}, byName = {}, byKey = {} }
  for _, page in ipairs(O.NavOrder()) do
    if page.key ~= "modules" then addPage(index, page) end
  end
  addModules(index)
  return index
end

-- Values ------------------------------------------------------------------------------------------------------

-- The words that mean on and off.
PS.ON = { on = true, yes = true, ["true"] = true, ["1"] = true }
PS.OFF = { off = true, no = true, ["false"] = true, ["0"] = true }

-- A switch's value from its words, or nil and why not.
local function switchValue(text)
  local k = PS.Key(text)
  if PS.ON[k] or k == PS.Key(L["on"]) then return true end
  if PS.OFF[k] or k == PS.Key(L["off"]) then return false end
  return nil, L["takes on or off"]
end

-- A choice row's choices: its list, or what its function hands back now.
function PS.Choices(row)
  local choices = row[3]
  if type(choices) == "function" then choices = choices() end
  return type(choices) == "table" and choices or {}
end

-- The words a choice is written with: its name in English (or as shown when it has none), else its value.
function PS.ChoiceWords(choice)
  if type(choice[2]) == "string" then return (ns.English(choice[2])) end
  return tostring(choice[1])
end

-- Whether words name a choice: its English name, its name as shown, or its value.
local function namesChoice(k, choice)
  return k == PS.Key(PS.ChoiceWords(choice)) or k == PS.Key(choice[2]) or k == PS.Key(choice[1])
end

-- A choice row's value from its words, or nil and why not.
local function choiceValue(row, text)
  local k, names = PS.Key(text), {}
  for _, choice in ipairs(PS.Choices(row)) do
    if namesChoice(k, choice) then return choice[1] end
    names[#names + 1] = PS.ChoiceWords(choice)
  end
  return nil, ns.Format(L["takes one of: {choices}"], { choices = table.concat(names, "; ") })
end

-- Whether a slider shows its values as a percent.
local function isPercent(range)
  return type(range.format) == "function" and tostring(range.format(range.max)):sub(-1) == "%"
end

-- The number words stand for on a slider: "50%" on a percent slider is the value its format shows as 50%.
local function sliderNumber(range, text)
  local digits, mark = tostring(text):match("^%s*(%-?[%d%.]+)%s*(%%?)%s*$")
  local n = tonumber(digits)
  if not n or mark == "" then return n end
  if not isPercent(range) then return nil end
  for _, v in ipairs({ n / 100, n }) do
    if range.format(v) == digits .. "%" then return v end
  end
end

-- Whether n sits on a slider's steps.
local function onStep(range, n)
  if not range.step or range.step <= 0 then return true end
  local steps = (n - range.min) / range.step
  return math.abs(steps - math.floor(steps + 0.5)) < PS.EPSILON
end

-- A number written as an export writes it: a percent slider's shown value, else plainly.
function PS.NumberWords(range, n)
  if isPercent(range) then return range.format(n) end
  return string.format("%g", n)
end

-- A slider's range in words: "80 to 300, in steps of 5".
function PS.RangeWords(range)
  local values = { low = PS.NumberWords(range, range.min), high = PS.NumberWords(range, range.max) }
  if not range.step then return ns.Format(L["{low} to {high}"], values) end
  values.step = isPercent(range) and range.format(range.step) or string.format("%g", range.step)
  return ns.Format(L["{low} to {high}, in steps of {step}"], values)
end

-- Why a slider can't take n now (locked, out of its range, off its steps), or nil when it can.
local function sliderRefusal(range, n)
  local locked = type(range.locked) == "function" and range.locked()
  if locked then return ns.Format(L["is locked: {why}"], { why = locked }) end
  if n < range.min - PS.EPSILON or n > range.max + PS.EPSILON or not onStep(range, n) then
    return ns.Format(L["takes {range}"], { range = PS.RangeWords(range) })
  end
end

-- A slider row's value from its words, or nil and why not.
local function sliderValue(row, text)
  local range = row[3]
  local n = sliderNumber(range, text)
  if not n then return nil, ns.Format(L["takes a number, {range}"], { range = PS.RangeWords(range) }) end
  local why = sliderRefusal(range, n)
  if why then return nil, why end
  return n
end

-- A setting's value from its words, or nil and why not.
function PS.Value(setting, text)
  if setting.kind == "check" then return switchValue(text) end
  if setting.kind == "cycle" then return choiceValue(setting.row, text) end
  return sliderValue(setting.row, text)
end

-- Reading lines ----------------------------------------------------------------------------------------------

-- A line without what dresses it: a list mark or number before it, code marks around it, a note after " #".
function PS.Bare(line)
  local s = line:gsub("%s+#.*$", ""):gsub("^%s*[%-%*•]%s+", ""):gsub("^%s*%d+[%.%)]%s+", "")
  return (s:gsub("`", ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

-- Whether a line is a note: empty, or starting with #.
function PS.IsNote(line)
  return line:match("^%s*$") ~= nil or line:match("^%s*#") ~= nil
end

-- The one setting a name fits, or nil and why not (it fits none, or several).
function PS.Find(index, name)
  local found = index.byKey[PS.Key(name)]
  if not found then return nil, L["is not a setting"] end
  if #found > 1 then return nil, ns.Format(L["fits {count} settings: add its page and card"], { count = #found }) end
  return found[1]
end

-- Reads one line into the setting it names and its value, or nil and why not.
local function readLine(index, line)
  local name, words = PS.Bare(line):match("^(.-)%s*=%s*(.-)$")
  if not name or name == "" or words == "" then return nil, L["is not name = value"] end
  local setting, why = PS.Find(index, name)
  if not setting then return nil, why end
  local value, refusal = PS.Value(setting, words)
  if value == nil then return nil, refusal end
  return setting, value
end

-- What a refused line says: the line as written (its | doubled, so it prints no codes) and why.
local function refusalText(line, why)
  return ns.Literal(ns.Format(L["\"{line}\" {why}. Nothing was guessed."], { line = PS.Bare(line), why = why }))
end

-- Whether text reads as setting lines: one line that is not a note holds "name = value".
function PS.Looks(text)
  for line in tostring(text or ""):gmatch("[^\r\n]+") do
    if not PS.IsNote(line) and PS.Bare(line):match("^[^=]+=[^=]+$") then return true end
  end
  return false
end

-- Reads every line of text: { said = lines read, understood = { { setting, value } }, refused = { words } }. A later
-- line for the same setting wins.
function PS.Read(text, index)
  index = index or PS.Index()
  local out = { said = 0, understood = {}, refused = {} }
  for line in tostring(text or ""):gmatch("[^\r\n]+") do
    if not PS.IsNote(line) then
      out.said = out.said + 1
      local setting, value = readLine(index, line)
      if setting then table.insert(out.understood, { setting = setting, value = value }) else table.insert(out.refused, refusalText(line, value)) end
    end
  end
  return out
end

-- Reading and writing a setting ------------------------------------------------------------------------------------

-- A setting's value now, as its row reads it (nil when its getter fails, kept in /vg errors).
function PS.Get(setting)
  local ok, v = ns.Try("read a said setting", setting.row[PS.SETTER_AT[setting.kind] - 1])
  if ok then return v end
end

-- Puts a value in through the setting's own setter, as a click in the options window does.
function PS.Set(setting, value)
  ns.Try("write a said setting", setting.row[PS.SETTER_AT[setting.kind]], value)
end

-- A value in words: on or off, a choice's name, a slider's number as an export writes it.
function PS.Words(setting, v)
  if setting.kind == "check" then return v and L["on"] or L["off"] end
  if setting.kind == "slider" then return type(v) == "number" and PS.NumberWords(setting.row[3], v) or tostring(v) end
  for _, choice in ipairs(PS.Choices(setting.row)) do
    if choice[1] == v then return PS.ChoiceWords(choice) end
  end
  return tostring(v)
end

-- Puts in each line of a try that names a setting (Core/SafeTry.lua), its `field` value ("new" or "old"), through
-- its setter; a setting the options no longer have, or a value its getter could not read (nil), is passed over.
function PS.Apply(lines, field)
  local index
  for _, line in ipairs(lines) do
    index = line.setting and (index or PS.Index()) or index
    local setting = line.setting and index.byName[line.setting]
    if setting and line[field] ~= nil then PS.Set(setting, line[field]) end
  end
end

-- Whether any line of a try names a setting.
function PS.Has(lines)
  for _, line in ipairs(lines) do
    if line.setting then return true end
  end
  return false
end

-- Opening Safe try ---------------------------------------------------------------------------------------------

-- A line for Safe try's panel: the setting's name, its value now and the one asked for, ticked.
local function tryLine(setting, now, value)
  local words = ns.Format(L["{setting}: {old} → {new}"], { setting = setting.name, old = PS.Words(setting, now), new = PS.Words(setting, value) })
  return { setting = setting.name, now = now, new = value, on = true, text = ns.Literal(words) }
end

-- The understood lines that would change a setting, as Safe try's lines (a later line for a setting wins).
function PS.Changes(understood)
  local last, out = {}, {}
  for i, u in ipairs(understood) do last[u.setting] = i end
  for i, u in ipairs(understood) do
    local now = PS.Get(u.setting)
    if last[u.setting] == i and now ~= u.value then out[#out + 1] = tryLine(u.setting, now, u.value) end
  end
  return out
end

-- Import all for pasted lines: after a backup, every line goes in through its setter (after the fight, if one is on),
-- and the reload is offered, as a try offers it. Refused while a profile switch waits for the reload.
function PS.PutAll(lines)
  if ns.LoadingProfileName() ~= ns.ProfileName() then return ns.Chat(L["A profile switch waits for a reload: paste the lines again after it."]) end
  ns.OutOfCombat(function()
    ns.BackupProfile(ns.ProfileName())
    ns.SafeTry.Overwritten(ns.ProfileName())
    PS.Apply(lines, "new")
    local words = L["Put {count} settings into profile {profile}. Some show only after a reload."]
    ns.OfferReload(ns.Format(words, { count = #lines, profile = ns.Literal(ns.ProfileName()) }))
    ns.Witness("33.1300")
  end, "put in said settings")
end

-- Opens Safe try on pasted lines (the import box, Core/PasteAnything.lua): the lines that change a setting, ticked,
-- and the refused ones under them with why. Nothing changes until Try or Import all.
function PS.Open(text)
  local read = PS.Read(text)
  local lines = PS.Changes(read.understood)
  ns.HideText()
  local found = { kind = "plain", lines = lines, said = read.said, understood = #read.understood, refused = read.refused }
  ns.SafeTry.Show(found, L["lines you pasted"], function() PS.PutAll(lines) end)
  ns.Witness("33.1299")
end
