-- The Action bars page (/vg): the shared card (locking, range, the
-- default and special bars, keybind mode), the Each bar card (a picker over one
-- card per bar), and the Your keys tab (with key setup's buttons and the switch
-- for new spells on WoW Forever).
-- Core/Options.lua has the helpers and the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local moduleSettings, setting, reloadSetting, liveSetting, liveMethod, check, append = O.ModuleSettings, O.Setting, O.ReloadSetting, O.LiveSetting, O.LiveMethod, O.Check, O.Append
local reloadRow = O.ReloadRow

-- Action bar n's default for key (Modules/ActionBars.lua defaults.bars), nil without the module.
local function barDefault(n, key)
  local AB = ns.GetModule("ActionBars")
  return AB and AB.defaults.bars[n][key]
end

-- get/set/default for whether action bar n is shown (applies on reload; the reload notice names Action bars
-- until the bar is switched back).
local function barSetting(n)
  local get = O.Tag(function() local b = moduleSettings("ActionBars").bars[n] return b and b.enabled end, "ActionBars", "bars")
  -- Writes whether bar n is shown.
  local save = function(v) moduleSettings("ActionBars").bars[n].enabled = v end
  return get, O.ReloadSetter("ActionBars", "bars." .. n .. ".enabled", get, save), barDefault(n, "enabled")
end

-- Tells the action bars that bar n's `key` changed, if they are running.
local function barChanged(n, key)
  local AB = ns.GetModule("ActionBars")
  if AB and AB.enabled then AB.SettingChanged(n, key) end
end

-- get/set/default for one of action bar n's settings (button count, per row,
-- visibility); applies at once, or when combat ends.
local function barOption(n, key)
  return O.Tag(function() return moduleSettings("ActionBars").bars[n][key] end, "ActionBars", "bars"),
    function(v) moduleSettings("ActionBars").bars[n][key] = v; barChanged(n, key) end,
    barDefault(n, key)
end

-- get/set for action bar n's button size (the shared size until the bar has its own). No default: the bar's
-- unchanged state is "the shared size", which the player and setup's screen presets change, so a fixed one
-- would mark every bar changed and its reset would pin a size of the bar's own.
local function barSizeOption(n)
  local _, set = barOption(n, "size")
  return function() local s = moduleSettings("ActionBars") return s.bars[n].size or s.size end, set
end

-- get/set for restyling the client's special bars (pet, stance, possess, extra) at once (applies on reload).
local function skinSpecial()
  local get, set, initial = reloadSetting("SpecialBars", "skinPet")
  return get, function(v)
    local s = moduleSettings("SpecialBars")
    s.skinStance, s.skinPossess, s.skinExtra = v, v, v
    set(v)
  end, initial
end

-- Keybind mode (Modules/ActionBarKeybinds.lua): the options window steps aside for it, once it has started (it
-- refuses in a fight or with no Vanguard bars, and then the window stays).
local function keybindMode()
  local AB = ns.GetModule("ActionBars")
  AB.KeybindMode(true)
  if AB.binding then O.Hide() end
end

-- get/set for the bar backing, which shows or hides at once (out of combat).
local function backingSetting()
  return liveSetting("ActionBars", "backing", function() ns.OutOfCombat(ns.GetModule("ActionBars").UpdateBackings) end)
end

-- A px slider over the action bars' limits (Modules/ActionBars.lua AB.LIMITS), read when the rows are built.
local function pxSlider(limits, step)
  return { min = limits[1], max = limits[2], step = step, format = function(v) return ns.Format(L["{size} px"], { size = v }) end }
end

-- The buttons: locking, the range tint, macro names and key text, each applied at once.
local function buttonRows()
  return {
    { "subhead", L["Buttons"] },
    check(L["Lock buttons"], setting("ActionBars", "lockButtons")),
    check(L["Red when out of range"], liveMethod("ActionBars", "rangeTint", "RepaintIcons")),
    check(L["Macro names"], liveMethod("ActionBars", "macroNames", "RepaintLabels")),
    check(L["Key text"], liveMethod("ActionBars", "hotkeys", "RepaintLabels")),
  }
end

-- The bars' look: the backing and the spacing (out of combat), applied at once.
local function barLookRows()
  return {
    { "subhead", L["Look"] },
    { "cycle", L["Bar backing"], { { "auto", L["Follow the theme"] }, { "on", L["Always"] }, { "off", L["Never"] } }, backingSetting() },
    { "slider", L["Button spacing"], pxSlider(ns.GetModule("ActionBars").LIMITS.spacing, 1), liveMethod("ActionBars", "spacing", "SpacingChanged") },
  }
end

-- The game's own bars and buttons: hidden, restyled, movable; the vehicle exit button.
local function gameBarRows()
  return {
    { "subhead", L["The game's bars"] },
    reloadRow(check(L["Hide the default bars"], reloadSetting("ActionBars", "hideBlizzard"))),
    check(L["Restyle pet, stance and extra buttons (reload)"], skinSpecial()),
    check(L["Movable pet and stance bars (reload)"], reloadSetting("SpecialBars", "place")),
    check(L["Vehicle exit button (reload)"], reloadSetting("SpecialBars", "vehicleExit")),
  }
end

-- Action bars, shared, each part under its label: the buttons, the bars' look, the game's bars and the client's
-- special buttons, keybind mode.
local function actionBarRows()
  local rows = append(append(append({ { "header", L["Action bars"] } }, buttonRows()), barLookRows()), gameBarRows())
  local note = { "text", L["Empty slots stay hidden until you drag a spell or item onto the bars."] }
  return append(rows, { { "subhead", L["Keys"] }, note, { "button", L["Keybind mode"], keybindMode } })
end

-- Put everything back asks first: every key key setup changed, and the spells it moved, go back.
local function putBackAll()
  ns.Ask(L["Put back every key that key setup changed, and the spells it moved?"], L["Put back"], function()
    ns.KeybindsApply.PutBackAll()
    O.Refresh()
  end)
end

-- Key setup's buttons (Modules/KeybindsWizard.lua, Modules/KeybindsApply.lua): set up recommended keys, and put
-- back every key it changed.
local function keySetupRows()
  return {
    { "text", L["Key setup suggests keys for your class and changes nothing until you press Apply. Right-click a key it changed to put that key back."] },
    { "button", L["Set up keys"], function() ns.KeybindsWizard.Open() end },
    { "button", L["Put everything back"], putBackAll },
  }
end

-- "Place new spells as I learn them" (Modules/KeybindsLearn.lua), once key setup's wizard is in.
local function newSpellsRows()
  if not ns.KeybindsWizard then return {} end
  local KN = ns.KeybindsLearn
  return {
    check(L["Place new spells as I learn them"], KN.IsOn, KN.SetOn, false),
    { "text", L["Once your keys are set up, each spell you learn goes on its key. A button or key you change yourself stays as you set it."] },
  }
end

-- Your keys (Modules/KeysViewCard.lua): what every key does now, key setup's buttons and the switch for new
-- spells. WoW Forever only: key setup's layouts are vanilla's classes and spells, so Retail has no card.
local function yourKeysRows()
  if not ns.IsForever() then return {} end
  local rows = {
    { "header", L["Your keys"] },
    { "text", L["What every key does now. Hold Shift, Ctrl or Alt to see those keys, and hover a key for what it does."] },
    { "keystabs" }, { "keyboard" }, { "keylist" },
  }
  return append(append(rows, keySetupRows()), newSpellsRows())
end

-- Buttons on a bar, and per row: 1 to the most a bar has.
local function barButtons()
  return { min = 1, max = ns.GetModule("ActionBars").MAX_BUTTONS, step = 1 }
end

-- Bar n's card title ("Bar 4, right edge" for the bars on the right edge).
local function barTitle(n)
  local AB = ns.GetModule("ActionBars")
  local title = (AB and AB.RightEdge(n)) and L["Bar {n}, right edge"] or L["Bar {n}"]
  return ns.Format(title, { n = n })
end

-- When bar n is seen (Core/Visibility.lua): Always, On mouseover (only while the
-- mouse is over it), In combat, Hidden, or while a condition checked below holds.
-- Bars shown on mouseover or on conditions also show while you drag a spell or
-- item. "Hidden" doesn't draw the bar, but its keys still cast (a keybind-only bar).
local function barVisibilityRows(n)
  local mode, when = ns.Visibility.Rows({
    caption = L["Visibility"],
    tbl = function() return moduleSettings("ActionBars").bars[n] end,
    modeKey = "visibility",
    whenKey = "showWhen",
    after = function() barChanged(n, "visibility") end,
    initial = barDefault(n, "visibility"),
  })
  O.Tag(mode[4], "ActionBars", "bars")
  return mode, when
end

-- One bar's on/off switch. It keeps its English caption (setup finds the row by it), which a translation can't give back.
local function showBarRow(n)
  local row = reloadRow(check(ns.Format(L["Show bar {n}"], { n = n }), barSetting(n)))
  row.english = ns.Format("Show bar {n}", { n = n })
  return row
end

-- One action bar's card: on/off, then under it (greyed while the bar is off) visibility, button count, per row and size.
local function oneBarRows(n)
  local visibility, showWhen = barVisibilityRows(n)
  return {
    { "header", barTitle(n), pick = { set = "bars", index = n } }, showBarRow(n),
    O.Under(visibility), O.Under({ "text", L["Hidden bars keep their keys: a bound key still casts."] }), O.Under(showWhen),
    O.Under({ "slider", L["Buttons"], barButtons(), barOption(n, "buttons") }),
    O.Under({ "slider", L["Buttons per row"], barButtons(), barOption(n, "perRow") }),
    O.Under({ "slider", L["Button size"], pxSlider(ns.GetModule("ActionBars").LIMITS.size, 2), barSizeOption(n) }),
  }
end

-- The Each bar card's picker: which bar's card shows under it, by number.
local function barPicker()
  local names = {}
  for n = 1, 8 do names[n] = tostring(n) end
  return { { "header", L["Each bar"] }, O.PickerRow("bars", L["Bar"], names) }
end

-- Smart buttons (Modules/SmartButtons.lua): the row's switch, and where their keys are.
local function smartRows()
  return {
    { "header", L["Smart buttons"] },
    check(L["Show the smart buttons"], O.LiveMethod("SmartButtons", "show", "ShowRow")),
    { "text", L["They fill themselves from your bags and spells, out of a fight. Keys: the game's Key Bindings, under Vanguard."], "note" },
    { "text", L["A hidden row's keys still work."], "note" },
  }
end

-- The action bar page: the shared card, the Each bar picker over one card per bar (one shows at a time), then Your
-- keys.
local function actionBarPageRows()
  local rows = append(actionBarRows(), barPicker())
  for n = 1, 8 do append(rows, oneBarRows(n)) end
  return append(append(rows, smartRows()), yourKeysRows())
end

O.AddPage({ key = "actionbars", title = L["Action bars"], icon = "NavActionBars", order = 52, rows = actionBarPageRows })
