-- /vg graphics: a check of this computer and screen, and what it suggests. It
-- reads the graphics card the game sees (dedicated or low-power), the Graphics
-- Quality the game itself recommends for this computer (the slider's default,
-- which the game works out from the hardware), the Graphics Quality and render
-- scale in use and the screen size, measures the frame rate for a few seconds
-- (out of combat), and suggests a Graphics Quality and the setup sizes for the
-- screen. /vg graphics apply then sets them as the game's Options do: every
-- detail setting from the game's own table for that step, then Graphics Quality
-- itself, the render scale on a slow 4K screen, and setup's screen sizes. The
-- settings it changes are kept, so /vg graphics undo puts them back.

local ADDON, ns = ...
local L = ns.L

local G = {}
ns.Graphics = G

-- How many readings a check takes (one a second), the frame rates under which it suggests two steps
-- lower and from which one step higher, the highest step it suggests on a low-power (built-in) graphics
-- chip (0 to 9, shown as 1 to 10), and the screen height from which a lower render scale helps more.
G.TICKS, G.LOW, G.HIGH, G.LOW_POWER_MAX, G.TALL = 5, 30, 60, 4, 2000

-- The detail settings the game's Graphics Quality slider sets, with each one's lowest step
-- (Options → Graphics; particle density never goes under 1 there).
G.DETAILS = {
  graphicsShadowQuality = 0, graphicsLiquidDetail = 0, graphicsParticleDensity = 1, graphicsSSAO = 0,
  graphicsDepthEffects = 0, graphicsComputeEffects = 0, graphicsOutlineMode = 0, graphicsTextureResolution = 0,
  graphicsSpellDensity = 0, graphicsProjectedTextures = 0, graphicsViewDistance = 0,
  graphicsEnvironmentDetail = 0, graphicsGroundClutter = 0, graphicsPBRLiquidDetail = 0, graphicsLightMode = 0,
}
-- The details the game's slider sets only on hardware that supports them: each one's C_VideoOptions check.
G.DETAIL_SUPPORT = {
  graphicsPBRLiquidDetail = "IsPBRWaterSupported", graphicsLightMode = "IsSecondaryLightingSupported",
  graphicsSpellDensity = "IsSpellVisualDensitySystemSupported",
}
-- Forever's GraphicsOverrides.lua also sets outline mode only where the card supports it (Retail always does).
G.FOREVER_SUPPORT = { graphicsOutlineMode = "IsOutlineModeSupported" }
-- The render scale the 4K tip suggests.
G.RENDER = 0.8

-- The check under way: its timer and the readings so far.
local run

-- The client's getter for a setting's current value, or nil.
local function cvarGet()
  return (C_CVar and C_CVar.GetCVar) or _G.GetCVar
end

-- The client's getter for a setting's default value, or nil.
local function cvarDefaultGet()
  return (C_CVar and C_CVar.GetCVarDefault) or _G.GetCVarDefault
end

-- A setting read by `get` as a number, or nil when there is no getter, it fails or the answer is not a number.
---@param get function|nil
---@param name string
---@return number|nil
local function readNumber(get, name)
  if type(get) ~= "function" then return nil end
  local ok, v = pcall(get, name)
  return ok and tonumber(v) or nil
end

-- A client setting's current value as a number, or nil when the client can't say.
---@param name string
---@return number|nil
function G.Setting(name)
  return readNumber(cvarGet(), name)
end

-- A client setting's default as a number, or nil when the client can't say. Without a default getter the
-- current value is read, as Vanguard has always done.
---@param name string
---@return number|nil
function G.DefaultSetting(name)
  return readNumber(cvarDefaultGet() or cvarGet(), name)
end

-- The graphics card the game lists first, as { name, lowPower }, or nil when the client can't say.
function G.Card()
  local get = C_VideoOptions and C_VideoOptions.GetGxAdapterInfo
  local ok, list = pcall(type(get) == "function" and get or error)
  local card = ok and type(list) == "table" and list[1]
  if type(card) ~= "table" or type(card.name) ~= "string" then return nil end
  return { name = card.name, lowPower = card.isLowPower == true }
end

-- The frame rate now, or nil when the client can't say.
local function framerate()
  local get = _G.GetFramerate
  return type(get) == "function" and ns.PlainNumber(get()) or nil
end

-- The Graphics Quality step (0 to 9) to suggest: the game's own recommendation (else the one in use),
-- two below the one in use under G.LOW fps, one above it from G.HIGH, never above G.LOW_POWER_MAX on a
-- low-power chip.
---@param avg number
---@param quality number
---@param recommended number|nil
---@param lowPower boolean
---@return number
function G.Suggest(avg, quality, recommended, lowPower)
  local q = recommended or quality
  if avg < G.LOW then q = math.min(q, quality - 2) elseif avg >= G.HIGH then q = math.max(q, quality + 1) end
  if lowPower then q = math.min(q, G.LOW_POWER_MAX) end
  return math.max(0, math.min(9, q))
end

-- What the check says about Graphics Quality: lower it, raise it, or leave it (steps shown as 1 to 10).
---@param avg number
---@param quality number|nil
---@param recommended number|nil
---@param lowPower boolean
---@return string
function G.Advice(avg, quality, recommended, lowPower)
  if not quality then return L["Graphics Quality can't be read on this client; if the game feels slow, lower it in Options → Graphics."] end
  local q = G.Suggest(avg, quality, recommended, lowPower)
  if q < quality then return ns.Format(L["Suggested: lower Graphics Quality to {step} in Options → Graphics (the slider sets every detail for you)."], { step = q + 1 }) end
  if q > quality then return ns.Format(L["Suggested: Graphics Quality {step} in Options → Graphics; this computer has room for it."], { step = q + 1 }) end
  return L["Your Graphics Quality suits this computer and screen."]
end

-- A tip for a tall (4K) screen that runs slow: the render scale saves the most there.
function G.RenderTip(avg, h, render)
  if avg >= G.LOW or (tonumber(h) or 0) < G.TALL or not render or render < 0.9 then return nil end
  return L["On a 4K screen, Render Scale 80% in Options → Graphics helps the frame rate most, with little change in sharpness."]
end

-- The screen's size in pixels, or 0, 0 when the client can't say.
function G.ScreenSize()
  local get = _G.GetPhysicalScreenSize
  if type(get) ~= "function" then return 0, 0 end
  local w, h = get()
  return tonumber(w) or 0, tonumber(h) or 0
end

-- The screen choice setup's Screen step suggests (Core/Setup.lua): the preset for this screen, else Fit on a canvas
-- narrower than the layout is made for; nil when it suggests neither.
---@return string|nil
function G.FitChoice()
  local S = ns.Setup
  local key = S.DetectScreen()
  if S.ScreenPreset(key) then return key end
  if S.OfferFit() then return S.FIT.key end
end

-- What setup offers for this screen (G.FitChoice) in words; nil when it offers neither.
local function screenSizes(S)
  local key = G.FitChoice()
  if key == S.FIT.key then
    return ns.Format(L["Fit my screen (UI scale {scale}%)"], { scale = math.floor(S.FitScale() * 100 + 0.5) })
  end
  local p = key and S.ScreenPreset(key)
  if p then return ns.Format(L["the {screen} sizes (UI scale {scale}%)"], { screen = p.text, scale = math.floor(p.ui * 100 + 0.5) }) end
end

-- The screen line: its size and the sizes setup suggests for it, or that setup has none for it.
function G.ScreenLine()
  local w, h = G.ScreenSize()
  local sizes = screenSizes(ns.Setup)
  if not sizes then
    return ns.Format(L["Screen {width} x {height}: setup has no sizes of its own for this screen; yours stay as they are."], { width = w, height = h })
  end
  return ns.Format(L["Screen {width} x {height}: setup suggests {sizes}; /vg setup, then Screen, applies it."], { width = w, height = h, sizes = sizes })
end

-- The average of a list of numbers.
local function average(list)
  local sum = 0
  for _, v in ipairs(list) do sum = sum + v end
  return sum / #list
end

-- A Graphics Quality step (0 to 9) as the slider shows it (1 to 10), or "unknown".
local function step(v)
  return v and tostring(v + 1) or L["unknown"]
end

-- The graphics card's name and kind ("Radeon 780M (built-in, low power)"), or "unknown".
local function cardText(card)
  if not card then return L["unknown"] end
  return ns.Format(card.lowPower and L["{name} (built-in, low power)"] or L["{name} (dedicated)"], { name = card.name })
end

-- The computer line: the graphics card, the game's recommended Graphics Quality and the one in use, and the render scale.
local function computerLine(card, quality, recommended, render)
  local scale = render and (math.floor(render * 100 + 0.5) .. "%") or L["unknown"]
  return ns.Format(L["Graphics card: {card}. Graphics Quality {quality} of 10 (the game recommends {recommended} for this computer), render scale {scale}."],
    { card = cardText(card), quality = step(quality), recommended = step(recommended), scale = scale })
end

-- Keeps what the check suggests for /vg graphics apply: a Graphics Quality step (when it differs
-- from the one in use), a render scale (when the 4K tip shows) and setup's screen preset.
local function remember(avg, quality, recommended, lowPower, tip)
  local q = quality and G.Suggest(avg, quality, recommended, lowPower)
  G.last = { quality = q ~= quality and q or nil, render = tip and G.RENDER, screen = ns.Setup.DetectScreen() }
  ns.Options.Refresh()
end

-- Prints the result: the frame rate, the computer, the suggestion, the screen and, on a slow 4K screen, the render scale tip.
local function report(avg, n)
  local card, quality, recommended, render = G.Card(), G.Setting("graphicsQuality"), G.DefaultSetting("graphicsQuality"), G.Setting("renderScale")
  local lowPower, tip = card ~= nil and card.lowPower, G.RenderTip(avg, select(2, G.ScreenSize()), render)
  ns.Chat(ns.Format(L["Frame rate: {fps} fps on average over {seconds} s."], { fps = math.floor(avg + 0.5), seconds = n }))
  ns.Chat(computerLine(card, quality, recommended, render))
  ns.Chat(G.Advice(avg, quality, recommended, lowPower))
  ns.Chat(G.ScreenLine())
  if tip then ns.Chat(tip) end
  remember(avg, quality, recommended, lowPower, tip)
  ns.Chat(L["/vg graphics apply sets these for you; /vg graphics undo puts your settings back."])
end

-- Ends the check and reports it (or says it has no readings).
local function finish()
  local r = run
  run = nil
  r.ticker:Cancel()
  if #r.fps == 0 then return ns.Chat(L["Frame rate check: no readings (none are taken in a fight). Try again after it."]) end
  report(average(r.fps), #r.fps)
  ns.Witness("1.5a")
end

-- One timer call: a reading (none in combat), and the end of the check after the last.
local function tick()
  run.ticks = run.ticks + 1
  local fps = not ns.InCombat() and framerate()
  if fps then run.fps[#run.fps + 1] = fps end
  if run.ticks >= G.TICKS then finish() end
end

-- The client's setting writer, or nil.
local function setter()
  local set = (C_CVar and C_CVar.SetCVar) or _G.SetCVar
  return type(set) == "function" and set or nil
end

-- Keeps a setting's value in undo before its first change (false when the client can't say).
local function keep(undo, name)
  if undo[name] ~= nil then return end
  local get = cvarGet()
  local ok, v = pcall(type(get) == "function" and get or error, name)
  undo[name] = ok and v ~= nil and tostring(v) or false
end

-- Sets one setting, first keeping its old value in undo; false when the client refuses it.
local function put(set, undo, name, value)
  keep(undo, name)
  local ok, took = pcall(set, name, tostring(value))
  return ok and took ~= false
end

-- A detail setting's value for a Graphics Quality step from the game's own table, or nil.
local function detailFor(name, q)
  local get = _G.GetGraphicsCVarValueForQualityLevel
  local ok, v = pcall(type(get) == "function" and get or error, name, q, false)
  v = ok and tonumber(v)
  return v and math.max(G.DETAILS[name], v) or nil
end

-- A detail's C_VideoOptions check name: the shared one, or on Forever the extra ones, else nil.
local function checkFor(name)
  return G.DETAIL_SUPPORT[name] or (ns.IsForever() and G.FOREVER_SUPPORT[name]) or nil
end

-- Whether the game's slider sets this detail on this computer (the details with no check always are).
local function supported(name)
  local check = checkFor(name)
  if not check then return true end
  local f = C_VideoOptions and C_VideoOptions[check]
  local ok, yes = pcall(type(f) == "function" and f or error)
  return ok and yes == true
end

-- Sets a Graphics Quality step as the game's Options do: each detail from its table, then the step itself.
local function setQuality(set, undo, q)
  for name in pairs(G.DETAILS) do
    local v = supported(name) and detailFor(name, q)
    if v then put(set, undo, name, v) end
  end
  return put(set, undo, "graphicsQuality", q)
end

-- Sets the suggested Graphics Quality and render scale; false when the client refused Graphics Quality.
local function setAll(set, undo, last)
  local ok = not last.quality or setQuality(set, undo, last.quality)
  if last.render then put(set, undo, "renderScale", last.render) end
  return ok
end

-- This computer's own notes (VanguardDB.client, shared by every profile): the settings apply changed
-- are the game's, which outlive any profile, so their undo record is kept here, not per profile.
local function clientNotes()
  return type(VanguardDB) == "table" and VanguardDB.client or {}
end

-- The record an older version kept in one profile (Graphics.undo, read raw so no profile is filled in), or nil.
local function profileUndo(name)
  local profile = VanguardDB.profiles[name]
  local undo = type(profile) == "table" and type(profile.Graphics) == "table" and profile.Graphics.undo
  return type(undo) == "table" and undo or nil
end

-- The record an older version kept: the active profile's, else the first other profile's that has one, or nil.
local function legacyUndo()
  local undo = profileUndo(ns.ProfileName())
  for _, name in ipairs(ns.ProfileNames()) do
    undo = undo or profileUndo(name)
  end
  return undo
end

-- Drops the old per-profile record from every profile.
local function clearProfileUndo()
  for _, profile in pairs(VanguardDB.profiles) do
    if type(profile) == "table" and type(profile.Graphics) == "table" then profile.Graphics.undo = nil end
  end
end

-- Moves the record an older version kept in a profile (Graphics.undo) to the notes, unless they hold one.
local function adoptProfileUndo()
  local notes = clientNotes()
  if type(notes.graphicsUndo) ~= "table" then notes.graphicsUndo = legacyUndo() end
  clearProfileUndo()
end

-- The kept settings: those from an earlier apply not yet undone stay, so undo goes back to before the first.
local function undoTable()
  adoptProfileUndo()
  local notes = clientNotes()
  notes.graphicsUndo = type(notes.graphicsUndo) == "table" and notes.graphicsUndo or {}
  return notes.graphicsUndo
end

-- Keeps Vanguard's pixel-perfect scale as it was before the first apply (a screen's sizes turn it off).
local function keepPixel(undo)
  if undo.pixel ~= nil then return end
  local theme = ns.Theme.Settings()
  undo.pixel = { on = theme.pixelScale == true }
end

-- Turns Vanguard's pixel-perfect scale back on, with the multiple for the screen, when it was on before the first apply.
local function restorePixel(kept)
  if type(kept) ~= "table" or not kept.on then return end
  ns.Theme.Settings().pixelMultiple = 0
  ns.Theme.SetPixelScale(true)
end

-- What apply changed, in one line.
local function appliedLine(last, ok)
  local q = last.quality and (ok and ns.Format(L["Graphics Quality {step}"], { step = last.quality + 1 }) or L["not Graphics Quality (the client refused it)"])
  local parts = { q or L["Graphics Quality as it was"], last.render and L["Render Scale 80%"] or nil }
  if ns.Setup.ScreenPreset(last.screen) then parts[#parts + 1] = L["your screen's sizes"] end
  return ns.Format(L["Set {changes}. /vg graphics undo puts your settings back."], { changes = table.concat(parts, ", ") })
end

-- /vg graphics apply: sets what the last check suggested, out of combat, keeping the old settings for undo.
function G.Apply()
  local last, set = G.last, setter()
  if not last then return ns.Chat(L["Run /vg graphics first: apply sets what the check suggests."]) end
  if ns.InCombat() then return ns.Chat(L["Settings can't change in a fight. Try /vg graphics apply again after it."]) end
  if not set then return ns.Chat(L["This client can't change its settings."]) end
  local undo = undoTable()
  keep(undo, "useUiScale") keep(undo, "uiScale") keepPixel(undo)
  local ok = setAll(set, undo, last)
  ns.Setup.ApplyScreen(last.screen)
  ns.Chat(appliedLine(last, ok))
end

-- Whether Fit my screen has something to set: setup suggests sizes for this screen (G.FitChoice).
---@return boolean
function G.CanFit()
  return G.FitChoice() ~= nil
end

-- The raid tiles' size as "width x height", to tell whether Fit my screen changed it.
local function raidTiles()
  local s = ns.Settings("RaidFrames")
  return tostring(s.width) .. "x" .. tostring(s.height)
end

-- A new raid tile size shows only after a reload: the options window's reload notice and a chat line say so.
local function retiled()
  ns.Options.NeedReload()
  ns.Chat(L["The new raid tile size shows after a reload."])
end

-- After Fit my screen set the sizes: the raid tiles' reload, when their size changed, and Test mode's witness.
local function fitted(tiles)
  if raidTiles() ~= tiles then retiled() end
  ns.Witness("33.1198")
end

-- Fit my screen (General → Layout, under Graphics): what setup's Screen step suggests for this screen (G.FitChoice),
-- set through setup's own apply (which backs the profile up first and names the backup in chat), the game's UI scale
-- kept for Undo graphics as Apply keeps it; refused in a fight, as the graphics buttons are.
function G.FitScreen()
  local key = G.FitChoice()
  if not key then return end
  if ns.InCombat() then return ns.Chat(L["Sizes can't change in a fight. Press Fit my screen again after it."]) end
  local undo, sizes, tiles = undoTable(), screenSizes(ns.Setup), raidTiles()
  keep(undo, "useUiScale") keep(undo, "uiScale") keepPixel(undo)
  ns.Setup.ApplyScreen(key)
  ns.Chat(ns.Format(L["Set {sizes}. Undo graphics puts the UI scale back; the backup profile named above keeps your old sizes."], { sizes = sizes }))
  fitted(tiles)
end

-- Puts kept settings back, the details before Graphics Quality as the game's Options set them,
-- then Vanguard's pixel-perfect scale.
local function restore(set, undo)
  for name, v in pairs(undo) do
    if type(v) == "string" and name ~= "graphicsQuality" then pcall(set, name, v) end
  end
  if undo.graphicsQuality then pcall(set, "graphicsQuality", undo.graphicsQuality) end
  restorePixel(undo.pixel)
end

-- /vg graphics undo: puts back what the last apply changed, out of combat.
function G.Undo()
  local notes, set = clientNotes(), setter()
  adoptProfileUndo()
  if type(notes.graphicsUndo) ~= "table" or not set then return ns.Chat(L["Nothing to undo: /vg graphics apply hasn't changed anything."]) end
  if ns.InCombat() then return ns.Chat(L["Settings can't change in a fight. Try /vg graphics undo again after it."]) end
  restore(set, notes.graphicsUndo)
  notes.graphicsUndo = nil
  ns.Chat(L["Your graphics settings and UI scale are back as they were. If apply changed Vanguard's sizes, the backup profile it named in chat has the old ones."])
end

-- /vg graphics [apply | undo]: the check, setting what it suggested, or putting the old settings back.
function G.Command(rest)
  rest = (rest or ""):lower()
  if rest == "apply" then return G.Apply() end
  if rest == "undo" then return G.Undo() end
  if rest ~= "" then return ns.Chat(L["Usage: /vg graphics [apply | undo]"]) end
  G.Check()
end

-- /vg graphics: starts a check (not in combat), or ends the one under way early with what it has.
function G.Check()
  if run then return finish() end
  if ns.InCombat() then return ns.Chat(L["The check can't run in a fight. Try /vg graphics again after it."]) end
  if not (C_Timer and C_Timer.NewTicker) then return ns.Chat(L["This client has no timers to measure with."]) end
  run = { fps = {}, ticks = 0 }
  run.ticker = C_Timer.NewTicker(1, ns.Guard("timer graphics check", tick))
  ns.Chat(ns.Format(L["Checking this computer and your frame rate for {seconds} s: stand where you usually play (a city is slower than the open world). /vg graphics again ends it early."], { seconds = G.TICKS }))
end

-- Whether an earlier apply left settings for undo to put back (the record an older version kept in a profile counts).
---@return boolean
function G.CanUndo()
  return type(clientNotes().graphicsUndo) == "table" or legacyUndo() ~= nil
end

-- Runs one of the commands from its button, then lets the options window follow what it changed (Apply and Undo
-- are enabled by a finished check and by a record to put back).
local function press(action)
  return function()
    action()
    ns.Options.Refresh()
  end
end

-- The General page's rows for /vg graphics, under the Layout card's Graphics label: Check graphics, Apply and Undo, which do
-- what the commands do (the result stays in chat; a fight refuses the change as the commands do), then Fit my screen.
-- Apply waits for a finished check, Undo for a record, Fit my screen for sizes setup suggests.
---@return table[]
function G.Rows()
  return {
    { "button", L["Check graphics"], press(G.Check) },
    { "button", L["Apply graphics"], press(G.Apply), function() return G.last ~= nil end, why = L["Press Check graphics first."] },
    { "button", L["Undo graphics"], press(G.Undo), G.CanUndo, why = L["Nothing to undo: Apply graphics first."] },
    { "text", L["Check measures your frame rate for 5 s (out of combat) and suggests settings; Apply sets them, Undo puts them back (/vg graphics)."], "note" },
    { "button", L["Fit my screen"], press(G.FitScreen), G.CanFit,
      why = L["Setup has no sizes of its own for this screen, and your layout fits it."] },
    { "text", L["Sets the sizes setup's Screen step suggests for your screen, its UI scale too. Undo graphics puts the UI scale back."], "note" },
  }
end
