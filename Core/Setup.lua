-- First-run setup: a nine-step wizard (layout, screen, look, comfort, the game's settings, helpers, combat, move
-- things, all set). The four guided steps and All set are Core/SetupGuide.lua's; this file holds the window, the
-- order, the layout, screen and look steps and the move step. It
-- opens on the account's first login until Done or Skip setup (VanguardDB.setupDone),
-- and on a new character's first login after that, with a profile step first
-- (VanguardCharDB.setupDone false, pickProfile). Closing it early asks again at the
-- next login, unless setup already changed the shared profile. Never in combat (it
-- waits for combat to end, and steps aside if a fight starts while it is open). It opens with Keep my current layout
-- picked (your role's layout is marked); the screen step opens on your screen's sizes on the account's first run, so
-- Next through setup fits Vanguard to the screen, and on Keep on any run again, so Next, Next, Next, Done changes
-- nothing you didn't pick. Before it changes anything it copies the profile to its backup profile, and Done
-- ends with a reload.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets

local S = {}
ns.Setup = S

-- The window's width and its inner margin (a dialog's: T.SPACE.pad); its height fits its tallest page.
local WIDTH, PAD = 440, T.SPACE.pad
-- A page's width: the window's, inside its margins (the guided steps, Core/SetupGuide.lua, build to it too).
local PAGE_W = WIDTH - 2 * PAD
S.PAGE_W = PAGE_W
-- Where the pages start: the title line (T.CONTROL.inset), the title and the step caption under it (about 36
-- units), and a column gap. And where they stop: the footer's pad, button and the gap over it.
local TOP = T.CONTROL.inset + 36 + T.SPACE.col
local FOOT = T.SPACE.pad + T.BUTTON_H + T.SPACE.gap
-- The pages in order, each with its caption name; a wizard shows STEPS, or PROFILE_STEPS for a new character.
local NAMES = { profile = L["Profile"], layout = L["Layout"], screen = L["Screen"], look = L["Look"], comfort = L["Comfort"],
  game = L["Game settings"], helpers = L["Helpers"], combat = L["Combat"], move = L["Move things"], done = L["All set"] }
local STEPS = { "layout", "screen", "look", "comfort", "game", "helpers", "combat", "move", "done" }
local PROFILE_STEPS = { "profile", "layout", "screen", "look", "comfort", "game", "helpers", "combat", "move", "done" }
-- In chat when setup ends: after Done or Skip, and after closing it while it is still owed.
local AGAIN = L["Run setup again any time: /vg setup, or Run setup on the General page of /vg."]
local LATER = L["Setup opens again at your next login. /vg setup opens it now; Skip setup on its first page turns it off."]

-- Layout presets, in display order; Keep (the last) moves nothing and is picked when setup opens.
S.LAYOUTS = {
  { key = "damage", text = L["Centered: damage"], hint = L["For damage dealers: your frames around your character, a taller target frame, compact raid frames without power bars or heal overlays, threat colours and longer debuff rows on nameplates."] },
  { key = "tank", text = L["Centered: tanking"], hint = L["For tanks: the tallest target frame, raid frames sorted by role with the aggro strip, threat colours, the target border and buff rows on nameplates."] },
  { key = "healing", text = L["Centered: healing"], hint = L["Party and raid above your frames, drawn larger (a big raid stacked at the left of your character), your own and your target's frames a little smaller, raid frames sorted by role with power bars, raid debuffs, HoTs and incoming heals, short debuff rows on nameplates, click casting on."] },
  { key = "versus", text = L["Versus deck"], hint = L["Centered for your role, with your frame and your target's joined by one shield panel under your character, the crest between them and your cast bar in the middle."] },
  { key = "classic", text = L["Like the game's"], hint = L["Your frames at the top left as the game has them, party and raid down the left side."] },
  { key = "fort", text = L["The keep"],
    hint = L["Centered for your role, then one wall at the foot of the screen: your frame and your target's at its ends, your cast bar in the gatehouse."] },
  { key = "standards", text = L["Standards"],
    hint = L["Centered for your role, then your frame and your target's stand as tall banners either side of you, the small frames beside them."] },
  { key = "keep", text = L["Keep my current layout"], hint = L["Moves nothing: your frames stay where they are."] },
}
-- Like the game's: player and target along the top left (the pet under the
-- player, the target of target beside the target and the focus under that (the focus target right of the focus), both 20 right of the target's
-- cast bar so its interrupt mark clears the focus frame), the
-- party and raid down the left side (the raid grows up from above the bars'
-- height, so a full raid stays clear of the middle), the boss frames on the
-- right under your buffs, the raid leader's tools and main tanks near the
-- top center, clear of all of it, and the roll tracker right of center below
-- the raid tools, where its 14 lines grow down into empty space.
S.CLASSIC = {
  uf_player = { "TOPLEFT", "TOPLEFT", 20, -40 }, uf_pet = { "TOPLEFT", "TOPLEFT", 20, -84 },
  uf_target = { "TOPLEFT", "TOPLEFT", 270, -40 }, uf_targettarget = { "TOPLEFT", "TOPLEFT", 540, -46 },
  cast_target = { "TOPLEFT", "TOPLEFT", 270, -108 }, cast_pet = { "TOPLEFT", "TOPLEFT", 20, -112 },
  cast_focus = { "TOPLEFT", "TOPLEFT", 540, -76 }, uf_focus = { "TOPLEFT", "TOPLEFT", 540, -94 }, uf_focustarget = { "TOPLEFT", "TOPLEFT", 710, -94 },
  raid = { "BOTTOMLEFT", "BOTTOMLEFT", 20, 330 }, uf_party1 = { "TOPLEFT", "TOPLEFT", 20, -310 },
  partyextras = { "TOPLEFT", "TOPLEFT", 190, -310 }, uf_boss1 = { "TOPRIGHT", "TOPRIGHT", -290, -200 },
  raidtools = { "TOP", "TOP", 200, -120 }, maintanks = { "TOP", "TOP", 100, -196 },
  rolls = { "TOP", "TOP", 280, -300 },
}
-- Whether a mover stands at its Like the game's spot now (the pet and focus frames stand under other frames there,
-- so the unit frames give them no name tab, Modules/UnitFrames.lua).
---@param key string a mover key (uf_pet, uf_focus)
---@return boolean
function S.AtClassicSpot(key)
  local spot = S.CLASSIC[key]
  local point, relPoint, x, y = ns.MoverPoint(key)
  return spot ~= nil and point == spot[1] and relPoint == spot[2] and x == spot[3] and y == spot[4]
end

-- What each centered layout sizes on top of Vanguard's defaults: a mover's scale (it keeps its default
-- spot, so a big raid still moves to the left), and how tall the target frame stands (UnitFrames'
-- targetHeight; it grows up from its bottom edge, so nothing beside it moves). Damage raises the target
-- frame, Tanking raises it more, Healing draws the raid frames larger and your own and your target's
-- frames smaller.
S.ROLE_SPOTS = {
  damage = {},
  tank = {},
  healing = { uf_player = { scale = 0.9 }, uf_target = { scale = 0.9 }, raid = { scale = 1.15 } },
}
S.TARGET_HEIGHT = { damage = 40, tank = 44, healing = 36 }
-- Screen presets, in display order, for the screen each is made for (w x h pixels): the UI
-- scale (the game's own UI scale, whose slider runs 0.65 to 1.15; it sizes the unit frames,
-- whose layouts are drawn in UI units), the action button size, the raid tile size and the text size.
S.SCREENS = {
  { key = "1080", text = "1080p", w = 1920, h = 1080, ui = 0.8, button = 38, tile = { 100, 48 }, textScale = 1 },
  { key = "1440", text = "1440p", w = 2560, h = 1440, ui = 0.7, button = 38, tile = { 110, 48 }, textScale = 1.05 },
  { key = "4k", text = "4K", w = 3840, h = 2160, ui = 0.65, button = 38, tile = { 110, 48 }, textScale = 1.1 },
  { key = "ultrawide", text = L["Ultrawide"], w = 3440, h = 1440, ui = 0.7, button = 38, tile = { 110, 48 }, textScale = 1.05 },
}
-- The client's UI scale range (its Graphics settings slider).
S.UI_SCALE = { min = 0.65, max = 1.15 }
-- The narrowest canvas (UI units across) Vanguard's default layout is laid out for; narrower, its default spots
-- adapt where they can, and the screen step suggests the UI scale that gets there (S.FIT).
S.MIN_CANVAS_W = 1365
S.FIT = { key = "fit" }
-- The Pixel-perfect choice beside the presets: one UI unit is a whole number of screen pixels, so
-- every line and glyph lands on real pixels; Vanguard's own sizes make up for the smaller scale.
S.PIXEL = { key = "pixel", text = L["Pixel-perfect (sharpest)"] }

-- Raid frame styles: the Raid page's Style choices, and the short name under each style's tile in setup.
S.STYLES = { { "soft", L["Class colors, softened"], L["Softened"] }, { "dark", L["Dark, class-colored names"], L["Dark"] },
  { "class", L["Class colors, bright"], L["Bright"] } }
-- The theme variants the look step offers as rows (General → Look → Theme variant has every one), what each one's hint
-- says, the hint while another variant, picked in /vg, is in use, and the line under them that names the others.
-- The names are the options row's (variantName, moreLooks).
local VARIANT = { offered = { "default", "classic" },
  hints = { default = L["Vanguard's own slate panels and brass."],
    classic = L["Dark leather and bronze, gold-cream text and window ornaments. The round minimap shows after the reload setup offers at Done."] },
  other = L["Your theme now: {name}. Pick one here to change it, or keep it."],
  more = L["More looks in /vg, under General → Look → Theme variant: {names}."] }

-- A variant's name as the options row that sets it names it (its choices are { value, name }; the theme keeps its
-- variant to one of them, Core/Theme.lua).
local function variantName(row, key)
  for _, c in ipairs(row[3]) do
    if c[1] == key then return c[2] end
  end
end

-- The line under the theme rows that names every look the rows leave out, in the options row's order and words,
-- so a player knows there are more than two and where to find them.
local function moreLooks(row)
  local offered, names = {}, {}
  for _, key in ipairs(VARIANT.offered) do offered[key] = true end
  for _, c in ipairs(row[3]) do
    if not offered[c[1]] then names[#names + 1] = c[2] end
  end
  return ns.Format(VARIANT.more, { names = table.concat(names, ", ") })
end

-- The style tiles on the Look step: a raid tile's default size, side by side this far apart.
local TILE_W, TILE_H, TILE_GAP = 100, 48, 16
-- The look step's rows, down the page from its top (negative): the theme's caption a section and a column gap under the
-- style tiles, clear of their names at the largest text; the swatches sit this far apart across, and the move step's
-- lines a gap apart.
local LOOK_Y = { swatches = -20, styleCaption = -62, tiles = -82, variantCaption = -166 }
-- skipWidth: the room left of Back on the footer (120 is a dialog button's default width), so a long Skip label fits.
local STEP = { swatchAcross = 34, moveLineGap = T.SPACE.gap,
  skipWidth = PAGE_W - 2 * 120 - 2 * T.SPACE.gap }

local frame
-- Functions run each time setup ends, after it has locked the frames and saved (What's new waits for it).
S.onEnd = {}
-- order: the pages showing; floor: the first step Back reaches; owed: setup opened owing a run;
-- complete: Done or Skip was clicked (closing otherwise doesn't count as setup having run).
local state = { step = 1, order = STEPS, floor = 1, profile = "share", layout = S.LAYOUTS[1].key, screen = "keep", start = "all",
  heldBackups = {}, switchedOff = {}, owed = false, complete = false, paused = false, reload = false, role = false, backup = nil, look = false, undone = false }
local waiting = false

-- Presets -------------------------------------------------------------------------------

-- Turns a module on for this profile; one that was off needs a reload.
local function turnOn(name)
  if ns.ModuleEnabled(name) then return end
  ns.SetModuleEnabled(name, true)
  state.reload = true
end

-- True when setup still owes a run: the account never finished it, or this character is new
-- (or started over) since.
local function owed()
  return not VanguardDB.setupDone or VanguardCharDB.setupDone == false
end

-- Whether setup still owes a run (see owed), for a login offer that must not sit on top of it.
---@return boolean
function ns.SetupOwed()
  return owed()
end

-- The backup an owed setup already has (made by Start over, or by an earlier run closed before Done),
-- while that profile is still there and is still recorded as the backup of the profile in use.
local function keptBackup()
  local name = VanguardCharDB.setupBackup
  local kept = owed() and type(name) == "string" and VanguardDB.profiles[name] ~= nil
  if kept and type(VanguardDB.backupOf) == "table" and VanguardDB.backupOf[name] == ns.ProfileName() then return name end
end

-- Saves the profile in use to its backup when setup is not open (a /vg graphics apply): every time, so the
-- backup is the profile as it is now, without touching the run state. An owed run's kept backup stays.
local function backupOutsideRun()
  local backup = keptBackup() or ns.BackupProfile()
  ns.Chat(ns.Format(L["Profile {profile} as it was is saved as profile {backup}."], { profile = ns.ProfileName(), backup = backup }))
end

-- Whether this run holds the backup called name for a profile it left (state.heldBackups).
local function heldByRun(name)
  for _, held in ipairs(state.heldBackups) do
    if held == name then return true end
  end
  return false
end

-- Before setup's first change in a run: copies the profile in use to its backup profile (once
-- per run, and once until Done or Skip while setup is owed, so a later run never copies a
-- half-set-up profile over it) and says so in chat. From then on Back doesn't return to the
-- Profile step: a profile of its own made after a change would leave that change in the shared profile,
-- and setup opened again doesn't ask again. The backup is held (ns.HoldBackup) until the run ends, so a reset or an
-- import meanwhile backs up elsewhere and Undo setup still finds the profile as it was. A backup noted earlier that
-- is no longer this profile's (deleted, or the profile changed) is let go first, unless it is the copy of a profile
-- this run left, which stays held until the run ends and is never this visit's backup.
function S.Backup()
  if state.backup then return end
  if not S.Step() then return backupOutsideRun() end
  if state.order[1] == "profile" then state.floor, VanguardCharDB.pickProfile = math.max(state.floor, 2), nil end
  local left = heldByRun(VanguardCharDB.setupBackup)
  local kept = not left and keptBackup()
  if not (kept or left) then ns.ReleaseBackup(VanguardCharDB.setupBackup) end
  state.backup, state.backupOf = kept or ns.BackupProfile(), ns.ProfileName()
  ns.HoldBackup(state.backup)
  if owed() then VanguardCharDB.setupBackup = state.backup end
  ns.Chat(ns.Format(L["Profile {profile} as it was before setup is saved as profile {backup}."], { profile = ns.ProfileName(), backup = state.backup }))
end

-- Saves a frame's spot, moving it now (or after combat) when it is built; the
-- raid grid is pinned to its new spot's side.
local function place(key, p)
  ns.Settings("positions")[key] = { point = p[1], relPoint = p[2], x = p[3], y = p[4], scale = p.scale }
  if not ns.MoverPoint(key) then return end
  if p[1] then ns.SetMoverPoint(key, p[1], p[2], p[3], p[4]) end
  if p.scale then ns.SetMoverScale(key, p.scale) end
  if key == "raid" then ns.GetModule("RaidFrames").Fit() end
end

-- Every mover a preset moves or sizes: Like the game's spots and the role layouts' ones.
local function presetKeys()
  local keys = {}
  for key in pairs(S.CLASSIC) do keys[key] = true end
  for _, spots in pairs(S.ROLE_SPOTS) do
    for key in pairs(spots) do keys[key] = true end
  end
  return keys
end

-- Puts everything a preset moves or sizes back at Vanguard's defaults, so picking one
-- layout undoes the others, Versus deck, Like the game's, the keep and Standards (the deck and the HUD layout go off too).
local function restoreDefaults()
  ns.SetHudLayout(nil)
  for key in pairs(presetKeys()) do
    ns.Settings("positions")[key] = nil
    ns.ResetMovers(key)
  end
  if ns.MoverPoint("raid") then ns.GetModule("RaidFrames").Fit() end
  S.SetTargetHeight(nil)
  S.SetDeck(false)
end

-- The role preset each layout applies (Core/PresetStrings.lua).
local ROLE = { damage = "Damage", tank = "Tank", healing = "Healer" }

-- One module's saved settings, whether or not it is on.
local function moduleSettings(name)
  local m = ns.GetModule(name)
  return ns.Settings(name, m and m.defaults or {})
end

-- Sets a role layout's spots and sizes, and its raid frame, raid aura, raid healing and nameplate settings
-- (its preset's); the frames on screen repaint now, the rest shows after the reload Done offers.
local function applyRole(key)
  for mover, p in pairs(S.ROLE_SPOTS[key]) do place(mover, p) end
  S.SetTargetHeight(S.TARGET_HEIGHT[key])
  for name, values in pairs(ns.ROLE_SETTINGS[ROLE[key]]) do
    local saved = moduleSettings(name)
    for k, v in pairs(values) do saved[k] = v end
  end
  local RF, NP = ns.GetModule("RaidFrames"), ns.GetModule("Nameplates")
  if RF and RF.settings then RF.UpdateAll() end
  if NP and NP.settings then NP.RefreshAll() end
  state.role = true
end

-- What each layout changes.
local APPLY = {
  -- Damage: Vanguard's defaults, its spots and sizes and the Damage preset's settings.
  damage = function()
    restoreDefaults()
    applyRole("damage")
  end,
  -- Tanking: Vanguard's defaults, its spots and sizes and the Tank preset's settings.
  tank = function()
    restoreDefaults()
    applyRole("tank")
  end,
  -- Healing: Vanguard's defaults (a big raid sits at the left of your character), its sizes, click
  -- casting on, the Healer preset's settings.
  healing = function()
    restoreDefaults()
    applyRole("healing")
    turnOn("RaidFrames")
    turnOn("ClickCast")
  end,
  -- Like the game's: every spot in S.CLASSIC.
  classic = function()
    restoreDefaults()
    for key, p in pairs(S.CLASSIC) do place(key, p) end
    ns.GetModule("UnitFrames").RefitTabs()
  end,
  -- Keep: moves nothing.
  keep = function() end,
}

-- Versus deck: your role's centered layout with the deck on: its spots are the centered ones, so
-- everything between your frames stays where it is, and your frame and your target's stay one size and height.
function APPLY.versus()
  APPLY[S.GuessLayout()]()
  for _, key in ipairs({ "uf_player", "uf_target" }) do
    local p = ns.Settings("positions")[key]
    if p then p.scale = nil end
    ns.SetMoverScale(key, 1)
  end
  S.SetTargetHeight(nil)
  S.SetDeck(true)
end

-- The keep and Standards: your role's centered layout, then the HUD layout's spots and sizes on top (Core/HudLayout.lua).
for _, layout in ipairs({ "fort", "standards" }) do
  APPLY[layout] = function()
    APPLY[S.GuessLayout()]()
    ns.SetHudLayout(layout)
  end
end

-- Applies a layout preset by key, backing the profile up first unless it is Keep (which applies nothing, so it
-- leaves the layout this run already applied, for All set to name).
function S.ApplyLayout(key)
  if key ~= "keep" then
    S.Backup()
    state.appliedLayout = key
  end
  APPLY[key]()
end

-- Light start --------------------------------------------------------------------------

-- The layout step's start choice: Everything (nothing switched) or Just the HUD.
S.STARTS = { { "all", L["Everything"] }, { "hud", L["Just the HUD"] } }
-- Just the HUD: the Modules page's areas it keeps (O.MODULE_GROUPS), each known by a module in it, and the one module
-- it keeps from another area. It switches off every module in the other areas; one in no area (Vanguard's own tools:
-- Change history, What's this?, Postcard) stays as it is.
S.HUD = { areas = { UnitFrames = true, RaidFrames = true, ActionBars = true }, keep = { Nameplates = true } }

-- Whether a Modules page area is one the HUD keeps.
local function hudArea(names)
  for _, name in ipairs(names) do
    if S.HUD.areas[name] then return true end
  end
  return false
end

-- The modules in the areas Just the HUD leaves, but the ones it keeps.
local function outsideHud()
  local out = {}
  for _, group in ipairs(ns.Options.MODULE_GROUPS) do
    for _, name in ipairs(hudArea(group[2]) and {} or group[2]) do
      if not S.HUD.keep[name] then out[#out + 1] = name end
    end
  end
  return out
end

-- The modules that a module staying on requires (def.requires), kept on with it.
local function neededBy(off)
  local leaving, needed = {}, {}
  for _, name in ipairs(off) do leaving[name] = true end
  for _, name in ipairs(ns.ModuleNames()) do
    for _, parent in ipairs(not leaving[name] and ns.GetModule(name).requires or {}) do needed[parent] = true end
  end
  return needed
end

-- Switches one module off through its own switch (a live one goes at once, any other at the reload), after the
-- profile backup, and notes it for Undo setup.
local function switchOff(name)
  S.Backup()
  ns.SetModuleEnabled(name, false)
  state.switchedOff[#state.switchedOff + 1] = name
end

-- Undo setup, and Everything picked after Just the HUD: switches back on the modules the start choice switched off, so
-- the live ones come back at once, and forgets them.
local function putModulesBack()
  for _, name in ipairs(state.switchedOff) do ns.SetModuleEnabled(name, true) end
  state.switchedOff = {}
end

-- Applies the start choice: Just the HUD switches off every module outside the HUD that is on and that nothing staying
-- on requires; Everything puts back what an earlier Just the HUD in this run switched off (a module switched off before
-- setup stays off).
function S.ApplyStart(key)
  if key ~= "hud" then return putModulesBack() end
  local off = outsideHud()
  local needed = neededBy(off)
  for _, name in ipairs(off) do
    if ns.GetModule(name) and ns.ModuleEnabled(name) and not needed[name] then switchOff(name) end
  end
  ns.Witness("33.1196")
end

-- Your role: your answer to What you play (Core/Role.lua), else the specialization's where the client has them, else
-- your group role.
local function playerRole()
  return ns.Role.Current()
end

-- Each role's centered layout (anyone else gets Centered: damage).
S.ROLE_LAYOUT = { healer = "healing", tank = "tank" }

-- The layout for your role (marked on the layout step): Centered: healing for a healer, Centered: tanking
-- for a tank, else Centered: damage.
function S.GuessLayout()
  return S.ROLE_LAYOUT[playerRole()] or "damage"
end

-- The role each role layout is for.
local LAYOUT_ROLE = { damage = "damage", tank = "tank", healing = "healer" }

-- The role the guided steps recommend for (Core/SetupGuide.lua): the layout step's, or your role on Keep,
-- Versus deck or Like the game's.
---@return string
function S.ChosenRole()
  return LAYOUT_ROLE[state.layout] or playerRole()
end

-- Defined with setup's snapshot below; S.ApplyProfile takes the snapshot again after a fork.
local settingsNow

-- Applies the profile step: "new" gives this character a profile of its own and keeps Back
-- from returning to it, so the new profile stays (setup opened again doesn't ask again, either);
-- "share" changes nothing. The Profiles page, if built, is built again for the new profile: forking stages nothing,
-- so nothing else tells it.
function S.ApplyProfile(key)
  if key ~= "new" then return end
  ns.ForkProfile(UnitName("player"))
  state.before, state.runProfile = settingsNow(), ns.ProfileName()
  ns.Options.RebuildPage("profiles")
  state.floor = state.step + 1
  VanguardCharDB.pickProfile = nil
end

-- The raid frames' settings in the active profile, with their defaults.
local function raidSettings()
  return moduleSettings("RaidFrames")
end

-- Sets the raid frame style, repainting the raid frames when they are built.
function S.SetStyle(look)
  if raidSettings().look == look then return end
  S.Backup()
  state.look = true
  raidSettings().look = look
  local RF = ns.GetModule("RaidFrames")
  if RF.settings then RF.UpdateAll() end
end

-- Whether the Calm HUD is on (Modules/UnitFrames.lua).
function S.Calm()
  return moduleSettings("UnitFrames").calm == true
end

-- Turns the Calm HUD on or off, applying it to the whole HUD at once.
function S.SetCalm(on)
  S.Backup()
  moduleSettings("UnitFrames").calm = on == true
  ns.GetModule("UnitFrames").ApplyCalm()
end

-- The Text size setup's "Larger text" switch sets: 115%, against the normal 100%.
local LARGER = 1.15

-- Whether Text size is the larger one or more.
function S.Larger()
  return (T.Settings().textScale or 1) >= LARGER
end

-- Turns larger text on (115%) or off (100%); every styled text is re-fonted at once.
function S.SetLarger(on)
  S.Backup()
  T.Settings().textScale = on and LARGER or 1
  T.Refresh()
end

-- Whether Safer colours (the colorAssist setting: hostile, neutral and friendly colors kept apart) is on.
function S.Assist()
  return T.Settings().colorAssist == true
end

-- Turns Safer colours on or off; the colors it changes settle at the reload Done offers.
function S.SetAssist(on)
  S.Backup()
  T.Settings().colorAssist = on == true
  T.Refresh()
end

-- Turns the Versus deck on or off (UnitFrames' deck setting), applying it at once when the unit frames are built.
function S.SetDeck(on)
  local UF = ns.GetModule("UnitFrames")
  moduleSettings("UnitFrames").deck = on == true
  if UF.settings then UF.ApplyDeck() end
end

-- Sets how tall the target frame stands (UnitFrames' targetHeight), sizing it at once when the unit frames are built.
function S.SetTargetHeight(h)
  local UF = ns.GetModule("UnitFrames")
  moduleSettings("UnitFrames").targetHeight = h
  if UF.settings then UF.ApplySizes() end
end

-- Screen ----------------------------------------------------------------------------------

-- The screen's size in pixels, or 0, 0 when the client can't say.
local function screenSize()
  local get = _G.GetPhysicalScreenSize
  if type(get) ~= "function" then return 0, 0 end
  local w, h = get()
  return tonumber(w) or 0, tonumber(h) or 0
end

-- The preset for this screen: ultrawide for anything wider than 2.2 : 1, else by height
-- (4K from 2000 pixels, 1440p from 1300, 1080p from 1000); "keep" below that.
function S.DetectScreen()
  local w, h = screenSize()
  if h < 1000 then return "keep" end
  if w / h >= 2.2 then return "ultrawide" end
  if h >= 2000 then return "4k" end
  return h >= 1300 and "1440" or "1080"
end

-- The UI scale that makes this screen's canvas S.MIN_CANVAS_W wide (768 units tall at scale 1), kept to the
-- slider's range; nil when the client can't say the screen's size.
function S.FitScale()
  local w, h = screenSize()
  if w <= 0 or h <= 0 then return nil end
  return math.max(S.UI_SCALE.min, math.min(S.UI_SCALE.max, 768 * w / h / S.MIN_CANVAS_W))
end

-- A preset's UI scale: its own, or lower on a screen whose canvas would be narrower than S.MIN_CANVAS_W at it
-- (a 4:3 or 5:4 screen); Pixel-perfect's stays whole pixels.
function S.PresetScale(p)
  if p.pixel then return p.ui end
  return math.min(p.ui, S.FitScale() or p.ui)
end

-- Whether the screen step offers Fit: the canvas now is narrower than the layout is made for, and the fit scale
-- would widen it.
function S.OfferFit()
  local now, fit, w, h = ns.PlainNumber(UIParent:GetWidth()) or 0, S.FitScale(), screenSize()
  if not fit or now >= S.MIN_CANVAS_W then return false end
  return 768 * w / h / fit > now + 0.5
end

-- Fit: the fit scale with every size as it is now (action buttons, raid tiles, text).
function S.FitPreset()
  local raid = raidSettings()
  return { key = S.FIT.key, ui = S.FitScale(), button = moduleSettings("ActionBars").size, tile = { raid.width, raid.height },
    textScale = T.Settings().textScale }
end

-- A screen preset by key (S.PIXEL's for "pixel", S.FIT's for "fit"), or nil ("keep").
function S.ScreenPreset(key)
  if key == S.PIXEL.key then return S.PixelPreset() end
  if key == S.FIT.key then return S.FitPreset() end
  for _, p in ipairs(S.SCREENS) do
    if p.key == key then return p end
  end
end

-- How many screen pixels one UI unit covers at pixel-perfect scale on a screen h pixels tall:
-- 1 up to about 1600 pixels tall, 2 at 4K, so things never get smaller than 1080p's.
function S.PixelMultiple(h)
  return T.AutoPixelMultiple(h)
end

-- A size grown by ratio, in whole units.
local function grown(size, ratio)
  return math.floor(size * ratio + 0.5)
end

-- v held inside limits ({ lowest, highest }).
local function clamped(v, limits)
  return math.max(limits[1], math.min(limits[2], v))
end

-- What Pixel-perfect sets on this screen: the scale (768 / height times the whole multiple), this
-- screen's preset (1080p's on a small screen) with its buttons and text grown by how much smaller
-- that scale is than the preset's (the text in steps of 5%, within the slider's range; the buttons within the
-- shared size's limits, so a login keeps what setup wrote; ActionBars loads after this file, so they are read
-- here). Raid tiles keep the preset's size: the grid sits among frames drawn in UI units, so growing it alone crowds them.
function S.PixelPreset()
  local base, _, h = S.ScreenPreset(S.DetectScreen()) or S.SCREENS[1], screenSize()
  local n = S.PixelMultiple(h > 0 and h or 768)
  local ui = T.PixelPerfectScale() * n
  local r = base.ui / ui
  local text = math.max(T.TEXT_SCALE.min, math.min(T.TEXT_SCALE.max, math.floor(base.textScale * r * 20 + 0.5) / 20))
  local button = clamped(grown(base.button, r), ns.GetModule("ActionBars").LIMITS.shared)
  return { key = S.PIXEL.key, ui = ui, pixel = n, button = button, tile = base.tile, textScale = text }
end

-- Sets the client's useUiScale and uiScale settings, as its Graphics options set them. Returns false when the
-- game answered either one with false (SetCVar's success flag: it refused the setting).
local function setClientScale(set, scale)
  local usedScale = set("useUiScale", "1")
  local scaled = set("uiScale", tostring(scale))
  return usedScale ~= false and scaled ~= false
end

-- Sets the game's UI scale (clamped to its own slider's range), out of combat. Returns true when it can: out of
-- combat, when the game took both settings; in combat the change waits for the fight's end and this answers true.
-- The caller turns Vanguard's pixel-perfect scale off where this scale is meant to run.
---@param scale number
---@return boolean
function ns.SetGameUIScale(scale)
  local set = (C_CVar and C_CVar.SetCVar) or _G.SetCVar
  if type(set) ~= "function" or type(scale) ~= "number" then return false end
  scale = math.max(S.UI_SCALE.min, math.min(S.UI_SCALE.max, scale))
  local taken = true
  ns.OutOfCombat(function() taken = setClientScale(set, scale) end)
  return taken
end

-- Sets the game's UI scale (ns.SetGameUIScale) and switches the profile in use's pixel-perfect
-- scale off, since it would replace this one.
function ns.SetUIScale(scale)
  if ns.SetGameUIScale(scale) then T.Settings().pixelScale = false end
end

-- The game's UI scale settings as they are now ({ use, scale }), or nil where the client can't tell (no getter, or
-- one that fails: Graphics' check refuses such a read too).
local function gameScale()
  local get = (C_CVar and C_CVar.GetCVar) or _G.GetCVar
  if type(get) ~= "function" then return nil end
  local okUse, use = pcall(get, "useUiScale")
  local okScale, scale = pcall(get, "uiScale")
  return okUse and okScale and { use = use, scale = scale } or nil
end

-- Puts the game's UI scale back to what it was before this run's first preset set it (out of combat); a run that
-- never set it, or a client that could not tell, leaves it.
local function putScaleBack()
  local was, set = state.scale, (C_CVar and C_CVar.SetCVar) or _G.SetCVar
  if not (was and was.use and was.scale and type(set) == "function") then return end
  ns.OutOfCombat(function()
    set("useUiScale", was.use)
    set("uiScale", was.scale)
  end)
end

-- Sets a screen preset's scale: Pixel-perfect turns Vanguard's pixel-perfect scale on with the multiple
-- picked for the screen (0, so a later screen change picks again), else the game's UI scale (which turns
-- pixel-perfect off).
local function setScale(p)
  if not p.pixel then
    state.scale = state.scale or gameScale()
    return ns.SetUIScale(S.PresetScale(p))
  end
  T.Settings().pixelMultiple = 0
  T.SetPixelScale(true)
end

-- Sets the action buttons' shared size and lays the built bars out again (a bar's own size still wins).
local function setButtons(size)
  local AB = ns.GetModule("ActionBars")
  moduleSettings("ActionBars").size = size
  for n in pairs(AB.enabled and AB.bars or {}) do AB.SettingChanged(n, "size") end
end

-- Sets the raid tile size; a new size takes effect on reload.
local function setTiles(tile)
  local s = raidSettings()
  if s.width == tile[1] and s.height == tile[2] then return end
  s.width, s.height = tile[1], tile[2]
  state.retile = true
end

-- Applies a screen preset by key: UI scale, action button size, raid tile size and
-- text size. "keep" changes nothing.
function S.ApplyScreen(key)
  local p = S.ScreenPreset(key)
  if not p then return end
  S.Backup()
  state.appliedScreen = key
  setScale(p)
  setButtons(p.button)
  setTiles(p.tile)
  T.Settings().textScale = p.textScale
  T.Refresh()
end

-- A share as a whole percent.
local function percent(v)
  return math.floor(v * 100 + 0.5)
end

-- Who sets the UI scale now: Vanguard's pixel-perfect scale while it is on, else the game's own slider.
function S.ScaleOwner()
  if T.Settings().pixelScale then return L["Vanguard's pixel-perfect scale (General, Look)"] end
  return L["the game's UI Scale slider (Options, Graphics)"]
end

-- What a preset sets, under the choices: a preset moves the game's own UI Scale slider (and
-- turns Vanguard's pixel-perfect scale off), Pixel-perfect turns that scale on, and Keep leaves
-- the scale with whichever sets it now.
local function screenHint(p)
  if not p then return ns.Format(L["Changes nothing: your UI scale stays with {owner}, your sizes as they are."], { owner = S.ScaleOwner() }) end
  local text = p.pixel and L["Sharpest: every line on whole screen pixels. Vanguard's pixel-perfect scale at {scale}%; action buttons {button} px, raid tiles {width} x {height}, text {text}%."]
    or L["Moves the game's UI Scale slider to {scale}% (Vanguard's pixel-perfect scale goes off); action buttons {button} px, raid tiles {width} x {height}, text {text}%."]
  return ns.Format(text, { scale = percent(S.PresetScale(p)), button = p.button, width = p.tile[1], height = p.tile[2], text = percent(p.textScale) })
end

-- Marks -----------------------------------------------------------------------------------

-- Shows or hides a style tile's chosen fill: the selected grey (T.SELECT.fill) over the tile's panel and under its
-- sample bar, made on the first mark (T.FillParts, so it follows the tile's rounded corners).
local function chosenFill(b, on)
  b.chosen = b.chosen or T.FillParts(b, "BACKGROUND", 7, T.SELECT.fill)
  T.ShowFill(b.chosen, on)
end

-- Marks a choice chosen or not: a row wears its selected look; a style tile the "what you chose" look (style guide
-- H2: the grey fill under it and its name in brass); a colour swatch, which is its own colour, the accent ring and its
-- check.
local function mark(b, on)
  if b.SetSelected then return b:SetSelected(on) end
  if b.rgb then T.SetBorder(b, on and "accent" or nil) else chosenFill(b, on) end
  if b.text then T.Color(b.text, on and "accentText" or "text") end
  if b.check then b.check:SetShown(on) end
end

-- True when the accent is this preset color.
local function isAccent(rgb)
  local r, g, b = T.Accent()
  return r == rgb[1] and g == rgb[2] and b == rgb[3]
end

-- A choice's hint: its text, or a function's answer for one that changes.
local function hintText(b)
  return type(b.hint) == "function" and b.hint() or b.hint
end

-- Marks the chosen button on a page of choices and shows its hint.
local function markChoice(page, value)
  for _, b in ipairs(page.choices) do
    mark(b, b.value == value)
    if b.value == value then page.hint:SetText(hintText(b)) end
  end
end

-- Draws a style tile as the raid frames draw that style, in your class color: a softened or
-- bright bar with a light name, or a dark bar with the name in the class color.
local function paintTile(b)
  local r, g, bl = ns.GetModule("UnitFrames").HealthColor("player")
  b.name:SetText(UnitName("player"))
  if b.value == "dark" then
    T.BarColor(b.bar, "darkBar")
    return T.ColorRGB(b.name, r, g, bl)
  end
  if b.value == "soft" then r, g, bl = ns.GetModule("RaidFrames").Soften(r, g, bl) end
  b.bar:SetStatusBarColor(r, g, bl)
  T.Color(b.name, "text")
end

-- Fitting ---------------------------------------------------------------------------------

-- How tall a page of choices stands: its question, its rows, and the tallest of its hints under them (each
-- is set in turn to measure it; the chosen one's goes back when the page is marked).
local function choiceHeight(page)
  local tallest, shown = 0, 0
  for _, b in ipairs(page.choices) do
    if b:IsShown() then
      shown = shown + 1
      page.hint:SetText(hintText(b))
      tallest = math.max(tallest, page.hint:GetStringHeight())
    end
  end
  local rows = shown * (T.BUTTON_H + T.SPACE.tight)
  return page.question:GetStringHeight() + T.SPACE.gap + rows + tallest
end

-- The look step's hint under its theme rows: the variant in use's, or for another variant its name.
local function variantHint(page)
  local now = T.Settings().variant
  return VARIANT.hints[now] or ns.Format(VARIANT.other, { name = variantName(page.variantRow, now) })
end

-- How tall the look step stands: down to its theme rows and the tallest of their hints (each set in turn to measure it;
-- the one for the variant in use goes back when the page is marked).
local function lookHeight(page)
  local tallest = 0
  for _, text in ipairs({ VARIANT.hints.default, VARIANT.hints.classic, variantHint(page) }) do
    page.variantHint:SetText(text)
    tallest = math.max(tallest, page.variantHint:GetStringHeight())
  end
  local rows = #page.variants * (T.BUTTON_H + T.SPACE.tight)
  local more = T.SPACE.gap + page.moreLooks:GetStringHeight()
  return -LOOK_Y.variantCaption + page.variantCaption:GetStringHeight() + T.SPACE.gap + rows + tallest + more
end

-- How tall the move step stands: its lines, a gap apart.
local function moveHeight(page)
  local h = (#page.lines - 1) * STEP.moveLineGap
  for _, line in ipairs(page.lines) do h = h + line:GetStringHeight() end
  return h
end

-- How tall the layout step stands: its choices and the tallest hint, then the start choice's line and its two rows,
-- and Use recommended for my role, a gap apart.
local function layoutHeight(page)
  local start = page.startNote:GetStringHeight() + T.SPACE.gap + #page.starts * (T.BUTTON_H + T.SPACE.tight)
  return choiceHeight(page) + T.SPACE.gap + start + T.SPACE.gap + T.BUTTON_H
end

-- How tall each step's page stands, by key; the guided steps' pages (Core/SetupGuide.lua) measure themselves.
local HEIGHTS = { profile = choiceHeight, layout = layoutHeight, screen = choiceHeight, look = lookHeight, move = moveHeight }

-- How tall a step's page stands: its own measure, or the guided steps'.
local function pageHeight(key)
  return (HEIGHTS[key] or ns.SetupGuide.Height)(frame.pages[key])
end

-- The painting over each step's title, a journey through the shipped art (all 2:1, Media/Art): the welcome banner
-- while the profile, layout, screen and look are chosen, your faction's AFK scene (T.AFK_SCENES) through the guided
-- steps, and the camp at night for Move things and All set. A step not listed shows the welcome banner.
local SCENES = { comfort = "faction", game = "faction", helpers = "faction", combat = "faction", move = "camp", done = "camp" }

-- The picture file a step shows (Core/Banner.lua): the faction's scene, the camp, or nil for the welcome banner.
local function scene(key)
  local act = SCENES[key]
  if act == "faction" then return T.AFK_SCENES[ns.FactionArt.Faction()] end
  if act == "camp" then return T.AFK_SCENES.none end
end

-- Sizes the window to the tallest of this run's pages, so no hint or line reaches the buttons however long a
-- translation runs or however large the text is (it fits again on each step and pick, so after Larger text too).
-- It stays centred, growing up and down alike, and the picture over the title keeps it one height from step to step.
local function fit()
  local tallest = 0
  for _, key in ipairs(state.order) do tallest = math.max(tallest, pageHeight(key)) end
  local base = TOP + math.ceil(tallest) + FOOT
  ns.Banner.Show(frame.banner, ns.Banner.Height(PAGE_W, ns.Banner.Room(base)), scene(state.order[state.step]))
  T.PixelSize(frame, WIDTH, base + frame.banner:GetHeight(), true)
end

-- The name of a layout or screen choice, by key.
local function choiceName(list, key)
  for _, l in ipairs(list) do
    if l.key == key then return l.text end
  end
  return key
end

-- A screen choice's name, by key: a preset's, Pixel-perfect's or Fit's.
local function screenName(key)
  if key == S.PIXEL.key then return S.PIXEL.text end
  if key == S.FIT.key then return L["Fit my screen"] end
  return choiceName(S.SCREENS, key)
end

-- Whether frames were moved since this run began, on the All set step only (an export per step would be wasted work).
-- A layout this run applied moved them too, and its own line says so.
local function framesMoved()
  if state.order[state.step] ~= "done" or state.appliedLayout then return false end
  return ns.ExportProfile("layout") ~= state.spots
end

-- The All set step's line for the theme variant ("Theme variant: Classic look", in the options row's words), or nil
-- while it is the one the run opened with.
local function variantChange()
  local row, now = frame.pages.look.variantRow, T.Settings().variant
  if now == state.variantWas then return nil end
  return ns.Format(L["{setting}: {value}"], { setting = row[2], value = variantName(row, now) })
end

-- What this run changed on setup's own steps, as lines for the All set step: a layout, a screen preset, the look, the
-- theme variant, frames moved. A layout or screen counts once Next applied it, not by the pick now showing (Back and Keep undo nothing).
local function ownChanges()
  local out = {}
  if state.appliedLayout then out[#out + 1] = ns.Format(L["Layout: {name}"], { name = choiceName(S.LAYOUTS, state.appliedLayout) }) end
  if state.appliedScreen then out[#out + 1] = ns.Format(L["Screen: {name}"], { name = screenName(state.appliedScreen) }) end
  if state.look then out[#out + 1] = L["Accent or raid frame style"] end
  out[#out + 1] = variantChange()
  if #state.switchedOff > 0 then out[#out + 1] = ns.Format(L["{setting}: {value}"], { setting = L["Start with"], value = L["Just the HUD"] }) end
  if framesMoved() then out[#out + 1] = L["Frames moved"] end
  return out
end

-- Marks the variant in use among the look step's theme rows and says under them what it is (another variant, picked
-- in /vg, is named there with neither row marked).
local function markVariant(page)
  local now = T.Settings().variant
  for _, b in ipairs(page.variants) do mark(b, b.value == now) end
  page.variantHint:SetText(variantHint(page))
end

-- Re-marks the look step: the accent swatch in use, the raid frame style (its tiles redrawn) and the theme variant.
local function markLook(look)
  for _, s in ipairs(look.swatches) do mark(s, isAccent(s.rgb)) end
  for _, b in ipairs(look.styles) do mark(b, b.value == raidSettings().look) paintTile(b) end
  markVariant(look)
end

-- Fits the window, then re-marks the chosen profile, layout, start choice and screen (and shows their hints), the look
-- step, and the guided steps' switches and list. Use recommended for my role widens to its label first, so a larger
-- text size or a long translation never cuts it.
local function refresh()
  ns.SetupGuide.Refresh(frame.pages, ownChanges(), state.backup ~= nil)
  ns.WidenToLabel(frame.pages.layout.oneClick)
  fit()
  markChoice(frame.pages.profile, state.profile)
  markChoice(frame.pages.layout, state.layout)
  for _, b in ipairs(frame.pages.layout.starts) do mark(b, b.value == state.start) end
  markChoice(frame.pages.screen, state.screen)
  markLook(frame.pages.look)
end

-- A theme change made outside the wizard (/vg accent, a look or text size change) re-marks it: the swatch outline
-- and check, the tiles.
T.OnChanged(function()
  if frame and frame:IsShown() then refresh() end
end)

-- Building ------------------------------------------------------------------------------

-- A label as wide as the page, wrapping onto more lines rather than running past the window's edge.
local function pageLabel(page, text, role, color)
  local fs = W.Label(page, text, role, color)
  fs:SetWidth(PAGE_W)
  return fs
end

-- A full-width choice row; value is what it picks. It rests flat and lifts under the mouse; the chosen one
-- wears the selected look. A label too long for the row (a long profile name, a translation) is cut short.
local function choice(page, label, value, onClick)
  local b = W.Row(page, T.BUTTON_H, { width = PAGE_W })
  b.text = W.Label(b, label, "label", "text")
  b.text:SetPoint("LEFT", T.SPACE.section, 0)
  b.text:SetPoint("RIGHT", -T.SPACE.section, 0)
  b.text:SetWordWrap(false)
  b:SetScript("OnClick", ns.Guard(W.ClickLabel(label), onClick))
  b.value = value
  return b
end

-- The rows of a page of choices, a gap under the question and a tight gap apart; picking one sets state[field].
local function choiceRows(page, list, field)
  local above, gap = page.question, T.SPACE.gap
  for i, l in ipairs(list) do
    page.choices[i] = choice(page, l.text, l.key, function() state[field] = l.key; refresh() end)
    page.choices[i]:SetPoint("TOPLEFT", above, "BOTTOMLEFT", 0, -gap)
    page.choices[i].hint = l.hint or ""
    above, gap = page.choices[i], T.SPACE.tight
  end
end

-- A page of choices under a question (it wraps): a button per { key, text, hint }; picking one
-- sets state[field]. The chosen one's hint shows a tight gap under them.
local function choicePage(page, question, list, field)
  page.question = pageLabel(page, question, "label", "text2")
  page.question:SetPoint("TOPLEFT")
  page.choices = {}
  choiceRows(page, list, field)
  page.hint = pageLabel(page, "", "small", "text2")
  page.hint:SetPoint("TOPLEFT", page.choices[#list], "BOTTOMLEFT", 0, -T.SPACE.tight)
end

-- The profile choices for a new character: share the profile it loaded with, or one of its own.
local function profileChoices()
  local shared = ns.ProfileName()
  return { { key = "share", text = ns.Format(L["Share profile {profile} with your other characters"], { profile = shared }), hint = L["Changes here change them too."] },
    { key = "new", text = ns.Format(L["A profile of its own: {profile}"], { profile = ns.ForkName(UnitName("player")) }),
      hint = ns.Format(L["Starts as a copy of {profile}; changes here stay on this character."], { profile = shared }) } }
end

-- A new character's first step: which profile it uses.
local function profilePage(page)
  choicePage(page, L["Vanguard is set up on this account. Profiles in /vg switches this later."], profileChoices(), "profile")
end

-- Names the profile step's choices after the profile in use now (the page is built once, at setup's first open).
local function relabelProfile()
  for i, l in ipairs(profileChoices()) do
    local b = frame.pages.profile.choices[i]
    b.text:SetText(l.text)
    b.hint = l.hint
  end
end

-- A layout choice's hint: the keep's and Standards' go on to say what this screen lacks for them, worked out when
-- shown (Core/LayoutRoom.lua).
local function layoutHint(l)
  if not ns.LayoutNeed(l.key) then return l.hint end
  return function() return ns.LayoutRoom.Hint(l.key, l.hint) end
end

-- The layout choices, the one for your role marked.
local function layoutChoices()
  local mine, out = S.GuessLayout(), {}
  for i, l in ipairs(S.LAYOUTS) do
    out[i] = { key = l.key, hint = layoutHint(l), text = l.key == mine and ns.Format(L["{layout}  ·  your role"], { layout = l.text }) or l.text }
  end
  return out
end

-- The start choice over Use recommended for my role, from the page's foot up: a row each for Everything and Just the
-- HUD (applied as the step is left), a tight gap apart, under a line saying what Just the HUD keeps.
local function startChoice(page)
  page.starts = {}
  local below, gap = page.oneClick, T.SPACE.gap
  for i = #S.STARTS, 1, -1 do
    page.starts[i] = choice(page, S.STARTS[i][2], S.STARTS[i][1], function() state.start = S.STARTS[i][1]; refresh() end)
    page.starts[i]:SetPoint("BOTTOMLEFT", below, "TOPLEFT", 0, gap)
    below, gap = page.starts[i], T.SPACE.tight
  end
  local note = L["Just the HUD keeps unit frames, raid frames, action bars and nameplates, and switches the rest off (Modules in /vg)."]
  page.startNote = pageLabel(page, note, "small", "text2")
  page.startNote:SetPoint("BOTTOMLEFT", below, "TOPLEFT", 0, T.SPACE.gap)
end

-- The layout step: a button per layout, then the chosen one's hint, the start choice, and Use recommended for my role at
-- the page's foot (outside page.choices, which hold only the layouts; Tab reaches them through page.starts and
-- page.oneClick).
local function layoutPage(page)
  choicePage(page, L["How do you mostly play? You can change it all later in /vg."], layoutChoices(), "layout")
  page.oneClick = W.Button(page, L["Use recommended for my role"], function() S.UseRecommended() end)
  page.oneClick:SetPoint("BOTTOMLEFT")
  ns.WidenToLabel(page.oneClick)
  startChoice(page)
end

-- The Fit choice for a narrow canvas: the UI scale that gives the layout its room, suggested.
local function fitChoice()
  local p = S.FitPreset()
  return { key = p.key, hint = function() return screenHint(S.FitPreset()) end,
    text = ns.Format(L["Fit my screen: UI scale {scale}%  ·  suggested"], { scale = percent(p.ui or 1) }) }
end

-- A screen preset's choice, the one for this screen marked; its hint is worked out when shown.
local function presetChoice(p, detected)
  local text = p.key == detected and L["{screen} ({width} x {height})  ·  your screen"] or L["{screen} ({width} x {height})"]
  return { key = p.key, hint = function() return screenHint(p) end, text = ns.Format(text, { screen = p.text, width = p.w, height = p.h }) }
end

-- The screen choices: each preset (the one for this screen marked), Pixel-perfect, Fit (shown on a narrow screen only), then Keep.
local function screenChoices()
  local detected, out = S.DetectScreen(), {}
  for i, p in ipairs(S.SCREENS) do out[i] = presetChoice(p, detected) end
  out[#out + 1] = { key = S.PIXEL.key, text = S.PIXEL.text, hint = function() return screenHint(S.PixelPreset()) end }
  out[#out + 1] = fitChoice()
  out[#out + 1] = { key = "keep", text = L["Keep my current sizes"], hint = function() return screenHint(nil) end }
  return out
end

-- The screen step: a button per screen preset and Keep, then the chosen one's hint.
local function screenPage(page)
  choicePage(page, L["Sizes for your screen (yours is marked). /vg graphics checks your frame rate."], screenChoices(), "screen")
end

-- Sets the rows' labels from a fresh list of choices (the page is built once, at setup's first open).
local function relabelRows(page, list)
  for i, l in ipairs(list) do page.choices[i].text:SetText(l.text) end
end

-- Hangs Keep under the Fit row while it shows, else under Pixel-perfect, and shows the Fit row only on a narrow screen.
local function placeFit(page)
  local keep, fitRow = page.choices[#page.choices], page.choices[#page.choices - 1]
  local above = fitRow:IsShown() and fitRow or page.choices[#page.choices - 2]
  keep:ClearAllPoints()
  keep:SetPoint("TOPLEFT", above, "BOTTOMLEFT", 0, -T.SPACE.tight)
end

-- Names the screen step's rows for the screen now (which preset is yours, Fit's scale) and offers Fit only
-- while it widens the canvas; the hints are worked out as they show.
local function relabelScreen()
  local page = frame.pages.screen
  relabelRows(page, screenChoices())
  page.choices[#page.choices - 1]:SetShown(S.OfferFit())
  placeFit(page)
end

-- Marks the layout step's row for your role now (the group role can change between openings).
local function relabelLayout()
  relabelRows(frame.pages.layout, layoutChoices())
end

-- Words the steps built once at setup's first open for the profile, role and screen of now.
local function relabelSteps()
  relabelProfile()
  relabelLayout()
  relabelScreen()
end

-- A style tile's health bar, three quarters full, one pixel inside the border, with your name over it.
local function tileBar(b)
  local px = T.Pixel(b)
  b.bar = T.StyleBar(CreateFrame("StatusBar", nil, b))
  b.bar:SetPoint("TOPLEFT", px, -px)
  b.bar:SetPoint("BOTTOMRIGHT", -px, px)
  b.bar:SetMinMaxValues(0, 1)
  b.bar:SetValue(0.75)
  b.name = T.Text(b.bar:CreateFontString(nil, "OVERLAY"), "barName")
  b.name:SetPoint("TOP", 0, -6)
end

-- One raid frame style as a small raid tile drawn in it, with its short name under it;
-- picking it sets the style at once.
local function styleTile(page, i, s)
  local b = T.Panel(CreateFrame("Button", nil, page))
  b:SetSize(TILE_W, TILE_H)
  b:SetPoint("TOPLEFT", (i - 1) * (TILE_W + TILE_GAP), LOOK_Y.tiles)
  b.value = s[1]
  tileBar(b)
  b.text = W.Label(page, s[3], "small", "text")
  b.text:SetPoint("TOP", b, "BOTTOM", 0, -T.SPACE.tight)
  b:SetScript("OnClick", ns.Guard("click setup style", function() S.SetStyle(s[1]); refresh() end))
  return b
end

-- The raid frame styles under the accent swatches: a tile drawn in each, side by side.
local function stylePicker(page)
  W.Label(page, L["Raid frame style"], "label", "text"):SetPoint("TOPLEFT", 0, LOOK_Y.styleCaption)
  page.styles = {}
  for i, s in ipairs(S.STYLES) do page.styles[i] = styleTile(page, i, s) end
end

-- Sets the accent to a preset at once; does nothing when it is already that preset (a class-following accent
-- that matches a preset still switches to it).
local function pickAccent(rgb)
  if isAccent(rgb) and not T.Settings().accentClass then return end
  S.Backup()
  state.look = true
  T.SetAccent(rgb[1], rgb[2], rgb[3])
  refresh()
end

-- One accent swatch, with a check when chosen: picking it sets the accent at once.
local function swatch(page, i, rgb)
  local s = W.Swatch(page, rgb, function() pickAccent(rgb) end)
  s:SetPoint("TOPLEFT", (i - 1) * STEP.swatchAcross, LOOK_Y.swatches)
  s.rgb = rgb
  s.check = W.IconTexture(s, "Check", 14, "void")
  s.check:SetPoint("CENTER")
  return s
end

-- Lets Tab reach the swatches, then the style tiles (what focusList and Enter read from page.choices).
local function tabbable(page)
  page.choices = {}
  for _, b in ipairs(page.swatches) do page.choices[#page.choices + 1] = b end
  for _, b in ipairs(page.styles) do page.choices[#page.choices + 1] = b end
  for _, b in ipairs(page.variants) do page.choices[#page.choices + 1] = b end
end

-- Applies a theme variant at once through the options row's own setter (after setup's profile backup), as the row does:
-- the reload notice when Safer colours or the minimap's shape waits for one. The variant in use does nothing.
local function pickVariant(page, key)
  if T.Settings().variant == key then return end
  S.Backup()
  page.variantRow[5](key)
  refresh()
  if key == "classic" then ns.Witness("33.1195") end
end

-- The theme rows under their caption, a gap under it and a tight gap apart, each named as the options row names it.
local function variantRows(page)
  local above, gap = page.variantCaption, T.SPACE.gap
  for i, key in ipairs(VARIANT.offered) do
    page.variants[i] = choice(page, variantName(page.variantRow, key), key, function() pickVariant(page, key) end)
    page.variants[i]:SetPoint("TOPLEFT", above, "BOTTOMLEFT", 0, -gap)
    above, gap = page.variants[i], T.SPACE.tight
  end
  return above
end

-- The theme under the raid frame styles: Slate and brass and Classic look (General → Look → Theme variant's row sets
-- them, so the Change history and Undo setup cover it), then the hint for the one in use and the line naming the others.
local function variantPicker(page)
  page.variantRow, page.variants = (ns.Options.FindRow("general", "Theme variant")), {}
  page.variantCaption = W.Label(page, page.variantRow[2], "label", "text")
  page.variantCaption:SetPoint("TOPLEFT", 0, LOOK_Y.variantCaption)
  page.variantHint = pageLabel(page, "", "small", "text2")
  page.variantHint:SetPoint("TOPLEFT", variantRows(page), "BOTTOMLEFT", 0, -T.SPACE.tight)
  page.moreLooks = pageLabel(page, moreLooks(page.variantRow), "small", "text")
  page.moreLooks:SetPoint("TOPLEFT", page.variantHint, "BOTTOMLEFT", 0, -T.SPACE.gap)
end

-- The look step: the accent presets, the raid frame style, then the theme variant (Calm HUD and the readability
-- switches are the Comfort step's, Core/SetupGuide.lua).
local function lookPage(page)
  W.Label(page, L["Accent"], "label", "text"):SetPoint("TOPLEFT")
  page.swatches = {}
  for i, name in ipairs(T.PRESET_ORDER) do
    page.swatches[i] = swatch(page, i, T.PRESETS[name])
  end
  stylePicker(page)
  variantPicker(page)
  tabbable(page)
end

-- The last step: how to move frames (they are unlocked while this step shows), a line each, a gap apart
-- (a line too long for the page wraps).
local function movePage(page)
  local texts = { L["Your frames are unlocked: drag a handle to move that frame."],
    L["Click a handle, then the arrow keys nudge it (Shift ×10)."], L["Right-click a frame for its anchor, scale and opacity."],
    L["The bar at the top: Save and lock, or Exit without saving."], L["Next locks them. /vg unlock moves them any time."] }
  page.lines = { pageLabel(page, texts[1], "label", "text") }
  page.lines[1]:SetPoint("TOPLEFT")
  for i = 2, #texts do
    page.lines[i] = pageLabel(page, texts[i], "label", "text2")
    page.lines[i]:SetPoint("TOPLEFT", page.lines[i - 1], "BOTTOMLEFT", 0, -STEP.moveLineGap)
  end
end

-- The title and the step caption under it at the window's left margin (style guide W3: Vanguard's own windows put the
-- title at the left; only the game's windows keep their centred one), with the close button and Escape
-- (ns.WindowTitle), and your faction's crest (T.CREST.title) just right of the title.
local function addTitle(f)
  local parts = ns.WindowTitle(f, L["Set up Vanguard"], { count = "", countUnder = true, escape = true,
    onClose = function(window) window:Hide() end })
  f.caption = parts.count
  f.crest = T.Crest(f, T.CREST.title)
  f.crest:SetPoint("LEFT", f.title, "RIGHT", T.SPACE.gap, 0)
end

-- The strip along the window's top, as tall as the title line, that takes the drag.
local function dragStrip(f)
  local strip = CreateFrame("Frame", nil, f)
  strip:SetPoint("TOPLEFT")
  strip:SetPoint("TOPRIGHT")
  strip:SetHeight(ns.DIALOG.head)
  strip:EnableMouse(true)
  strip:RegisterForDrag("LeftButton")
  return strip
end

-- Lets the window be dragged by its title line on every step, kept on the screen, so the frames under it (the Move
-- things step unlocks them) can be reached. Made before the title, so the close button sits above the strip.
local function makeMovable(f)
  f:SetMovable(true)
  f:SetClampedToScreen(true)
  f.drag = dragStrip(f)
  f.drag:SetScript("OnDragStart", ns.Guard("drag setup", function() f:StartMoving() end))
  f.drag:SetScript("OnDragStop", ns.Guard("drop setup", function() f:StopMovingOrSizing() end))
end

-- The window: a floating panel at the dialog alpha with a title and the step caption.
local function window()
  local f = T.Panel(CreateFrame("Frame", "Vanguard_Setup", UIParent), { alpha = T.ALPHA.dialog, shadow = true })
  f:SetPoint("CENTER")
  -- Above the unlock handles (DIALOG), so their labels and grid never draw over the steps.
  f:SetFrameStrata("FULLSCREEN_DIALOG")
  f:EnableMouse(true)
  makeMovable(f)
  addTitle(f)
  return f
end

-- Done or Skip setup: setup ran, so closing it now counts (done: it was Done, not Skip).
local function complete(done)
  state.complete, state.done = true, done == true
  frame:Hide()
end

-- The footer: Skip setup (first step only), then Back, then Next or Done, all the usual button width.
local function controls(f)
  f.next = W.Primary(f, L["Next"], function() S.Next() end)
  f.next:SetPoint("BOTTOMRIGHT", -PAD, PAD)
  f.back = W.Button(f, L["Back"], function() S.Back() end)
  f.back:SetPoint("RIGHT", f.next, "LEFT", -T.SPACE.gap, 0)
  f.skip = W.Button(f, L["Skip setup"], function() complete(false) end, STEP.skipWidth)
  f.skip:SetPoint("BOTTOMLEFT", PAD, PAD)
end

-- The modules whose settings the steps read (raid style, Calm HUD, button sizes), filled before setup's snapshot.
S.READ_FIRST = { "RaidFrames", "UnitFrames", "ActionBars" }

-- The profile in use and its settings as an export string (sorted, so the same settings give the same string), which
-- setup takes as it opens to tell at Done whether anything changed. What the steps read is read first (the unlock
-- options, and the settings of modules that may be off): a first read fills defaults into the profile, which is no change.
function settingsNow()
  ns.MoverOptions()
  ns.Settings("positions")
  for _, name in ipairs(S.READ_FIRST) do moduleSettings(name) end
  return ns.ProfileName() .. "\n" .. tostring(ns.ExportProfile())
end

-- Why setup offers a reload: Undo setup (the profile as it was is back), a module turned on, new raid tile sizes, or
-- Done after a change (so everything it set shows as it will from now on); nil otherwise, so a Done that kept
-- everything as it was ends without one.
local function reloadReason()
  if state.undone then return L["Setup was undone: the profile as it was is back."] end
  if state.reload then return L["Setup turned on a module that was off."] end
  if #state.switchedOff > 0 then return L["Setup switched modules off; some go only after a reload."] end
  if state.retile then return L["The new raid tile size shows after a reload."] end
  if state.role then return L["The layout's raid frame, raid aura and nameplate settings show after a reload."] end
  if state.complete and state.done and settingsNow() ~= state.before then return L["Setup is done."] end
end

-- Remembers that setup ran, on the account and for this character (dropping the backup an owed run
-- kept), and says how to run it again. Key setup's note for the next login (Modules/KeybindsWizard.lua) is left only
-- by the Combat step's "Key setup at your next login" row (Core/SetupGuide.lua), which starts off.
local function markDone()
  VanguardDB.setupDone, VanguardCharDB.setupDone, VanguardCharDB.pickProfile = true, true, nil
  ns.ReleaseBackup(VanguardCharDB.setupBackup)
  VanguardCharDB.setupBackup = nil
  ns.Chat(AGAIN)
  ns.Witness("2.2")
end

-- After a first run's Done: the question that suggests keeping a profile string outside the game.
S.EXPORT_ASK = L["Keep a copy of these settings outside the game? Export a profile string and save it somewhere safe; /vg import brings it back."]

-- Shows the whole profile's export string, selected to copy; with a reload owed, chat says to reload after.
local function exportNow(why)
  ns.ShowText(ns.ExportTitle(nil), ns.ExportProfile())
  if why then ns.Chat(why .. " " .. L["Type /reload once you've copied the string."]) end
end

-- After a first run's Done: asks whether to export a profile string, then offers the reload (when one is owed) on Not now.
local function suggestExport(why)
  ns.Ask(S.EXPORT_ASK, L["Export"], function() exportNow(why) end, function() if why then ns.OfferReload(why) end end)
end

-- What follows the end of setup: the export question after a first run's Done, else the reload offer when one is owed.
local function afterSetup(firstRun, why)
  if firstRun then return suggestExport(why) end
  if why then ns.OfferReload(why) end
end

-- The run ended: lets go of the backups it held, except the one on record while an owed run closed early keeps it
-- (VanguardCharDB.setupBackup: this profile's, or after a profile switch with no change since, the left profile's).
local function releaseBackups()
  local kept = state.owed and not state.complete and VanguardCharDB.setupBackup
  if state.backup ~= kept then ns.ReleaseBackup(state.backup) end
  for _, name in ipairs(state.heldBackups) do
    if name ~= kept then ns.ReleaseBackup(name) end
  end
  state.heldBackups = {}
end

-- Setup ended (Done, Skip setup, the close button or Escape): lock the frames; after Done or Skip
-- remember that setup ran, else (when it was owed) say it opens again; after a first run's Done (not an Undo:
-- there is nothing new to keep) suggest exporting a profile string; offer a reload when a module was turned on
-- or the raid tiles changed size.
-- A hide that comes down from UIParent (Alt-Z, a movie or a cinematic) leaves the wizard shown and is no end.
local function finished()
  frame:StopMovingOrSizing()
  if state.paused or frame:IsShown() then return end
  ns.SetupGuide.CancelUndo()
  if ns.Unlocked() then ns.Lock() end
  if state.complete then markDone() elseif state.owed then ns.Chat(LATER) end
  afterSetup(state.complete and state.owed and state.done and not state.undone, reloadReason())
  releaseBackups()
  state.reload, state.retile, state.role, state.backup, state.look, state.undone, state.scale = false, false, false, nil, false, false, nil
  for _, fn in ipairs(S.onEnd) do fn() end
end

-- Puts back what setup set beyond the profile's copy: the game's UI scale, and the modules the start choice switched off.
local function putRunBack()
  putScaleBack()
  putModulesBack()
end

-- Undo setup (the All set step): putBack (Core/SetupGuide.lua's) puts the guided rows back through their setters, so
-- the screen follows at once, then the profile as it was before this run's first change comes back (its frames keep
-- the new spots until the reload setup then offers), and setup ends as Done, so it doesn't open again. A backup
-- profile deleted during the run can't come back; chat says so and the end is an ordinary Done. In a fight it waits
-- for the fight to end, so it runs whole (a hidden setup, paused by the fight, ends here instead of coming back).
---@param putBack function
function S.Undo(putBack)
  if ns.InCombat() then return ns.OutOfCombat(function() S.Undo(putBack) end, "setup undo") end
  local hidden = not frame:IsShown()
  state.paused = false
  putBack()
  local restored = not state.backup or ns.CopyProfile(state.backup, state.backupOf) ~= false
  if not restored then ns.Chat(L["The backup profile is gone, so only the guided steps' settings went back."]) end
  putRunBack()
  state.undone = restored
  complete(true)
  if hidden then finished() end
end

-- Setup's own steps' builders, by key; the guided steps' pages are Core/SetupGuide.lua's.
local BUILDERS = { profile = profilePage, layout = layoutPage, screen = screenPage, look = lookPage, move = movePage }

-- A page per step, between the caption (under the welcome banner on the first step) and the footer, by key.
local function addPages(f)
  f.pages = {}
  f.banner = ns.Banner.Create(f, PAGE_W)
  f.banner:SetPoint("TOPLEFT", PAD, -TOP)
  for _, key in ipairs(PROFILE_STEPS) do
    f.pages[key] = CreateFrame("Frame", nil, f)
    f.pages[key]:SetPoint("TOPLEFT", f.banner, "BOTTOMLEFT")
    f.pages[key]:SetPoint("BOTTOMRIGHT", -PAD, FOOT)
    local builder = BUILDERS[key] or ns.SetupGuide.Build
    builder(f.pages[key], key)
  end
end

-- What Tab reaches in the wizard: the showing page's choices (and the layout step's one-click button), then Skip, Back
-- and Next.
local function focusList()
  local out = {}
  local page = frame.pages[state.order[state.step]]
  for _, b in ipairs(page and page.choices or {}) do out[#out + 1] = b end
  for _, b in ipairs(page and page.starts or {}) do out[#out + 1] = b end
  out[#out + 1] = page and page.oneClick
  for _, b in ipairs({ frame.skip, frame.back, frame.next }) do out[#out + 1] = b end
  return out
end

-- Builds the wizard once: the window (whose title line closes it on Escape), its controls and pages.
local function build()
  local f = window()
  controls(f)
  addPages(f)
  f:SetScript("OnHide", ns.Guard("finish setup", finished))
  ns.TabFocus(f, focusList)
  return f
end

-- Steps -----------------------------------------------------------------------------------

-- Skip shows on the first step only (Back's slot is empty there), as wide as its label needs (German at 130%), and
-- only while this run has changed nothing: after Back from a later step, Skip would end setup with the change kept.
local function showSkip(n)
  local fresh = n == 1 and not state.backup
  frame.skip:SetShown(fresh)
  if fresh then ns.WidenToLabel(frame.skip) end
end

-- Step n's caption and buttons: Back past the floor, Skip on the first step, Done on the last (All set).
local function showControls(n)
  local last = #state.order
  frame.caption:SetText(ns.Format(L["Step {step} of {count} · {name}"], { step = n, count = last, name = NAMES[state.order[n]] }))
  frame.back:SetShown(n > state.floor)
  showSkip(n)
  frame.next.text:SetText(n == last and L["Done"] or L["Next"])
end

-- Shows step n: its page, caption and buttons. The move step unlocks the frames.
local function showStep(n)
  local key = state.order[n]
  state.step = n
  ns.FocusClear(frame)
  for k, page in pairs(frame.pages) do page:SetShown(k == key) end
  showControls(n)
  if key == "move" then ns.Unlock() elseif ns.Unlocked() then ns.Lock() end
  ns.SetupGuide.Show(key)
  refresh()
end

-- What leaving a page applies (the look step applies as you click; the guided steps are Core/SetupGuide.lua's).
local LEAVE = {
  -- The profile choice, the layout, the screen preset.
  profile = function() S.ApplyProfile(state.profile) end,
  layout = function() S.ApplyLayout(state.layout) S.ApplyStart(state.start) end,
  screen = function() S.ApplyScreen(state.screen) end,
}

-- Next: applies what the page leaves behind (LEAVE, or a guided step's picks); on the last step it is Done.
function S.Next()
  local key = state.order[state.step]
  if LEAVE[key] then LEAVE[key]() else ns.SetupGuide.Leave(key) end
  if state.step == #state.order then return complete(true) end
  showStep(state.step + 1)
end

-- The screen choice setup suggests: your screen's preset, else Fit when it widens a narrow canvas, else Keep.
local function suggestedScreen()
  local detected = S.DetectScreen()
  if detected == "keep" and S.OfferFit() then return S.FIT.key end
  return detected
end

-- Use recommended for my role (the layout step): your role's layout, your screen's sizes and every guided step's
-- recommended switches at once (after the profile backup), then All set, which lists what changed and offers Undo setup.
function S.UseRecommended()
  state.layout, state.screen = S.GuessLayout(), suggestedScreen()
  S.ApplyLayout(state.layout)
  S.ApplyStart(state.start)
  S.ApplyScreen(state.screen)
  ns.SetupGuide.UseAll()
  showStep(#state.order)
  ns.Witness("33.1084")
end

-- Back one step (never before a profile this setup made).
function S.Back()
  showStep(math.max(state.step - 1, state.floor))
end

-- The step showing (1 to 9, or 10 with the profile step), or nil while setup is closed.
function S.Step()
  return frame and frame:IsShown() and state.step or nil
end

-- Opens setup once combat ends, however often it was asked for meanwhile.
function S.Defer()
  if waiting then return end
  waiting = true
  ns.Chat(L["Setup waits until the fight is over."])
  ns.OutOfCombat(function() waiting = false; S.Open() end)
end

-- The screen choice a run opens on: on the account's first run the one setup suggests (your screen's preset, or Fit on
-- a narrow canvas), so a player who presses Next through setup gets sizes for the screen; on any run again Keep.
local function startScreen()
  if VanguardDB.setupDone then return "keep" end
  return suggestedScreen()
end

-- A run's starting state: the steps (the profile step first for a new character), Keep and the screen it opens on,
-- nothing changed yet, the guided steps' picks (Core/SetupGuide.lua) and then the snapshot Done compares against.
local function startRun()
  local owe, pick = owed(), VanguardCharDB.pickProfile == true
  state.order, state.floor, state.owed, state.complete, state.profile = pick and PROFILE_STEPS or STEPS, 1, owe, false, "share"
  state.layout, state.screen, state.backup, state.look, state.undone, state.scale = "keep", startScreen(), nil, false, false, nil
  state.appliedLayout, state.appliedScreen, state.heldBackups, state.switchedOff, state.start = nil, nil, {}, {}, "all"
  state.reload, state.paused, state.done, state.role, state.retile = false, false, false, false, false
  ns.SetupGuide.Begin(not VanguardDB.setupDone)
  state.before, state.runProfile = settingsNow(), ns.ProfileName()
  state.spots, state.variantWas = ns.ExportProfile("layout"), T.Settings().variant
end

-- Whether a run is open: showing, or stepped aside for a fight.
local function runOpen()
  return frame ~= nil and (frame:IsShown() or state.paused)
end

-- Lets go of the marks that describe the old profile's changes (an owed reload stays owed); the theme variant the
-- All set list compares against is the new profile's. The old backup stays held
-- until the run ends (state.heldBackups), so a later change, back on that profile or not, backs up elsewhere; an owed
-- run keeps it on record (VanguardCharDB.setupBackup) until the new profile's first change takes its own.
local function forgetOldProfile()
  if state.backup then state.heldBackups[#state.heldBackups + 1] = state.backup end
  state.backup, state.backupOf = nil, nil
  state.layout, state.screen, state.look, state.undone, state.scale = "keep", startScreen(), false, false, nil
  state.appliedLayout, state.appliedScreen, state.variantWas = nil, nil, T.Settings().variant
  state.switchedOff, state.start = {}, "all"
end

-- Says in chat that the run started over on the profile now in use; the copy is named when the old run had made one.
local function sayRestarted(old, backup)
  local values = { profile = ns.ProfileName(), old = old, backup = backup }
  if not backup then
    return ns.Chat(ns.Format(L["The profile in use changed: setup starts over on {profile}. What it changed on {old} stays."], values))
  end
  ns.Chat(ns.Format(L["The profile in use changed: setup starts over on {profile}. What it changed on {old} stays, with its copy {backup}."], values))
end

-- The run's snapshots (what Done and the Frames moved line compare against), taken again once a profile switch that
-- restarted the run has finished: the listeners after setup's own and the switch itself (the modules it starts again)
-- fill defaults into a profile not used this session, which is no change.
local function snapshotAfterSwitch()
  if not runOpen() or ns.ProfileName() ~= state.runProfile then return end
  state.before, state.spots = settingsNow(), ns.ExportProfile("layout")
end

-- The profile in use changed under an open run (a spec change, /vg profile, the options window's picker): the run's
-- snapshot, picks and backup belonged to the old profile, so Undo setup would write them into the new one. The run
-- starts over on the profile now in use, which keeps what setup changed in the old one and its backup copy. A change
-- that keeps the name (Undo setup's own copy back, a fork setup made) is no switch.
local function restartOnProfile()
  if not runOpen() or ns.ProfileName() == state.runProfile then return end
  local old, backup = state.runProfile, state.backup
  forgetOldProfile()
  ns.SetupGuide.CancelUndo()
  ns.SetupGuide.Begin(not VanguardDB.setupDone)
  state.before, state.runProfile, state.spots = settingsNow(), ns.ProfileName(), ns.ExportProfile("layout")
  ns.Soon("setup snapshot after a switch", snapshotAfterSwitch)
  sayRestarted(old, backup)
  refresh()
end
ns.OnProfileChanged(ns.Guard("setup follows the profile in use", restartOnProfile))

-- Opens setup at step 1 (the profile step for a new character); in combat it waits. Keep my current layout is
-- picked, the first time too, so Vanguard starts from where you are; the screen step opens on your screen's sizes on
-- the account's first run and on Keep after that (startScreen), so clicking through a run again changes nothing; your
-- role's layout and your screen's preset are marked. The guided steps start their picks
-- (Core/SetupGuide.lua) before the snapshot Done compares against, since their first read fills defaults in. Already
-- open, it stays as it is (a restart would reset the run's backup and Back's floor).
function S.Open()
  if ns.InCombat() then return S.Defer() end
  if frame and frame:IsShown() then return end
  frame = frame or build()
  startRun()
  relabelSteps()
  T.OpenWindow(frame)
  showStep(1)
end

-- Combat ----------------------------------------------------------------------------------

-- The fight ended: bring setup back on the step it was on.
local function resume()
  if not state.paused then return end
  state.paused = false
  T.OpenWindow(frame)
  showStep(state.step)
end

-- A fight started with setup open: step aside, and come back through the combat queue when it ends.
local function pause()
  if not S.Step() then return end
  state.paused = true
  frame:Hide()
  ns.AfterCombat(resume, "setup")
end

ns.On("PLAYER_REGEN_DISABLED", pause)

-- A new character on an account that has run setup owes it, starting with which profile to use
-- (after Core/DB.lua's handler has read the saved tables).
ns.On("ADDON_LOADED", function(_, name)
  if name ~= ADDON or not ns.NewCharacter() or not VanguardDB.setupDone then return end
  VanguardCharDB.setupDone, VanguardCharDB.pickProfile = false, true
end)

-- A login while setup is owed (the account's first, a new character's, or after closing it early
-- or starting over) opens it, after the modules have built.
-- Not while the saved settings didn't load (Core/SettingsGuard.lua offers the restore; Start fresh opens setup).
-- The backup an owed setup kept (Start over's, or a run closed early) is held at login, so a reset or an import
-- before the next run's first change backs up elsewhere.
ns.On("PLAYER_LOGIN", function()
  ns.HoldBackup(keptBackup())
  if owed() and not ns.SettingsGuard.Lost() then S.Open() end
end)
