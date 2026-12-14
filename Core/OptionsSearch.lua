-- The options window's settings search: what you type in the header's box lists the settings that match under it
-- (a caption, the page it is on), and a click or Enter opens the page and marks the row. "changed" lists every
-- setting that differs from its default. Pages and rows come from Core/OptionsWindow.lua (O.RowsOf).

local ADDON, ns = ...

local L = ns.L

local T, W, O = ns.Theme, ns.Widgets, ns.Options

-- Words a player may type for a setting that its caption doesn't say, by the English caption in lower case; a
-- translation gives the words a player of that language types, and the search reads both.
O.KEYWORDS = {
  ["safer colours"] = L["colour blind colorblind color blind colour vision deuteranopia protanopia tritanopia accessibility"]
    .. "\n" .. L["colourblindness colorblindness colour-blindness color-blindness"],
  ["text size"] = L["font size bigger smaller larger readable zoom"],
  ["font"] = L["typeface lettering text"],
  ["reduce motion (no fades or flashes)"] = L["animation animations fades flashes accessibility"],
  ["interface sounds"] = L["audio mute noise volume"],
  ["pixel-perfect scale"] = L["ui scale resolution crisp blurry"],
  ["theme variant"] = L["dark light colours colors surfaces skin"],
  ["corners"] = L["round rounded square panels"],
  ["move frames"] = L["move unlock drag position layout edit mode"],
  ["its scale"] = L["scale size bigger smaller"],
  ["export profile"] = L["backup save share copy"],
  ["import"] = L["profile backup restore paste"],
  ["minimap shape"] = L["map round square"],
}

-- The most settings the list shows, and how wide it is and what each line holds (units).
local MAX_HITS, LIST_WIDTH, PAGE_WIDTH = 8, 440, 110

-- The settings a search found: { page = key, title = the page's title, caption = the row's, row = the row }.
O.hits = nil

-- A text and, when it is a translation, its English (ns.English) after it: a search finds a setting by either.
function O.BothTongues(text)
  local english = ns.English(text)
  return english == text and text or (text .. " " .. english)
end

-- Each line of a text with its English after it: a text joined from several translations is no translation itself.
local function tongues(text)
  return (text:gsub("[^\n]+", O.BothTongues))
end

-- A choice row's choice names ("Square", "Jade"), each with its English, as one string.
local function choiceNames(row)
  if row[1] ~= "cycle" or type(row[3]) ~= "table" then return "" end
  local names = {}
  for _, choice in ipairs(row[3]) do names[#names + 1] = O.BothTongues(tostring(choice[2])) end
  return table.concat(names, " ")
end

-- The search words a row's English caption (row.english, from the window) has in O.KEYWORDS, with their English.
local function keywordsOf(row)
  local english = row.english or ns.English(tostring(row[2]))
  local words = O.KEYWORDS[english:lower()]
  return words and tongues(words) or ""
end

-- The words of a row that a search reads, each as shown and in English: its caption, tip, keywords, choice names,
-- the note under it and "reload" when it applies on reload, in lower case.
local function haystack(row, note)
  local reload = row.reload and O.BothTongues(L["reload"]) or ""
  local words = { tostring(row[2]), row.english or "", tongues(row.tip or ""), keywordsOf(row), choiceNames(row), tongues(note or ""), reload }
  return ns.Lower(table.concat(words, " "))
end

-- Whether every word of the (lower-case) text is in the row's words (with the note under it).
local function matches(row, words, note)
  local text = haystack(row, note)
  for _, word in ipairs(words) do
    if not text:find(word, 1, true) then return false end
  end
  return true
end

-- The words of a search text.
local function wordsOf(text)
  local words = {}
  for word in text:gmatch("%S+") do words[#words + 1] = word end
  return words
end

-- The kinds of row the list can show: a switch, choice or slider, a module's switch, and a button (a hit on a
-- button only opens its page and marks it; some buttons reset or delete). The page's own Reset this page is left out:
-- every page has one, and they would crowd the list.
local SETTING_KINDS = { check = true, cycle = true, slider = true, module = true, button = true }

-- Whether a row is one the list can show: a setting with a caption.
local function isSetting(row)
  return SETTING_KINDS[row[1]] == true and type(row[2]) == "string" and not row.isReset
end

-- Whether a row is a note ({ "text", words, "note" }).
local function isNote(row)
  return row ~= nil and row[1] == "text" and row[3] == "note"
end

-- The words of row i's notes: an intro note (row.intro) directly above it, which leads into the rows under it, and a
-- note under it that is not an intro (an intro note under a row belongs to the rows after it), one per line when it
-- has both; nil with neither.
local function noteUnder(rows, i)
  local above, below = rows[i - 1], rows[i + 1]
  local intro = isNote(above) and above.intro and above[2] or nil
  local own = isNote(below) and not below.intro and below[2] or nil
  if intro and own then return intro .. "\n" .. own end
  return intro or own
end

-- Every setting that passes `wanted(row, note)`, page by page in the nav's order, up to MAX_HITS; then how many
-- more passed.
local function collect(wanted)
  local out, more = {}, 0
  for _, page in ipairs(O.NavOrder()) do
    local rows = O.RowsOf(page)
    for i, row in ipairs(rows) do
      local hit = isSetting(row) and wanted(row, noteUnder(rows, i))
      if hit and #out == MAX_HITS then more = more + 1 end
      if hit and #out < MAX_HITS then out[#out + 1] = { page = page.key, title = page.title, caption = row[2], row = row, index = i } end
    end
  end
  return out, more
end

-- The options row on the page with that key whose English caption is `caption` (as the window shows it, after a
-- rename), and its place among the page's rows; nil when this client has no such page or row.
---@param key string a page key ("general", "town")
---@param caption string the row's English caption
---@return table|nil row
---@return number|nil index
function O.FindRow(key, caption)
  for _, page in ipairs(O.PAGES) do
    if page.key == key then
      for i, row in ipairs(O.RowsOf(page)) do
        if (row.english or ns.English(row[2])) == caption then return row, i end
      end
    end
  end
end

-- Whether the search lists row i of a page's rows for this (lower-case) text (the nav keeps its page lit).
function O.RowMatches(rows, i, text)
  return isSetting(rows[i]) and matches(rows[i], wordsOf(text), noteUnder(rows, i))
end

-- Whether a (lower-case) search text is the word "changed", in English or translated, with spaces round it ignored.
function O.WantsChanged(text)
  local word = text:match("^%s*(.-)%s*$")
  return word == "changed" or word == ns.Lower(L["changed"])
end

-- The settings that match a (lower-case) search text, and how many more the list has no room for; "changed" is
-- the ones off their default.
function O.FindSettings(text)
  if O.WantsChanged(text) then return collect(function(row) return O.RowChanged(row) end) end
  local words = wordsOf(text)
  return collect(function(row, note) return matches(row, words, note) end)
end

-- Whether a row sets one of a module's own settings (its getter is tagged with the module, Core/Options.lua O.Tag).
local function setsModule(row, name)
  local get = O.GetterOf(row)
  return get ~= nil and O.SettingOf(get) == name
end

-- A module's first setting, page by page in the nav's order, as a search hit (O.OpenHit opens it), or nil when no
-- page has one (What's this?, Modules/WhatsThis.lua, opens the module's switch instead).
---@param name string
---@return table|nil
function O.ModuleHit(name)
  return (collect(function(row) return setsModule(row, name) end))[1]
end

-- The row that sets one setting of a module (its getter tagged with that module and key), as a search hit, or nil when
-- no page has it (Noticed's Show me, Modules/Noticed.lua).
---@param name string
---@param key string
---@return table|nil
function O.SettingHit(name, key)
  return (collect(function(row)
    local get = O.GetterOf(row)
    local module, setting = O.SettingOf(get)
    return get ~= nil and module == name and setting == key
  end))[1]
end

-- Hit lines ------------------------------------------------------------------------------------

-- A line's caption (left): in a slot of its own, on one line, shrunk to fit it (a long translation would be cut).
local function captionText(line)
  local slot = CreateFrame("Frame", nil, line)
  slot:SetSize(LIST_WIDTH - PAGE_WIDTH - 4 * T.SPACE.pad, T.ROW.height)
  slot:SetPoint("LEFT", T.SPACE.pad, 0)
  line.caption = T.FitText(T.Text(line:CreateFontString(nil, "OVERLAY"), "label", "text"), slot, 0)
  line.caption:SetJustifyH("LEFT")
end

-- A line's page title (muted, right): in a slot of its own, on one line, shrunk to fit it (T.FitText anchors the
-- string across the box it is given, so that box must not be the line).
local function pageText(line)
  local slot = CreateFrame("Frame", nil, line)
  slot:SetSize(PAGE_WIDTH, T.ROW.height)
  slot:SetPoint("RIGHT", -T.SPACE.pad, 0)
  line.page = T.FitText(T.Text(line:CreateFontString(nil, "OVERLAY"), "small", "muted"), slot, 0)
  line.page:SetJustifyH("RIGHT")
end

-- A line's caption and its page's title.
local function lineTexts(line)
  captionText(line)
  pageText(line)
end

-- Clicking a line opens its setting.
local function openLine(line)
  O.HideHits()
  O.OpenHit(line.hit)
end

-- Line i of the list: a list row, the caption and the page's title on it.
local function hitLine(list, i)
  local line = W.Row(list, T.ROW.height, { width = LIST_WIDTH - 2 * T.SPACE.tight })
  line:SetPoint("TOPLEFT", T.SPACE.tight, -(T.SPACE.tight + (i - 1) * T.ROW.height))
  line:SetScript("OnClick", ns.Guard("click search result", openLine))
  lineTexts(line)
  return line
end

-- The raised panel the list sits in, over the page, under the search box's right end.
local function listPanel(window)
  local list = T.Panel(CreateFrame("Frame", nil, window), { raised = true, shadow = true })
  list:SetFrameLevel(window:GetFrameLevel() + 50)
  list:SetWidth(LIST_WIDTH)
  list:SetPoint("TOPRIGHT", window.search, "BOTTOMRIGHT", 0, -T.SPACE.tight)
  list.none = T.Text(list:CreateFontString(nil, "OVERLAY"), "label", "muted")
  list.none:SetPoint("TOPLEFT", T.SPACE.pad, -T.SPACE.col)
  list.none:SetText(L["No setting matches."])
  list.more = T.Text(list:CreateFontString(nil, "OVERLAY"), "small", "muted")
  list.more:SetPoint("BOTTOMLEFT", T.SPACE.pad, T.SPACE.tight + T.SPACE.gap)
  return list
end

-- The list under the search box, built on first use: MAX_HITS lines in a panel.
local function listFrame()
  local window = O.Frame()
  if window.results then return window.results end
  local list = listPanel(window)
  list.lines = {}
  for i = 1, MAX_HITS do list.lines[i] = hitLine(list, i) end
  window.results = list
  return list
end

-- Fills the list with the hits (a line each; the rest hidden) and sizes it; no hits says so, and a last line says
-- how many more there are.
local function fillList(list, hits, more)
  for i, line in ipairs(list.lines) do
    line.hit = hits[i]
    line:SetShown(hits[i] ~= nil)
    if hits[i] then line.caption:SetText(hits[i].caption) line.page:SetText(hits[i].title) end
  end
  list.none:SetShown(#hits == 0)
  list.more:SetText(more > 0 and ns.Format(L["{count} more: type more words"], { count = more }) or "")
  list:SetHeight(2 * T.SPACE.tight + (math.max(#hits, 1) + (more > 0 and 1 or 0)) * T.ROW.height)
end

-- Hides the list.
function O.HideHits()
  local window = O.Frame()
  if window and window.results then window.results:Hide() end
end

-- Lists the settings that match the (lower-case) search text under the box, then what Vanguard remembers that matches
-- (Core/OptionsMemory.lua); nothing for an empty box.
function O.ShowHits(text)
  O.hits = nil
  if text == "" then return O.HideHits() end
  if not O.Frame() then return end
  local more
  O.hits, more = O.FindSettings(text)
  O.AddMemoryHits(O.hits, text, MAX_HITS)
  if #O.hits == 0 and O.matches and O.matches[1] then return O.HideHits() end
  local list = listFrame()
  fillList(list, O.hits, more)
  list:Show()
end
