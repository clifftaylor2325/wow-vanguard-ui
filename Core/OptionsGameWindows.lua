-- The Game windows page (/vg): the game's windows in the Vanguard look,
-- auto-accept and tooltips. Core/Options.lua has the helpers and the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local setting, reloadSetting, check, append = O.Setting, O.ReloadSetting, O.Check, O.Append

-- The game's own windows in the Vanguard look, by group: setting key -> its switch's label, and the card's group label
-- where a set of them starts.
local WINDOW_GROUPS = {
  { "windows", L["Character and other windows (reload)"], label = L["Windows"] },
  { "social", L["Mail, guild and social windows (reload)"] },
  { "town", L["Town windows and item dialogs (reload)"] },
  { "map", L["World map and calendar windows (reload)"] },
  { "pvp", L["Battleground windows (reload)"] },
  { "popups", L["Popups (reload)"], label = L["Dialogs and menus"] },
  { "system", L["Options and help windows (reload)"] },
  { "menus", L["Menus, dropdowns and tooltips (reload)"] },
  { "tabs", L["Tabs and the character pane (reload)"] },
  { "timers", L["Breath and fatigue bars (reload)"], label = L["Bars and gear"] },
  { "durability", L["Durability on the character pane's gear (reload)"] },
}

-- The rows functions added to the Game windows card with ns.RetailRows, in the order they came.
local addedWindowRows = {}

-- Adds rows to the Game windows card, under the game window switches: a Retail* file (loaded on Retail only)
-- puts the switches of the windows it dresses there without this file changing. rowsFn() runs each time the
-- page is built. RetailWindows, RetailVault and RetailLanding add theirs on Retail; Forever adds none.
---@param rowsFn fun(): table[]
function ns.RetailRows(rowsFn)
  addedWindowRows[#addedWindowRows + 1] = rowsFn
end

-- Puts dragged game windows back where the game puts them, open ones too, and the options window in the middle at
-- once; in a fight the game's windows wait until it ends (their layout isn't allowed in one), and chat says so.
local function resetWindowPlaces()
  local forgot = ns.GetModule("Windows").ResetMoves()
  O.PlaceWindow()
  if forgot > 0 and ns.InCombat() then ns.Chat(L["Moved windows go back after the fight."]) end
end

-- The game window switches, each set under its label.
local function windowSwitchRows()
  local rows = {}
  for _, g in ipairs(WINDOW_GROUPS) do
    if g.label then rows[#rows + 1] = { "subhead", g.label } end
    rows[#rows + 1] = check(g[2], reloadSetting("Windows", g[1]))
  end
  return rows
end

-- The rows added with ns.RetailRows, under their own label (none on Forever).
local function addedRows()
  local rows = {}
  for _, rowsFn in ipairs(addedWindowRows) do append(rows, rowsFn()) end
  if #rows > 0 then table.insert(rows, 1, { "subhead", L["More windows"] }) end
  return rows
end

-- A Window size value as the slider shows it ("120%").
local function sizePercent(v)
  return string.format("%d%%", v)
end

-- The Window size slider's range, in per cent: the Windows module's (Modules/WindowsSize.lua, loaded after this file).
local function windowSizes()
  local size = ns.GetModule("Windows").SIZE
  return { min = size.min, max = size.max, step = size.step, format = sizePercent }
end

-- The game's own windows in the Vanguard look (after a reload): one switch per group, the rows added with
-- ns.RetailRows, then dragging them by their title bar, a button that puts them back where the game places them, and
-- the big windows' size (applied at once, out of combat).
local function windowRows()
  local rows = append(append({ { "header", L["Game windows"] } }, windowSwitchRows()), addedRows())
  return append(rows, { { "subhead", L["Moving"] }, check(L["Drag game windows by their title bar (reload)"], reloadSetting("Windows", "movable")),
    { "button", L["Reset window positions"], resetWindowPlaces },
    { "slider", L["Window size"], windowSizes(), O.LiveMethod("Windows", "size", "SizeChanged") },
    { "text", L["The character, spellbook, talent, social, group finder, collections and achievement windows, together. A change in a fight applies after it."],
      "note" } })
end

-- Auto-accept: summons, resurrections and faster auto-loot.
local function promptRows()
  return {
    { "header", L["Auto-accept"] },
    check(L["Accept summons"], setting("AutoAccept", "summons")),
    check(L["Accept resurrections"], setting("AutoAccept", "resurrect")),
    check(L["Faster auto-loot"], setting("AutoAccept", "loot")),
  }
end

-- Quiet the game, its first part: declined duels and invites.
local function quietInviteRows()
  return {
    { "header", L["Quiet the game"] },
    { "subhead", L["Decline"] },
    check(L["Decline duels"], setting("Quiet", "duels")),
    check(L["Decline guild invites"], setting("Quiet", "guildInvites")),
    check(L["Decline group invites from strangers"], setting("Quiet", "strangerGroups")),
    check(L["Decline Battle.net friend requests"], setting("Quiet", "friendRequests")),
  }
end

-- Quiet the game, its second part: the error line (all of it, or what the action bar already shows), the zone
-- names; then release in battlegrounds and a further camera.
local function quietScreenRows()
  return {
    { "subhead", L["Hide"] },
    check(L["Hide the red error line"], setting("Quiet", "errors")),
    check(L["Hide errors the action bar already shows (reload)"], reloadSetting("Quiet", "barErrors")),
    check(L["Hide the zone names that fade in"], setting("Quiet", "zoneText")),
    { "subhead", L["Battlegrounds and camera"] },
    check(L["Release at once in battlegrounds"], setting("Quiet", "pvpRelease")),
    -- The setter must stay the row's last element: liveSetting returns a getter and a setter.
    { "cycle", L["Furthest camera zoom (the game's setting)"], ns.GetModule("Quiet").CAMERA,
      O.LiveMethod("Quiet", "camera", "ApplyCamera") },
  }
end

-- Quiet the game: declined invites, release in battlegrounds, hidden HUD text, a further camera.
local function quietRows()
  return append(quietInviteRows(), quietScreenRows())
end

-- Vendor memory: where items are sold, in their tooltips.
local function vendorRows()
  return {
    { "subhead", L["Merchants"] },
    check(L["Where an item is sold"], setting("VendorMemory", "tooltip")),
    check(L["Remember what merchants sell"], setting("VendorMemory", "remember")),
    check(L["What you use an NPC for"], setting("Places", "tooltip")),
  }
end

-- Where a tooltip the game gives its default spot can sit.
local TOOLTIP_SPOTS = { { "corner", L["Corner (movable)"] }, { "cursor", L["At the cursor"] }, { "default", L["Client default"] } }

-- Tooltips: where each kind sits, and whether unit tooltips hide in a fight. Tooltip position is every tooltip that
-- isn't a unit's.
local function tooltipSpotRows()
  return {
    { "header", L["Tooltips"] },
    { "subhead", L["Where they sit"] },
    { "cycle", L["Tooltip position"], TOOLTIP_SPOTS, setting("Tooltips", "anchor") },
    { "cycle", L["Unit tooltips in the world"], TOOLTIP_SPOTS, setting("Tooltips", "unitAnchor") },
    { "cycle", L["Unit tooltips on frames"], TOOLTIP_SPOTS, setting("Tooltips", "frameAnchor") },
    check(L["Hide unit tooltips in combat"], setting("Tooltips", "hideInCombat")),
  }
end

-- Tooltips on units: the border, who a unit targets, and what a player's tooltip adds.
local function tooltipUnitRows()
  return {
    { "subhead", L["Units"] },
    check(L["Border in the unit's class color"], setting("Tooltips", "classBorder")),
    check(L["Show who the unit is targeting"], setting("Tooltips", "targetLine")),
    check(L["Guild and rank"], setting("Tooltips", "guild")),
    check(L["Realm, for players of another realm"], setting("Tooltips", "realm")),
    check(L["Group role"], setting("Tooltips", "role")),
  }
end

-- Tooltips on items: the sell price, how many you have (and your other characters), IDs (spell and aura IDs go
-- with the same switch), and your own item level on your tooltip; then where an item is sold.
local function tooltipItemRows()
  return append({
    { "subhead", L["Items"] },
    check(L["Item sell price"], setting("Tooltips", "sellPrice")),
    check(L["How many of an item you have"], setting("Tooltips", "itemCount")),
    check(L["Your own item level"], setting("Tooltips", "itemLevel")),
    check(L["Counts on your other characters"], setting("Inventory", "alts")),
    check(L["IDs on item, spell and aura tooltips"], setting("Tooltips", "ids")),
  }, vendorRows())
end

-- Tooltips: where they sit and what they add.
local function tooltipRows()
  return append(append(tooltipSpotRows(), tooltipUnitRows()), tooltipItemRows())
end

-- The text of line i of the Your characters overview, read again each time the page refreshes ("" for a character
-- forgotten since the page was built).
local function altLineAt(i)
  return function() return ns.GetModule("Inventory").AltLines()[i] or "" end
end

-- Your characters: level, money, rested XP and time played of each one remembered here (Modules/Inventory.lua). One
-- live line per character known when the page is built, then the total.
local function altRows()
  local rows = { { "header", L["Your characters"] } }
  for i = 1, #ns.GetModule("Inventory").AltLines() do rows[#rows + 1] = { "text", altLineAt(i) } end
  rows[#rows + 1] = { "text", L["Read at login, as your bags change and at logout; the bank while it's open. /vg alts <name> lists one character's items."], "note" }
  return rows
end

-- The Game windows page: the game's windows, prompts and tooltips, then your characters.
local function windowsPageRows()
  return append(append(append(append(windowRows(), promptRows()), quietRows()), tooltipRows()), altRows())
end

O.AddPage({ key = "windows", title = L["Game windows"], icon = "NavWindows", order = 83, rows = windowsPageRows })
