-- The Combat tools page (/vg): the watch list, the game's damage meter and alerts, boss timer spots, fight history, the
-- Vanguard meter and the roll tracker. Core/Options.lua has the helpers and
-- the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local setting, reloadSetting, liveSetting, liveMethod, check, append = O.Setting, O.ReloadSetting, O.LiveSetting, O.LiveMethod, O.Check, O.Append

-- Puts the low-health vignette (Modules/GameAlerts.lua) right after a change of its switch.
local function applyVignette()
  ns.GetModule("GameAlerts").ApplyVignette()
end

-- The game's alerts (Modules/GameAlerts.lua) in the Vanguard look, then the rare alert and the low-health vignette.
local function alertRows()
  return {
    check(L["Loss of control in the Vanguard look (reload)"], reloadSetting("GameAlerts", "lossOfControl")),
    { "cycle", L["Talking head (reload)"], { { "move", L["Vanguard look, top left"] }, { "hide", L["Hidden"] }, { "game", L["The game's"] } }, reloadSetting("GameAlerts", "talkingHead") },
    check(L["Hardcore notices in the Vanguard look (reload)"], reloadSetting("GameAlerts", "hardcore")),
    { "subhead", L["Alerts"] },
    check(L["Announce a rare nearby"], setting("GameAlerts", "rares")),
    check(L["Low health screen tint"], liveSetting("GameAlerts", "vignette", applyVignette)),
  }
end

-- The game's own tools: the damage meter and the alerts (the Cooldown Manager is on the Cooldowns page).
local function gameToolRows()
  return append({
    { "header", L["The game's tools"] },
    { "text", L["The Cooldown Manager, the gaps row and the buff glow are on the Cooldowns page."], "note" },
    { "subhead", L["The Vanguard look"] },
    check(L["Damage meter in the Vanguard look (reload)"], reloadSetting("GameTools", "meter")),
    check(L["Place them to fit the layout (reload)"], reloadSetting("GameTools", "place")),
  }, alertRows())
end

-- Boss timers: where the two spots are and how to use them (no boss mod is named or touched).
local function bossTimerRows()
  return { { "header", L["Boss timers"] },
    { "text", L["Two spots for a boss timer addon's bars, Boss timers and Boss timers, soon: move them with /vg unlock, then drag that addon's bar anchors onto them."] } }
end

-- Fight history under the damage meter: its switch (applied at once) and its visibility.
local function fightRows()
  local fightVisibility, fightWhen = O.VisibilityRows(L["Fight history visibility"], "FightHistory", "visibility", "showWhen")
  return {
    { "header", L["Fight history"] },
    check(L["DPS sparkline of the last 20 fights"], liveMethod("FightHistory", "strip", "Paint")),
    check(L["Recap in chat after each fight"], setting("FightHistory", "recap")),
    fightVisibility, fightWhen,
    { "button", L["List this session's fights"], function() ns.GetModule("FightHistory").Command() end },
    { "button", L["Recap the last fight in chat"], function() ns.GetModule("FightHistory").RecapCommand("") end },
  }
end

-- A cycle's choices ({ key, words } in order) from an order list and its words table.
local function meterChoices(order, words)
  local out = {}
  for i, key in ipairs(order) do out[i] = { key, words[key] } end
  return out
end

-- One of the meter's cycle rows: a setting that picks from an order list and its words.
local function meterCycle(caption, key, order, words, paint)
  return { "cycle", caption, meterChoices(order, words), liveSetting("Meter", key, paint) }
end

-- Draws the meter again, building it first when it was just switched on (when the module is on).
local function paint()
  local MT = ns.GetModule("Meter")
  if MT.enabled then MT.Refresh() end
end

-- The meter's report: where it goes, its chat report (greyed out while the module is off) and the reset of the game's segments (also /vg meter report and reset).
local function meterButtons()
  local MT = ns.GetModule("Meter")
  return {
    { "subhead", L["Report"] },
    { "cycle", L["Report the meter to"], { { "chat", L["Your chat"] }, { "say", L["Say"] }, { "party", L["Party"] }, { "raid", L["Raid"] }, { "instance", L["Instance"] }, { "guild", L["Guild"] } }, liveSetting("Meter", "reportTo", paint) },
    { "button", L["Report the meter's top lines"], MT.ReportClick, function() return MT.enabled == true end, why = O.NeedsModule("Meter"), tip = L["The same as the Report button on the meter."] },
    { "button", L["Reset the game's damage meter"], MT.Reset },
  }
end

-- Vanguard's own damage and healing meter: its switches (applied at once) and its visibility. Lines and share only
-- draw on the panel, so they hang on its switch; the kind and segment also pick what Report sends, so they stay free
-- (below them, or they would lead the two).
local function meterRows()
  local MT = ns.GetModule("Meter")
  local meterVisibility, meterWhen = O.VisibilityRows(L["Vanguard meter visibility"], "Meter", "visibility", "showWhen")
  return {
    { "header", L["Vanguard meter"] }, check(L["Vanguard's own meter"], liveSetting("Meter", "on", paint)),
    O.Under({ "slider", L["Lines in the meter"], { min = MT.MINROWS, max = MT.MAXROWS, step = 1 }, liveSetting("Meter", "rows", paint) }),
    O.Under(check(L["Show each line's share"], liveSetting("Meter", "percent", paint))),
    meterCycle(L["Meter shows"], "kind", MT.KIND_ORDER, MT.KINDS, paint),
    meterCycle(L["Meter segment"], "session", MT.SESSION_ORDER, MT.SESSIONS, paint),
    { "subhead", L["When it shows"] }, meterVisibility, meterWhen,
  }
end

-- The roll tracker: its switches (applied at once) and its visibility.
local function rollRows()
  local R = ns.GetModule("Rolls")
  local rollVisibility, rollWhen = O.VisibilityRows(L["Roll tracker visibility"], "Rolls", "visibility", "showWhen")
  -- Draws the panel again (when the module is on).
  local function repaint() if R.enabled then R.Paint() end end
  return {
    { "header", L["Roll tracker"] },
    check(L["Group roll results panel"], liveSetting("Rolls", "show", repaint)),
    check(L["Show loot rolls"], liveMethod("Rolls", "loot", "ReadLoot")),
    rollVisibility, rollWhen,
  }
end

-- The Watch list (Modules/WatchList.lua): how it tells you, then this character's lines and the add row.
local function watchRows()
  return append({
    { "header", L["Watch list"] },
    { "text", L["Icons by your character: greyed with ! when a buff you keep up is missing, in colour while you have one you watch."], "note" },
    check(L["Play a sound when one shows"], setting("WatchList", "sound")),
    check(L["Say it aloud"], setting("WatchList", "speak")),
    { "subhead", L["This character's lines"] },
  }, ns.GetModule("WatchList").CardRows())
end

-- The Combat tools page: the watch list, the game's tools, boss mods and the fight panels.
local function toolsPageRows()
  local rows = append(append(watchRows(), gameToolRows()), bossTimerRows())
  return append(append(append(append(rows, fightRows()), meterRows()), meterButtons()), rollRows())
end

O.AddPage({ key = "tools", title = L["Combat tools"], icon = "NavTools", order = 56, rows = toolsPageRows })
