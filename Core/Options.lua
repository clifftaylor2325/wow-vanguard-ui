-- The options pages (/vg, or the addons button by the minimap): a page
-- per area, as tables of rows. Core/OptionsWindow.lua builds the window
-- from them. Most changes apply at once; the ones that rebuild frames
-- light up the reload notice. This file holds the shared helpers, the
-- General, Modules, Profiles and Feedback pages, and the page list; the
-- other pages' rows are in their own files (Core/OptionsFrames.lua,
-- OptionsBars.lua, OptionsQuests.lua, OptionsBags.lua, OptionsMap.lua,
-- OptionsChat.lua, OptionsGameWindows.lua, OptionsCooldowns.lua, OptionsTools.lua, OptionsTown.lua), which add them
-- with O.AddPage. A new setting goes in its area's file.

local ADDON, ns = ...

local L = ns.L

local T = ns.Theme

local O = {}

-- Functions told when the mouse enters or leaves an options row, fn(row, over) (over false also when the row hides
-- under the mouse): Point back (Modules/PointBack.lua) lights the row's frames.
O.ROW_HOVER = {}
ns.Options = O


-- Settings accessors ------------------------------------------------------------------

-- A module's settings in the active profile, with its defaults.
local function moduleSettings(name)
  local m = ns.GetModule(name)
  return ns.Settings(name, m and m.defaults or {})
end

-- A module's default for one setting (nil when it has none).
local function default(module, key)
  local m = ns.GetModule(module)
  return m and m.defaults and m.defaults[key]
end

-- Which setting a row's getter reads: get -> { module, key }. Weak keys, so a
-- page's rows can go. The window reads it (O.SettingOf) to tell what a row sets.
local settingOf = setmetatable({}, { __mode = "k" })

-- Notes that get reads `key` of `module` (a module's or another settings table's name); returns get.
function O.Tag(get, module, key)
  settingOf[get] = { module, key }
  return get
end

-- The module and key a tagged getter reads, or nil for anything else.
function O.SettingOf(get)
  local s = settingOf[get]
  if s then return s[1], s[2] end
end

-- get/set for one module setting, and its default (the window marks a changed
-- setting and can put it back).
local function setting(module, key)
  return O.Tag(function() return moduleSettings(module)[key] end, module, key),
    function(v) moduleSettings(module)[key] = v end,
    default(module, key)
end

-- The reload settings changed this session, by "module\0key": { module, value } (the value the module was built
-- with). The reload notice names their modules; a setting put back to that value drops out.
local reloadChanges = {}

-- Notes a reload setting changed from `before` to `after`: kept from its first change, forgotten once it is back.
local function noteReloadChange(module, key, before, after)
  local id = module .. "\0" .. key
  local first = reloadChanges[id] or { module = module, value = before }
  reloadChanges[id] = after ~= first.value and first or nil
end

-- A setter for a module setting that needs a reload: notes the change (the notice names the module until the
-- setting is back where the module was built with it), saves it with `set`, and shows the notice. `get` reads the
-- value now. The one way a reload row's setter is built, so Show bar n and the other rows behave alike.
---@param module string
---@param key string
---@param get function
---@param set function
---@return function
function O.ReloadSetter(module, key, get, set)
  return function(v) noteReloadChange(module, key, get(), v) set(v) O.ShowReloadNotice() end
end

-- get/set for a module setting that needs a reload: a change shows the reload notice, which names the module until
-- the setting is back where the module was built with it.
local function reloadSetting(module, key)
  local get, set, initial = setting(module, key)
  return get, O.ReloadSetter(module, key, get, set), initial
end

-- Setters made by O.RestartSetting -> their module (weak keys): such a row applies at once while its module is live.
local restartSetters = setmetatable({}, { __mode = "k" })

-- get/set for a setting that changes a live module's shape: the module is built again, out of combat
-- (ns.RestartModule). On a module that is not live it is a reload setting, so a row can move to it before its
-- module is converted. The caption keeps its " (reload)" words; the window tags the row only where the module is not
-- live (it then waits for a reload). A live rebuild queued by a fight shows no sign on the row.
---@param module string
---@param key string
function O.RestartSetting(module, key)
  local def = ns.GetModule(module)
  if not (def and def.live) then return reloadSetting(module, key) end
  local get, set, initial = setting(module, key)
  -- The value saved, then the module rebuilt with it.
  local restart = function(v) set(v) ns.RestartModule(module) end
  restartSetters[restart] = module
  return get, restart, initial
end

-- Whether a row's setter applies at once by rebuilding a live module (O.RestartSetting), so it needs no reload tag.
---@param set function|nil
---@return boolean
function O.AppliesLive(set)
  return set ~= nil and restartSetters[set] ~= nil
end

-- Marks a row whose setting applies on reload though its caption does not say so: the window gives it the reload tag
-- (and its tip, and a hit for the word "reload" in the search). Returns the row.
function O.ReloadRow(row)
  row.reload = true
  return row
end

-- Marks a row that only matters while the switch above it in its card is on (style guide G3): the window sets it one
-- step in and greys it while that switch is off. depth 2 hangs it on a dependent switch above it. Returns the row.
---@param row table
---@param depth number|nil
---@return table row
function O.Under(row, depth)
  row.under = depth or 1
  return row
end

-- True when a module was built this session and is still switched on, so its live callbacks have its settings to read.
local function moduleRunning(module)
  local def = ns.GetModule(module)
  return def ~= nil and def.enabled == true and ns.ModuleEnabled(module)
end

-- get/set for a module setting that applies at once (after() runs on each change), and its default.
-- A module that is off only saves the value: it applies when the module next runs.
local function liveSetting(module, key, after)
  local get, set, initial = setting(module, key)
  return get, function(v) set(v); if moduleRunning(module) then after() end end, initial
end

-- get/set for a module setting that applies at once by calling method (no arguments) on the module, when it runs.
local function liveMethod(module, key, method)
  return liveSetting(module, key, function() ns.GetModule(module)[method]() end)
end

-- get/set for an unlock-mode option (grid, snap), applied at once, and its default.
local function moverOption(key)
  return function() return ns.MoverOptions()[key] end, function(v) ns.MoverOptions()[key] = v end, ns.MoverDefault(key)
end

-- get/set for the unlock grid's switch, applied at once while frames are unlocked, and its default.
local function gridSwitch()
  -- Saves the switch and shows or hides the grid to match.
  local function set(on)
    ns.MoverOptions().grid = on
    ns.RefreshGrid()
  end
  return function() return ns.MoverOptions().grid end, set, ns.MoverDefault("grid")
end

-- get/set for the unlock grid's spacing, redrawn at once while frames are unlocked with the grid on, and its default.
local function gridSpacing()
  -- Saves the spacing and redraws the grid when it is showing.
  local function set(size)
    local o = ns.MoverOptions()
    o.gridSize = size
    if ns.Unlocked() and o.grid then ns.ShowGrid(size) end
  end
  return function() return ns.MoverOptions().gridSize end, set, ns.MoverDefault("gridSize")
end

-- The frame whose scale and opacity the Layout card's sliders set (the first mover until one is picked).
local function sizedMover()
  local list = ns.MoverList()
  for _, m in ipairs(list) do
    if m.key == O.sizedMover then return m.key end
  end
  return list[1] and list[1].key
end

local noteListed

-- Every movable frame as a { key, label } choice.
local function moverChoices()
  local out = {}
  for i, m in ipairs(ns.MoverList()) do out[i] = { m.key, m.label } end
  noteListed()
  return out
end

-- The General page is built again when the frames you can move change (a module switched on or off, settled by
-- ns.OnModulesChanged, or a frame registered or let go on its own: ns.OnMoversChanged), so the Frame to size choice
-- never offers a frame that is gone or misses a new one.
do
  -- The frames the Frame to size choice was built with; nil until General is built (nothing to build again then).
  local listed

  -- The movable frames' keys as one string.
  local function moverKeys()
    local keys = {}
    for i, m in ipairs(ns.MoverList()) do keys[i] = m.key end
    return table.concat(keys, ",")
  end

  -- Records the frames the Frame to size choice was built with, so the first change is compared with them.
  function noteListed() listed = moverKeys() end

  -- Builds the General page again when the frames you can move are not the ones it was built with (a page never
  -- built has nothing to build again: the page list no longer reads every page's rows on opening, G6).
  local function relist()
    local now = moverKeys()
    if listed == nil or now == listed then return end
    listed = now
    if O.Frame() then O.RebuildPage("general") end
  end

  ns.OnModulesChanged(relist)
  -- A settle pass or a profile switch lets go of and registers many movers in one frame: one rebuild, next frame.
  ns.OnMoversChanged(function() ns.Soon("frame to size", relist) end)
end

-- get/set for which frame the sliders size; picking one re-reads the sliders.
local function pickMover()
  return sizedMover, function(key) O.sizedMover = key; O.Refresh() end
end

-- get/set for the picked frame's scale (look = 1) or opacity (look = 2), applied at once; the default is 1.
local function moverLook(look, setter)
  return function() return (select(look, ns.MoverLook(sizedMover()))) end,
    function(v) local key = sizedMover() if key then setter(key, v) end end, 1
end

-- get/set for the picked frame's own width or height (dim), applied at once; locked (see
-- moverSizes) while it's matched to another frame's, or for a frame that sizes itself.
local function moverSize(dim)
  return function() return ns.MoverSize(sizedMover(), dim) end, function(v) ns.SetMoverSize(sizedMover(), dim, v) end
end

-- The slider for a frame's own width (up to 1200) or height (up to 80), in whole units; each frame keeps to its own range.
-- Locked, the slider says why (matched to another frame, or a frame that sizes itself).
local function moverSizes(dim, max, step)
  return { min = 2, max = max, step = step, locked = function() return ns.MoverSizeLock(sizedMover(), dim) end }
end

-- Page rows ---------------------------------------------------------------------------

-- A check row: { "check", label, get, set, default }.
local function check(text, get, set, initial)
  return { "check", text, get, set, initial }
end

-- The rows of b appended to a; returns a.
local function append(a, b)
  for _, row in ipairs(b) do a[#a + 1] = row end
  return a
end

-- Whether a module's visibility row applies now. A live module: while it runs (built and still switched on: one
-- switched off in a fight is still marked enabled until its stop runs). Any other: once built, because switched off
-- it stays on screen until the reload.
local function visibilityApplies(module)
  local def = ns.GetModule(module)
  if def and not def.live then return def.enabled == true end
  return moduleRunning(module)
end

-- Applies a module's visibility when its row applies.
local function applyVisibilityIfRunning(module)
  if visibilityApplies(module) then ns.GetModule(module).ApplyVisibility() end
end

-- Applies a module's visibility now when its row applies. One it does not apply to is asked again when the fight
-- ends: a module switched off and on again within one fight is never stopped, so nothing else would apply the row.
local function applyModuleVisibility(module)
  if visibilityApplies(module) then return ns.GetModule(module).ApplyVisibility() end
  ns.OutOfCombat(function() applyVisibilityIfRunning(module) end, "visibility row " .. module)
end

-- The visibility rows (Core/Visibility.lua) of a module's frame, applied at once
-- (when the module runs); unset, the setting is Always. modes: its choices (V.MODES unless given).
local function visibilityRows(caption, module, modeKey, whenKey, modes)
  local mode, when = ns.Visibility.Rows({
    caption = caption,
    tbl = function() return moduleSettings(module) end,
    modeKey = modeKey, whenKey = whenKey,
    after = function() applyModuleVisibility(module) end,
    initial = "always", modes = modes,
  })
  O.Tag(mode[4], module, modeKey)
  return mode, when
end

-- The helpers the area files build their rows with.
O.VisibilityRows = visibilityRows
O.ModuleSettings, O.Setting, O.ReloadSetting, O.LiveSetting, O.LiveMethod, O.Check, O.Append = moduleSettings, setting, reloadSetting, liveSetting, liveMethod, check, append

-- A module's rows on its page: rowsFn's rows where the client has the module (Core/Modules.lua, ns.ClientAllows),
-- none where it doesn't, so a WoW Forever-only module's switches never show on Retail.
function O.ModuleRows(name, rowsFn)
  if ns.GetModule(name) then return rowsFn() end
  return {}
end

-- get/set for a theme setting, and its default; changes apply on reload.
local function themeSetting(key)
  return O.Tag(function() return T.Settings()[key] end, "theme", key), function(v) T.Settings()[key] = v; O.NeedReload() end,
    T.DEFAULTS[key]
end

-- get/set for a theme setting that applies on reload, shown at once in the General page's sample.
local function previewedSetting(key)
  local get, set, initial = themeSetting(key)
  return get, function(v) set(v); T.Refresh() end, initial
end

-- get/set for a theme setting that applies at once (font, text size): every
-- styled text is re-fonted. Setting the same value again does nothing, so
-- dragging a slider only re-fonts when the value moves.
local function liveThemeSetting(key)
  return O.Tag(function() return T.Settings()[key] end, "theme", key), function(v)
    if T.Settings()[key] == v then return end
    T.Settings()[key] = v
    T.Refresh()
  end, T.DEFAULTS[key]
end

-- Whether the minimap is built in another shape than its settings now ask for: the map's shape is fixed when it is
-- built, so a variant that brings (or drops) the Classic look's round map shows on it only after a reload.
function O.MapShapeWaits()
  local MM = ns.GetModule("Minimap")
  return MM ~= nil and MM.round ~= nil and ns.ModuleLive("Minimap") and MM.IsRound(MM.settings) ~= MM.round
end

-- get/set for the theme variant, applied at once; when it turns Safer colours on or off (High contrast does),
-- the aura icons' type colours settle only after a reload, and when it changes the minimap's shape the map does,
-- so the options notice shows.
local function variantSetting()
  local get, set, initial = liveThemeSetting("variant")
  return get, function(v)
    local before = T.ColorAssist()
    set(v)
    if T.ColorAssist() ~= before or O.MapShapeWaits() then O.NeedReload() end
  end, initial
end

-- The built-in fonts and bar textures; the bar picker adds what LibSharedMedia shares (the font picker only the one in use).
local FONT_CHOICES = { { "", "Fira Sans Condensed" }, { "client", L["the game's font"] } }
-- The faction look: your faction's crest only (the default), the crest and heading font, or off.
local FACTION_LOOK = { { "crest", L["Crest only"] }, { "auto", L["Crest and heading font"] }, { "off", L["Off"] } }
-- The theme variants (#237), in display order.
local VARIANT_CHOICES = { { "default", L["Slate and brass"] }, { "contrast", L["High contrast"] }, { "vellum", L["Vellum and ink"] }, { "classic", L["Classic look"] }, { "midnight", L["Midnight"] }, { "obsidian", L["Obsidian"] }, { "moss", L["Moss"] }, { "ember", L["Ash and ember"] } }
-- Panel corners: rounded (the default) or square.
local CORNER_CHOICES = { { "rounded", L["Rounded"] }, { "square", L["Square"] } }
local BAR_TEXTURES = { { "vanguard", "Vanguard" }, { "soft", L["Soft"] }, { "flat", L["Flat"] } }
-- A share as a percent.
local function percent(v)
  return string.format("%d%%", math.floor(v * 100 + 0.5))
end

-- A frame's scale (50% to 200%) and opacity (10% to 100%), in steps of 5.
local MOVER_SCALES = { min = ns.MOVER_SCALE.min, max = ns.MOVER_SCALE.max, step = 0.05, format = percent }
local MOVER_ALPHAS = { min = ns.MOVER_ALPHA.min, max = ns.MOVER_ALPHA.max, step = 0.05, format = percent }
-- The unlock grid's spacing: 8 to 256 screen units (a plain number: a "px" value label overflows its box at 130% text), in steps of 8 (/vg grid takes any whole number in that range).
local GRID_SIZES = { min = ns.GRID_SIZE.min, max = ns.GRID_SIZE.max, step = 8, format = function(v) return tostring(math.floor(v)) end }
-- Text size: 70% to 130% in steps of 5.
local TEXT_SIZES = { min = T.TEXT_SCALE.min, max = T.TEXT_SCALE.max, step = 0.05, format = function(v) return string.format("%d%%", math.floor(v * 100 + 0.5)) end }

-- get/set for one of the HUD's shape settings (the HUD look, the shield corners switch: both reshape the unit frames),
-- applied at once out of combat. A pick made in a fight waits for it to end (the latest wins) and the row shows it
-- meanwhile, so the plates and the bars change together and a second click steps on from the pick.
local hudShapeSetting
do
  -- The HUD shape settings, and the pick waiting for the fight's end for each (a key, false for a switch off).
  local SHAPE_KEYS, queued = { "hudLook", "shield" }, {}

  -- Applies the picks that waited for the fight, in one repaint.
  local function applyQueued()
    local theme, changed = T.Settings(), false
    for _, key in ipairs(SHAPE_KEYS) do
      if queued[key] ~= nil and theme[key] ~= queued[key] then theme[key], changed = queued[key], true end
      queued[key] = nil
    end
    if changed then T.Refresh() end
  end

  -- Drops every waiting pick.
  local function forget()
    for _, key in ipairs(SHAPE_KEYS) do queued[key] = nil end
  end

  -- A pick made for one profile is not carried to another that takes over before the fight ends.
  ns.OnProfileChanged(forget)

  -- A theme reset made in a fight: the HUD shape in use is put back in the same frame (the plates and the bars stay
  -- together) and the reset's shape waits for the fight's end, replacing any pick made earlier in it.
  ---@param before table the HUD shape settings in use before the reset, by key
  function O.KeepLookInFight(before)
    forget()
    if not ns.InCombat() then return end
    for _, key in ipairs(SHAPE_KEYS) do
      if before[key] ~= T.DEFAULTS[key] then T.Settings()[key], queued[key] = before[key], T.DEFAULTS[key] end
    end
    if next(queued) then T.Refresh() ns.OutOfCombat(applyQueued, "HUD look") end
  end

  -- The HUD shape settings in use now, by key (for O.KeepLookInFight).
  function O.HudShape()
    local theme, out = T.Settings(), {}
    for _, key in ipairs(SHAPE_KEYS) do out[key] = theme[key] end
    return out
  end

  -- A HUD shape setting's value for its row: the pick waiting for the fight's end, else the value in use.
  local function shown(key)
    if queued[key] ~= nil then return queued[key] end
    return T.Settings()[key]
  end

  -- The row's getter, setter and default for a HUD shape setting.
  function hudShapeSetting(key)
    return O.Tag(function() return shown(key) end, "theme", key),
      function(v) queued[key] = v; ns.OutOfCombat(applyQueued, "HUD look") end, T.DEFAULTS[key]
  end
end

-- HUD, the HUD's shape: the HUD look (three notes: the loud looks, the quiet ones, Tabs) and the shield corners with its note.
local function hudRows()
  return {
    { "header", L["HUD"] },
    { "cycle", L["HUD look"], T.HudLookChoices(), hudShapeSetting("hudLook") },
    { "text", L["Shield: every unit frame a shield pointing away from you, the crest on a rail between your frame and your target's. Plain: flat frames."],
      "note" },
    { "text", L["Hairline: no plates, a brass line under each frame. Rimmed: rounded frames and tools with a two-line rim."], "note" },
    { "text", L["Tabs: square frames, each name on a tab over the frame's outer corner."], "note" },
    check(L["Shield corners on unit frames"], hudShapeSetting("shield")),
    { "text", L["With the Shield look, the cuts go to the cast bars and the bar plinth instead; Hairline and Rimmed ignore the switch."], "note" },
  }
end

-- get/set for the profile's HUD layout (Core/HudLayout.lua), applied at once out of combat. A pick made in a fight waits
-- for it to end (the latest wins) and the row shows it meanwhile, so a second click steps on from the pick, not the old layout.
local hudLayoutSetting
do
  local queued

  -- Applies the pick that waited for the fight.
  local function applyQueuedLayout()
    local pick = queued
    queued = nil
    if pick then ns.SetHudLayout(pick) end
  end

  -- A pick made for one profile is not carried to another that takes over (or is reset) before the fight ends.
  ns.OnProfileChanged(function() queued = nil end)

  -- The row's getter and setter: the queued pick (if any) or the layout in use.
  function hudLayoutSetting()
    return function() return queued or ns.HudLayout() end, function(v) queued = v; ns.OutOfCombat(applyQueuedLayout, "HUD layout") end
  end
end

-- HUD layout: where the frames around your character stand, with a note on the two walled layouts, and one on what
-- this screen lacks while the layout in force falls back to the Centered spots (Core/LayoutRoom.lua builds the page
-- again when that changes).
local function hudLayoutRows()
  local rows = {
    { "header", L["HUD layout"] },
    { "cycle", L["Where the frames stand"], ns.HudLayoutChoices(), hudLayoutSetting() },
    { "text",
      L["The keep: a wall at the foot of the screen. Standards: banners either side of you. A layout moves its frames; scale, opacity and size stay."],
      "note" },
  }
  local room = ns.LayoutRoom.Text(ns.HudLayout())
  if room then rows[#rows + 1] = { "text", room, "note" } end
  return rows
end

-- Look, the Shape group: variant, corners, panel texture and the ornaments.
local function lookShapeRows()
  local rows = {
    { "subhead", L["Shape"] },
    { "cycle", L["Theme variant"], VARIANT_CHOICES, variantSetting() },
    { "cycle", L["Corners"], CORNER_CHOICES, liveThemeSetting("corners") },
    { "cycle", L["Panel texture"], T.PanelTextureChoices(), liveThemeSetting("panelTexture") },
  }
  rows[#rows + 1] = check(L["Window ornaments"], liveThemeSetting("ornaments"))
  rows[#rows + 1] = { "text", L["A brass rule or corners on large windows."], "note" }
  return rows
end

-- Look, the Type group (font, text size, faction look), then the Shape group. A caption is a noun; what it needs
-- saying beyond that is a note row under it (the window shows it as the row's tooltip).
local function lookTextRows()
  local rows = {
    { "subhead", L["Type"] },
    { "cycle", L["Font"], T.FontChoices(FONT_CHOICES), liveThemeSetting("font") },
    { "slider", L["Text size"], TEXT_SIZES, liveThemeSetting("textScale") },
    { "cycle", L["Faction look"], FACTION_LOOK, liveThemeSetting("faction") },
  }
  for _, row in ipairs(lookShapeRows()) do rows[#rows + 1] = row end
  return rows
end

-- Look, the Screen group: the AFK scene and away board, pixel-perfect scale and the theme reset.
local function lookScreenRows()
  return {
    { "subhead", L["Screen"] },
    check(L["AFK scene"], setting("AfkScreen", "scene")),
    { "text", L["A painted scene behind the AFK screen: a keep for the Alliance, a red canyon for the Horde, a night camp otherwise."], "note" },
    check(L["Away board"], setting("AfkScreen", "board")),
    { "text", L["On the AFK screen, what happened while you were away: whispers, watched phrases, a group that fits you, auctions sold."], "note" },
    check(L["Pixel-perfect scale"], function() return T.Settings().pixelScale end,
      function(v) T.SetPixelScale(v); if not v then O.NeedReload() end end, T.DEFAULTS.pixelScale),
  }
end

-- The theme settings that show fully only after a reload (pixel-perfect's scale stays on screen until then; status
-- bars keep the Bar texture they were made with; sliced rings and sized icons are read as frames are built).
O.RELOAD_THEME = { "colorAssist", "colorAssistGame", "hudShadow", "pixelScale", "barTexture", "sliceRings", "sizedIcons" }

-- The reload-only theme settings' values now, in O.RELOAD_THEME's order, then whether Safer colours apply and
-- whether the minimap waits for a reload to take its shape (a variant can change both, and Reset theme puts the
-- variant back).
local function reloadThemeValues()
  local theme, out = T.Settings(), {}
  for i, key in ipairs(O.RELOAD_THEME) do out[i] = theme[key] end
  out[#out + 1] = T.ColorAssist()
  out[#out + 1] = O.MapShapeWaits()
  return out
end

-- Puts every theme setting back to its default (T.Reset); when that changed a reload-only one, the options
-- window shows its reload notice. Returns true then.
function O.ResetTheme()
  local before, shape = reloadThemeValues(), O.HudShape()
  T.Reset()
  O.KeepLookInFight(shape)
  local after = reloadThemeValues()
  for i, value in ipairs(before) do
    if value ~= after[i] then O.NeedReload() return true end
  end
  return false
end

-- Asks a question whose Yes changes the profile in use. It notes which profile was in use when asked: if another is in
-- use at Yes (a spec change, the header picker, /vg profile), nothing is changed, because the settings now in use are
-- not the ones the question was about.
function O.AskForProfile(question, yes, act, kind)
  local asked = ns.ProfileName()
  ns.Ask(question, yes, function()
    if ns.ProfileName() ~= asked then return ns.Chat(L["Nothing was reset: the profile in use changed. Ask again."]) end
    act()
  end, function() end, kind)
end

-- Asks before the whole theme goes back to its defaults (no copy is kept).
local function askResetTheme()
  local question = L["Reset the theme? Your accent, variant, fonts, text size and every other theme setting go back to the defaults. This can't be undone."]
  O.AskForProfile(question, L["Reset"], O.ResetTheme, "danger")
end

-- General, part one, the Look card in four groups: Colour (the sample, accent, safer colours), Type, Shape and Screen,
-- then the theme reset.
local function lookRows()
  local rows = { { "header", L["Look"] }, { "preview" }, { "subhead", L["Colour"] }, { "swatches" },
    check(L["Safer colours (reload)"], previewedSetting("colorAssist")),
    { "text", L["Friendly blue, neutral yellow, hostile vermilion, and colours for Magic, Curse, Disease and Poison that stay apart."], "note" },
    check(L["Follow the game's colour-blind mode (reload)"], previewedSetting("colorAssistGame")),
    { "text", L["Turns Safer colours on while the game's own colour-blind mode is on."], "note" } }
  append(append(rows, lookTextRows()), lookScreenRows())
  rows[#rows + 1] = { "button", L["Reset theme"], askResetTheme }
  return rows
end

-- Asks before every frame goes back to its default spot, size, scale and opacity (no copy is kept).
local function askResetPositions()
  local question = L["Put every frame back at its default spot? Saved positions, sizes and scales go, those of switched-off modules too. This can't be undone."]
  O.AskForProfile(question, L["Reset"], function() ns.ResetMovers("all"); O.Refresh() end, "danger")
end

-- General, part two: setup again, what's new in this version, and every frame back to its spot.
local function setupRows()
  return {
    { "header", L["Layout"] },
    { "subhead", L["Setup"] },
    { "text", L["Setup walks through layout, screen and look again; it starts on Keep, so it changes only what you pick (/vg setup)."] },
    { "button", L["Run setup"], function() O.Hide(); ns.Setup.Open() end },
    { "button", L["What's new"], function() O.Hide(); ns.WhatsNew.Open() end },
    { "button", L["Reset all positions"], askResetPositions },
  }
end

-- The Move frames button: the frames' handles, with the bar that brings the window back to the page it was on.
---@return table
function O.MoveFramesRow()
  return { "button", L["Move frames"], function() ns.UnlockFromOptions(O.current) end }
end

-- General, part three's What's this? (Modules/WhatsThis.lua): what it does and its button, greyed while it is off.
local function whatsThisRows()
  local words = L["Point at anything on screen to see what it is and open its settings (its key is under Vanguard in Key Bindings; /vg what)."]
  return {
    { "subhead", L["What's this?"] },
    { "text", words },
    { "button", L["What's this?"], function() ns.GetModule("WhatsThis").Start() end,
      function() return ns.ModuleLive("WhatsThis") end, why = O.NeedsModule("WhatsThis") },
  }
end

-- General, part three's Move in (Modules/MoveIn.lua): what it does and its button, greyed while it is off.
local function moveInRows()
  return {
    { "subhead", L["Move in"] },
    { "text", L["Coming from another UI? Point at each piece of it and Vanguard's piece takes that spot and size (/vg movein)."] },
    { "button", L["Move in"], function() ns.GetModule("MoveIn").Start() end,
      function() return ns.ModuleLive("MoveIn") end, why = O.NeedsModule("MoveIn") },
  }
end

-- Whether Postcard's buttons work: while its module runs.
local function postcardLive()
  return ns.ModuleLive("Postcard")
end

-- General, part three's Postcard (Modules/Postcard.lua): what it does and its two buttons, greyed while it is off.
local function postcardRows()
  local words = L["A clean picture with a caption, or your UI with chat, gold and names hidden (keys under Vanguard in Key Bindings; /vg postcard)."]
  return {
    { "subhead", L["Postcard"] },
    { "text", words },
    { "button", L["Take a postcard"], function() ns.GetModule("Postcard").Take("world") end, postcardLive, why = O.NeedsModule("Postcard") },
    { "button", L["Clean UI shot"], function() ns.GetModule("Postcard").Take("ui") end, postcardLive, why = O.NeedsModule("Postcard") },
    { "subhead", L["Graphics"] },
  }
end

-- General, part three: moving frames, What's this?, Move in, Postcard, then the graphics check, each under its label.
local function layoutRows()
  return append(append(setupRows(), {
    { "subhead", L["Moving frames"] },
    O.MoveFramesRow(),
    check(L["Show a grid while moving"], gridSwitch()),
    O.Under({ "slider", L["Grid spacing"], GRID_SIZES, gridSpacing() }),
    check(L["Snap to other frames"], moverOption("snap")),
    check(L["Handles in the game's Edit Mode too"], moverOption("editMode")),
    { "text", L["While moving frames, right-click one to anchor it to the screen or to another frame's side, for its exact offsets, scale and opacity, or to match its width or height to another frame's."] },
  }), append(append(append(whatsThisRows(), moveInRows()), postcardRows()), ns.Graphics.Rows()))
end

-- General, part four: one frame's scale, opacity and size.
local function sizeRows()
  return {
    { "subhead", L["One frame"] },
    { "cycle", L["Frame to size"], moverChoices(), pickMover() },
    { "slider", L["Its scale"], MOVER_SCALES, moverLook(1, ns.SetMoverScale) },
    { "slider", L["Its opacity"], MOVER_ALPHAS, moverLook(2, ns.SetMoverAlpha) },
    { "slider", L["Its width"], moverSizes("width", 1200, 2), moverSize("width") },
    { "slider", L["Its height"], moverSizes("height", 80, 1), moverSize("height") },
  }
end

-- General, bars: texture, smoothing, shadows under the HUD and round windows.
local function barRows()
  return {
    { "header", L["Bars"] },
    O.ReloadRow({ "cycle", L["Bar texture"], T.SharedChoices("statusbar", BAR_TEXTURES), previewedSetting("barTexture") }),
    check(L["Smooth health and power bars"], function() return T.Settings().smoothBars end, function(v) T.Settings().smoothBars = v end, T.DEFAULTS.smoothBars),
    check(L["Soft shadows under frames (reload)"], themeSetting("hudShadow")),
    check(L["Shadows around windows"], liveThemeSetting("windowShadow")),
  }
end

-- General, motion and sound.
local function motionRows()
  return {
    { "header", L["Motion and sound"] },
    check(L["Reduce motion (no fades or flashes)"], liveThemeSetting("reduceMotion")),
    check(L["State cues"], liveThemeSetting("motionCues")),
    check(L["Interface sounds"], function() return T.Settings().sounds end, function(v) T.Settings().sounds = v end, T.DEFAULTS.sounds),
  }
end

-- General: the settings-loss notice when there is one (Core/SettingsGuard.lua), look, HUD, bars, motion, the Calm HUD
-- (Core/OptionsFrames.lua), layout and frame sizes.
local function generalRows()
  local rows = append(ns.SettingsGuard.Rows(), lookRows())
  for _, card in ipairs({ hudRows(), barRows(), motionRows(), O.CalmRows(), layoutRows(), sizeRows(), hudLayoutRows() }) do append(rows, card) end
  return rows
end

-- Each module's name in the window and what it does (and what it needs, if anything).
O.MODULE_INFO = {
  UnitFrames = { L["Unit frames"], L["Player, target, target of target, focus, pet and party frames."] },
  CastBars = { L["Cast bars"], L["Your cast bar, and your target's and focus's."] },
  FrameAuras = { L["Target and focus auras"], L["Buffs and debuffs under the target and focus frames. Needs Unit frames."] },
  PlayerAuras = { L["Your buffs and debuffs"], L["Your own auras and weapon enchants, left of the minimap."] },
  ComboPoints = { L["Combo points"], L["Rogue and druid combo points above the player frame. Needs Unit frames."] },
  ClassBars = { L["Class bars"], ns.ClientData({
    forever = L["Shaman totems above the player frame, and druid mana in forms under it. Needs Unit frames."],
    retail = L["Above the player frame, your class resource (holy power, soul shards, chi, arcane charges, essence or runes) and shaman totems; under it, a Brewmaster's stagger and your mana while your power bar shows another power. Needs Unit frames."],
  }) },
  PowerTicks = { L["Power bar sparks"], L["The five-second rule and energy ticks on your power bar. Needs Unit frames."] },
  SwingTimer = { L["Swing timer"], L["A row per hand that swings, from WoW Forever's own swing events."] },
  UnitExtras = { L["Readouts"], L["Threat on your target, your pet's happiness, and a status chip for eating, drinking and missing buffs. Needs Unit frames."] },
  RaidFrames = { L["Raid frames"], L["Raid (and party) tiles sorted by group or role."] },
  RaidAuras = { L["Raid debuffs and HoTs"], L["Debuffs you can dispel, your heals over time and three indicator icons on the tiles. Needs Raid frames."] },
  RaidHealing = { L["Raid heals and aggro"], L["Incoming heals, shields, aggro and missing raid buffs. Needs Raid frames."] },
  RaidStatus = { L["Raid marks"], L["Range fade, raid icons, ready check, resurrection, leader. Needs Raid frames."] },
  MainTanks = { L["Main tank frames"], L["In a raid, the main tanks and assists as small tiles at the top left, with what each is targeting."] },
  PartyExtras = { L["Party pets and targets"], L["Small tiles for each party member's pet and target, above the party (switch it on under Unit frames)."] },
  GroupThreat = { L["Group threat"], L["A small panel of who in your group has the most threat on your target. Off until you switch it on (Unit frames); hides itself while the game hides threat values."] },
  RaidTools = { L["Raid tools"], L["For the leader and assistants: ready check, pull timer, role check, target icons and world markers."] },
  ClickCast = { L["Click casting"], L["Cast on a frame with a click or a hover key."] },
  ActionBars = { L["Action bars"], L["Eight bars with their own size, layout and visibility."] },
  SpecialBars = { L["Pet, stance and extra buttons"], L["Restyles the game's special buttons, places the pet and stance bars, and adds the vehicle exit."] },
  Minimap = { L["Minimap"], L["A square minimap with the zone and coordinates."] },
  Waypoints = { L["Waypoints"], L["/way puts a waypoint on the map for the game's arrow; your and the cursor's coordinates on the world map."] },
  BrokerStrip = { L["Broker strip"], L["Other addons' data feeds (LibDataBroker) along the top edge, the ones you pick."] },
  InfoStrip = { L["Info strip"], L["Durability, bag slots, fps, gold, ammo or soul shards, the time and the day and date with a calendar button, under the minimap, your XP and gold per hour while you level, and your DPS and its place if you like."] },
  AfkScreen = { L["AFK screen"], L["While you're away, the screen dims to a card with your character, zone, time away and XP."] },
  MenuStrip = { L["Menu and quest tracker"], L["The game's bag and menu buttons on framed slots in one corner bar, and the quest tracker under the info strip."] },
  Chat = { L["Chat"], L["Themed chat windows and tabs."] },
  Bags = { L["Bags"], L["One combined bag of cards by kind of item, your fresh loot on top, a meter of free slots and a Sort button."] },
  Merchant = { L["Merchant helpers"], L["Repair, sell gray items and your sell list, and buy in stacks."] },
  ChatExtras = { L["Chat extras"], L["Clickable web links in chat, and a Copy button for the recent chat."] },
  ChatWatch = { L["Chat watch"], L["A sound and a toast when a phrase you watch for is said in chat; click to whisper."] },
  ChatFilter = { L["Chat filter"], L["Gold selling, boosting, guild recruiting and repeated lines in Trade and the other channels go to a Filtered tab. Off until you switch it on (Chat)."] },
  ChatBubbles = { L["Chat bubbles"], L["Speech bubbles in the world on a flat panel, in the theme font (the game's own inside instances)."] },
  ChatHistory = { L["Chat history"], L["Your chat comes back after a /reload or the next login, each window in its own tab. Off until you switch it on (Chat)."] },
  ChatWindows = { L["Chat windows"], L["Each chat window's width, height and lock from the Chat page, floating windows moved with /vg unlock, and Find in chat."] },
  MinimapButtons = { L["Minimap drawer"], L["Other addons' minimap buttons gathered into a drawer beside the map. Needs Minimap."] },
  AutoAccept = { L["Auto-accept"], L["Accept summons and resurrections, and loot faster (each off until you switch it on)."] },
  Quiet = { L["Quiet the game"], L["Hide the red error line or the errors the action bar shows, and the zone names; decline duels, invites and friend requests; zoom further out."] },
  QuestDialog = { L["Quest dialog"], L["Talking to quest givers in Vanguard's own dialog: numbered lines, reward cards, keys 1-9 and Space."] },
  QuestTracker = { L["Quest tracker"], L["Your watched quests under the info strip: levels in difficulty colors, objectives, quest items, nearest first if you like."] },
  QuestLog = { L["Quest log"], L["Your quests by zone, each quest's text, objectives and rewards, with Track, Share, Abandon and Map."] },
  QuestHistory = { L["Quest history"], L["Remembers which of your characters turned in each quest; the quest dialog and quest log say so, and /vg quests history lists the latest."] },
  QuestAuto = { L["Quest automation"], L["Accept, turn in, pick the best-selling reward, skip chatter; each off until switched on."] },
  GameAlerts = { L["Game alerts"], L["Loss of control and the talking head in the Vanguard look, each in a spot you can move; Hardcore death notices restyled; a rare nearby announced and a soft tint round the screen edge at low health if you like."] },
  Errands = { L["Errands"], L["Train all at a trainer, keep items stocked from merchants, and time your flights."] },
  InstancePrep = { L["Instance prep"], L["A checklist of what's low (ammo, reagents, food, bandages, potions, your stock list) when you enter an instance or a ready check starts."] },
  TalentPlanner = { L["Talent planner"], L["Plan your talent points on the talents window before you have them: planned ranks on each talent, the next pick ringed, Spend planned buys them in order."] },
  GameTools = { L["The game's tools"], L["The game's Cooldown Manager and damage meter, restyled and placed to fit the layout."] },
  CooldownGaps = { L["Cooldown gaps"], L["A small row of icons for what the game's Cooldown Manager misses: on-use trinkets, items and spells you choose, the manager's own cooldowns if you like, pet abilities and totems (off until switched on)."] },
  CooldownGlow = { L["Cooldown Manager glow"], L["A glow on a Cooldown Manager icon when its aura is in its last part (30 % by default), for spells without the game's own pandemic flag (off until switched on)."] },
  CooldownKeys = { L["Cooldown Manager keys"], L["The key you press for each spell in the Cooldown Manager's essential and utility rows, as small text on its icon, read from Vanguard's action bars (off until switched on)."] },
  CraftQueue = { L["Craft queue"], L["A list of crafts to make, profession cooldowns across your characters and the recipes that pay best, from the auction prices (off until switched on; /vg craft)."] },
  MailTools = { L["Mail tools"], L["Search and filter the inbox beside the mail window, and presets that fill the Send Mail tab for your alts (off until switched on; /vg mail)."] },
  Rolls = { L["Roll tracker"], L["A small panel with the group's /roll results, highest first, and, when the game's loot history lists the drop, who rolled what on the items being rolled for."] },
  FightHistory = { L["Fight history"], L["Your DPS and place in each fight this session, as a strip of bars under the damage meter (off until switched on)."] },
  Meter = { L["Vanguard meter"], L["A flat panel with the top lines of the game's damage meter, as damage or healing per second, in class colors (off until switched on)."] },
  Windows = { L["Game windows"], L["Character, merchant, quest, loot, mail, guild, map, options and other game windows, their tabs, menus, popups and the breath bar in the Vanguard look."] },
  DataBars = { L["XP and reputation"], L["Thin experience and reputation bars."] },
  Tooltips = { L["Tooltips"], L["Themed tooltips in a movable corner."] },
  Inventory = { L["Inventory"], L["Remembers your characters' bags and bank; item tooltips say who else has the item."] },
  Upgrades = { L["Gear upgrades"], L["Compares gear with what you wear by stat weights for your class and role: a tooltip line, arrows in the bag and on quest rewards, and the auction house's Upgrades list."] },
  SpellRanks = { L["Spell ranks"], L["Notices older spell ranks on your bars and swaps them when you ask; remembers what trainers teach and at what level (both off until switched on)."] },
  VendorMemory = { L["Vendor memory"], L["Remembers what each merchant sells; tooltips and the stock list say where to buy."] },
  Places = { L["Places"],
    L["Remembers where each merchant, trainer, banker, auctioneer, flight master and mailbox you used stands; a Show button puts a waypoint there."] },
  TownRun = { L["Town run"], L["Your reasons to go to town, counted on the info strip, with a card at login, in town and on flights."] },
  LevelUpCard = { L["Level-up card"], L["After a level, out of a fight: trainer spells and cost, gear you hold and can now wear, talents, new dungeons."] },
  AfterTrainer = { L["After the trainer"], L["Leaving a trainer, or after a talent point: where each new spell or rank went, with Swap and Place."] },
  BestUse = { L["Best use"], L["One verdict per item: wear it, keep it, auction it, disenchant it or sell it, from your own prices and gear."] },
  FairTrade = { L["Fair trade"], L["A line under the trade window: what each side is worth at your prices, and a mark when the other side just changed."] },
  AuctionHelper = { L["Auction helper"], L["Shopping lists with Deals and Upgrades, a sell card that suggests an undercut and posts, prices in tooltips from your scans, and an undercut check on your auctions."] },
  Nameplates = { L["Nameplates"], L["Flat plates with levels, your debuffs, players' buffs, casts and threat."] },
  Situations = { L["Situations"], L["Different frame spots and settings for solo, party, raid, PvP, instance and resting (on Retail also Mythic+ and delves), applied out of combat."] },
}

-- Modules with their own switch inside (off by default): its setting keys (on if any is) and the page it is on.
-- Kept apart from O.MODULE_INFO, whose two-item lines the website reads.
O.MODULE_LINKS = {
  PartyExtras = { keys = { "show" }, page = "unitframes" },
  GroupThreat = { keys = { "show" }, page = "unitframes" },
  OfficerLoot = { keys = { "on" }, page = "tools" },
  ChatFilter = { keys = { "on" }, page = "chat" },
  ChatHistory = { keys = { "on" }, page = "chat" },
  CooldownGaps = { keys = { "on" }, page = "cooldowns" },
  CooldownGlow = { keys = { "glow" }, page = "cooldowns" },
  CooldownKeys = { keys = { "keys" }, page = "cooldowns" },
  CraftQueue = { keys = { "on" }, page = "town" },
  MailTools = { keys = { "on" }, page = "town" },
  SpellRanks = { keys = { "barNotice", "trainerMemory" }, page = "town" },
  Legacy = { keys = { "planner" }, page = "town" },
  FightHistory = { keys = { "strip", "recap" }, page = "tools" },
  Meter = { keys = { "on" }, page = "tools" },
}

-- A page's title in the list on the left (its key until its file has added it).
local function pageTitle(key)
  local title = key
  for _, page in ipairs(O.PAGES) do
    if page.key == key and page.title then title = page.title end
  end
  return title
end

-- "On, but its own switch is off (Combat tools)" while a linked module is on and every one of its own switches is off.
function O.OwnSwitchNote(name)
  local link = O.MODULE_LINKS[name]
  if not (link and ns.ModuleEnabled(name)) then return nil end
  local settings = moduleSettings(name)
  for _, key in ipairs(link.keys) do
    if settings[key] then return nil end
  end
  return ns.Format(L["On, but its own switch is off ({page})"], { page = pageTitle(link.page) })
end

-- A module's name as the window shows it.
function O.ModuleTitle(name)
  return (O.MODULE_INFO[name] or { name })[1]
end

-- A greyed button's reason (row.why, style guide C2) when the module it works through is off: where to turn it on.
---@param name string  the module
---@return function why
function O.NeedsModule(name)
  return function() return ns.Format(L["Turn on {name} on the Modules page to use this."], { name = O.ModuleTitle(name) }) end
end

-- Whether a module's row has a note beside its name: one with its own switch inside, one that goes on and off live
-- (its switch can wait for a fight), and one that needs another module.
function O.HasModuleNote(name)
  local def = ns.GetModule(name)
  return O.MODULE_LINKS[name] ~= nil or (def ~= nil and (def.live == true or def.requires ~= nil))
end

-- The note beside a module's name, or nil, most pressing first: its switch waits for the fight to end; it runs on
-- with a reload-only parent switched off until the reload; it needs a module that is off; its own switch is off.
function O.ModuleNote(name)
  if ns.ModuleAwaitsFight(name) then return L["Applies after the fight"] end
  local parent = ns.ModuleMissingParent(name)
  local values = { module = parent and O.ModuleTitle(parent) }
  if parent and ns.ModuleLive(name) then return ns.Format(L["Off with {module} after a reload"], values) end
  if parent then return ns.Format(L["Needs {module}"], values) end
  return O.OwnSwitchNote(name)
end

-- What the reload notice names: the modules whose switch or reload settings wait for a reload, by their window
-- names, in load order.
function O.ReloadWaiting()
  local waiting, out = {}, {}
  for _, name in ipairs(ns.ModulesWaiting()) do waiting[name] = true end
  for _, change in pairs(reloadChanges) do waiting[change.module] = true end
  for _, name in ipairs(ns.ModuleNames()) do
    if waiting[name] then out[#out + 1] = O.ModuleTitle(name) end
  end
  return out
end

-- The reload notice's words for what waits: nil for nothing, else up to two names and how many more.
function O.WaitingText(names)
  if #names == 0 then return nil end
  local values = { modules = table.concat({ names[1], names[2] }, ", "), count = #names - 2 }
  if #names <= 2 then return ns.Format(L["Waiting for a reload: {modules}"], values) end
  return ns.Format(L["Waiting for a reload: {modules} and {count} more"], values)
end

-- One module's switch, with its name and what it does. A live module's applies at once (Core/Modules.lua); any other
-- applies on reload, so it wears the reload tag, and one that says why (def.reload) has that as its tip. The reload
-- notice follows ns.ModulesWaiting, so switching back clears it.
local function moduleRow(name)
  local info, def = O.MODULE_INFO[name] or { name, "" }, ns.GetModule(name)
  return { "module", info[1], function() return ns.ModuleEnabled(name) end,
    function(v) ns.SetModuleEnabled(name, v) end, nil, info[2], name, reload = not def.live, tip = def.reload }
end

-- A module's switch on its own area page too (the auction house card's first row): the same row as on the Modules page.
O.ModuleRow = moduleRow

-- The Modules page's groups, in the nav's order: a title and the modules under it (a module in none is under "More").
O.MODULE_GROUPS = {
  { L["Unit frames"], { "UnitFrames", "CastBars", "FrameAuras", "PlayerAuras", "ComboPoints", "ClassBars", "PowerTicks", "SwingTimer", "UnitExtras", "PartyExtras", "GroupThreat", "MainTanks", "ClickCast", "Situations" } },
  { L["Raid frames"], { "RaidFrames", "RaidAuras", "RaidHealing", "RaidStatus", "RaidTools", "OfficerLoot" } },
  { L["Action bars"], { "ActionBars", "SpecialBars" } },
  { L["Map and info"], { "Minimap", "Waypoints", "MapLayers", "BrokerStrip", "InfoStrip", "MenuStrip", "MinimapButtons", "DataBars", "HudText" } },
  { L["Chat"], { "Chat", "ChatExtras", "ChatWatch", "ChatFilter", "ChatBubbles", "ChatHistory", "ChatWindows" } },
  { L["Quests"], { "QuestDialog", "QuestTracker", "QuestLog", "QuestAuto", "QuestArrow", "QuestGuide", "QuestMinimap", "Path", "Plan", "QuestHistory" } },
  { L["Game windows"], { "Windows", "Tooltips", "GameAlerts", "GameTools", "AfkScreen", "Coexist", "Quiet", "CharacterExtras" } },
  { L["Town and gear"], { "Bags", "Merchant", "AutoAccept", "Errands", "Inventory", "Upgrades", "VendorMemory", "Places", "TownRun", "LevelUpCard", "AfterTrainer", "BestUse", "Wanted", "FairTrade", "AuctionHelper", "CraftQueue", "MailTools", "SpellRanks", "TalentPlanner", "InstancePrep" } },
  { L["Combat tools"], { "Nameplates", "Rolls", "GroupBoard", "CooldownGaps", "CooldownGlow", "CooldownKeys", "FightHistory", "Meter" } },
}

-- Which modules the Modules page lists: all, the ones that are on, or the ones that are off.
O.moduleFilter = "all"
local MODULE_FILTERS = { { "all", L["All"] }, { "on", L["On"] }, { "off", L["Off"] } }

-- Whether the Modules page lists a module under the filter in use.
local function shownModule(name)
  return O.moduleFilter == "all" or (O.moduleFilter == "on") == ns.ModuleEnabled(name)
end

-- The modules of a group that exist and pass the filter, and every one of the group's that exists (for its count);
-- `listed` is marked with each one.
local function groupModules(names, listed)
  local have, out, all = {}, {}, {}
  for _, name in ipairs(ns.ModuleNames()) do have[name] = true end
  for _, name in ipairs(names) do
    if have[name] and not listed[name] then listed[name] = true all[#all + 1] = name end
  end
  for _, name in ipairs(all) do if shownModule(name) then out[#out + 1] = name end end
  return out, all
end

-- "10 of 11 on": how many of a group's modules are on, read afresh each time the window refreshes (style guide G5).
local function onCount(all)
  return function()
    local on = 0
    for _, name in ipairs(all) do if ns.ModuleEnabled(name) then on = on + 1 end end
    return ns.Format(L["{on} of {all} on"], { on = on, all = #all })
  end
end

-- Whether every module in the list is on.
local function allOn(names)
  for _, name in ipairs(names) do
    if not ns.ModuleEnabled(name) then return false end
  end
  return true
end

-- Turns every module of an area on or off through its own switch, as its row does: a live one at once (or when the
-- fight ends), any other at the reload. Turning on skips a module that needs one left off outside the area, as its own
-- row refuses to; the shown rows then read again, so their notes (Applies after the fight, Needs) follow.
local function setAll(names, on)
  for _, name in ipairs(names) do
    local blocked = on and ns.ModuleMissingParent(name) ~= nil
    if ns.ModuleEnabled(name) ~= on and not blocked then ns.SetModuleEnabled(name, on) end
  end
  O.RefreshShown()
  ns.Witness("33.1197")
end

-- Whether any module in the list goes on or off only at a reload (one not live), so the area's switch wears the tag.
local function anyReloadOnly(names)
  for _, name in ipairs(names) do
    if not ns.GetModule(name).live then return true end
  end
  return false
end

-- An area's switch, first under its title: on while every module in it is on; switching it turns them all on or off.
-- It wears the reload tag while a module in it waits for a reload to go on or off.
local function areaRow(title, all)
  local row = check(ns.Format(L["Every module in {area}"], { area = title }), function() return allOn(all) end, function(v) setAll(all, v) end)
  row.reload = anyReloadOnly(all)
  return row
end

-- A group's header, with how many of its modules are on, its switch for every module in it, and its modules' switches
-- (nothing when none pass the filter).
local function groupSection(title, names, all)
  local rows = {}
  if #names == 0 then return rows end
  rows[1] = { "header", title, count = onCount(all or names) }
  rows[2] = areaRow(title, all or names)
  for _, name in ipairs(names) do rows[#rows + 1] = moduleRow(name) end
  return rows
end

-- The modules in no group, in load order: those that pass the filter, and all of them (for the count).
local function otherModules(listed)
  local all = {}
  for _, name in ipairs(ns.ModuleNames()) do
    if not listed[name] then all[#all + 1] = name end
  end
  return groupModules(all, {})
end

-- The top of the Modules page (no heading of its own): what off means, and the filter, which sits in the page's bar
-- beside its title (style guide G5).
local function moduleTop()
  return {
    { "text", L["A module that's off builds nothing and costs nothing."] },
    { "cycle", L["Show"], MODULE_FILTERS, function() return O.moduleFilter end, function(v) O.moduleFilter = v O.RebuildPage("modules") end, bar = true },
  }
end

-- What the Modules page says when its Show choice leaves no module to list.
local MODULE_EMPTY = { on = L["No module is switched on."], off = L["No module is switched off."] }

-- The Modules page's empty state: what the list would hold, and the way back to every module.
local function moduleEmptyRows()
  return {
    { "text", MODULE_EMPTY[O.moduleFilter], "empty" },
    { "button", L["Show all modules"], function() O.moduleFilter = "all" O.RebuildPage("modules") end },
  }
end

-- One addon's skin switch: on unless /vg skins <addon> off; it applies after the reload (a skin runs once at login).
local function skinRow(skin)
  local name = skin.name
  return O.ReloadRow(check(ns.Format(L["Skin for {addon}"], { addon = name }),
    function() return ns.Settings("skins")[name] ~= false end, function(v) ns.Settings("skins")[name] = v O.NeedReload() end, true))
end

-- The skins other addons registered (Vanguard.RegisterSkin), a switch each; nothing when none did.
local function skinRows()
  local rows = {}
  for _, skin in ipairs(ns.SkinList()) do
    if #rows == 0 then rows[1] = { "header", L["Skins for other addons"] } end
    rows[#rows + 1] = skinRow(skin)
  end
  return rows
end

-- Modules: a filter, then one switch per module under the group (a nav page's name) it belongs to, or the empty
-- state when the filter leaves none.
local function moduleRows()
  local rows, listed = moduleTop(), {}
  local top = #rows
  for _, group in ipairs(O.MODULE_GROUPS) do rows = append(rows, groupSection(group[1], groupModules(group[2], listed))) end
  local more, all = otherModules(listed)
  rows = append(rows, groupSection(L["More"], more, all))
  return append(#rows > top and rows or append(rows, moduleEmptyRows()), skinRows())
end

-- "Spec 2 uses Healer." ("Primary talents use Healer." on WoW Forever) or why there's no spec profile.
local function specText()
  local spec = ns.SpecKey()
  if not spec then return L["No specialization yet."] end
  return ns.SpecUsesLine(spec, ns.SpecProfile(spec) or L["the character's profile"])
end

-- Every profile, with its buttons, then the box for a new one (Core/OptionsProfiles.lua).
local function profileListRows()
  local rows = { { "header", L["Your profiles"] } }
  for _, name in ipairs(ns.ProfileNames()) do rows[#rows + 1] = { "profile", name } end
  rows[#rows + 1] = { "newprofile" }
  return rows
end

-- "This character uses Default." or, with a switch staged, what it uses until the reload and after it.
local function currentProfileText()
  local later = ns.ProfileAfterReload()
  if not later then return ns.Format(L["This character uses {profile}."], { profile = ns.ProfileName() }) end
  return ns.Format(L["This character uses {profile} until you reload, then {next}."], { profile = ns.ProfileName(), next = later })
end

-- Yes to a reset: backs up and resets the profile that was asked about, then runs after(backup name).
local function resetAnswered(name, after)
  local backup = ns.BackupProfile()
  ns.Chat(ns.Format(L["Profile {profile} as it was is saved as profile {backup}."], { profile = name, backup = backup }))
  ns.ResetProfile()
  ns.Witness("4.8", type(VanguardDB.profiles[backup]) == "table", "the backup profile was not kept")
  after(backup)
end

-- Asks before a reset: what is lost (every setting in the profile in use, for every character
-- using it) and where its copy goes; yes backs it up, resets it and runs after(backup name).
local function confirmReset(what, yes, after)
  local name = ns.ProfileName()
  local q = L["{question} Every setting in profile {profile} goes back to Vanguard's defaults, for every character that uses it. A copy is kept as profile {backup}."]
  O.AskForProfile(ns.Format(q, { question = what, profile = name, backup = ns.BackupName(name) }), yes, function()
    resetAnswered(name, after)
  end, "danger")
end

-- Reset profile: after asking, the profile back to defaults (backed up first), applied on reload.
local function resetProfile()
  confirmReset(L["Reset this profile?"], L["Reset"], O.ProfileReplaced)
end
O.AskResetProfile = resetProfile

-- Start over: after asking, the profile back to defaults (backed up first), and setup opens after the reload that applies it.
-- Setup keeps that backup (Core/Setup.lua), so its first change doesn't copy the reset profile over it; it is held
-- (ns.HoldBackup) until then, so a reset or an import before the reload backs up elsewhere.
local function startOver()
  confirmReset(L["Start over?"], L["Start over"], function(backup)
    VanguardCharDB.setupDone, VanguardCharDB.setupBackup = false, backup
    ns.HoldBackup(backup)
    O.ProfileReplaced()
  end)
end

-- The Share card: export and import, and the settings and your character as plain text (Core/PlainExport.lua).
local function shareRows()
  return {
    { "header", L["Share"] },
    { "button", L["Export profile"], function() ns.ShowText(L["Vanguard export  Ctrl+C to copy"], ns.ExportProfile()) end },
    { "button", L["Choose what to export"], function() ns.ExportDialog() end }, { "button", L["Import"], function() ns.ImportDialog() end },
    { "button", L["Copy settings as text"], function() ns.PlainExport.CopySettings() end },
    { "button", L["Copy character as text"], function() ns.PlainExport.CopyCharacter() end },
  }
end

-- Profiles, part one: which profile, then actions grouped by what they cost (style guide G7): Share (export and import,
-- which keep everything) and Start again (each throws the profile's settings away, so each sits alone at the card's
-- left with the danger label, and asks first).
local function currentProfileRows()
  return append(append({ { "header", L["Profile"] }, { "text", currentProfileText } }, shareRows()), {
    { "header", L["Start again"] },
    { "button", L["Reset profile"], resetProfile, danger = true },
    { "button", L["Start over: reset and run setup"], startOver, danger = true },
  })
end

-- The "Use this profile for this spec" button: the selected profile becomes the spec's, and the reload is offered
-- when it takes over at the next login (as /vg spec does).
local function useForSpec()
  local name = ns.SelectedProfileName()
  ns.SetSpecProfile(name)
  ns.OfferSpecReload(name)
end

-- Profiles, part two: the spec profile (nothing on a client with no specializations).
local function specRows()
  if not ns.HasSpecs() then return {} end
  return {
    { "header", L["Specialization"] },
    { "text", specText },
    { "button", L["Use this profile for this spec"], useForSpec },
    { "button", L["Stop spec switching"], function() ns.SetSpecProfile(nil) end },
  }
end

-- Profiles: the settings-loss notice when there is one, export/import, reset, spec profiles, and every profile.
local function profileRows()
  local rows = append(append(ns.SettingsGuard.Rows(), currentProfileRows()), O.ChangeRows and O.ChangeRows() or {})
  return append(append(rows, specRows()), profileListRows())
end

-- Opens the feedback form (Core/Feedback.lua) on a kind, with the options window out of the way.
local function openFeedback(kind)
  return function() O.Hide(); ns.Feedback.Open(kind) end
end

-- Shows one of Vanguard's community links (ns.Feedback.COMMUNITY) in the copy box, titled with how to use it.
local function copyLink(title, key)
  return function() ns.ShowText(title, ns.Feedback.COMMUNITY[key]) end
end

-- Feedback: the in-game form for a bug or an idea and the plain /vg report.
local function feedbackFormRows()
  return {
    { "header", L["Feedback"] },
    { "text", L["A bug or an idea? The form asks what vanguardui.com/feedback asks, then makes one block to paste there; the site's form fills itself from it (/vg feedback does the same)."] },
    { "button", L["Report a bug"], openFeedback("bug") },
    { "button", L["Request a feature"], openFeedback("feature") },
    { "header", L["Just the report"] },
    { "text", L["What /vg status and /vg errors say, in one block to paste into the site's report box by hand (/vg report)."] },
    { "button", L["Copy a report"], function() SlashCmdList.VANGUARD("report") end },
  }
end

-- Feedback: the parts paused after repeated errors (Core/Events.lua), and a button that runs them again; none while none is.
local function pausedRows()
  if #ns.paused == 0 then return {} end
  local sites = {}
  for _, p in ipairs(ns.paused) do sites[#sites + 1] = tostring(p.where) end
  return {
    { "header", L["Paused after repeated errors"] },
    { "text", ns.Format(L["Paused after {count} failures, until you reload: {sites}. Resume them once the cause is fixed (/vg errors resume)."],
      { count = ns.ERROR_BUDGET, sites = table.concat(sites, ", ") }) },
    { "button", L["Resume paused parts"], ns.ResumePaused },
  }
end

-- The Feedback page is built again when how many parts are paused changes (a part paused, Resume), so it
-- never lists a part running again or misses one just paused.
do
  local pausedListed = 0
  ns.OnErrorsChanged(function()
    if #ns.paused == pausedListed then return end
    pausedListed = #ns.paused
    if O.Frame() then O.RebuildPage("feedback") end
  end)
end

-- Feedback, part two: the Discord server and the X account, each copied to paste into a browser.
local function communityRows()
  return {
    { "header", L["Community"] },
    { "text", ns.Format(L["News, help and other players: Vanguard's Discord server, and {handle} on X. Copy a link, then paste it into your browser."], { handle = ns.Feedback.COMMUNITY.handle }) },
    { "button", L["Copy Discord invite"], copyLink(L["Vanguard on Discord: Ctrl+C, then paste into your browser"], "discord") },
    { "button", L["Copy X link"], copyLink(L["Vanguard on X: Ctrl+C, then paste into your browser"], "x") },
  }
end

-- Feedback: the paused parts (when there are any), the form and the report, the bug log (Core/BugLog.lua), Safe start,
-- the community links, then Test mode (Core/TestMode.lua) on a tab of its own.
local function feedbackRows()
  local rows = append(append(append(pausedRows(), feedbackFormRows()), ns.BugLog.Rows()), ns.SafeStart.Rows())
  return append(append(rows, communityRows()), ns.TestMode.Rows())
end

-- Pages: key, title, nav icon (Media/Icons) and order in the nav (groups: under 30, under 90, the rest).
-- The pages that only name a key are filled in by their area's file (O.AddPage), in this order.
local PAGES = {
  { key = "general", title = L["General"], icon = "NavGeneral", order = 10, rows = generalRows },
  { key = "modules", title = L["Modules"], icon = "NavModules", order = 20, rows = moduleRows },
  { key = "unitframes" },
  { key = "raid" },
  { key = "actionbars" },
  { key = "quests" },
  { key = "bars" },
  { key = "map" },
  { key = "chat" },
  { key = "windows" },
  { key = "cooldowns" },
  { key = "tools" },
  { key = "town" },
  { key = "profiles", title = L["Profiles"], icon = "NavProfiles", order = 90, rows = profileRows },
  { key = "feedback", title = L["Feedback"], icon = "NavFeedback", order = 100, rows = feedbackRows },
}
O.PAGES = PAGES

-- Adds a page from another file (e.g. a module's own options): key, title, icon, order, rows.
-- A page whose key the list above names takes that place.
function O.AddPage(page)
  for i, p in ipairs(PAGES) do
    if p.key == page.key then PAGES[i] = page return end
  end
  PAGES[#PAGES + 1] = page
end

-- The rows before a page's first header: its lead, which stays above the tabs.
local function leadRows(rows)
  local lead = {}
  for _, row in ipairs(rows) do
    if row[1] == "header" then break end
    lead[#lead + 1] = row
  end
  return lead
end

-- The page's own rows with the added ones after them, or (first) after the page's lead and before its first card.
local function withAdded(own, added, first)
  if not first then return append(own, added) end
  local lead = leadRows(own)
  for i = #lead + 1, #own do added[#added + 1] = own[i] end
  return append(lead, added)
end

-- Adds rows from another file to a page: rowsFn() runs each time the page is built, its rows
-- after the page's own (first: before its first header, so the page's untitled lead stays above the
-- tabs and the added card is the first tab). A key with no page is left alone.
function O.AddRows(key, rowsFn, first)
  for _, page in ipairs(PAGES) do
    if page.key == key then
      local own = page.rows
      -- The page's own rows with the added ones before or after them.
      page.rows = function() return withAdded(own(), rowsFn(), first) end
    end
  end
end

-- The addons button's click, hover and leave run under ns.Guard: the game calls these three globals
-- without a pcall, so an error would skip the error badge and /vg errors.
do
  -- The addons button by the minimap: left-click options, right-click move frames.
  local function click(_, button)
    if button == "RightButton" then
      if ns.Unlocked() then ns.Lock() elseif not ns.Unlock() then ns.Chat(L["Not in a fight: try again after it."]) end
    else
      O.Toggle()
    end
  end

  -- The addons button's tooltip: Vanguard's version, what each click does, and the errors caught this session.
  local function enter(_, button)
    if not GameTooltip then return end
    GameTooltip:SetOwner(button, "ANCHOR_LEFT")
    GameTooltip:SetText(ns.Format(L["Vanguard {version}"], { version = ns.AddonVersion() }))
    GameTooltip:AddLine(L["Left-click: options · Right-click: move frames (out of combat)"], T.RGB("text2"))
    local n = ns.LoudErrorCount()
    local caught = n == 1 and L["1 error caught this session (/vg errors)"] or L["{count} errors caught this session (/vg errors)"]
    if n > 0 then GameTooltip:AddLine(ns.Format(caught, { count = n }), T.RGB("bad")) end
    GameTooltip:Show()
  end

  -- Hides the addons button's tooltip, only while it is still the button's (another addon may own it by now).
  local function leave(_, button)
    if GameTooltip and GameTooltip:GetOwner() == button then GameTooltip:Hide() end
  end

  Vanguard_OnAddonCompartmentClick = ns.Guard("addons button click", click)
  Vanguard_OnAddonCompartmentEnter = ns.Guard("addons button hover", enter)
  Vanguard_OnAddonCompartmentLeave = ns.Guard("addons button leave", leave)
end
