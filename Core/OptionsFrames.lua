-- The Unit frames and Raid frames pages (/vg): the unit frames, their
-- readouts, cast bars, your buffs and debuffs and combat timers; the raid frames and their
-- indicators. Core/Options.lua has the helpers and the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local setting, reloadSetting, liveSetting, liveMethod, check, append = O.Setting, O.ReloadSetting, O.LiveSetting, O.LiveMethod, O.Check, O.Append
local essential, reloadRow = O.Essential, O.ReloadRow

-- get/set for a raid frame setting that repaints the raid frames at once (look, power bar).
local function raidSetting(key)
  local get, set, initial = setting("RaidFrames", key)
  return get, function(v)
    set(v)
    local RF = ns.GetModule("RaidFrames")
    if RF and RF.settings then RF.UpdateAll() end
    ns.RaidPreview.Refresh()
  end, initial
end

-- get/set for a unit frame setting that repaints the frames at once.
local function unitFrameSetting(key)
  return liveMethod("UnitFrames", key, "Refresh")
end

-- get/set for a Calm HUD setting (kept with the unit frames' settings), applied to the whole HUD at once.
local function calmSetting(key)
  local get, set, initial = setting("UnitFrames", key)
  return get, function(v) set(v) ns.GetModule("UnitFrames").ApplyCalm() end, initial
end

-- The Calm HUD switch, on the General page (applied at once, also from a situation).
local function calmRow()
  return check(L["Calm HUD out of combat"], calmSetting("calm"))
end

-- What a part of the HUD does out of combat with the Calm HUD on; your unit frames can't fade away (V.CALM_PARTS), so
-- their row keeps Hide's place empty and Dim and Leave as is stay in the columns the other rows use.
local CALM_CHOICES = { { "dim", L["Dim"] }, { "hide", L["Hide"] }, { "leave", L["Leave as is"] } }
local CALM_FRAME_CHOICES = { CALM_CHOICES[1], { "hide", L["Hide"], spare = true }, CALM_CHOICES[3] }

-- One part's row: its choice out of combat (CALM_CHOICES unless given), applied at once.
local function calmPart(label, key, choices)
  return { "cycle", label, choices or CALM_CHOICES, calmSetting(key) }
end

-- The Calm HUD card on the General page: the switch, then each part's choice.
function O.CalmRows()
  local part = calmPart
  return {
    { "header", L["Calm HUD"] }, calmRow(),
    { "text", L["Out of combat each part dims, or hides until the mouse is over it. A fight or a living hostile target brings it all back. A part whose own Visibility isn't Always keeps that."], "note" },
    { "subhead", L["Frames"] },
    part(L["Unit frames"], "calmFrames", CALM_FRAME_CHOICES), part(L["Action bars"], "calmBars"), part(L["Your buffs and debuffs"], "calmAuras"),
    { "subhead", L["Around the screen"] },
    part(L["Info strip, menu bar and broker strip"], "calmStrips"), part(L["XP and rep bars"], "calmXP"),
    part(L["Damage meter and fight history"], "calmMeter"), part(L["Minimap"], "calmMinimap"),
  }
end

-- The Versus deck switch: one shield panel behind your frame and your target's, the crest between (at once).
local function deckRow()
  return check(L["Versus deck"],
    liveMethod("UnitFrames", "deck", "ApplyDeck"))
end

-- The in-combat mark switch: crossed swords and a red edge on your frame, the edge on your target's (at once).
local function combatRow()
  return check(L["In-combat mark"],
    liveMethod("UnitFrames", "combatMark", "RefreshCombat"))
end

-- When the keystone shows: with the Shield look (the default), always, or never.
local KEYSTONE_CHOICES = { { "auto", L["With the Shield look"] }, { "on", L["Always"] }, { "off", L["Never"] } }

-- The keystone card: when it shows, and whether the global cooldown sweeps its ring (both at once).
local function keystoneRows()
  return {
    { "header", L["Keystone"] },
    { "cycle", L["Show the keystone"], KEYSTONE_CHOICES, liveMethod("UnitFrames", "keystone", "ApplyKeystone") },
    check(L["Global cooldown on the keystone"], liveMethod("UnitFrames", "keystoneSweep", "ApplyKeystone")),
  }
end

-- The mana bar switch's name, and its tip (its caption before the names were shortened): druids only on WoW
-- Forever, three more specs on Retail.
O.MANA_BAR_NAME = ns.ClientData({
  forever = L["Druid mana in bear and cat form (reload)"],
  retail = L["Mana under the player frame (reload)"],
})
O.MANA_BAR_LABEL = ns.ClientData({
  forever = L["Druid mana under the player frame in bear and cat form (reload)"],
  retail = L["Mana under the player frame when your power bar shows another power: druid forms, Shadow, Elemental and Balance (reload)"],
})

-- The text formats of the health and power numbers (Modules/UnitFrames.lua, UF.FORMATS); a hidden value falls back to
-- the value, or the percent alone, as the page's note says.
local TEXT_FORMATS = {
  { "value", L["Value (42.8K)"] }, { "percent", L["Percent (84%)"] },
  { "both", L["Both (42.8K  84%)"] }, { "deficit", L["Missing (-7.1K)"] },
}

-- The power text's choices: the same formats, and none (the default).
local POWER_FORMAT_CHOICES = { { "none", L["Off"] }, TEXT_FORMATS[1], TEXT_FORMATS[2], TEXT_FORMATS[3], TEXT_FORMATS[4] }

-- The frames the sliders size, in the order the page lists them: the settings group (UF.FrameSize) and its caption.
local SIZED_FRAMES = {
  { L["You"], { "player", L["Player"] }, { "pet", L["Pet"] } },
  { L["Target"], { "target", L["Target"] }, { "targettarget", L["Target of target"] } },
  { L["Focus"], { "focus", L["Focus"] }, { "focustarget", L["Focus target"] } },
  { L["Party"], { "party", L["Party"] } },
}

-- A width or height slider for one frame (range from UnitFrames.RANGES), applied at once, out of combat.
local function sizeSlider(frame, dimension)
  local group, caption = frame[1], frame[2]
  local label = dimension == "width" and L["{frame}: width"] or L["{frame}: height"]
  local key = group .. (dimension == "width" and "Width" or "Height")
  local range = ns.GetModule("UnitFrames").RANGES[dimension]
  return { "slider", ns.Format(label, { frame = caption }), range, liveMethod("UnitFrames", key, "ApplySizes") }
end

-- The Frame sizes card: a width and a height slider for each frame, under a label per group of frames (the target's
-- height is the one setup's role layouts raise).
local function sizeRows()
  local rows = { { "header", L["Frame sizes"] } }
  for _, group in ipairs(SIZED_FRAMES) do
    rows[#rows + 1] = { "subhead", group[1] }
    for i = 2, #group do append(rows, { sizeSlider(group[i], "width"), sizeSlider(group[i], "height") }) end
  end
  return rows
end

-- The Power text card: its format, and what a format does while the client hides the numbers.
local function powerTextRows()
  return {
    { "header", L["Power text"] },
    { "cycle", L["Show power as"], POWER_FORMAT_CHOICES, liveMethod("UnitFrames", "powerFormat", "ApplyPowerText") },
    { "text", L["Where the game hides numbers, Both shows the percent alone and Missing leaves out the minus sign."], "note" },
  }
end

-- The portrait choices of the player, target and focus frames (Modules/UnitPortrait.lua), and what a look that points
-- or cuts the frame's outer end does to them.
local PORTRAIT_CHOICES = { { "off", L["Off"] }, { "portrait", L["2D portrait"] }, { "class", L["Class icon"] } }
local PORTRAIT_TIP =
  L["Creatures show their portrait. Hidden under the Shield look, Plain with shield corners and the Versus deck: their corners leave no room."]

-- A frame's portrait choice row, applied at once, out of combat.
local function portraitRow(label, key)
  local row = { "cycle", label, PORTRAIT_CHOICES, liveMethod("UnitFrames", key, "ApplyPortraits") }
  row.tip = PORTRAIT_TIP
  return row
end

-- The portrait rows: one choice each for the player, target and focus frames.
local function portraitRows()
  return {
    { "header", L["Portraits"] },
    portraitRow(L["Player portrait"], "playerPortrait"), portraitRow(L["Target portrait"], "targetPortrait"),
    portraitRow(L["Focus portrait"], "focusPortrait"),
  }
end

-- The Heals and shields card: the bars on the player, target and party frames and the status row (leader, role, resting,
-- PvP) over their corner, each applied at once.
local function predictionRows()
  return {
    { "header", L["Heals, shields and status marks"] },
    check(L["Incoming heals on your frames"], liveMethod("UnitFrames", "healPrediction", "ApplyPrediction")),
    check(L["Shields on your frames"], liveMethod("UnitFrames", "absorbs", "ApplyPrediction")),
    check(L["Leader, role, resting and PvP marks"], liveMethod("UnitFrames", "statusMarks", "ApplyStatus")),
  }
end

-- The unit frames card's text, marks and class rows (unitFrameRows).
local function unitTextRows()
  return {
    { "subhead", L["Text"] },
    check(L["Show health numbers"], unitFrameSetting("healthText")), O.Under({ "cycle", L["Health as"], TEXT_FORMATS, unitFrameSetting("healthFormat") }),
    check(L["Show levels (reload)"], reloadSetting("UnitFrames", "showLevel")),
    { "subhead", L["Marks"] },
    deckRow(), combatRow(), check(L["Tag mark on your target"], unitFrameSetting("tagMark")),
    { "subhead", L["Class"] },
    check(L["Shaman totems above the player frame (reload)"], O.RestartSetting("ClassBars", "totems")),
    O.Renamed(check(O.MANA_BAR_NAME, O.RestartSetting("ClassBars", "druidMana")), O.MANA_BAR_LABEL),
  }
end

-- Unit frames, and the class bars under the player frame.
local function unitFrameRows()
  return append(append({
    { "header", L["Unit frames"] },
    { "subhead", L["Frames"] },
    reloadRow(check(L["Replace the default unit frames"], reloadSetting("UnitFrames", "hideBlizzard"))),
    check(L["Boss frames, top left (reload)"], reloadSetting("UnitFrames", "boss")), check(L["Party pets and targets, above the party (reload)"], O.RestartSetting("PartyExtras", "show")),
    check(L["Group threat panel (reload)"], O.RestartSetting("GroupThreat", "show")),
  }, unitTextRows()), append(append(append(powerTextRows(), predictionRows()), portraitRows()), sizeRows()))
end

-- Cast bars, and the target and focus auras' card (its rows are Modules/FrameAuras.lua's).
local function castRows()
  return append({
    { "header", L["Cast bars"] },
    reloadRow(check(L["Your cast bar (and your pet's)"], reloadSetting("CastBars", "player"))),
    reloadRow(check(L["Target cast bar"], reloadSetting("CastBars", "target"))), reloadRow(check(L["Focus cast bar"], reloadSetting("CastBars", "focus"))),
    check(L["Cast ring at the cursor"], liveMethod("CastBars", "ring", "ApplyRing")),
    check(L["Interrupt mark on cast bars"], liveMethod("CastBars", "interruptMark", "RefreshMarks")),
    { "header", L["Target and focus auras"] },
  }, ns.GetModule("FrameAuras").OptionRows())
end

-- get/set for the weapon enchant cells, which show or hide at once.
local function enchantSetting()
  return liveMethod("PlayerAuras", "enchants", "UpdateEnchants")
end

-- Your own buffs and debuffs (their icons sit by the minimap), after the target and focus auras.
local function playerAuraRows()
  return {
    { "header", L["Your buffs and debuffs"] },
    check(L["Timer numbers on your buffs (reload)"], reloadSetting("PlayerAuras", "timers")),
    check(L["Weapon enchants in front of your buffs"], enchantSetting()),
    { "cycle", L["Icon size (reload)"], { { 26, L["Small"] }, { 30, L["Medium"] }, { 36, L["Large"] } }, reloadSetting("PlayerAuras", "size") },
  }
end

-- Small readouts on the unit frames: threat on your target, your pet's mood.
local function readoutCard()
  return {
    { "header", L["Readouts"] },
    check(L["Your threat on your target (reload)"], O.RestartSetting("UnitExtras", "threat")),
    check(L["Pet happiness dot (reload)"], O.RestartSetting("UnitExtras", "happiness")),
    check(L["Status chip beside your frame (reload)"], O.RestartSetting("UnitExtras", "chip")),
  }
end

-- The readouts' card, on the clients that have them (WoW Forever).
local function readoutRows()
  return O.ModuleRows("UnitExtras", readoutCard)
end

-- get/set for one power bar spark, which switches at once.
local function sparkSetting(key)
  return liveSetting("PowerTicks", key, function() local PT = ns.GetModule("PowerTicks") if PT.spark then PT.UpdateMode() end end)
end

-- The swing timer's row.
local function swingRows()
  return { { "cycle", L["Swing timer (reload)"], { { "auto", L["Melee and hunters"] }, { "always", L["Always"] }, { "never", L["Never"] } }, reloadSetting("SwingTimer", "show") } }
end

-- The power bar sparks' rows.
local function sparkRows()
  return { check(L["Five-second rule spark on your mana bar"], sparkSetting("mana")), check(L["Energy tick spark on your energy bar"], sparkSetting("energy")) }
end

-- Combat timers: the swing timer, and the sparks on your power bar, each where the client has it (no card without either).
local function timerRows()
  local rows = append(O.ModuleRows("SwingTimer", swingRows), O.ModuleRows("PowerTicks", sparkRows))
  if #rows == 0 then return rows end
  table.insert(rows, 1, { "header", L["Combat timers"] })
  return rows
end

-- get/set for the raid tiles' width or height: the real tiles resize at once (out of combat) and so does the preview.
local function sizeSetting(key)
  local get, set, initial = setting("RaidFrames", key)
  return get, function(v) set(v); ns.GetModule("RaidFrames").ApplySize(); ns.RaidPreview.Refresh() end, initial
end

-- A raid tile slider's range: the module's limits (read when the rows are built, as the module loads after this
-- file), in steps of 2. Every step the choices used to have (72, 90, 100, 120 wide; 36, 40, 48, 56 tall) lies on them,
-- so no saved size changes.
local function raidRange(key)
  local limits = ns.GetModule("RaidFrames").LIMITS[key]
  return { min = limits[1], max = limits[2], step = 2 }
end

-- get/set for Stack big raids: the real frames and the preview follow at once, so no reload is waited for.
local function stackSetting()
  local get, set, initial = setting("RaidFrames", "stackBig")
  return get, function(v) set(v); ns.GetModule("RaidFrames").Fit(); ns.RaidPreview.Refresh() end, initial
end

-- get/set for a raid frame setting that changes how the grid is laid out (Groups as, Sort by role): the real
-- frames are laid out again at once, out of combat (in a fight it waits for it to end), and so is the preview.
local function layoutSetting(key)
  local get, set, initial = setting("RaidFrames", key)
  return get, function(v) set(v); ns.GetModule("RaidFrames").ApplyLayout(); ns.RaidPreview.Refresh() end, initial
end

-- The raid frames' look and size, then party coverage (folded), under their own labels.
local function raidLookRows()
  return {
    essential({ "subhead", L["Look"] }),
    essential({ "cycle", L["Style"], { { "soft", L["Class colors, softened"] }, { "dark", L["Dark, class-colored names"] }, { "class", L["Class colors, bright"] } }, raidSetting("look") }),
    essential({ "slider", L["Width"], raidRange("width"), sizeSetting("width") }),
    essential({ "slider", L["Height"], raidRange("height"), sizeSetting("height") }),
    { "subhead", L["Party"] },
    reloadRow(check(L["Use them for your party too"], reloadSetting("RaidFrames", "showInParty"))),
    O.Under(reloadRow(check(L["Include yourself (in a party)"], reloadSetting("RaidFrames", "showPlayer")))),
  }
end

-- Raid frames: sorting, then look and size and party coverage (raidLookRows). The essential rows (Core/OptionsFold.lua)
-- are the ones that lay the whole feature out or replace the game's, under their own labels.
local function raidRows()
  return append({
    { "header", L["Raid frames"] },
    essential({ "subhead", L["Layout"] }),
    essential(check(L["Sort by role (tanks, healers, damage)"], layoutSetting("sortByRole"))),
    essential({ "cycle", L["Groups as"], { { "columns", L["Columns"] }, { "rows", L["Rows (wide, for big raids)"] } }, layoutSetting("layout") }),
    essential(check(L["Stack big raids at the left"], stackSetting())), essential(reloadRow(check(L["Hide the default raid frames"], reloadSetting("RaidFrames", "hideBlizzard")))),
  }, raidLookRows())
end

-- The preview: sample players in the raid tiles, to check them without a group (not saved).
local function raidPreviewRows()
  local RP = ns.RaidPreview
  return {
    { "header", L["Preview"] },
    { "text", L["Fills the raid tiles with sample players, so you can check their size, style and layout alone. A new width or height shows in the preview and on the real tiles at once (out of combat); sorting and Groups as show in the preview and on the real frames at once (out of combat). It ends when you join a group, enter combat or reload."] },
    { "cycle", L["Preview with sample players"], RP.CHOICES, function() return RP.size end, RP.Set },
  }
end

-- The dispel highlight's switch. Its tip says that the debuff you can dispel keeps its icon with Debuff icons at none:
-- on the client's engine the wash and edge are parts of that icon's button.
local function dispelRow()
  local row = check(L["Highlight debuffs you can dispel (reload)"], O.RestartSetting("RaidAuras", "dispel"))
  row.tip = L["With Debuff icons at none, a debuff you can dispel still shows its icon, which carries the highlight."]
  return row
end

-- One raid tile indicator's choice: what its icon at slot n shows.
local function indicatorRow(caption, n)
  return { "cycle", caption, ns.GetModule("RaidAuras").SOURCE_CHOICES, O.RestartSetting("RaidAuras", "indicator" .. n) }
end

-- The raid frames' auras: debuffs, the dispel highlight and your HoTs (the tiles' rows are made again at once, out of combat),
-- then the three indicators under the note that leads into them (intro: it stays a line, not a tooltip).
local function raidAuraRows()
  return {
    { "subhead", L["Auras"] },
    dispelRow(),
    { "cycle", L["Debuff icons (reload)"], { { 0, L["None"] }, { 2, "2" }, { 3, "3" } }, O.RestartSetting("RaidAuras", "debuffs") },
    check(L["Show your HoTs (reload)"], O.RestartSetting("RaidAuras", "hots")),
    { "subhead", L["Indicators"] },
    { "text", L["Small icons at each tile's right edge under the missing-buff mark; the second and third sit under the name, where they fit."], "note",
      intro = true },
    indicatorRow(L["Right edge, top (reload)"], 1), indicatorRow(L["Right edge, second (reload)"], 2), indicatorRow(L["Right edge, third (reload)"], 3),
  }
end

-- get/set for a raid frame mark switch (range fade, icons, ready check, ...) that repaints the tiles at once.
local function statusSetting(key)
  return liveMethod("RaidStatus", key, "UpdateAll")
end

-- get/set for the Raid target icons switch: it repaints the tiles and the unit frames' marks at once.
local function raidIconSetting()
  local get, set, initial = setting("RaidStatus", "raidIcons")
  -- Saved, then shown on the raid tiles (while RaidStatus runs) and on the unit frames (which read the setting
  -- themselves, so with the raid frames off, and RaidStatus with them, the unit frames still follow at once).
  return get, function(v)
    set(v)
    if ns.ModuleLive("RaidStatus") then ns.GetModule("RaidStatus").UpdateAll() end
    if ns.ModuleLive("UnitFrames") then ns.GetModule("UnitFrames").RefreshRaidIcons() end
  end, initial
end

-- Raid frames plus their indicators.
local function raidPageRows()
  return append(append(append(raidRows(), raidAuraRows()), {
    { "subhead", L["Status"] },
    check(L["Fade players out of range"], statusSetting("rangeFade")),
    check(L["Ready check answers"], statusSetting("readyCheck")),
    check(L["Mark resurrections and summons"], statusSetting("resurrect")),
    { "subhead", L["Marks"] },
    check(L["Power bar"], raidSetting("showPower")),
    check(L["Raid target icons"], raidIconSetting()),
    check(L["Leader and assistant marks"], statusSetting("leader")),
  }), raidPreviewRows())
end

O.AddPage({ key = "unitframes", title = L["Unit frames"], icon = "NavUnitFrames", order = 30, rows = function() return append(append(append(append(append(unitFrameRows(), keystoneRows()), readoutRows()), castRows()), playerAuraRows()), timerRows()) end })
O.AddPage({ key = "raid", title = L["Raid frames"], icon = "NavRaidFrames", order = 40, rows = raidPageRows })
