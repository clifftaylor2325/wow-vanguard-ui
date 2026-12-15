-- Which cards of an options page share a tab (style guide suggestions G1, Cliff's pick 2026-12-06: a page is one
-- scrolling column of labelled cards, and a tab is kept only for a real mode or a tool with its own screen). A page
-- not listed here has no tabs: its cards are one scroll. Core/OptionsWindow.lua builds a sheet per tab from this.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options

-- Per page key: its tabs in order, each its name and the English titles of the cards it opens with. A card not named
-- joins the tab of the card before it (the first tab when it leads the page), or, on a page marked each, gets a tab
-- of its own named by its title.
O.TAB_GROUPS = {
  general = {
    { L["Look"], { "Look", "Motion and sound", "Notices" } },
    { L["HUD"], { "HUD", "Bars", "Calm HUD", "HUD layout" } },
    { L["Layout"], { "Layout", "What you play" } },
    { L["Common problems"], { "Common problems" } },
    { L["Remembered"], { "What Vanguard remembers" } },
  },
  unitframes = {
    { L["Frames"], { "Unit frames" } },
    { L["Casts and timers"], { "Cast bars", "Keystone", "Readouts", "Combat timers" } },
    { L["Auras"], { "Target and focus auras", "Your buffs and debuffs" } },
  },
  -- Each class its own tab (a mode: one class at a time); the class cards' titles are the game's own names.
  healing = { { L["On the raid frames"], { "On the raid frames", "Buffs to watch" } }, each = true },
  clickcast = { { L["Click casting"], { "Click casting" } }, { L["Try it"], { "Try it" } } },
  actionbars = { { L["Action bars"], { "Action bars" } }, { L["Your keys"], { "Your keys" } } },
  map = {
    { L["Minimap and waypoints"], { "Minimap and waypoints", "Waypoints", "Recent waypoints" } },
    { L["Strip under the minimap"], { "Strip under the minimap", "Data from other addons" } },
  },
  chat = {
    { L["Chat"], { "Chat", "Chat tabs", "Chat windows", "Chat history" } },
    { L["Chat extras"], { "Chat extras", "Group board" } },
    { L["Chat watch"], { "Chat watch", "Chat filter" } },
  },
  windows = { { L["Game windows"], { "Game windows" } }, { L["Tooltips"], { "Tooltips" } } },
  feedback = { { L["Feedback"], { "Feedback" } }, { L["Test mode"], { "Test mode" } } },
  town = { { L["Trade"], { "Auction house" } }, { L["Gear"], { "Spell ranks", "Instance prep", "Gear upgrades" } } },
}

-- The tab (its index in groups) that names a card by its English title, or nil.
local function namedTab(groups, english)
  for i, group in ipairs(groups) do
    for _, title in ipairs(group[2]) do
      if title == english then return i end
    end
  end
end

-- An empty sheet spec per tab of the groups (its name and no cards yet).
local function emptySheets(groups)
  local sheets = {}
  for i, group in ipairs(groups) do sheets[i] = { name = group[1], specs = {} } end
  return sheets
end

-- The sheet a card goes on: its named tab, else a tab of its own (groups.each, for a titled card), else the sheet of
-- the card before it (at).
local function sheetFor(groups, sheets, spec, at)
  local named = namedTab(groups, spec.english)
  if named then return named end
  if not (groups.each and spec.title) then return at end
  sheets[#sheets + 1] = { name = spec.title, specs = {} }
  return #sheets
end

-- The sheets that hold a card (a tab left with none is dropped).
local function withCards(sheets)
  local out = {}
  for _, sheet in ipairs(sheets) do
    if #sheet.specs > 0 then out[#out + 1] = sheet end
  end
  return out
end

-- A page's cards (the window's card specs, in order) split into sheets: one per tab of O.TAB_GROUPS, each { name,
-- specs }, or, on a page with no tabs, one unnamed sheet holding every card.
function O.Sheets(key, specs)
  local groups = O.TAB_GROUPS[key]
  if not groups then return { { specs = { unpack(specs) } } } end
  local sheets, at = emptySheets(groups), 1
  for _, spec in ipairs(specs) do
    at = sheetFor(groups, sheets, spec, at)
    table.insert(sheets[at].specs, spec)
  end
  return withCards(sheets)
end

-- Picks: a set of cards shown one at a time in one place (Action bars' Bar 1 to 8), a picker row choosing which. A
-- header row's pick = { set = name, index = its place }; the pick lasts while the game runs.
O.PICKED = {}

-- Whether a card of a pick (nil for a card of none) shows: it is the one picked in its set, the first until a pick.
function O.Picked(pick)
  return pick == nil or (O.PICKED[pick.set] or 1) == pick.index
end

-- The picker row for a set: a choice of its cards by `names` (a name per card, in order), showing the one picked.
function O.PickerRow(set, caption, names)
  local choices = {}
  for i, name in ipairs(names) do choices[i] = { i, name } end
  -- The card picked now.
  local get = function() return O.PICKED[set] or 1 end
  return { "cycle", caption, choices, get, function(index) O.Pick({ set = set, index = index }) end }
end
